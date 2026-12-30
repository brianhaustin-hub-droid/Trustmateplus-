/**
 * TrustMatePlus — Payment Service (Paystack Kenyan M-PESA, guest-first)
 * -----------------------------------------------------------------------------
 * Connects the frontend to the existing Supabase Edge Functions:
 *   - guest-session-create           (server-issued random guest session token)
 *   - payments-create-guest-unlock   (server reads KES fee, starts STK Push)
 *   - payments-verify                (server verifies with Paystack + finalizes)
 *   - unlock-provider-contact        (releases private contacts after payment)
 *
 * No secret keys live here. The browser never sends or decides the amount.
 * A browser redirect / URL parameter is never proof of payment.
 */
import { invokeEdgeFunction } from './apiClient';
import { supabase } from './supabase';
import { AUTH_CONFIGURED, PAYMENT_CONFIGURED, PAYMENT_UNAVAILABLE_MESSAGE } from '../config/runtime';
import { normalizeKenyanPhone } from '../utils/phone';

export type PaymentLifecycleStatus = 'pending' | 'successful' | 'failed' | 'expired' | 'reversed';

export interface ContactUnlockCheckoutParams {
  providerId: string;
  guestEmail: string;
  guestPhone: string;
  channel: 'whatsapp' | 'call' | 'both';
}

export interface ContactUnlockCheckoutResult {
  paymentId?: string;
  reference?: string;
  amountMinor: number;
  currency: 'KES';
  status: 'pending' | 'failed';
  paystackStatus?: string;
  awaitingApproval?: boolean;
  instruction?: string;
  expiresAt?: string;
  failureReason?: string;
  alreadyUnlocked?: boolean;
}

export interface VerifyContactUnlockResult {
  paymentId: string;
  reference: string;
  status: PaymentLifecycleStatus | string;
  amountMinor: number;
  currency: string;
  verified: boolean;
  providerId?: string | null;
  channel?: string;
  expiresAt?: string | null;
  failureReason?: string | null;
  paystackStatus?: string | null;
  awaitingApproval?: boolean;
  gatewayUnavailable?: boolean;
  unlockId?: string;
  unlockToken?: string;
}

export interface UnlockContactResult {
  providerId: string;
  displayName: string;
  whatsappNumber?: string;
  phoneNumber?: string;
  channel: 'whatsapp' | 'call' | 'both';
  unlockedAt: string;
  notice?: string;
}

const GUEST_TOKEN_KEY = 'trustmateplus_guest_session_token';
const PENDING_KEY = 'trustmateplus_pending_payments_v1';
const UNLOCK_TOKEN_PREFIX = 'trustmateplus_unlock_token_';

interface PendingPaymentRecord {
  reference: string;
  createdAt: string;
}

function safeLocalGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors.
  }
}

function safeSessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage errors.
  }
}

function safeSessionRemove(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

export function getPaymentServiceStatus(): { configured: boolean; mode: 'backend' } {
  return { configured: PAYMENT_CONFIGURED, mode: 'backend' };
}

export async function isSignedIn(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session?.user);
  } catch {
    return false;
  }
}

export function getStoredGuestSessionToken(): string | null {
  const token = safeLocalGet(GUEST_TOKEN_KEY);
  return token && token.trim() ? token.trim() : null;
}

/**
 * Returns the server-issued guest session token, creating one when missing.
 * The token is random (256-bit) and the database stores only its SHA-256 hash.
 * Never use the predictable localStorage guest ID as payment proof.
 */
export async function ensureGuestSessionToken(forceNew = false): Promise<string | null> {
  if (!AUTH_CONFIGURED) return null;
  if (!forceNew) {
    const existing = getStoredGuestSessionToken();
    if (existing) return existing;
  }
  const res = await invokeEdgeFunction<{ guestSessionToken?: string }>('guest-session-create', {});
  if (!res.ok || !res.data?.guestSessionToken) return null;
  safeLocalSet(GUEST_TOKEN_KEY, res.data.guestSessionToken);
  return res.data.guestSessionToken;
}

async function guestHeaders(): Promise<Record<string, string>> {
  const signedIn = await isSignedIn();
  if (signedIn) return {};
  const token = await ensureGuestSessionToken();
  return token ? { 'x-guest-session': token } : {};
}

export function savePendingPayment(providerId: string, reference: string): void {
  try {
    const raw = safeLocalGet(PENDING_KEY);
    const map: Record<string, PendingPaymentRecord> = raw ? JSON.parse(raw) : {};
    map[providerId] = { reference, createdAt: new Date().toISOString() };
    safeLocalSet(PENDING_KEY, JSON.stringify(map));
  } catch {
    // Ignore malformed storage.
  }
}

export function getPendingPayment(providerId: string): PendingPaymentRecord | null {
  try {
    const raw = safeLocalGet(PENDING_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, PendingPaymentRecord>;
    return map[providerId] ?? null;
  } catch {
    return null;
  }
}

export function clearPendingPayment(providerId: string): void {
  try {
    const raw = safeLocalGet(PENDING_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, PendingPaymentRecord>;
    delete map[providerId];
    safeLocalSet(PENDING_KEY, JSON.stringify(map));
  } catch {
    // Ignore malformed storage.
  }
}

export function saveUnlockToken(reference: string, token: string): void {
  safeSessionSet(`${UNLOCK_TOKEN_PREFIX}${reference}`, token);
}

export function getStoredUnlockToken(reference: string): string | null {
  const token = safeSessionGet(`${UNLOCK_TOKEN_PREFIX}${reference}`);
  return token && token.trim() ? token.trim() : null;
}

export function clearStoredUnlockToken(reference: string): void {
  safeSessionRemove(`${UNLOCK_TOKEN_PREFIX}${reference}`);
}

function mapServiceErrorCode(code: string): string {
  if (code === 'SERVICE_NOT_CONFIGURED') return PAYMENT_UNAVAILABLE_MESSAGE;
  if (code === 'CHECKOUT_DISABLED') {
    return 'M-PESA checkout is temporarily paused. Existing payments can still be verified and unlocked.';
  }
  if (code === 'PAYMENT_CONFIGURATION_INCOMPLETE') {
    return 'M-PESA checkout is not available yet. Secure payment configuration is incomplete.';
  }
  return code;
}

/**
 * Starts a real Kenyan M-PESA STK Push. The server reads the KES fee from
 * platform_settings and never trusts any amount from this request.
 */
export async function createContactUnlockCheckout(
  params: ContactUnlockCheckoutParams
): Promise<{ ok: true; data: ContactUnlockCheckoutResult } | { ok: false; code: string; message: string }> {
  if (!PAYMENT_CONFIGURED) {
    return { ok: false, code: 'PAYMENT_UNAVAILABLE', message: PAYMENT_UNAVAILABLE_MESSAGE };
  }
  const email = params.guestEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, code: 'INVALID_EMAIL', message: 'Enter a valid email address.' };
  }
  const phone = normalizeKenyanPhone(params.guestPhone);
  if (!phone) {
    return {
      ok: false,
      code: 'INVALID_PHONE',
      message: 'Enter a valid Kenyan M-PESA phone number, for example 0712 345 678.',
    };
  }

  const headers = await guestHeaders();
  if (!headers['x-guest-session'] && !(await isSignedIn())) {
    return {
      ok: false,
      code: 'GUEST_SESSION_FAILED',
      message: 'Could not start a secure guest session. Check your connection and try again.',
    };
  }

  const res = await invokeEdgeFunction<ContactUnlockCheckoutResult>(
    'payments-create-guest-unlock',
    {
      providerId: params.providerId,
      guestEmail: email,
      guestPhone: phone,
      channel: params.channel,
    },
    { headers }
  );
  if (!res.ok) {
    return { ok: false, code: mapServiceErrorCode(res.error.code), message: res.error.message };
  }
  const data = res.data;
  if (data.alreadyUnlocked) {
    return { ok: true, data: { ...data, status: 'pending', amountMinor: data.amountMinor ?? 0, currency: 'KES' } };
  }
  if (data.status === 'pending' && data.reference) {
    savePendingPayment(params.providerId, data.reference);
  }
  return { ok: true, data };
}

/**
 * Asks the server to verify the payment with Paystack and finalize it.
 * The server is the only source of truth. When the response includes a
 * one-time guest unlock token it is kept in sessionStorage for contact release.
 */
export async function verifyContactUnlockPayment(
  reference: string,
  options: { reissueUnlockToken?: boolean } = {}
): Promise<{ ok: true; data: VerifyContactUnlockResult } | { ok: false; code: string; message: string }> {
  if (!PAYMENT_CONFIGURED) {
    return { ok: false, code: 'PAYMENT_UNAVAILABLE', message: PAYMENT_UNAVAILABLE_MESSAGE };
  }
  const headers = await guestHeaders();
  if (!headers['x-guest-session'] && !(await isSignedIn())) {
    return {
      ok: false,
      code: 'GUEST_SESSION_FAILED',
      message: 'Your guest session is missing. Reopen the unlock window and try again.',
    };
  }
  const res = await invokeEdgeFunction<VerifyContactUnlockResult>(
    'payments-verify',
    { reference, reissueUnlockToken: options.reissueUnlockToken === true },
    { headers }
  );
  if (!res.ok) {
    return { ok: false, code: mapServiceErrorCode(res.error.code), message: res.error.message };
  }
  if (res.data.unlockToken) {
    saveUnlockToken(reference, res.data.unlockToken);
  }
  return { ok: true, data: res.data };
}

/**
 * Releases private provider contacts. Requires a verified successful payment
 * plus either an owner user session or the guest session + paid unlock token.
 * If the in-memory/session token was lost, it is recovered once through
 * payments-verify (reissue) for the same authorized guest session.
 */
export async function unlockProviderContact(params: {
  providerId: string;
  reference?: string;
  reissueUnlockToken?: boolean;
}): Promise<{ ok: true; data: UnlockContactResult } | { ok: false; code: string; message: string }> {
  if (!PAYMENT_CONFIGURED) {
    return { ok: false, code: 'PAYMENT_UNAVAILABLE', message: PAYMENT_UNAVAILABLE_MESSAGE };
  }
  const signedIn = await isSignedIn();
  const callUnlock = async (): Promise<{ ok: true; data: UnlockContactResult } | { ok: false; code: string; message: string }> => {
    const headers = await guestHeaders();
    const reference = params.reference ?? (params.providerId ? getPendingPayment(params.providerId)?.reference : undefined);
    if (!signedIn && reference) {
      const token = getStoredUnlockToken(reference);
      if (token) headers['x-unlock-token'] = token;
    }
    const res = await invokeEdgeFunction<UnlockContactResult>(
      'unlock-provider-contact',
      { providerId: params.providerId },
      { headers }
    );
    if (!res.ok) return { ok: false, code: mapServiceErrorCode(res.error.code), message: res.error.message };
    return { ok: true, data: res.data };
  };

  const first = await callUnlock();
  if (first.ok || signedIn) return first;

  // Recovery path for a guest whose browser lost the token response.
  const reference = params.reference ?? getPendingPayment(params.providerId)?.reference;
  if (!reference) return first;
  const verify = await verifyContactUnlockPayment(reference, {
    reissueUnlockToken: params.reissueUnlockToken !== false,
  });
  if (!verify.ok || !verify.data.verified || !verify.data.unlockToken) return first;
  return callUnlock();
}
