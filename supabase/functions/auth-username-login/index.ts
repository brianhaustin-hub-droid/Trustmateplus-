// POST /functions/v1/auth-username-login   (public, verify_jwt = false)
// Signs in an administrator-created provider account using USERNAME + PASSWORD.
//
// Security properties:
// - Username -> phone lookup happens server-side only (service role).
// - The phone number is never returned to the browser.
// - Password validation is done by Supabase Auth (phone + password grant).
// - Rate limited per username hash and per IP hash in auth_login_attempts.
// - Uniform error for unknown username, unverified phone, disabled account
//   and wrong password (no username/phone enumeration).
// - Submitted passwords are never logged or stored.
import { preflight } from '../_shared/cors.ts';
import { clientIp, errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { anonClient, adminClient } from '../_shared/supabase.ts';
import { isValidUsername, normalizeUsername, sha256Hex } from '../_shared/auth.ts';

const WINDOW_MINUTES = 15;
const MAX_FAILURES_PER_IDENTIFIER = 5;
const MAX_FAILURES_PER_IP = 20;
const GENERIC_MESSAGE = 'Incorrect username or password.';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const anon = anonClient();
  if (!anon) return notConfigured(request, 'Supabase publishable key');

  const body = await request.json().catch(() => null) as {
    username?: unknown;
    password?: unknown;
  } | null;
  const username = normalizeUsername(body?.username);
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!isValidUsername(username) || password.length < 1 || password.length > 200) {
    await sleep(250);
    return errorResponse(request, 401, 'INVALID_CREDENTIALS', GENERIC_MESSAGE);
  }

  const admin = adminClient();
  const ip = clientIp(request) ?? 'unknown';
  const identifierHash = await sha256Hex(`username:${username}`);
  const ipHash = await sha256Hex(`ip:${ip}`);
  const since = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();

  // Rate-limit check (failures only).
  const [{ count: identifierFailures }, { count: ipFailures }] = await Promise.all([
    admin
      .from('auth_login_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('identifier_hash', identifierHash)
      .eq('success', false)
      .gte('attempted_at', since),
    admin
      .from('auth_login_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .eq('success', false)
      .gte('attempted_at', since),
  ]);

  if ((identifierFailures ?? 0) >= MAX_FAILURES_PER_IDENTIFIER || (ipFailures ?? 0) >= MAX_FAILURES_PER_IP) {
    return errorResponse(
      request,
      429,
      'RATE_LIMITED',
      'Too many sign-in attempts. Please wait a few minutes and try again.'
    );
  }

  const recordAttempt = async (success: boolean) => {
    await admin.from('auth_login_attempts').insert({
      identifier_hash: identifierHash,
      ip_hash: ipHash,
      success,
    });
  };

  const { data: identity } = await admin
    .from('provider_login_identities')
    .select('user_id, phone_e164, phone_verified')
    .eq('username_lower', username)
    .maybeSingle();

  if (!identity || !identity.phone_verified) {
    await recordAttempt(false);
    await sleep(350);
    return errorResponse(request, 401, 'INVALID_CREDENTIALS', GENERIC_MESSAGE);
  }

  const { data: profile } = await admin
    .from('profiles')
    .select('id, status')
    .eq('id', identity.user_id)
    .maybeSingle();

  if (!profile || profile.status !== 'active') {
    await recordAttempt(false);
    await sleep(350);
    return errorResponse(request, 401, 'INVALID_CREDENTIALS', GENERIC_MESSAGE);
  }

  // Validate the password with Supabase Auth using the phone-backed identity.
  const { data: signIn, error: signInError } = await anon.auth.signInWithPassword({
    phone: identity.phone_e164,
    password,
  });

  if (signInError || !signIn.session) {
    await recordAttempt(false);
    await sleep(350);
    return errorResponse(request, 401, 'INVALID_CREDENTIALS', GENERIC_MESSAGE);
  }

  await recordAttempt(true);
  // Best-effort cleanup of old rate-limit rows.
  void admin
    .from('auth_login_attempts')
    .delete()
    .lt('attempted_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

  // Return only the genuine Supabase session tokens. Do not return the user
  // object from GoTrue because it contains the phone number.
  return json(request, {
    ok: true,
    data: {
      session: {
        access_token: signIn.session.access_token,
        refresh_token: signIn.session.refresh_token,
        expires_in: signIn.session.expires_in,
        expires_at: signIn.session.expires_at,
        token_type: signIn.session.token_type,
      },
    },
  });
});
