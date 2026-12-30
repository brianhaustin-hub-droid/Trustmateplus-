/**
 * Runtime Configuration & Production Safety Flags
 * -----------------------------------------------------------------------------
 * Controls separation between configured backend services and the current
 * frontend-only stage. No secrets, credentials, or demo account emails live here.
 *
 * Only public Supabase values (project URL + publishable/anon key) are read.
 * Secret / service-role keys stay in server-side environment variables.
 */

// Vite replaces these exact member expressions at build time. vite.config.ts
// fills them only from public Supabase values (never from the secret key).
const PUBLIC_SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL ?? '');
const PUBLIC_SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '');

export const IS_PRODUCTION_BUILD: boolean =
  typeof import.meta !== 'undefined' &&
  Boolean((import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD);

export interface SupabasePublicConfig {
  url: string | null;
  anonKey: string | null;
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  const url = PUBLIC_SUPABASE_URL.trim();
  const key = PUBLIC_SUPABASE_ANON_KEY.trim();
  // Refuse to use a secret key in the browser even if it was misconfigured.
  const looksSecret = key.startsWith('sb_secret_') || key.includes('service_role');
  return {
    url: /^https?:\/\/.+/i.test(url) ? url.replace(/\/+$/, '') : null,
    anonKey: key && !looksSecret ? key : null,
  };
}

export const AUTH_CONFIGURED = Boolean(
  getSupabasePublicConfig().url && getSupabasePublicConfig().anonKey
);
// Payments run through the deployed Supabase Edge Functions + Paystack.
// The server is authoritative: if Paystack secrets are missing, the Edge
// Functions return SERVICE_NOT_CONFIGURED and the UI shows an unavailable state.
export const PAYMENT_CONFIGURED = AUTH_CONFIGURED;
export const BOOKING_BACKEND_CONFIGURED = true;
export const MEDIA_BACKEND_CONFIGURED = false;

// Google OAuth credentials are not configured yet. Keep false until the
// Supabase Dashboard Google provider is enabled with real credentials.
// The redirect/callback structure is already prepared (see authService.ts).
export const GOOGLE_AUTH_ENABLED = false;
export const GOOGLE_AUTH_SOON_MESSAGE = 'Google sign-in will be available soon.';

export const AUTH_UNAVAILABLE_MESSAGE = AUTH_CONFIGURED
  ? 'Sign-in is temporarily unavailable. Please try again.'
  : 'Secure account authentication is not configured yet. Add the Supabase project URL and publishable key, then try again.';

export const PAYMENT_UNAVAILABLE_MESSAGE =
  'M-PESA checkout is not configured yet. Contact details stay locked until secure payments are enabled.';

export const BOOKING_UNAVAILABLE_MESSAGE =
  'Booking requests are temporarily unavailable while secure scheduling is being configured.';

export const ADMIN_UNAVAILABLE_MESSAGE =
  'Administrator sign-in is required. Sign in with an administrator account to open the protected administration tools.';

export const MEDIA_UNAVAILABLE_MESSAGE =
  'Cloudflare R2 media storage is not connected yet. Metadata and temporary local previews are managed without storing media binaries in localStorage.';

/**
 * Legacy fixture IDs from earlier prototype seeds.
 * Used solely during localStorage migration to strip fictional seed entries
 * without touching administrator-created records, user data, or Kenyan locations.
 */
export const LEGACY_SEED_USER_IDS = new Set<string>([
  'user-admin-1',
  'user-cust-1',
  'user-prov-1',
  'user-cust-2',
  'user-cust-3',
]);

export const LEGACY_SEED_PROVIDER_IDS = new Set<string>([
  'prov-amara',
  'prov-david',
  'prov-zawadi',
  'prov-brian',
  'prov-imani',
  'prov-nina',
]);

export const LEGACY_SEED_APPLICATION_IDS = new Set<string>(['app-101', 'app-102']);
export const LEGACY_SEED_BOOKING_IDS = new Set<string>(['bk-2001', 'bk-2002', 'bk-2003']);
export const LEGACY_SEED_UNLOCK_IDS = new Set<string>(['unl-301']);
export const LEGACY_SEED_TRANSACTION_IDS = new Set<string>(['txn-501', 'txn-502', 'txn-503']);
export const LEGACY_SEED_NOTIFICATION_IDS = new Set<string>(['notif-1', 'notif-2', 'notif-3']);
export const LEGACY_SEED_IMAGE_PREFIX = 'img-seed-';
export const LEGACY_DEMO_PAYMENT_REF_PREFIX = 'TMP-DEMO-';
export const LEGACY_DEMO_BOOKING_REF_PREFIX = 'TMP-BKG-';
