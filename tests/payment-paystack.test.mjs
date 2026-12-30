import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  chargeMpesa,
  hmacSha512Hex,
  parsePaystackSignatureHeader,
  timingSafeEqualString,
  verifyPaystackTransaction,
  verifyPaystackWebhook,
} from '../supabase/functions/_shared/paystack.ts';

const SECRET = 'sk_test_unit_test_secret';
const WEBHOOK_SECRET = 'whsec_unit_test_secret';
const originalFetch = globalThis.fetch;
const originalDeno = globalThis.Deno;

beforeAll(() => {
  globalThis.Deno = {
    env: {
      get(name) {
        if (name === 'PAYSTACK_SECRET_KEY') return SECRET;
        if (name === 'PAYSTACK_WEBHOOK_SECRET') return WEBHOOK_SECRET;
        if (name === 'PAYSTACK_BASE_URL') return 'https://api.paystack.co';
        return undefined;
      },
    },
  };
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  globalThis.Deno = originalDeno;
});

describe('Paystack Kenyan M-PESA Charge API', () => {
  test('1. sends POST /charge with mobile_money provider mpesa, KES 100 = 10000', async () => {
    let captured;
    globalThis.fetch = async (url, init) => {
      captured = { url: String(url), init };
      return new Response(
        JSON.stringify({
          status: true,
          message: 'Charge attempted',
          data: {
            reference: 'TMP-KES100',
            status: 'pay_offline',
            display_text: 'Please complete the transaction on your mobile phone',
            amount: 10000,
            currency: 'KES',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await chargeMpesa({
      email: 'guest@example.test',
      phone: '+254712345678',
      amountMinor: 10000,
      reference: 'TMP-KES100',
      metadata: { payment_id: 'pay-1', provider_id: 'prov-1' },
    });

    expect(captured.url).toBe('https://api.paystack.co/charge');
    expect(captured.init.method).toBe('POST');
    expect(captured.init.headers.Authorization).toBe(`Bearer ${SECRET}`);
    const body = JSON.parse(captured.init.body);
    expect(body.amount).toBe(10000);
    expect(body.currency).toBe('KES');
    expect(body.reference).toBe('TMP-KES100');
    expect(body.mobile_money).toEqual({ phone: '+254712345678', provider: 'mpesa' });
    expect(body.callback_url).toBeUndefined();
    // 3. pay_offline must not be reported as success.
    expect(result.status).toBe(true);
    expect(result.data?.status).toBe('pay_offline');
  });

  test('verify uses /transaction/verify/:reference with the server secret', async () => {
    let captured;
    globalThis.fetch = async (url, init) => {
      captured = { url: String(url), init };
      return new Response(
        JSON.stringify({
          status: true,
          message: 'Verification successful',
          data: { id: 1, status: 'success', reference: 'TMP-KES100', amount: 10000, currency: 'KES' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };
    const result = await verifyPaystackTransaction('TMP-KES100');
    expect(captured.url).toBe('https://api.paystack.co/transaction/verify/TMP-KES100');
    expect(captured.init.headers.Authorization).toBe(`Bearer ${SECRET}`);
    expect(result.data?.status).toBe('success');
  });

  test('reports Paystack HTTP failure without throwing', async () => {
    globalThis.fetch = async () => new Response('server error', { status: 500 });
    const result = await verifyPaystackTransaction('TMP-BAD');
    expect(result.status).toBe(false);
  });
});

describe('Paystack webhook signature security', () => {
  const rawBody = JSON.stringify({
    event: 'charge.success',
    data: { reference: 'TMP-WH-1', amount: 10000, currency: 'KES', status: 'success' },
  });

  test('10. rejects invalid legacy x-paystack-signature', async () => {
    const result = await verifyPaystackWebhook({
      rawBody,
      legacySignature: '0'.repeat(128),
      secrets: [WEBHOOK_SECRET],
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('signature_mismatch');
  });

  test('10. rejects unsigned webhooks', async () => {
    const result = await verifyPaystackWebhook({ rawBody, secrets: [WEBHOOK_SECRET] });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('missing_signature');
  });

  test('accepts valid legacy HMAC SHA-512 of the raw body', async () => {
    const signature = await hmacSha512Hex(WEBHOOK_SECRET, rawBody);
    const result = await verifyPaystackWebhook({
      rawBody,
      legacySignature: signature,
      secrets: [WEBHOOK_SECRET],
    });
    expect(result).toMatchObject({ valid: true, scheme: 'legacy' });
  });

  test('rejects tampered body (raw bytes are signed)', async () => {
    const signature = await hmacSha512Hex(WEBHOOK_SECRET, rawBody);
    const tampered = rawBody.replace('10000', '100');
    const result = await verifyPaystackWebhook({
      rawBody: tampered,
      legacySignature: signature,
      secrets: [WEBHOOK_SECRET],
    });
    expect(result.valid).toBe(false);
  });

  test('accepts timestamped Paystack-Signature (t + v1) and s alias', async () => {
    const t = 1_800_000_000;
    const sig = await hmacSha512Hex(WEBHOOK_SECRET, `${t}.${rawBody}`);
    const v1 = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: `t=${t},v1=${sig}`,
      secrets: [WEBHOOK_SECRET],
      nowSeconds: t,
      toleranceSeconds: 300,
    });
    expect(v1).toMatchObject({ valid: true, scheme: 'timestamped', timestamp: t });

    const sAlias = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: `t=${t};s=${sig}`,
      secrets: [WEBHOOK_SECRET],
      nowSeconds: t,
      toleranceSeconds: 300,
    });
    expect(sAlias.valid).toBe(true);
  });

  test('11. rejects stale and future timestamps outside tolerance', async () => {
    const t = 1_800_000_000;
    const sig = await hmacSha512Hex(WEBHOOK_SECRET, `${t}.${rawBody}`);
    const header = `t=${t},v1=${sig}`;

    const stale = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: header,
      secrets: [WEBHOOK_SECRET],
      nowSeconds: t + 301,
      toleranceSeconds: 300,
    });
    expect(stale.valid).toBe(false);
    expect(stale.reason).toBe('timestamp_out_of_tolerance');

    const future = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: header,
      secrets: [WEBHOOK_SECRET],
      nowSeconds: t - 301,
      toleranceSeconds: 300,
    });
    expect(future.valid).toBe(false);
    expect(future.reason).toBe('timestamp_out_of_tolerance');
  });

  test('rejects timestamped header with wrong signature or malformed value', async () => {
    const t = 1_800_000_000;
    const wrong = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: `t=${t},v1=${'a'.repeat(128)}`,
      secrets: [WEBHOOK_SECRET],
      nowSeconds: t,
      toleranceSeconds: 300,
    });
    expect(wrong.valid).toBe(false);
    expect(wrong.reason).toBe('signature_mismatch');

    const malformed = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: 'not-a-signature',
      secrets: [WEBHOOK_SECRET],
    });
    expect(malformed.valid).toBe(false);
  });

  test('requires configured secrets (never accepts unsigned when unconfigured)', async () => {
    const signature = await hmacSha512Hex(WEBHOOK_SECRET, rawBody);
    const result = await verifyPaystackWebhook({
      rawBody,
      legacySignature: signature,
      secrets: [],
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('not_configured');
  });

  test('header parser handles millisecond timestamps, comma pairs and raw hex', () => {
    const parsed = parsePaystackSignatureHeader('t=1800000000000,v1=' + 'a'.repeat(128));
    expect(parsed?.timestamp).toBe(1_800_000_000);
    expect(parsed?.signatures).toEqual(['a'.repeat(128)]);
    const raw = parsePaystackSignatureHeader('b'.repeat(128));
    expect(raw?.timestamp).toBeNull();
    expect(raw?.signatures).toEqual(['b'.repeat(128)]);
    expect(parsePaystackSignatureHeader('garbage')).toBeNull();
  });

  test('constant-time comparison helper matches equal values only', () => {
    expect(timingSafeEqualString('abc', 'abc')).toBe(true);
    expect(timingSafeEqualString('abc', 'abd')).toBe(false);
    expect(timingSafeEqualString('abc', 'abcd')).toBe(false);
  });
});
