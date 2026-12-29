// POST /functions/v1/safety-report-submit
// Access: GUEST (x-guest-session) or authenticated user (verify_jwt = false).
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';
import { requireGuestSession } from '../_shared/guest.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  const guestSession = caller ? null : await requireGuestSession(request, admin);
  const sessionId = guestSession?.id ?? null;
  if (!caller && !sessionId) {
    return errorResponse(request, 401, 'GUEST_SESSION_REQUIRED', 'Sign in or create a valid guest session first.');
  }

  const body = await request.json().catch(() => null) as {
    targetType?: 'provider' | 'user';
    targetId?: string;
    targetName?: string;
    reason?: string;
    details?: string;
  } | null;
  if (!body?.targetType || !body.targetId || !body.reason) {
    return errorResponse(request, 400, 'INVALID_BODY', 'targetType, targetId and reason are required.');
  }
  if (!['provider', 'user'].includes(body.targetType)) {
    return errorResponse(request, 400, 'INVALID_TARGET', 'targetType must be provider or user.');
  }
  const reason = body.reason.trim();
  const details = body.details?.trim() ?? '';
  if (reason.length < 5 || reason.length > 500) {
    return errorResponse(request, 400, 'INVALID_REASON', 'Reason must be between 5 and 500 characters.');
  }
  if (details.length > 2000) {
    return errorResponse(request, 400, 'INVALID_DETAILS', 'Details must be 2000 characters or fewer.');
  }
  // Basic server-side rate limit: 5 reports per actor per hour.
  const oneHourAgo = new Date(Date.now() - 3600000).toISOString();
  let countQuery = admin
    .from('safety_reports')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', oneHourAgo);
  if (caller) countQuery = countQuery.eq('reporter_user_id', caller.user.id);
  else countQuery = countQuery.eq('reporter_guest_session_id', sessionId);
  const { count } = await countQuery;
  if ((count ?? 0) >= 5) {
    return errorResponse(request, 429, 'RATE_LIMITED', 'Too many reports submitted. Please try again later.');
  }

  const { data, error } = await admin
    .from('safety_reports')
    .insert({
      reporter_user_id: caller?.user.id ?? null,
      reporter_guest_session_id: caller ? null : sessionId,
      target_type: body.targetType,
      target_id: body.targetId,
      target_name: body.targetName?.trim().slice(0, 120) ?? '',
      reason,
      details,
      status: 'open',
    })
    .select('id, status, created_at')
    .single();
  if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not record the report.');

  return json(request, { ok: true, data });
});
