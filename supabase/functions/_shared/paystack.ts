// Paystack helpers for TrustMatePlus (Kenyan M-PESA STK Push + verification).
// Docs:
//   https://paystack.com/docs/v2/ke/payments/channels/mpesa
//   https://paystack.com/docs/payments/verify-payments/
//   https://paystack.com/docs/payments/webhooks/
// Amounts are in the smallest currency unit: KES 100 => 10000.
// Secrets are read only from Edge Function server environment variables.

export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;

export interface PaystackChargeResponse {
  status: boolean;
  message: string;
  data?: {
    reference?: string;
    status?: string;
    display_text?: string;
    message?: string;
    amount?: number | string;
    currency?: string;
    gateway_response?: string | null;
    id?: number;
    paid_at?: string | null;
  };
}

export interface PaystackVerifyResponse {
  status: boolean;
  message: string;
  data?: {
    id: number;
    status: 'success' | 'failed' | 'abandoned' | 'ongoing' | 'pending' | 'reversed' | string;
    reference: string;
    amount: number;
    currency: string;
    channel: string;
    paid_at: string | null;
    gateway_response: string | null;
    metadata?: Record<string, unknown>;
  };
}

function envGet(name: string): string | undefined {
  const scope = globalThis as unknown as {
    Deno?: { env?: { get?: (key: string) => string | undefined } };
  };
  return scope.Deno?.env?.get?.(name);
}

function paystackBaseUrl(): string {
  return (envGet('PAYSTACK_BASE_URL') ?? 'https://api.paystack.co').replace(/\/+$/, '');
}

function paystackSecret(): string {
  const key = envGet('PAYSTACK_SECRET_KEY');
  if (!key) throw new Error('Paystack secret key is not configured.');
  return key;
}

/**
 * Timestamp tolerance for `Paystack-Signature`. Documented default is 300
 * seconds. The environment override is clamped so a bad value can never widen
 * the window beyond the documented 300 seconds.
 */
export function webhookToleranceSeconds(): number {
  const raw = Number(envGet('PAYSTACK_WEBHOOK_TOLERANCE_SECONDS') ?? DEFAULT_WEBHOOK_TOLERANCE_SECONDS);
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_WEBHOOK_TOLERANCE_SECONDS;
  return Math.min(Math.floor(raw), DEFAULT_WEBHOOK_TOLERANCE_SECONDS);
}

/**
 * Starts a Kenyan M-PESA STK Push using the Paystack Charge API:
 *   POST https://api.paystack.co/charge
 * with the documented `mobile_money` object and `provider: "mpesa"`.
 * A `pay_offline` response means the prompt is waiting for the customer; it is
 * never a successful payment.
 */
export async function chargeMpesa(input: {
  email: string;
  phone: string;
  amountMinor: number;
  reference: string;
  metadata: Record<string, unknown>;
  currency?: 'KES';
}): Promise<PaystackChargeResponse> {
  const res = await fetch(`${paystackBaseUrl()}/charge`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${paystackSecret()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: input.email,
      amount: input.amountMinor,
      currency: input.currency ?? 'KES',
      reference: input.reference,
      mobile_money: {
        phone: input.phone,
        provider: 'mpesa',
      },
      metadata: input.metadata,
    }),
  });
  const text = await res.text();
  try {
    const parsed = JSON.parse(text) as PaystackChargeResponse;
    if (!res.ok && parsed?.status !== false) {
      return { status: false, message: `Paystack returned HTTP ${res.status}.` };
    }
    return parsed;
  } catch {
    return { status: false, message: `Paystack returned an unreadable response (HTTP ${res.status}).` };
  }
}

export async function verifyPaystackTransaction(reference: string): Promise<PaystackVerifyResponse> {
  const res = await fetch(
    `${paystackBaseUrl()}/transaction/verify/${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${paystackSecret()}` } }
  );
  const text = await res.text();
  try {
    const parsed = JSON.parse(text) as PaystackVerifyResponse;
    if (!res.ok && parsed?.status !== false) {
      return { status: false, message: `Paystack verify returned HTTP ${res.status}.` };
    }
    return parsed;
  } catch {
    return { status: false, message: `Paystack verify returned an unreadable response (HTTP ${res.status}).` };
  }
}

const textEncoder = new TextEncoder();

/** HMAC-SHA512 hex over the exact message bytes (string is UTF-8 encoded). */
export async function hmacSha512Hex(secret: string, message: string | Uint8Array): Promise<string> {
  const messageBytes = typeof message === 'string' ? textEncoder.encode(message) : message;
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  // Copy into a plain ArrayBuffer view for strict DOM/Deno BufferSource types.
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, messageBytes as unknown as BufferSource));
  return Array.from(mac)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? textEncoder.encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Constant-time string comparison for same-length secrets/signatures. */
export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const HEX_64 = /^[0-9a-f]{64}$/;
const HEX_128 = /^[0-9a-f]{128}$/;
const KEY_ID = /^whk_[A-Za-z0-9_-]{1,128}$/;

export interface ParsedSignatureValue {
  /** Key identifier from the `whk_...` prefix before the first colon. */
  keyId: string;
  /** Lowercase 128-character hexadecimal HMAC-SHA512 signature. */
  signature: string;
}

export interface ParsedSignatureHeader {
  timestamp: number;
  signatures: ParsedSignatureValue[];
}

/**
 * Parses Paystack's modern `Paystack-Signature` header:
 *   t=<unix-seconds>,v1=whk_<key-id>:<hex-hmac-sha512>[,v1=whk_<key-id>:<hex>...]
 *
 * - Timestamp is required. Unix seconds and milliseconds are accepted.
 * - Every `v1` value must be `<whk_key_id>:<128 hex chars>`. Values are split
 *   at the first colon. Multiple `v1` values support secret rotation.
 * - Any malformed `v1` value rejects the whole header.
 */
export function parsePaystackSignatureHeader(header: string | null): ParsedSignatureHeader | null {
  if (!header) return null;
  const text = header.trim();
  if (!text) return null;

  let timestamp: number | null = null;
  const signatures: ParsedSignatureValue[] = [];

  for (const part of text.split(/[;,]/)) {
    const piece = part.trim();
    if (!piece) continue;
    const eq = piece.indexOf('=');
    if (eq <= 0) continue;
    const key = piece.slice(0, eq).trim().toLowerCase();
    const value = piece.slice(eq + 1).trim();

    if (key === 't') {
      if (!/^\d+$/.test(value)) return null;
      const num = Number(value);
      if (!Number.isFinite(num) || num <= 0) return null;
      timestamp = num > 1e12 ? Math.floor(num / 1000) : Math.floor(num);
    } else if (key === 'v1') {
      const colon = value.indexOf(':');
      if (colon <= 0 || colon === value.length - 1) return null;
      const keyId = value.slice(0, colon).trim();
      const signature = value.slice(colon + 1).trim().toLowerCase();
      if (!KEY_ID.test(keyId)) return null;
      if (!HEX_128.test(signature)) return null;
      signatures.push({ keyId, signature });
    }
  }

  if (timestamp === null || signatures.length === 0) return null;
  return { timestamp, signatures };
}

export interface WebhookVerifyInput {
  /** Raw body as text. Prefer rawBodyBytes when available. */
  rawBody?: string;
  /** Exact raw request body bytes, read before JSON parsing. */
  rawBodyBytes?: Uint8Array;
  paystackSignature?: string | null;
  legacySignature?: string | null;
  /** PAYSTACK_WEBHOOK_SECRET ("whsec_..."). Required for modern signatures. */
  webhookSecret?: string | null;
  /** PAYSTACK_SECRET_KEY ("sk_..."). Required only for legacy signatures. */
  paystackSecretKey?: string | null;
  toleranceSeconds?: number;
  nowSeconds?: number;
}

export interface WebhookVerifyResult {
  valid: boolean;
  scheme: 'timestamped' | 'legacy' | null;
  reason?: string;
  timestamp?: number | null;
}

function envSecret(name: string): string | null {
  const value = envGet(name);
  return value && value.trim() ? value.trim() : null;
}

function joinTimestampMessage(timestamp: number, rawBodyBytes: Uint8Array): Uint8Array {
  const prefix = textEncoder.encode(`${timestamp}.`);
  const out = new Uint8Array(prefix.length + rawBodyBytes.length);
  out.set(prefix, 0);
  out.set(rawBodyBytes, prefix.length);
  return out;
}

/**
 * Verifies a Paystack webhook using the exact raw body bytes.
 *
 * Modern `Paystack-Signature` (when this header is present):
 * - Requires PAYSTACK_WEBHOOK_SECRET. Never falls back to PAYSTACK_SECRET_KEY
 *   or to the legacy header.
 * - Rejects timestamps outside the tolerance (default 300 seconds).
 * - Verifies HMAC-SHA512 over `<timestamp>.<raw body bytes>` using the full
 *   `whsec_...` secret, in constant time, against every `v1` signature.
 *
 * Legacy `X-Paystack-Signature` (only when the modern header is absent):
 * - Verifies HMAC-SHA512 of the raw body using PAYSTACK_SECRET_KEY.
 *
 * A request with no signature header is always rejected.
 */
export async function verifyPaystackWebhook(input: WebhookVerifyInput): Promise<WebhookVerifyResult> {
  const rawBytes = input.rawBodyBytes ?? textEncoder.encode(input.rawBody ?? '');
  const modernHeader = input.paystackSignature?.trim() ?? '';

  if (modernHeader) {
    const webhookSecret = input.webhookSecret !== undefined
      ? (input.webhookSecret?.trim() || null)
      : envSecret('PAYSTACK_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return { valid: false, scheme: 'timestamped', reason: 'not_configured' };
    }

    const parsed = parsePaystackSignatureHeader(modernHeader);
    if (!parsed) {
      return { valid: false, scheme: 'timestamped', reason: 'malformed_signature' };
    }

    const tolerance = Math.min(
      input.toleranceSeconds ?? webhookToleranceSeconds(),
      DEFAULT_WEBHOOK_TOLERANCE_SECONDS
    );
    const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (Math.abs(now - parsed.timestamp) > tolerance) {
      return {
        valid: false,
        scheme: 'timestamped',
        reason: 'timestamp_out_of_tolerance',
        timestamp: parsed.timestamp,
      };
    }

    const message = joinTimestampMessage(parsed.timestamp, rawBytes);
    const expected = await hmacSha512Hex(webhookSecret, message);
    let matched = false;
    for (const candidate of parsed.signatures) {
      if (timingSafeEqualString(expected, candidate.signature)) {
        matched = true;
      }
    }
    if (matched) {
      return { valid: true, scheme: 'timestamped', timestamp: parsed.timestamp };
    }
    return {
      valid: false,
      scheme: 'timestamped',
      reason: 'signature_mismatch',
      timestamp: parsed.timestamp,
    };
  }

  const legacy = input.legacySignature?.trim().toLowerCase() ?? '';
  if (!legacy) {
    return { valid: false, scheme: null, reason: 'missing_signature' };
  }

  const secretKey = input.paystackSecretKey !== undefined
    ? (input.paystackSecretKey?.trim() || null)
    : envSecret('PAYSTACK_SECRET_KEY');
  if (!secretKey) {
    return { valid: false, scheme: 'legacy', reason: 'not_configured' };
  }
  if (!HEX_128.test(legacy)) {
    return { valid: false, scheme: 'legacy', reason: 'malformed_signature' };
  }

  const expected = await hmacSha512Hex(secretKey, rawBytes);
  if (timingSafeEqualString(expected, legacy)) {
    return { valid: true, scheme: 'legacy', timestamp: null };
  }
  return { valid: false, scheme: 'legacy', reason: 'signature_mismatch' };
}

/** Legacy wrapper kept for older callers/tests. */
export async function verifyPaystackWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): Promise<boolean> {
  const result = await verifyPaystackWebhook({ rawBody, legacySignature: signatureHeader });
  return result.valid;
}

export { HEX_64 };
