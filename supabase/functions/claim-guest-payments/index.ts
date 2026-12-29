// POST /functions/v1/claim-guest-payments   (authenticated customer)
// Links past guest payments to a verified customer account. The account email
// must be verified and must match the guest email exactly.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  if (!caller) return errorResponse(request, 401, 'UNAUTHENTICATED', 'Sign in first.');

  if (!caller.user.email_confirmed_at) {
    return errorResponse(request, 403, 'EMAIL_NOT_VERIFIED', 'Verify your email address before claiming past payments.');
  }

  const body = await request.json().catch(() => null) as { guestSessionId?: string; guestEmail?: string } | null;
  if (!body?.guestSessionId || !body.guestEmail) {
    return errorResponse(request, 400, 'INVALID_BODY', 'guestSessionId and guestEmail are required.');
  }

  const accountEmail = (caller.user.email ?? '').trim().toLowerCase();
  const guestEmail = body.guestEmail.trim().toLowerCase();
  if (!accountEmail || accountEmail !== guestEmail) {
    return errorResponse(request, 403, 'EMAIL_MISMATCH', 'The guest email must match your verified account email.');
  }

  const { data: payments, error } = await admin
    .from('payments')
    .update({ claimed_by_user_id: caller.user.id, claimed_at: new Date().toISOString() })
    .eq('guest_session_id', body.guestSessionId)
    .eq('guest_email', guestEmail)
    .is('claimed_by_user_id', null)
    .select('id');
  if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not claim guest payments.');

  const claimedIds = (payments ?? []).map((p) => p.id);
  if (claimedIds.length > 0) {
    // Attach matching successful unlocks to the account so history is visible.
    // Guest unlock tokens remain hashed and are not transferred to the account
    // (accounts use their authenticated session instead). Existing unlocks for
    // the same provider keep working through the (user, provider) unique index.
    await admin
      .from('contact_unlocks')
      .update({ user_id: caller.user.id, guest_session_id: null, unlock_token_hash: null })
      .in('payment_id', claimedIds)
      .is('user_id', null);
  }

  return json(request, { ok: true, data: { claimedCount: claimedIds.length } });
});
