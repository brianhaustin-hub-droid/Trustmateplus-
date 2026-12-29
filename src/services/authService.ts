/**
 * Real Supabase authentication service for TrustMatePlus.
 * -----------------------------------------------------------------------------
 * - Email/password sign-up, sign-in, email verification and password recovery
 *   use Supabase Auth directly.
 * - Administrator-created provider accounts use username + password. The
 *   server-side `auth-username-login` Edge Function resolves username -> phone
 *   identity privately and validates the password with Supabase Auth.
 * - Roles come only from the database `user_roles` table (never user_metadata
 *   or localStorage).
 * - No passwords are ever stored or logged by this module.
 */
import type { ApiResult } from './contracts';
import type { AuthMethod, User, UserRole } from '../types';
import {
  AUTH_CONFIGURED,
  AUTH_UNAVAILABLE_MESSAGE,
  GOOGLE_AUTH_ENABLED,
  GOOGLE_AUTH_SOON_MESSAGE,
  getSupabasePublicConfig,
} from '../config/runtime';
import { setRememberSession, supabase } from './supabase';
import { invokeEdgeFunction } from './apiClient';

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthServiceStatus {
  configured: boolean;
  message: string;
}

export function getAuthServiceStatus(): AuthServiceStatus {
  return { configured: AUTH_CONFIGURED, message: AUTH_UNAVAILABLE_MESSAGE };
}

function browserOrigin(): string {
  return typeof window !== 'undefined' ? window.location.origin : '';
}

/** Redirect target for email confirmation, password recovery and OAuth. */
export function getAuthCallbackUrl(): string {
  return `${browserOrigin()}/?auth_callback=1`;
}

export function passwordPolicyError(password: string): string | null {
  if (password.length < 10) return 'Password must be at least 10 characters.';
  if (password.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

interface ProfileRow {
  id: string;
  full_name: string;
  display_name: string;
  email: string;
  username: string | null;
  status: 'active' | 'suspended';
  city: string | null;
  phone_private: string | null;
  linked_provider_id: string | null;
  auth_provider: string;
  auth_method: AuthMethod;
  must_change_password: boolean;
  deactivation_requested_at: string | null;
  created_at: string;
}

function emptyError(code: string, message: string): ApiResult<never> {
  return { ok: false, error: { code, message } };
}

function authErrorResult(error: { message?: string; code?: string | number; status?: number } | null): ApiResult<never> {
  if (!AUTH_CONFIGURED) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const message = error?.message ?? '';
  const lower = message.toLowerCase();
  if (lower.includes('email not confirmed') || lower.includes('email_not_confirmed')) {
    return emptyError('EMAIL_NOT_VERIFIED', 'Please verify your email address before signing in.');
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
    return emptyError('INVALID_CREDENTIALS', 'Incorrect email or password.');
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return emptyError('EMAIL_IN_USE', 'If this email can be used, check your inbox for a verification link.');
  }
  if (lower.includes('rate limit') || error?.status === 429) {
    return emptyError('RATE_LIMITED', 'Too many attempts. Please wait a few minutes and try again.');
  }
  if (lower.includes('password')) {
    return emptyError('WEAK_PASSWORD', 'That password was not accepted. Use at least 10 characters with a letter and a number.');
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return emptyError('NETWORK_ERROR', 'Could not reach the authentication service. Check your connection and try again.');
  }
  return emptyError('AUTH_ERROR', 'Sign-in could not be completed. Please try again.');
}

function mapProfileToUser(profile: ProfileRow, roles: string[]): User {
  const validRoles = roles.filter((r): r is UserRole => r === 'customer' || r === 'provider' || r === 'admin');
  const role: UserRole = validRoles.includes('admin')
    ? 'admin'
    : validRoles.includes('provider')
    ? 'provider'
    : 'customer';
  const authMethod: AuthMethod =
    profile.auth_method === 'username_phone'
      ? 'username_phone'
      : profile.auth_method === 'google'
      ? 'google'
      : 'email';
  return {
    id: profile.id,
    fullName: profile.full_name || profile.display_name || profile.username || 'Member',
    displayName: profile.display_name || profile.full_name || profile.username || 'Member',
    email: profile.email || '',
    role,
    roles: validRoles.length ? validRoles : [role],
    status: profile.status,
    city: profile.city ?? undefined,
    phonePrivate: profile.phone_private ?? undefined,
    username: profile.username,
    authProvider:
      authMethod === 'username_phone' ? 'username_phone' : authMethod === 'google' ? 'google' : 'email',
    authMethod,
    mustChangePassword: Boolean(profile.must_change_password),
    linkedProviderId: profile.linked_provider_id ?? undefined,
    deactivationRequestedAt: profile.deactivation_requested_at,
    createdAt: profile.created_at,
    isDemo: false,
  };
}

async function loadUserProfile(userId: string): Promise<ApiResult<User | null>> {
  if (!supabase) return { ok: true, data: null };
  const { data: profile, error } = await supabase
    .from('profiles')
    .select(
      'id, full_name, display_name, email, username, status, city, phone_private, linked_provider_id, auth_provider, auth_method, must_change_password, deactivation_requested_at, created_at'
    )
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    return emptyError(
      'PROFILE_UNAVAILABLE',
      'Your account profile could not be loaded. The TrustMatePlus database may not be configured yet.'
    );
  }
  if (!profile) {
    return emptyError('PROFILE_MISSING', 'Your account profile was not found. Contact an administrator.');
  }
  const row = profile as unknown as ProfileRow;
  if (row.status !== 'active') {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return emptyError('ACCOUNT_SUSPENDED', 'This account is disabled. Contact an administrator.');
  }

  const { data: roleRows, error: rolesError } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId);
  if (rolesError) {
    return emptyError('ROLES_UNAVAILABLE', 'Your account roles could not be loaded.');
  }
  const roles = (roleRows ?? []).map((r) => String((r as { role: string }).role));
  return { ok: true, data: mapProfileToUser(row, roles) };
}

/** Reads the current Supabase session (if any) and its server-side profile. */
export async function fetchCurrentUser(): Promise<ApiResult<User | null>> {
  if (!supabase) return { ok: true, data: null };
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) return { ok: true, data: null };
  const session = sessionData.session;
  if (!session?.user) return { ok: true, data: null };
  // Validate the session server-side; this also catches revoked / banned users.
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return { ok: true, data: null };
  }
  return loadUserProfile(userData.user.id);
}

export interface SignUpParams {
  fullName: string;
  email: string;
  password: string;
  city: string;
  accountType: 'customer' | 'provider_applicant';
}

export async function signUpWithEmail(
  params: SignUpParams
): Promise<ApiResult<{ needsEmailVerification: boolean }>> {
  if (!supabase) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const fullName = params.fullName.trim();
  const email = params.email.trim().toLowerCase();
  if (fullName.length < 2 || fullName.length > 120) {
    return emptyError('INVALID_NAME', 'Enter your full name.');
  }
  if (!EMAIL_PATTERN.test(email)) {
    return emptyError('INVALID_EMAIL', 'Enter a valid email address.');
  }
  const policyError = passwordPolicyError(params.password);
  if (policyError) return emptyError('WEAK_PASSWORD', policyError);

  const displayName = fullName.split(/\s+/)[0] || 'Member';
  const { data, error } = await supabase.auth.signUp({
    email,
    password: params.password,
    options: {
      emailRedirectTo: getAuthCallbackUrl(),
      data: {
        full_name: fullName,
        display_name: displayName,
        city: params.city,
        // Informational only. The database trigger always grants customer role.
        account_type: params.accountType,
      },
    },
  });
  if (error) return authErrorResult(error);

  // If email confirmation is enabled, Supabase returns a user without a session.
  const needsEmailVerification = !data.session;
  return { ok: true, data: { needsEmailVerification } };
}

export async function resendVerificationEmail(email: string): Promise<ApiResult<{ sent: boolean }>> {
  if (!supabase) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const clean = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(clean)) {
    return emptyError('INVALID_EMAIL', 'Enter a valid email address.');
  }
  await supabase.auth.resend({
    type: 'signup',
    email: clean,
    options: { emailRedirectTo: getAuthCallbackUrl() },
  });
  // Always a generic response so account existence is not disclosed.
  return { ok: true, data: { sent: true } };
}

export async function signInWithEmail(
  email: string,
  password: string,
  remember = true
): Promise<ApiResult<User>> {
  if (!supabase) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const clean = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(clean) || !password) {
    return emptyError('INVALID_CREDENTIALS', 'Enter your email and password.');
  }
  setRememberSession(remember);
  const { data, error } = await supabase.auth.signInWithPassword({ email: clean, password });
  if (error || !data.session) {
    if (error) return authErrorResult(error);
    return emptyError('INVALID_CREDENTIALS', 'Incorrect email or password.');
  }
  const profile = await loadUserProfile(data.session.user.id);
  if (!profile.ok) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return profile;
  }
  if (!profile.data) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return emptyError('PROFILE_MISSING', 'Your account profile was not found. Contact an administrator.');
  }
  return { ok: true, data: profile.data };
}

export async function signInWithUsername(
  usernameInput: string,
  password: string,
  remember = true
): Promise<ApiResult<User>> {
  if (!supabase) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const username = normalizeUsername(usernameInput);
  if (!USERNAME_PATTERN.test(username) || !password) {
    return emptyError('INVALID_CREDENTIALS', 'Incorrect username or password.');
  }
  setRememberSession(remember);
  const result = await invokeEdgeFunction<{
    session: { access_token: string; refresh_token: string };
  }>('auth-username-login', { username, password });

  if (!result.ok) {
    // The server returns a uniform message for unknown username, wrong
    // password, unverified phone or disabled account.
    return result;
  }
  const { error } = await supabase.auth.setSession({
    access_token: result.data.session.access_token,
    refresh_token: result.data.session.refresh_token,
  });
  if (error) {
    return emptyError('SESSION_FAILED', 'Sign-in could not be completed. Please try again.');
  }
  const profile = await loadUserProfile((await supabase.auth.getUser()).data.user?.id ?? '');
  if (!profile.ok) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return profile;
  }
  if (!profile.data) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return emptyError('PROFILE_MISSING', 'Your account profile was not found. Contact an administrator.');
  }
  return { ok: true, data: profile.data };
}

export async function signOut(scope: 'global' | 'local' = 'global'): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut({ scope }).catch(() => undefined);
}

/** Requests a Supabase password recovery email. Always generic. */
export async function requestPasswordReset(email: string): Promise<ApiResult<{ sent: boolean }>> {
  if (!supabase) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const clean = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(clean)) {
    return emptyError('INVALID_EMAIL', 'Enter a valid email address.');
  }
  await supabase.auth
    .resetPasswordForEmail(clean, { redirectTo: getAuthCallbackUrl() })
    .catch(() => undefined);
  return { ok: true, data: { sent: true } };
}

export async function verifyEmailCode(
  email: string,
  token: string
): Promise<ApiResult<User | null>> {
  if (!supabase) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: token.trim(),
    type: 'signup',
  });
  if (error || !data.session) return authErrorResult(error);
  return loadUserProfile(data.session.user.id);
}

export interface AuthCallbackResult {
  recovery: boolean;
  user: User | null;
}

/**
 * Completes a Supabase email-confirmation, recovery, or future Google OAuth
 * callback. The callback URL is `/?auth_callback=1`; Supabase appends `code`.
 */
export async function handleAuthCallbackFromUrl(): Promise<ApiResult<AuthCallbackResult | null>> {
  if (typeof window === 'undefined') return { ok: true, data: null };
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const type = params.get('type');
  const errorDescription = params.get('error_description') || params.get('error');
  const hasCallbackFlag = params.get('auth_callback') === '1' || Boolean(code) || Boolean(errorDescription);
  if (!hasCallbackFlag) return { ok: true, data: null };

  const cleanUrl = () => {
    const url = new URL(window.location.href);
    for (const key of ['code', 'type', 'auth_callback', 'error', 'error_description', 'error_code', 'flow_id']) {
      url.searchParams.delete(key);
    }
    window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
  };

  if (errorDescription) {
    cleanUrl();
    return emptyError('AUTH_CALLBACK_ERROR', 'This sign-in link is invalid or has expired. Request a new link and try again.');
  }
  if (!code) {
    cleanUrl();
    return emptyError('AUTH_CALLBACK_ERROR', 'This sign-in link is incomplete. Request a new link and try again.');
  }
  if (!supabase) {
    cleanUrl();
    return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  cleanUrl();
  if (error || !data.session) {
    return emptyError('AUTH_CALLBACK_ERROR', 'This sign-in link is invalid or has expired. Request a new link and try again.');
  }

  const redirectType = (data as { redirectType?: string | null }).redirectType;
  if (type === 'recovery' || redirectType === 'recovery') {
    return { ok: true, data: { recovery: true, user: null } };
  }

  const profile = await loadUserProfile(data.session.user.id);
  if (!profile.ok) return profile;
  return { ok: true, data: { recovery: false, user: profile.data } };
}

/** Changes the password with current-password verification on the server. */
export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<ApiResult<{ updated: boolean; user: User | null }>> {
  const policyError = passwordPolicyError(newPassword);
  if (policyError) return emptyError('WEAK_PASSWORD', policyError);
  if (!currentPassword) return emptyError('CURRENT_PASSWORD_REQUIRED', 'Enter your current password.');
  const res = await invokeEdgeFunction<{ updated: boolean }>('account-manage', {
    action: 'change_password',
    payload: { currentPassword, newPassword },
  });
  if (!res.ok) return res;
  const profile = await fetchCurrentUser();
  return { ok: true, data: { updated: true, user: profile.ok ? profile.data : null } };
}

/** Sets a new password after a recovery link has created a session. */
export async function finishPasswordReset(
  newPassword: string
): Promise<ApiResult<{ updated: boolean; user: User | null }>> {
  const policyError = passwordPolicyError(newPassword);
  if (policyError) return emptyError('WEAK_PASSWORD', policyError);
  const res = await invokeEdgeFunction<{ updated: boolean }>('account-manage', {
    action: 'finish_password_reset',
    payload: { newPassword },
  });
  if (!res.ok) return res;
  const profile = await fetchCurrentUser();
  return { ok: true, data: { updated: true, user: profile.ok ? profile.data : null } };
}

export async function updateOwnProfile(updates: {
  fullName?: string;
  displayName?: string;
  city?: string;
  phonePrivate?: string;
}): Promise<ApiResult<{ user: User | null }>> {
  if (!supabase) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return emptyError('UNAUTHENTICATED', 'Sign in required.');
  const patch: Record<string, string | null> = {};
  if (updates.fullName !== undefined) patch.full_name = updates.fullName.trim().slice(0, 120);
  if (updates.displayName !== undefined) patch.display_name = updates.displayName.trim().slice(0, 60);
  if (updates.city !== undefined) patch.city = updates.city.trim().slice(0, 80) || null;
  if (updates.phonePrivate !== undefined) patch.phone_private = updates.phonePrivate.trim().slice(0, 40) || null;
  if (Object.keys(patch).length === 0) {
    return emptyError('NO_CHANGES', 'No profile changes to save.');
  }
  const { error } = await supabase.from('profiles').update(patch).eq('id', userData.user.id);
  if (error) {
    return emptyError('PROFILE_UPDATE_FAILED', 'Could not update your profile. Please try again.');
  }
  const profile = await fetchCurrentUser();
  return { ok: true, data: { user: profile.ok ? profile.data : null } };
}

export async function requestAccountDeactivation(): Promise<ApiResult<{ requested: boolean }>> {
  return invokeEdgeFunction<{ requested: boolean }>('account-manage', {
    action: 'request_deactivation',
    payload: {},
  });
}

/**
 * Google OAuth is prepared but not activated. When Google credentials are
 * added in Supabase Auth settings later, set GOOGLE_AUTH_ENABLED = true; this
 * function uses the same PKCE callback (`/?auth_callback=1`) already handled
 * by handleAuthCallbackFromUrl().
 */
export async function startGoogleOAuth(): Promise<ApiResult<{ authorizationUrl: string }>> {
  if (!GOOGLE_AUTH_ENABLED) {
    return emptyError('GOOGLE_NOT_ENABLED', GOOGLE_AUTH_SOON_MESSAGE);
  }
  if (!supabase) return emptyError('AUTH_NOT_CONFIGURED', AUTH_UNAVAILABLE_MESSAGE);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: getAuthCallbackUrl(),
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error || !data?.url) {
    return emptyError('GOOGLE_START_FAILED', 'Google sign-in could not be started. Please try again.');
  }
  return { ok: true, data: { authorizationUrl: data.url } };
}

export function getConfiguredSupabaseUrl(): string | null {
  return getSupabasePublicConfig().url;
}

export const authService = {
  getStatus: getAuthServiceStatus,
  signUpWithEmail,
  resendVerificationEmail,
  verifyEmailCode,
  signInWithEmail,
  signInWithUsername,
  signOut,
  requestPasswordReset,
  handleAuthCallbackFromUrl,
  changePassword,
  finishPasswordReset,
  updateOwnProfile,
  requestAccountDeactivation,
  startGoogleOAuth,
  fetchCurrentUser,
};
