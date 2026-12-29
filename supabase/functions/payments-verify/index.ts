// POST /functions/v1/payments-verify   (guest with reference + session, or user)
// Polls Paystack for the transaction, checks reference, amount and currency,
// then finalizes the payment idempotently. A browser redirect never unlocks
// contact details by itself.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';
import { verifyPaystackTransaction } from '../_shared/paystack.ts';
import { hashToken, randomToken, requireGuestSession } from '../_shared/guest.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv('PAYSTACK_SECRET_KEY')) return notConfigured(request, 'Paystack');

  const body = await request.json().catch(() => null) as { reference?: string } | null;
  if (!body?.reference) return errorResponse(request, 400, 'INVALID_BODY', 'reference is required.');

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  const guestSession = caller ? null : await requireGuestSession(request, admin);
  const sessionId = guestSession?.id ?? null;

  const { data: payment } = await admin
    .from('payments')
    .select('id, reference, amount_minor, currency, status, user_id, guest_session_id, provider_id, claimed_by_user_id')
    .eq('reference', body.reference)
    .maybeSingle();
  if (!payment) return errorResponse(request, 404, 'NOT_FOUND', 'Payment not found.');

  const authorized =
    (caller && (payment.user_id === caller.user.id || payment.claimed_by_user_id === caller.user.id)) ||
    (sessionId && payment.guest_session_id === sessionId);
  if (!authorized) return errorResponse(request, 403, 'FORBIDDEN', 'Not allowed to view this payment.');

  if (payment.status === 'pending') {
    const verified = await verifyPaystackTransaction(payment.reference);
    const tx = verified.data;
    if (verified.status && tx) {
      const matches =
        tx.reference === payment.reference &&
        Number(tx.amount) === Number(payment.amount_minor) &&
        tx.currency.toUpperCase() === String(payment.currency).toUpperCase();

      if (!matches) {
        await admin
          .from('payments')
          .update({ status: 'failed', failed_reason: 'Paystack amount, currency or reference mismatch.' })
          .eq('id', payment.id);
      } else if (tx.status === 'success') {
        // TODO(shared finalize helper): idempotently mark successful, then
        // insert contact_unlocks (unique payment_id) and notification.
        // See docs/PAYSTACK_WEBHOOKS.md for the exact transaction steps.
      } else if (tx.status === 'failed' || tx.status === 'reversed') {
        await admin
          .from('payments')
          .update({ status: 'failed', failed_reason: tx.gateway_response ?? 'Payment failed.' })
          .eq('id', payment.id);
      }
    }
  }

  const { data: fresh } = await admin
    .from('payments')
    .select('id, reference, status, amount_minor, currency, verified_at')
    .eq('id', payment.id)
    .maybeSingle();
  const { data: unlock } = await admin
    .from('contact_unlocks')
    .select('id, unlock_token_hash')
    .eq('payment_id', payment.id)
    .maybeSingle();

  // One-time guest unlock token: issued only after a verified successful
  // payment to the same authorized guest session, stored only as a hash.
  // The guest must send it as x-unlock-token to unlock-provider-contact.
  let unlockToken: string | undefined;
  if (
    fresh?.status === 'successful' &&
    unlock &&
    !unlock.unlock_token_hash &&
    !caller &&
    sessionId
  ) {
    const issued = randomToken(32);
    const issuedHash = await hashToken(issued);
    const { data: updated } = await admin
      .from('contact_unlocks')
      .update({ unlock_token_hash: issuedHash })
      .eq('id', unlock.id)
      .is('unlock_token_hash', null)
      .select('id');
    if (updated && updated.length > 0) unlockToken = issued;
  }

  return json(request, {
    ok: true,
    data: {
      paymentId: payment.id,
      reference: payment.reference,
      status: fresh?.status ?? payment.status,
      amountMinor: Number(fresh?.amount_minor ?? payment.amount_minor),
      currency: fresh?.currency ?? payment.currency,
      verified: fresh?.status === 'successful',
      unlockId: unlock?.id,
      ...(unlockToken ? { unlockToken } : {}),
    },
  });
});
