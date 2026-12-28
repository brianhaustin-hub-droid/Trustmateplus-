/**
 * Runtime Configuration & Production Safety Flags
 * -----------------------------------------------------------------------------
 * Controls separation between configured backend services and the current
 * frontend-only stage. No secrets, credentials, or demo account emails live here.
 *
 * Until real authentication, payment webhooks, and server-side storage are
 * connected, auth/payment/booking mutations report an honest unavailable state
 * rather than simulating success.
 */

export const IS_PRODUCTION_BUILD: boolean =
  typeof import.meta !== 'undefined' &&
  Boolean((import.meta as unknown as { env?: { PROD?: boolean } }).env?.PROD);

export const AUTH_CONFIGURED = false;
export const PAYMENT_CONFIGURED = false;
export const BOOKING_BACKEND_CONFIGURED = false;
export const MEDIA_BACKEND_CONFIGURED = false;

export const AUTH_UNAVAILABLE_MESSAGE =
  'Secure account authentication is currently being configured. Please try again later.';

export const PAYMENT_UNAVAILABLE_MESSAGE =
  'Contact payments are temporarily unavailable while secure checkout is being configured.';

export const BOOKING_UNAVAILABLE_MESSAGE =
  'Booking requests are temporarily unavailable while secure scheduling is being configured.';

export const ADMIN_UNAVAILABLE_MESSAGE =
  'Secure administrator authentication is currently being configured. Protected administration tools are disabled until verified server-side sign-in is connected.';

export const MEDIA_UNAVAILABLE_MESSAGE =
  'Remote video and media hosting (FileMoon / Bunny Stream) is currently being configured. Media metadata and local previews are managed without storing video binaries in localStorage.';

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
