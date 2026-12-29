// Shared Supabase clients for Edge Functions.
// The service role key stays on the server and bypasses RLS only after this
// module verifies the caller's identity and role.
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';
import { bearerToken } from './http.ts';

export interface CallerProfile {
  id: string;
  full_name: string;
  display_name: string;
  email: string;
  username: string | null;
  status: string;
  auth_method: string;
  must_change_password: boolean;
  linked_provider_id: string | null;
  deactivation_requested_at: string | null;
}

export interface VerifiedCaller {
  user: User;
  roles: string[];
  profile: CallerProfile;
}

export function adminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) throw new Error('Supabase service role secrets are not configured.');
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function anonClient(): SupabaseClient | null {
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey =
    Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '';
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/**
 * Validates the caller access token against Supabase Auth and loads the
 * server-side profile and roles. Returns null for suspended accounts.
 * By default accounts with must_change_password=true are also rejected.
 */
export async function requireUser(
  request: Request,
  admin: SupabaseClient,
  options: { allowPasswordChangePending?: boolean } = {}
): Promise<VerifiedCaller | null> {
  const token = bearerToken(request);
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;

  const { data: profile } = await admin
    .from('profiles')
    .select(
      'id, full_name, display_name, email, username, status, auth_method, must_change_password, linked_provider_id, deactivation_requested_at'
    )
    .eq('id', data.user.id)
    .maybeSingle();
  if (!profile) return null;
  if (profile.status !== 'active') return null;
  if (profile.must_change_password && !options.allowPasswordChangePending) return null;

  const { data: roleRows } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', data.user.id);

  return {
    user: data.user,
    roles: (roleRows ?? []).map((row) => row.role as string),
    profile: profile as CallerProfile,
  };
}

export async function requireAdmin(
  request: Request,
  admin: SupabaseClient
): Promise<VerifiedCaller | null> {
  const caller = await requireUser(request, admin);
  if (!caller || !caller.roles.includes('admin')) return null;
  return caller;
}

export async function writeAuditLog(
  admin: SupabaseClient,
  entry: {
    actorUserId: string | null;
    actorRole?: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    before?: unknown;
    after?: unknown;
    reason?: string | null;
    ip?: string | null;
    userAgent?: string | null;
  }
): Promise<void> {
  await admin.from('admin_audit_logs').insert({
    actor_user_id: entry.actorUserId,
    actor_role: entry.actorRole ?? 'admin',
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId ?? null,
    before_state: entry.before ?? null,
    after_state: entry.after ?? null,
    reason: entry.reason ?? null,
    ip_address: entry.ip ?? null,
    user_agent: entry.userAgent ?? null,
  });
}
