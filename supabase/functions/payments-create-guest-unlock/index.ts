// POST /functions/v1/payments-create-guest-unlock
// Access: GUEST or authenticated customer (verify_jwt = false in config).
// The KES 100 fee is read ONLY from platform_settings on the server.
// The client never sends the amount. No customer auth account is created.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';
import { requireGuestSession } from '../_shared/guest.ts';
import { initializePaystackTransaction } from '../_shared/paystack.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv('PAYSTACK_SECRET_KEY', 'PAYSTACK_CALLBACK_URL')) return notConfigured(request, 'Paystack');

  const body = await request.json().catch(() => null) as {
    providerId?: string;
    guestEmail?: string;
    guestPhone?: string;
    channel?: 'whatsapp' | 'call' | 'both';
  } | null;
  if (!body?.providerId || !body.guestEmail) {
    return errorResponse(request, 400, 'INVALID_BODY', 'providerId and guestEmail are required.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.guestEmail.trim())) {
    return errorResponse(request, 400, 'INVALID_EMAIL', 'Enter a valid email address.');
  }

  const admin = adminClient();
  // Accepts only a server-issued, unexpired guest session token.
  const guestSession = await requireGuestSession(request, admin);
  if (!guestSession) {
    return errorResponse(request, 401, 'GUEST_SESSION_REQUIRED', 'Create a valid guest session first.');
  }
  const sessionId = guestSession.id;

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
  if (feeError || !feeMinor) return errorResponse(request, 500, 'SETTINGS_ERROR', 'Could not read the contact unlock fee.');

  // Re-use an existing verified unlock for this guest session.
  const { data: existingUnlock } = await admin
    .from('contact_unlocks')
    .select('id')
    .eq('guest_session_id', sessionId)
    .eq('provider_id', provider.id)
    .maybeSingle();
  if (existingUnlock) {
    return json(request, { ok: true, data: { alreadyUnlocked: true } });
  }

  const reference = `TMP-${crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  const { data: payment, error: insertError } = await admin
    .from('payments')
    .insert({
      reference,
      provider_id: provider.id,
      payment_type: 'contact_unlock',
      payer_type: 'guest',
      guest_session_id: sessionId,
      guest_email: body.guestEmail.trim().toLowerCase(),
      guest_phone: body.guestPhone?.trim() || null,
      amount_minor: Number(feeMinor),
      currency: 'KES',
      status: 'pending',
      channel: 'mobile_money',
      description: `Contact unlock for ${provider.display_name}`,
      metadata: { channel: body.channel ?? 'both', provider_id: provider.id },
      expires_at: expiresAt,
    })
    .select('id, reference, amount_minor, currency, status, expires_at')
    .single();
  if (insertError || !payment) return errorResponse(request, 500, 'DB_ERROR', 'Could not create the payment record.');

  try {
    const init = await initializePaystackTransaction({
      email: body.guestEmail.trim().toLowerCase(),
      phone: body.guestPhone?.trim(),
      amountMinor: Number(payment.amount_minor),
      currency: 'KES',
      reference: payment.reference,
      callbackUrl: Deno.env.get('PAYSTACK_CALLBACK_URL') ?? '',
      metadata: {
        payment_id: payment.id,
        provider_id: provider.id,
        payment_type: 'contact_unlock',
      },
    });
    if (!init.status || !init.data) {
      await admin.from('payments').update({ status: 'failed', failed_reason: init.message }).eq('id', payment.id);
      return errorResponse(request, 502, 'PAYSTACK_INIT_FAILED', init.message || 'Paystack could not start the payment.');
    }

    await admin
      .from('payments')
      .update({
        paystack_reference: init.data.reference,
        paystack_access_code: init.data.access_code,
        paystack_authorization_url: init.data.authorization_url,
      })
      .eq('id', payment.id);

    return json(request, {
      ok: true,
      data: {
        paymentId: payment.id,
        reference: payment.reference,
        amountMinor: Number(payment.amount_minor),
        currency: 'KES',
        status: 'pending',
        authorizationUrl: init.data.authorization_url,
        accessCode: init.data.access_code,
        expiresAt: payment.expires_at,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Paystack request failed.';
    await admin.from('payments').update({ status: 'failed', failed_reason: message }).eq('id', payment.id);
    return errorResponse(request, 502, 'PAYSTACK_ERROR', message);
  }
});
