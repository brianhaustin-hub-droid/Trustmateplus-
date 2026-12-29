// Paystack helper functions (Kenyan M-PESA). NOT CONNECTED — add secrets first.
// Docs: https://paystack.com/docs/payments/accept-mobile-money/
// Amounts are in the smallest currency unit: KES 100 => 10000.

export interface PaystackInitializeResponse {
  status: boolean;
  message: string;
  data?: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

export interface PaystackVerifyResponse {
  status: boolean;
  message: string;
  data?: {
    id: number;
    status: 'success' | 'failed' | 'abandoned' | 'ongoing' | 'pending' | 'reversed';
    reference: string;
    amount: number;
    currency: string;
    channel: string;
    paid_at: string | null;
    gateway_response: string | null;
    metadata?: Record<string, unknown>;
  };
}

function paystackBaseUrl(): string {
  return (Deno.env.get('PAYSTACK_BASE_URL') ?? 'https://api.paystack.co').replace(/\/+$/, '');
}

function paystackSecret(): string {
  const key = Deno.env.get('PAYSTACK_SECRET_KEY');
  if (!key) throw new Error('Paystack secret key is not configured.');
  return key;
}

export async function initializePaystackTransaction(input: {
  email: string;
  phone?: string;
  amountMinor: number;
  currency: 'KES';
  reference: string;
  callbackUrl: string;
  metadata: Record<string, unknown>;
  channels?: string[];
}): Promise<PaystackInitializeResponse> {
  const res = await fetch(`${paystackBaseUrl()}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${paystackSecret()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: input.email,
      amount: input.amountMinor,
      currency: input.currency,
      reference: input.reference,
      callback_url: input.callbackUrl,
      // Paystack mobile_money channel covers M-PESA in Kenya.
      channels: input.channels ?? ['mobile_money'],
      metadata: {
        ...input.metadata,
        ...(input.phone ? { phone: input.phone } : {}),
      },
    }),
  });
  return (await res.json()) as PaystackInitializeResponse;
}

export async function verifyPaystackTransaction(reference: string): Promise<PaystackVerifyResponse> {
  const res = await fetch(
    `${paystackBaseUrl()}/transaction/verify/${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${paystackSecret()}` } }
  );
  return (await res.json()) as PaystackVerifyResponse;
}

/**
 * Verifies the `x-paystack-signature` header: HMAC SHA-512 of the RAW request
 * body using PAYSTACK_WEBHOOK_SECRET, compared in constant time.
 */
export async function verifyPaystackWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): Promise<boolean> {
  const secret = Deno.env.get('PAYSTACK_WEBHOOK_SECRET');
  if (!secret || !signatureHeader) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody)));
  const expected = Array.from(mac)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  const received = signatureHeader.trim().toLowerCase();
  if (expected.length !== received.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
