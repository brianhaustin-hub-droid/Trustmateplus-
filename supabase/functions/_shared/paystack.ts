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

/** Secrets accepted for webhook HMAC verification (server-side only). */
export function webhookSecretCandidates(): string[] {
  const out: string[] = [];
  const webhookSecret = envGet('PAYSTACK_WEBHOOK_SECRET');
  const secretKey = envGet('PAYSTACK_SECRET_KEY');
  if (webhookSecret) out.push(webhookSecret);
  if (secretKey && !out.includes(secretKey)) out.push(secretKey);
  return out;
}

export function webhookToleranceSeconds(): number {
  const raw = Number(envGet('PAYSTACK_WEBHOOK_TOLERANCE_SECONDS') ?? DEFAULT_WEBHOOK_TOLERANCE_SECONDS);
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_WEBHOOK_TOLERANCE_SECONDS;
  return Math.min(Math.floor(raw), 3600);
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

export async function hmacSha512Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
  return Array.from(mac)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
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

export interface ParsedSignatureHeader {
  timestamp: number | null;
  signatures: string[];
}

/**
 * Parses the timestamped `Paystack-Signature` header. Supported documented
 * shapes (comma or semicolon separated key=value pairs):
 *   Paystack-Signature: t=1700000000,v1=<hex>
 *   Paystack-Signature: t=1700000000,s=<hex>
 * The timestamp may be Unix seconds or milliseconds.
 */
export function parsePaystackSignatureHeader(header: string | null): ParsedSignatureHeader | null {
  if (!header) return null;
  const text = header.trim();
  if (!text) return null;

  if (/^[0-9a-fA-F]+$/.test(text) && text.length === 128) {
    return { timestamp: null, signatures: [text.toLowerCase()] };
  }

  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of text.split(/[;,]/)) {
    const piece = part.trim();
    if (!piece) continue;
    const eq = piece.indexOf('=');
    if (eq <= 0) continue;
    const key = piece.slice(0, eq).trim().toLowerCase();
    const value = piece.slice(eq + 1).trim();
    if (key === 't' || key === 'timestamp') {
      const num = Number(value);
      if (Number.isFinite(num) && num > 0) {
        timestamp = num > 1e12 ? Math.floor(num / 1000) : Math.floor(num);
      }
    } else if (key === 'v1' || key === 's' || key === 'sig' || key === 'signature') {
      const lower = value.toLowerCase();
      if (/^[0-9a-f]+$/.test(lower)) signatures.push(lower);
    }
  }
  if (timestamp === null && signatures.length === 0) return null;
  return { timestamp, signatures };
}

export interface WebhookVerifyInput {
  rawBody: string;
  paystackSignature?: string | null;
  legacySignature?: string | null;
  /** Override for tests. Defaults to server environment secrets. */
  secrets?: string[];
  toleranceSeconds?: number;
  nowSeconds?: number;
}

export interface WebhookVerifyResult {
  valid: boolean;
  scheme: 'timestamped' | 'legacy' | null;
  reason?: string;
  timestamp?: number | null;
}

async function matchesAnySecret(
  message: string,
  candidateSignatures: string[],
  secrets: string[]
): Promise<boolean> {
  const normalized = candidateSignatures
    .map((s) => s.trim().toLowerCase())
    .filter((s) => HEX_128.test(s));
  if (normalized.length === 0) return false;
  for (const secret of secrets) {
    const expected = await hmacSha512Hex(secret, message);
    for (const candidate of normalized) {
      if (timingSafeEqualString(expected, candidate)) return true;
    }
  }
  return false;
}

/**
 * Verifies a Paystack webhook.
 * - Timestamped `Paystack-Signature` header: validates the timestamp tolerance
 *   and HMAC SHA-512 (constant time). Rejects stale or future timestamps.
 * - Legacy `x-paystack-signature` header: HMAC SHA-512 of the raw body.
 * Raw body bytes are signed; never re-serialize JSON before verification.
 */
export async function verifyPaystackWebhook(input: WebhookVerifyInput): Promise<WebhookVerifyResult> {
  const secrets = (input.secrets ?? webhookSecretCandidates()).filter(Boolean);
  if (secrets.length === 0) return { valid: false, scheme: null, reason: 'not_configured' };

  const paystackHeader = input.paystackSignature?.trim() ?? '';
  if (paystackHeader) {
    const parsed = parsePaystackSignatureHeader(paystackHeader);
    if (!parsed) return { valid: false, scheme: 'timestamped', reason: 'malformed_signature' };

    if (parsed.timestamp !== null) {
      const tolerance = input.toleranceSeconds ?? webhookToleranceSeconds();
      const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
      if (Math.abs(now - parsed.timestamp) > tolerance) {
        return { valid: false, scheme: 'timestamped', reason: 'timestamp_out_of_tolerance', timestamp: parsed.timestamp };
      }
      if (parsed.signatures.length === 0) {
        return { valid: false, scheme: 'timestamped', reason: 'malformed_signature', timestamp: parsed.timestamp };
      }
      const candidates = [
        `${parsed.timestamp}.${input.rawBody}`,
        input.rawBody,
        `${parsed.timestamp}${input.rawBody}`,
      ];
      for (const message of candidates) {
        if (await matchesAnySecret(message, parsed.signatures, secrets)) {
          return { valid: true, scheme: 'timestamped', timestamp: parsed.timestamp };
        }
      }
      return { valid: false, scheme: 'timestamped', reason: 'signature_mismatch', timestamp: parsed.timestamp };
    }

    if (parsed.signatures.length > 0) {
      if (await matchesAnySecret(input.rawBody, parsed.signatures, secrets)) {
        return { valid: true, scheme: 'legacy', timestamp: null };
      }
      return { valid: false, scheme: 'legacy', reason: 'signature_mismatch', timestamp: null };
    }
    return { valid: false, scheme: 'timestamped', reason: 'malformed_signature' };
  }

  const legacy = input.legacySignature?.trim().toLowerCase() ?? '';
  if (legacy) {
    if (!HEX_128.test(legacy)) return { valid: false, scheme: 'legacy', reason: 'malformed_signature' };
    if (await matchesAnySecret(input.rawBody, [legacy], secrets)) {
      return { valid: true, scheme: 'legacy', timestamp: null };
    }
    return { valid: false, scheme: 'legacy', reason: 'signature_mismatch' };
  }

  return { valid: false, scheme: null, reason: 'missing_signature' };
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
