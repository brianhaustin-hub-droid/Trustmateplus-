// Pure payment decision helpers shared by Edge Functions, the frontend and tests.
// This module has no Deno or database imports so it can be unit-tested anywhere.

export const MPESA_APPROVAL_WINDOW_SECONDS = 180;
export const MPESA_CURRENCY = 'KES';

export type GatewayStatusClass = 'success' | 'pending' | 'failed' | 'reversed' | 'unknown';
export type UnlockChannel = 'whatsapp' | 'call' | 'both';

const SUCCESS_STATUSES = new Set(['success', 'successful', 'completed']);
const PENDING_STATUSES = new Set([
  'pending',
  'ongoing',
  'queued',
  'processing',
  'awaiting',
  'pay_offline',
  'pay_pending',
]);
const FAILED_STATUSES = new Set([
  'failed',
  'abandoned',
  'declined',
  'error',
  'cancelled',
  'canceled',
  'pay_failed',
]);
const REVERSED_STATUSES = new Set(['reversed', 'reversal', 'refunded']);

/**
 * Maps Paystack charge / transaction / webhook statuses to one canonical class.
 * `pay_offline` means the STK push was sent and the customer must approve on
 * their phone. It is NEVER classified as success.
 */
export function classifyGatewayStatus(status: unknown): GatewayStatusClass {
  const value = String(status ?? '').trim().toLowerCase();
  if (!value) return 'unknown';
  if (SUCCESS_STATUSES.has(value)) return 'success';
  if (PENDING_STATUSES.has(value)) return 'pending';
  if (FAILED_STATUSES.has(value)) return 'failed';
  if (REVERSED_STATUSES.has(value)) return 'reversed';
  return 'unknown';
}

/** A charge attempt reported as failed by Paystack before STK approval. */
export function isTerminalFailureStatus(status: unknown): boolean {
  const value = String(status ?? '').trim().toLowerCase();
  return FAILED_STATUSES.has(value) || REVERSED_STATUSES.has(value);
}

export function normalizeUnlockChannel(value: unknown): UnlockChannel {
  const v = String(value ?? '').trim().toLowerCase();
  if (v === 'whatsapp' || v === 'call' || v === 'both') return v;
  return 'both';
}

export interface PaymentMatchInput {
  paymentReference: string;
  paymentAmountMinor: number;
  paymentCurrency: string;
  gatewayReference?: string | null;
  gatewayAmountMinor?: number | string | null;
  gatewayCurrency?: string | null;
  requireAmountAndCurrency?: boolean;
}

export interface PaymentMatchResult {
  ok: boolean;
  reason?: 'reference_mismatch' | 'amount_mismatch' | 'currency_mismatch' | 'missing_amount_or_currency';
}

/**
 * Compares the Paystack values against the stored payment row. The client can
 * never influence the stored amount or currency: those come from the database.
 */
export function validatePaymentMatch(input: PaymentMatchInput): PaymentMatchResult {
  const expectedRef = String(input.paymentReference ?? '');
  if (input.gatewayReference != null && String(input.gatewayReference) !== expectedRef) {
    return { ok: false, reason: 'reference_mismatch' };
  }
  const requireBoth = Boolean(input.requireAmountAndCurrency);
  const hasAmount = input.gatewayAmountMinor !== null && input.gatewayAmountMinor !== undefined && String(input.gatewayAmountMinor) !== '';
  const hasCurrency = Boolean(input.gatewayCurrency && String(input.gatewayCurrency).trim());
  if (requireBoth && (!hasAmount || !hasCurrency)) {
    return { ok: false, reason: 'missing_amount_or_currency' };
  }
  if (hasAmount) {
    const amount = Number(input.gatewayAmountMinor);
    if (!Number.isFinite(amount) || amount !== Number(input.paymentAmountMinor)) {
      return { ok: false, reason: 'amount_mismatch' };
    }
  }
  if (hasCurrency) {
    if (String(input.gatewayCurrency).trim().toUpperCase() !== String(input.paymentCurrency).trim().toUpperCase()) {
      return { ok: false, reason: 'currency_mismatch' };
    }
  }
  return { ok: true };
}

export interface PaymentOwnershipRow {
  user_id?: string | null;
  guest_session_id?: string | null;
  claimed_by_user_id?: string | null;
}

/**
 * A payment belongs to a signed-in customer when user_id or claimed_by_user_id
 * matches, and to a guest only when the server-issued guest session row matches.
 */
export function isPaymentAuthorized(
  payment: PaymentOwnershipRow,
  actor: { userId?: string | null; guestSessionId?: string | null }
): boolean {
  if (actor.userId) {
    if (payment.user_id === actor.userId || payment.claimed_by_user_id === actor.userId) return true;
  }
  if (actor.guestSessionId && payment.guest_session_id === actor.guestSessionId) return true;
  return false;
}

/** Clear instruction shown while the M-PESA STK prompt is waiting for approval. */
export function buildMpesaPendingInstruction(amountKes: number, displayText?: string | null): string {
  const providerText = String(displayText ?? '').trim();
  const defaultText = `Check your phone and enter your M-PESA PIN to approve the KES ${amountKes} payment.`;
  const windowText = `The prompt expires in 3 minutes (${MPESA_APPROVAL_WINDOW_SECONDS} seconds). Do not share your PIN.`;
  if (providerText && /expire|minute|second/i.test(providerText)) {
    return `${providerText} ${windowText}`;
  }
  return providerText ? `${providerText} ${windowText}` : `${defaultText} ${windowText}`;
}

export function paymentExpiryIso(fromMs: number = Date.now()): string {
  return new Date(fromMs + MPESA_APPROVAL_WINDOW_SECONDS * 1000).toISOString();
}
