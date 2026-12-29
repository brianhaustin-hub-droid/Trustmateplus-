// POST /functions/v1/admin-bootstrap-owner
// One-time owner administrator setup. Public (verify_jwt=false) but gated by
// a database-stored, hashed, single-use, 15-minute setup token and by the
// database setup state. Passwords and tokens are never logged or returned.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';
import { passwordPolicyError } from '../_shared/auth.ts';

const OWNER_EMAIL = 'brianhaustin360@gmail.com';

function cleanText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const admin = adminClient();

  const body = await request.json().catch(() => null) as {
    action?: string;
    email?: string;
    password?: string;
    setupToken?: string;
  } | null;
  const action = String(body?.action ?? 'bootstrap');

  // Status check used by the setup page to decide whether to render.
  if (action === 'status') {
    const { data: state } = await admin
      .from('admin_setup_state')
      .select('initialized')
      .eq('id', 1)
      .maybeSingle();
    const initialized = Boolean(state?.initialized);
    return json(request, { ok: true, data: { initialized } });
  }

  if (action !== 'bootstrap') {
    return errorResponse(request, 400, 'INVALID_ACTION', 'Unsupported action.');
  }

  const email = cleanText(body?.email, 254).toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';
  const setupToken = typeof body?.setupToken === 'string' ? body.setupToken.trim() : '';

  if (email !== OWNER_EMAIL) {
    return errorResponse(request, 400, 'INVALID_EMAIL', 'Only the authorized owner email can be used.');
  }
  const policyError = passwordPolicyError(password);
  if (policyError) {
    return errorResponse(request, 400, 'WEAK_PASSWORD', policyError);
  }
  if (!setupToken) {
    return errorResponse(request, 400, 'INVALID_SETUP_LINK', 'This setup link is missing or invalid.');
  }

  const tokenHash = await sha256Hex(setupToken);

  // Pre-check the token before changing any Auth account.
  const { data: tokenRow, error: tokenError } = await admin
    .from('admin_setup_tokens')
    .select('id, owner_email, expires_at, consumed_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();
  if (tokenError) {
    return errorResponse(request, 500, 'TOKEN_CHECK_FAILED', 'Could not validate the setup link.');
  }
  if (!tokenRow) {
    return errorResponse(request, 403, 'INVALID_SETUP_LINK', 'This setup link is invalid or has expired.');
  }
  if (tokenRow.consumed_at) {
    return errorResponse(request, 409, 'SETUP_LINK_USED', 'This setup link has already been used.');
  }
  if (new Date(tokenRow.expires_at).getTime() <= Date.now()) {
    return errorResponse(request, 403, 'SETUP_LINK_EXPIRED', 'This setup link has expired.');
  }
  if (tokenRow.owner_email !== OWNER_EMAIL) {
    return errorResponse(request, 403, 'INVALID_SETUP_LINK', 'This setup link is not valid for this account.');
  }

  const { data: state } = await admin
    .from('admin_setup_state')
    .select('initialized')
    .eq('id', 1)
    .maybeSingle();
  if (state?.initialized) {
    return errorResponse(request, 409, 'ALREADY_INITIALIZED', 'Administrator setup has already been completed.');
  }

  let userId: string | null = null;
  let created = false;
  const { data: listData, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (listError) {
    return errorResponse(request, 500, 'AUTH_LOOKUP_FAILED', 'Could not check existing accounts.');
  }
  const existing = (listData?.users ?? []).find(
    (u) => (u.email ?? '').toLowerCase() === OWNER_EMAIL
  );

  if (existing) {
    userId = existing.id;
    const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
    });
    if (updateError) {
      return errorResponse(request, 500, 'AUTH_UPDATE_FAILED', 'Could not update the owner account.');
    }
  } else {
    const { data: createdUser, error: createError } = await admin.auth.admin.createUser({
      email: OWNER_EMAIL,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: 'TrustMatePlus Administrator',
        display_name: 'Administrator',
      },
    });
    if (createError || !createdUser?.user) {
      return errorResponse(request, 500, 'AUTH_CREATE_FAILED', 'Could not create the owner account.');
    }
    userId = createdUser.user.id;
    created = true;
  }

  const { data: adminRows } = await admin
    .from('user_roles')
    .select('user_id')
    .eq('role', 'admin')
    .limit(1);
  const existingAdminId = adminRows?.[0]?.user_id ?? null;
  if (existingAdminId && existingAdminId !== userId) {
    if (created) await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    return errorResponse(request, 409, 'ALREADY_INITIALIZED', 'Administrator setup has already been completed.');
  }

  const { error: rpcError } = await admin.rpc('admin_bootstrap_owner', {
    p_user_id: userId,
    p_email: OWNER_EMAIL,
    p_setup_token_hash: tokenHash,
  });
  if (rpcError) {
    if (created) {
      await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    }
    const message = rpcError.message || 'Could not finalize administrator setup.';
    if (message.includes('already been used')) {
      return errorResponse(request, 409, 'SETUP_LINK_USED', 'This setup link has already been used.');
    }
    if (message.includes('expired')) {
      return errorResponse(request, 403, 'SETUP_LINK_EXPIRED', 'This setup link has expired.');
    }
    if (message.includes('invalid')) {
      return errorResponse(request, 403, 'INVALID_SETUP_LINK', 'This setup link is invalid.');
    }
    return errorResponse(request, 500, 'BOOTSTRAP_FAILED', 'Could not finalize administrator setup.');
  }

  return json(request, { ok: true, data: { userId, email: OWNER_EMAIL } });
});
