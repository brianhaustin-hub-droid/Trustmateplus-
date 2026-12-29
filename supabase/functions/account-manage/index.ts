// POST /functions/v1/account-manage   (authenticated user: own account only)
// Actions: change_password | finish_password_reset | request_deactivation
//
// Passwords are validated and changed through Supabase Auth admin API and are
// never logged or stored in application tables. must_change_password is
// cleared only after Supabase confirms the password update.
import { preflight } from '../_shared/cors.ts';
import { clientIp, errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { anonClient, adminClient, requireUser, writeAuditLog } from '../_shared/supabase.ts';
import { passwordPolicyError } from '../_shared/auth.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const admin = adminClient();
  // Allow callers with must_change_password=true to change their own password.
  const caller = await requireUser(request, admin, { allowPasswordChangePending: true });
  if (!caller) return errorResponse(request, 401, 'UNAUTHENTICATED', 'Sign in required.');

  const body = await request.json().catch(() => null) as {
    action?: string;
    payload?: Record<string, unknown>;
  } | null;
  if (!body?.action) return errorResponse(request, 400, 'INVALID_BODY', 'action is required.');
  const payload = body.payload ?? {};
  const ip = clientIp(request);
  const userAgent = request.headers.get('user-agent');

  switch (body.action) {
    case 'change_password': {
      const currentPassword = typeof payload.currentPassword === 'string' ? payload.currentPassword : '';
      const newPassword = typeof payload.newPassword === 'string' ? payload.newPassword : '';
      if (!currentPassword) {
        return errorResponse(request, 400, 'CURRENT_PASSWORD_REQUIRED', 'Enter your current password.');
      }
      const policyError = passwordPolicyError(newPassword);
      if (policyError) return errorResponse(request, 400, 'WEAK_PASSWORD', policyError);

      // Verify the current password with Supabase Auth (no password stored).
      const anon = anonClient();
      if (!anon) return notConfigured(request, 'Supabase publishable key');
      let identifier: { email: string } | { phone: string } | null = null;
      if (caller.profile.auth_method === 'username_phone') {
        const { data: identity } = await admin
          .from('provider_login_identities')
          .select('phone_e164')
          .eq('user_id', caller.user.id)
          .maybeSingle();
        if (identity?.phone_e164) identifier = { phone: identity.phone_e164 };
      } else if (caller.user.email) {
        identifier = { email: caller.user.email };
      }
      if (!identifier) {
        return errorResponse(
          request,
          400,
          'PASSWORD_NOT_SET',
          'This account has no password sign-in method. Use password recovery instead.'
        );
      }

      const verify = await anon.auth.signInWithPassword({ ...identifier, password: currentPassword });
      if (verify.error || !verify.data.session) {
        return errorResponse(request, 400, 'CURRENT_PASSWORD_INCORRECT', 'Current password is incorrect.');
      }
      // Revoke the short verification session created above.
      await anon.auth.signOut({ scope: 'local' }).catch(() => undefined);

      const { error: updateError } = await admin.auth.admin.updateUserById(caller.user.id, {
        password: newPassword,
      });
      if (updateError) {
        return errorResponse(request, 500, 'PASSWORD_UPDATE_FAILED', 'Could not update the password. Please try again.');
      }

      const { error: profileError } = await admin
        .from('profiles')
        .update({ must_change_password: false })
        .eq('id', caller.user.id);
      if (profileError) {
        return errorResponse(request, 500, 'DB_ERROR', 'Password changed but account state could not be saved.');
      }

      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        actorRole: 'user',
        action: 'account.password_change',
        entityType: 'profile',
        entityId: caller.user.id,
        after: { must_change_password: false },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: { updated: true, mustChangePassword: false } });
    }

    case 'finish_password_reset': {
      // Used after a Supabase recovery link has established an authenticated
      // session. Sets the new password and clears any forced-change flag.
      const newPassword = typeof payload.newPassword === 'string' ? payload.newPassword : '';
      const policyError = passwordPolicyError(newPassword);
      if (policyError) return errorResponse(request, 400, 'WEAK_PASSWORD', policyError);

      const { error: updateError } = await admin.auth.admin.updateUserById(caller.user.id, {
        password: newPassword,
      });
      if (updateError) {
        return errorResponse(request, 500, 'PASSWORD_UPDATE_FAILED', 'Could not update the password. Please try again.');
      }
      const { error: profileError } = await admin
        .from('profiles')
        .update({ must_change_password: false })
        .eq('id', caller.user.id);
      if (profileError) {
        return errorResponse(request, 500, 'DB_ERROR', 'Password reset but account state could not be saved.');
      }
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        actorRole: 'user',
        action: 'account.password_reset',
        entityType: 'profile',
        entityId: caller.user.id,
        after: { must_change_password: false, via: 'recovery_session' },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: { updated: true, mustChangePassword: false } });
    }

    case 'request_deactivation': {
      if (caller.profile.deactivation_requested_at) {
        return json(request, { ok: true, data: { requested: true, alreadyRequested: true } });
      }
      const { error } = await admin
        .from('profiles')
        .update({ deactivation_requested_at: new Date().toISOString() })
        .eq('id', caller.user.id);
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not record the deactivation request.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        actorRole: 'user',
        action: 'account.deactivation_requested',
        entityType: 'profile',
        entityId: caller.user.id,
        after: { deactivation_requested: true },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: { requested: true } });
    }

    default:
      return errorResponse(request, 400, 'UNKNOWN_ACTION', `Unsupported account action: ${body.action}`);
  }
});
