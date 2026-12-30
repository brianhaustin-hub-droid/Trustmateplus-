// POST /functions/v1/payments-create-guest-unlock
// Access: GUEST (server-issued x-guest-session token) or authenticated customer.
// The KES 100 fee is read ONLY from platform_settings on the server.
// The client never sends the amount. No customer auth account is created.
//
// Starts a Kenyan M-PESA STK Push with the Paystack Charge API:
//   POST https://api.paystack.co/charge
//   mobile_money: { phone: "+2547XXXXXXXX", provider: "mpesa" }
// A pay_offline response means the prompt is waiting for customer approval.
// It is returned as a PENDING payment, never as success.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';
import { requireGuestSession } from '../_shared/guest.ts';
import { isUuid } from '../_shared/auth.ts';
import { normalizeKenyanPhone } from '../_shared/phone.ts';
import {
  buildMpesaPendingInstruction,
  isTerminalFailureStatus,
  normalizeUnlockChannel,
  paymentExpiryIso,
} from '../_shared/paymentLogic.ts';
import { chargeMpesa } from '../_shared/paystack.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv('PAYSTACK_SECRET_KEY')) return notConfigured(request, 'Paystack');
  if (!hasEnv('PAYSTACK_WEBHOOK_SECRET')) {
    return errorResponse(
      request,
      503,
      'PAYMENT_CONFIGURATION_INCOMPLETE',
      'New M-PESA checkout is blocked until the Paystack webhook signing secret is configured.'
    );
  }

  const body = (await request.json().catch(() => null)) as {
    providerId?: string;
    guestEmail?: string;
    guestPhone?: string;
    channel?: 'whatsapp' | 'call' | 'both';
  } | null;

  if (!body?.providerId) {
    return errorResponse(request, 400, 'INVALID_BODY', 'providerId is required.');
  }
  if (!isUuid(body.providerId)) {
    return errorResponse(request, 400, 'INVALID_PROVIDER', 'providerId must be a valid provider id.');
  }

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  const guestSession = caller ? null : await requireGuestSession(request, admin);
  const sessionId = guestSession?.id ?? null;
  if (!caller && !sessionId) {
    return errorResponse(request, 401, 'GUEST_SESSION_REQUIRED', 'Create a valid guest session first.');
  }

  const rawEmail = caller
    ? (caller.profile.email || body.guestEmail || '').trim().toLowerCase()
    : (body.guestEmail ?? '').trim().toLowerCase();
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    return errorResponse(request, 400, 'INVALID_EMAIL', 'Enter a valid email address.');
  }

  // M-PESA STK Push requires a valid Kenyan mobile number.
  const normalizedPhone = normalizeKenyanPhone(body.guestPhone);
  if (!normalizedPhone) {
    return errorResponse(
      request,
      400,
      'INVALID_PHONE',
      'Enter a valid Kenyan M-PESA phone number, for example 0712 345 678.'
    );
  }

  const { data: provider } = await admin
    .from('provider_profiles')
    .select('id, display_name, listing_status')
    .eq('id', body.providerId)
    .maybeSingle();
  if (!provider || provider.listing_status !== 'published') {
    return errorResponse(request, 404, 'PROVIDER_NOT_FOUND', 'Published provider not found.');
  }

  // Authoritative fee from server-side settings (KES -> smallest unit).
  const { data: feeMinor, error: feeError } = await admin.rpc('current_contact_unlock_fee_minor');
  if (feeError || !feeMinor) {
    return errorResponse(request, 500, 'SETTINGS_ERROR', 'Could not read the contact unlock fee.');
  }

  // Re-use an existing verified unlock for this actor and provider.
  const existingQuery = admin
    .from('contact_unlocks')
    .select('id, payment_id, payments(reference, amount_minor, currency, status)')
    .eq('provider_id', provider.id);
  if (caller) {
    existingQuery.eq('user_id', caller.user.id);
  } else {
    existingQuery.eq('guest_session_id', sessionId).is('user_id', null);
  }
  const { data: existingUnlock } = await existingQuery.maybeSingle();
  if (existingUnlock) {
    const existingPayment = (existingUnlock as { payments?: { reference?: string; amount_minor?: number; currency?: string } }).payments;
    return json(request, {
      ok: true,
      data: {
        alreadyUnlocked: true,
        reference: existingPayment?.reference,
        amountMinor: Number(existingPayment?.amount_minor ?? 0),
        currency: 'KES',
        status: 'pending',
      },
    });
  }

  // Server-side emergency switch: blocks only NEW checkout/STK Push requests.
  // Existing payments can still be verified, finalized by webhooks and unlocked.
  const { data: paymentSettings, error: settingsError } = await admin
    .from('platform_settings')
    .select('live_checkout_enabled')
    .eq('id', true)
    .maybeSingle();
  if (settingsError) {
    return errorResponse(request, 500, 'SETTINGS_ERROR', 'Could not read payment settings.');
  }
  if (paymentSettings && paymentSettings.live_checkout_enabled === false) {
    return errorResponse(
      request,
      503,
      'CHECKOUT_DISABLED',
      'New M-PESA checkout is temporarily paused. Existing payments can still be verified and unlocked.'
    );
  }

  const channel = normalizeUnlockChannel(body.channel);
  const reference = `TMP-${crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
  // M-PESA STK approval window is 180 seconds.
  const expiresAt = paymentExpiryIso(Date.now());

  const { data: payment, error: insertError } = await admin
    .from('payments')
    .insert({
      reference,
      provider_id: provider.id,
      payment_type: 'contact_unlock',
      payer_type: caller ? 'customer' : 'guest',
      user_id: caller?.user.id ?? null,
      guest_session_id: caller ? null : sessionId,
      guest_email: rawEmail,
      guest_phone: normalizedPhone,
      amount_minor: Number(feeMinor),
      currency: 'KES',
      status: 'pending',
      channel: 'mobile_money',
      description: `Contact unlock for ${provider.display_name}`,
      metadata: {
        channel,
        provider_id: provider.id,
        phone: normalizedPhone,
        mpesa_provider: 'mpesa',
      },
      expires_at: expiresAt,
    })
    .select('id, reference, amount_minor, currency, status, expires_at')
    .single();
  if (insertError || !payment) {
    return errorResponse(request, 500, 'DB_ERROR', 'Could not create the payment record.');
  }

  try {
    const charge = await chargeMpesa({
      email: rawEmail,
      phone: normalizedPhone,
      amountMinor: Number(payment.amount_minor),
      currency: 'KES',
      reference: payment.reference,
      metadata: {
        payment_id: payment.id,
        provider_id: provider.id,
        payment_type: 'contact_unlock',
        channel,
      },
    });

    if (!charge.status || !charge.data) {
      const message = charge.message || 'Paystack could not start the M-PESA payment.';
      await admin
        .from('payments')
        .update({ status: 'failed', failed_reason: message, failure_code: 'charge_rejected' })
        .eq('id', payment.id)
        .eq('status', 'pending');
      return errorResponse(request, 502, 'PAYSTACK_INIT_FAILED', message);
    }

    const stkStatus = String(charge.data.status ?? '').toLowerCase();
    const displayText = charge.data.display_text ?? charge.data.message ?? null;

    if (isTerminalFailureStatus(stkStatus)) {
      const reason = charge.data.gateway_response || charge.message || 'Paystack rejected the M-PESA request.';
      await admin
        .from('payments')
        .update({
          status: 'failed',
          failed_reason: reason,
          failure_code: stkStatus || 'charge_failed',
          paystack_reference: charge.data.reference ?? null,
        })
        .eq('id', payment.id)
        .eq('status', 'pending');
      return json(request, {
        ok: true,
        data: {
          paymentId: payment.id,
          reference: payment.reference,
          amountMinor: Number(payment.amount_minor),
          currency: 'KES',
          status: 'failed',
          paystackStatus: stkStatus,
          failureReason: reason,
          expiresAt: payment.expires_at,
        },
      });
    }

    await admin
      .from('payments')
      .update({
        paystack_reference: charge.data.reference ?? payment.reference,
        metadata: {
          channel,
          provider_id: provider.id,
          phone: normalizedPhone,
          mpesa_provider: 'mpesa',
          stk_push_status: stkStatus || 'pending',
          stk_display_text: displayText,
          stk_requested_at: new Date().toISOString(),
        },
      })
      .eq('id', payment.id);

    const amountKes = Number(payment.amount_minor) / 100;
    return json(request, {
      ok: true,
      data: {
        paymentId: payment.id,
        reference: payment.reference,
        amountMinor: Number(payment.amount_minor),
        currency: 'KES',
        status: 'pending',
        paystackStatus: stkStatus || 'pending',
        awaitingApproval: true,
        instruction: buildMpesaPendingInstruction(amountKes, displayText),
        expiresAt: payment.expires_at,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Paystack request failed.';
    await admin
      .from('payments')
      .update({ status: 'failed', failed_reason: message, failure_code: 'charge_error' })
      .eq('id', payment.id)
      .eq('status', 'pending');
    return errorResponse(request, 502, 'PAYSTACK_ERROR', message);
  }
});
