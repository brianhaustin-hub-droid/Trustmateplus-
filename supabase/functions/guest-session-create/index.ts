// POST /functions/v1/guest-session-create   (PUBLIC endpoint, verify_jwt = false)
// Issues a server-generated guest session token. The browser stores only the
// token; the database stores only its SHA-256 hash. Expiry is short-lived
// (GUEST_SESSION_TTL_HOURS, default 24).
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';
import { hashToken, randomToken } from '../_shared/guest.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const ttlHours = Number(Deno.env.get('GUEST_SESSION_TTL_HOURS') ?? '24') || 24;
  const token = randomToken(32);
  const tokenHash = await hashToken(token);
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();

  const admin = adminClient();
  const { data, error } = await admin
    .from('guest_sessions')
    .insert({ token_hash: tokenHash, expires_at: expiresAt })
    .select('id, expires_at')
    .single();
  if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not create a guest session.');

  // The token is returned once. It is not derived from any payment reference.
  return json(request, {
    ok: true,
    data: {
      guestSessionId: data.id,
      guestSessionToken: token,
      expiresAt: data.expires_at,
      transport: 'Send as x-guest-session header. Prefer an HttpOnly cookie proxy when the deployment allows it.',
    },
  });
});
