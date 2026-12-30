// POST /functions/v1/payments-verify   (guest with reference + session, or user)
// Verifies the transaction with Paystack from the server, checks the exact
// reference, amount and currency, then finalizes the payment through the
// shared transaction-safe SQL function public.finalize_payment().
// A browser redirect / callback never unlocks contact details by itself.
//
// Recovery: a guest whose browser lost the unlock token can call again with
// reissueUnlockToken=true. The valid server-issued guest session is required;
// the old token hash is replaced atomically.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';
import { verifyPaystackTransaction } from '../_shared/paystack.ts';
import { hashToken, randomToken, requireGuestSession } from '../_shared/guest.ts';
import {
  classifyGatewayStatus,
  isPaymentAuthorized,
  validatePaymentMatch,
} from '../_shared/paymentLogic.ts';
import { finalizePaymentFromGateway, issueGuestUnlockToken } from '../_shared/payments.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv('PAYSTACK_SECRET_KEY')) return notConfigured(request, 'Paystack');

  const body = (await request.json().catch(() => null)) as {
    reference?: string;
    reissueUnlockToken?: boolean;
  } | null;
  if (!body?.reference || !body.reference.trim()) {
    return errorResponse(request, 400, 'INVALID_BODY', 'reference is required.');
  }
  const reference = body.reference.trim();

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  const guestSession = caller ? null : await requireGuestSession(request, admin);
  const sessionId = guestSession?.id ?? null;
  if (!caller && !sessionId) {
    return errorResponse(request, 401, 'GUEST_SESSION_REQUIRED', 'Create a valid guest session first.');
  }

  const { data: payment } = await admin
    .from('payments')
    .select('id, reference, amount_minor, currency, status, user_id, guest_session_id, provider_id, claimed_by_user_id, metadata, expires_at, failed_reason')
    .eq('reference', reference)
    .maybeSingle();
  if (!payment) return errorResponse(request, 404, 'NOT_FOUND', 'Payment not found.');

  if (!isPaymentAuthorized(payment, { userId: caller?.user.id ?? null, guestSessionId: sessionId })) {
    return errorResponse(request, 403, 'FORBIDDEN', 'Not allowed to view this payment.');
  }

  let gatewayPending = false;
  let gatewayUnavailable = false;
  let paystackStatus: string | null = null;

  if (payment.status === 'pending') {
    const verified = await verifyPaystackTransaction(payment.reference);
    if (!verified.status || !verified.data) {
      // Never fail a payment just because verify is temporarily unreachable.
      gatewayUnavailable = true;
    } else {
      const tx = verified.data;
      paystackStatus = String(tx.status ?? '').toLowerCase();
      const match = validatePaymentMatch({
        paymentReference: payment.reference,
        paymentAmountMinor: Number(payment.amount_minor),
        paymentCurrency: payment.currency,
        gatewayReference: tx.reference,
        gatewayAmountMinor: tx.amount,
        gatewayCurrency: tx.currency,
        requireAmountAndCurrency: classifyGatewayStatus(tx.status) === 'success',
      });

      if (!match.ok) {
        await finalizePaymentFromGateway(admin, {
          reference: payment.reference,
          paystackReference: tx.reference ?? null,
          amountMinor: tx.amount ?? null,
          currency: tx.currency ?? null,
          gatewayStatus: 'failed',
          gatewayResponse: `Rejected: ${match.reason ?? 'payment mismatch'}`,
          source: 'verify',
        });
      } else {
        const cls = classifyGatewayStatus(tx.status);
        if (cls === 'success') {
          await finalizePaymentFromGateway(admin, {
            reference: payment.reference,
            paystackReference: tx.reference,
            amountMinor: tx.amount,
            currency: tx.currency,
            gatewayStatus: 'success',
            gatewayResponse: tx.gateway_response ?? null,
            paidAt: tx.paid_at ?? null,
            source: 'verify',
          });
        } else if (cls === 'failed' || cls === 'reversed') {
          await finalizePaymentFromGateway(admin, {
            reference: payment.reference,
            paystackReference: tx.reference,
            amountMinor: tx.amount,
            currency: tx.currency,
            gatewayStatus: paystackStatus || cls,
            gatewayResponse: tx.gateway_response ?? null,
            source: 'verify',
          });
        } else if (cls === 'pending') {
          const expired = payment.expires_at && new Date(payment.expires_at).getTime() <= Date.now();
          if (expired) {
            await finalizePaymentFromGateway(admin, {
              reference: payment.reference,
              paystackReference: tx.reference,
              amountMinor: tx.amount,
              currency: tx.currency,
              gatewayStatus: 'expired',
              gatewayResponse: 'Payment approval window expired.',
              source: 'verify',
            });
          } else {
            gatewayPending = true;
          }
        }
      }
    }
  }

  const { data: fresh } = await admin
    .from('payments')
    .select('id, reference, status, amount_minor, currency, verified_at, provider_id, guest_session_id, expires_at, failed_reason, metadata')
    .eq('id', payment.id)
    .maybeSingle();

  // Legacy repair: a successful payment must always have its single unlock.
  if (fresh?.status === 'successful') {
    const { data: existingUnlock } = await admin
      .from('contact_unlocks')
      .select('id')
      .eq('payment_id', payment.id)
      .maybeSingle();
    if (!existingUnlock) {
      await finalizePaymentFromGateway(admin, {
        reference: payment.reference,
        paystackReference: payment.reference,
        amountMinor: payment.amount_minor,
        currency: payment.currency,
        gatewayStatus: 'success',
        gatewayResponse: null,
        paidAt: fresh.verified_at,
        source: 'verify',
      });
    }
  }

  const { data: finalRow } = await admin
    .from('payments')
    .select('id, reference, status, amount_minor, currency, verified_at, provider_id, guest_session_id, expires_at, failed_reason, metadata')
    .eq('id', payment.id)
    .maybeSingle();
  const current = finalRow ?? fresh ?? payment;

  const { data: unlock } = await admin
    .from('contact_unlocks')
    .select('id, unlock_token_hash')
    .eq('payment_id', payment.id)
    .maybeSingle();

  // One-time guest unlock token: issued only after a verified successful
  // payment for the same authorized guest session, stored only as a hash.
  // On explicit recovery (reissueUnlockToken=true) the hash is rotated.
  let unlockToken: string | undefined;
  if (
    current.status === 'successful' &&
    unlock &&
    !caller &&
    sessionId &&
    (!unlock.unlock_token_hash || body.reissueUnlockToken === true)
  ) {
    const issued = randomToken(32);
    const issuedHash = await hashToken(issued);
    const result = await issueGuestUnlockToken(admin, payment.id, issuedHash, body.reissueUnlockToken === true);
    if (result.issued) unlockToken = issued;
  }

  const status = String(current.status);
  const verified = status === 'successful';
  const channel = String((current.metadata as { channel?: string } | null)?.channel ?? 'both');

  return json(request, {
    ok: true,
    data: {
      paymentId: current.id,
      reference: current.reference,
      status,
      amountMinor: Number(current.amount_minor),
      currency: current.currency,
      verified,
      providerId: current.provider_id ?? null,
      channel,
      expiresAt: current.expires_at ?? null,
      failureReason: verified ? null : current.failed_reason ?? null,
      paystackStatus: paystackStatus ?? (gatewayPending ? 'pending' : null),
      awaitingApproval: status === 'pending' && !gatewayUnavailable,
      gatewayUnavailable,
      unlockId: unlock?.id,
      ...(unlockToken ? { unlockToken } : {}),
    },
  });
});
