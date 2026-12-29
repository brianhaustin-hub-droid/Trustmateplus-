// Shared authentication validation helpers for TrustMatePlus Edge Functions.
// Never import this file from browser code. Never log submitted passwords.

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeUsername(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value);
}

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && EMAIL_PATTERN.test(value);
}

/**
 * Validates password strength for new / temporary passwords. Existing passwords
 * are never stored or inspected by TrustMatePlus; Supabase Auth checks them.
 */
export function passwordPolicyError(password: unknown): string | null {
  const value = String(password ?? '');
  if (value.length < 10) return 'Password must be at least 10 characters.';
  if (value.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

/** Normalizes Kenyan phone numbers to E.164. Returns null when invalid. */
export function normalizePhoneE164(value: unknown): string | null {
  let raw = String(value ?? '').trim().replace(/[\s()-]/g, '');
  if (!raw) return null;
  if (raw.startsWith('00')) raw = `+${raw.slice(2)}`;
  if (raw.startsWith('0') && raw.length === 10) raw = `+254${raw.slice(1)}`;
  else if (raw.startsWith('254') && raw.length === 12) raw = `+${raw}`;
  else if (raw.startsWith('7') && raw.length === 9) raw = `+254${raw}`;
  else if (raw.startsWith('1') && raw.length === 9) raw = `+254${raw}`;
  if (!/^\+[1-9][0-9]{7,14}$/.test(raw)) return null;
  return raw;
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function firstDisplayName(fullName: string, fallback = 'Member'): string {
  const first = fullName.trim().split(/\s+/)[0] ?? '';
  return first || fallback;
}

export function isUuid(value: unknown): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value ?? '')
  );
}
