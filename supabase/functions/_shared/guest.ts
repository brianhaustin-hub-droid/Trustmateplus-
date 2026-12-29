// Server-issued guest session and unlock credentials.
// The browser holds random 256-bit tokens. The database stores only SHA-256
// hashes. A predictable localStorage guest ID is never accepted as proof.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { sha256Hex } from './paystack.ts';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;

export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  let binary = '';
  for (const byte of buf) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashToken(token: string): Promise<string> {
  return sha256Hex(token);
}

/** Reads a guest session token from the x-guest-session header. */
export function guestSessionToken(request: Request): string | null {
  const value = request.headers.get('x-guest-session')?.trim() ?? '';
  return TOKEN_PATTERN.test(value) ? value : null;
}

/** Reads a paid unlock token from the x-unlock-token header. */
export function unlockToken(request: Request): string | null {
  const value = request.headers.get('x-unlock-token')?.trim() ?? '';
  return TOKEN_PATTERN.test(value) ? value : null;
}

/**
 * Resolves the guest session from the presented token. Returns null for
 * missing, malformed, expired, revoked or unknown tokens.
 */
export async function requireGuestSession(
  request: Request,
  admin: SupabaseClient
): Promise<{ id: string } | null> {
  const token = guestSessionToken(request);
  if (!token) return null;
  const tokenHash = await hashToken(token);
  const { data, error } = await admin
    .from('guest_sessions')
    .select('id, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();
  if (error || !data || data.revoked_at) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) return null;
  await admin
    .from('guest_sessions')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', data.id);
  return { id: data.id as string };
}
