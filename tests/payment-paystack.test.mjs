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
  test('sends POST /charge with mobile_money provider mpesa, KES 100 = 10000', async () => {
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

describe('Paystack modern Paystack-Signature verification', () => {
  const rawBody = JSON.stringify({
    event: 'charge.success',
    data: { reference: 'TMP-WH-1', amount: 10000, currency: 'KES', status: 'success' },
  });
  const t = 1_800_000_000;

  async function header(secret, body, timestamp, keyId = 'whk_live_abc123') {
    const sig = await hmacSha512Hex(secret, `${timestamp}.${body}`);
    return `t=${timestamp},v1=${keyId}:${sig}`;
  }

  test('accepts a correct modern signature with a whk_ key identifier', async () => {
    const sigHeader = await header(WEBHOOK_SECRET, rawBody, t);
    const result = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: sigHeader,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
      toleranceSeconds: 300,
    });
    expect(result).toMatchObject({ valid: true, scheme: 'timestamped', timestamp: t });
  });

  test('verifies the exact raw request bytes, not re-serialized JSON', async () => {
    const bytes = new TextEncoder().encode(rawBody);
    const sig = await hmacSha512Hex(WEBHOOK_SECRET, `${t}.${rawBody}`);
    const valid = await verifyPaystackWebhook({
      rawBodyBytes: bytes,
      paystackSignature: `t=${t},v1=whk_live_abc:${sig}`,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(valid.valid).toBe(true);

    const tamperedBytes = new TextEncoder().encode(rawBody.replace('10000', '100'));
    const tampered = await verifyPaystackWebhook({
      rawBodyBytes: tamperedBytes,
      paystackSignature: `t=${t},v1=whk_live_abc:${sig}`,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(tampered.valid).toBe(false);
    expect(tampered.reason).toBe('signature_mismatch');
  });

  test('rejects an invalid modern signature', async () => {
    const result = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: `t=${t},v1=whk_live_abc:${'a'.repeat(128)}`,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(result.valid).toBe(false);
    expect(result.scheme).toBe('timestamped');
    expect(result.reason).toBe('signature_mismatch');
  });

  test('rejects wrong key identifier formats and malformed headers', async () => {
    const sig = await hmacSha512Hex(WEBHOOK_SECRET, `${t}.${rawBody}`);
    for (const bad of [
      `t=${t},v1=bad_key:${sig}`,
      `t=${t},v1=whk_live_abc`,
      `t=${t},v1=whk_live_abc:nothex`,
      `t=${t},v1=whk_live_abc:${sig},v1=missing_colon`,
      `v1=whk_live_abc:${sig}`,
      `t=notanumber,v1=whk_live_abc:${sig}`,
      `t=${t},s=${sig}`,
      sig,
    ]) {
      const result = await verifyPaystackWebhook({
        rawBody,
        paystackSignature: bad,
        webhookSecret: WEBHOOK_SECRET,
        paystackSecretKey: SECRET,
        nowSeconds: t,
      });
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('malformed_signature');
    }
  });

  test('supports multiple v1 signatures during secret rotation', async () => {
    const good = await hmacSha512Hex(WEBHOOK_SECRET, `${t}.${rawBody}`);
    const result = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: `t=${t},v1=whk_old_key:${'b'.repeat(128)},v1=whk_new_key:${good}`,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(result.valid).toBe(true);
    expect(result.scheme).toBe('timestamped');

    const allBad = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: `t=${t},v1=whk_old_key:${'b'.repeat(128)},v1=whk_new_key:${'c'.repeat(128)}`,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(allBad.valid).toBe(false);
    expect(allBad.reason).toBe('signature_mismatch');
  });

  test('rejects expired and future timestamps outside the 300-second tolerance', async () => {
    const sigHeader = await header(WEBHOOK_SECRET, rawBody, t);
    const stale = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: sigHeader,
      webhookSecret: WEBHOOK_SECRET,
      nowSeconds: t + 301,
      toleranceSeconds: 300,
    });
    expect(stale.valid).toBe(false);
    expect(stale.reason).toBe('timestamp_out_of_tolerance');

    const future = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: sigHeader,
      webhookSecret: WEBHOOK_SECRET,
      nowSeconds: t - 301,
      toleranceSeconds: 300,
    });
    expect(future.valid).toBe(false);
    expect(future.reason).toBe('timestamp_out_of_tolerance');

    const edge = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: sigHeader,
      webhookSecret: WEBHOOK_SECRET,
      nowSeconds: t + 300,
      toleranceSeconds: 300,
    });
    expect(edge.valid).toBe(true);

    // A wider caller tolerance can never exceed the documented 300 seconds.
    const widened = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: sigHeader,
      webhookSecret: WEBHOOK_SECRET,
      nowSeconds: t + 500,
      toleranceSeconds: 3600,
    });
    expect(widened.valid).toBe(false);
    expect(widened.reason).toBe('timestamp_out_of_tolerance');
  });

  test('rejects a tampered raw body', async () => {
    const sigHeader = await header(WEBHOOK_SECRET, rawBody, t);
    const tampered = rawBody.replace('10000', '100');
    const result = await verifyPaystackWebhook({
      rawBody: tampered,
      paystackSignature: sigHeader,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('signature_mismatch');
  });

  test('modern signatures require PAYSTACK_WEBHOOK_SECRET and never use the API secret', async () => {
    // Signed with the API secret, but no webhook secret configured.
    const apiSigned = await header(SECRET, rawBody, t);
    const onlyApiSecret = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: apiSigned,
      webhookSecret: null,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(onlyApiSecret.valid).toBe(false);
    expect(onlyApiSecret.reason).toBe('not_configured');

    // A valid webhook secret exists, but the signature was made with the API secret.
    const wrongKey = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: apiSigned,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(wrongKey.valid).toBe(false);
    expect(wrongKey.reason).toBe('signature_mismatch');
  });

  test('rejects a present-but-invalid modern header without downgrading to legacy', async () => {
    const validLegacy = await hmacSha512Hex(SECRET, rawBody);
    const result = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: `t=${t},v1=whk_live_abc:${'d'.repeat(128)}`,
      legacySignature: validLegacy,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
      nowSeconds: t,
    });
    expect(result.valid).toBe(false);
    expect(result.scheme).toBe('timestamped');
    expect(result.reason).toBe('signature_mismatch');
  });

  test('rejects missing secrets and unsigned requests', async () => {
    const sigHeader = await header(WEBHOOK_SECRET, rawBody, t);
    const noWebhookSecret = await verifyPaystackWebhook({
      rawBody,
      paystackSignature: sigHeader,
      webhookSecret: null,
      paystackSecretKey: null,
      nowSeconds: t,
    });
    expect(noWebhookSecret.valid).toBe(false);
    expect(noWebhookSecret.reason).toBe('not_configured');

    const noSecretKey = await verifyPaystackWebhook({
      rawBody,
      legacySignature: await hmacSha512Hex(SECRET, rawBody),
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: null,
    });
    expect(noSecretKey.valid).toBe(false);
    expect(noSecretKey.scheme).toBe('legacy');
    expect(noSecretKey.reason).toBe('not_configured');

    const unsigned = await verifyPaystackWebhook({
      rawBody,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
    });
    expect(unsigned.valid).toBe(false);
    expect(unsigned.reason).toBe('missing_signature');
  });
});

describe('Legacy X-Paystack-Signature transition support', () => {
  const rawBody = JSON.stringify({
    event: 'charge.success',
    data: { reference: 'TMP-WH-2', amount: 10000, currency: 'KES', status: 'success' },
  });

  test('accepts a correct legacy HMAC SHA-512 signed with PAYSTACK_SECRET_KEY', async () => {
    const signature = await hmacSha512Hex(SECRET, rawBody);
    const result = await verifyPaystackWebhook({
      rawBody,
      legacySignature: signature,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
    });
    expect(result).toMatchObject({ valid: true, scheme: 'legacy', timestamp: null });
  });

  test('rejects a legacy signature signed with the webhook secret instead of the API secret', async () => {
    const signature = await hmacSha512Hex(WEBHOOK_SECRET, rawBody);
    const result = await verifyPaystackWebhook({
      rawBody,
      legacySignature: signature,
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
    });
    expect(result.valid).toBe(false);
    expect(result.scheme).toBe('legacy');
    expect(result.reason).toBe('signature_mismatch');
  });

  test('rejects an invalid legacy signature', async () => {
    const result = await verifyPaystackWebhook({
      rawBody,
      legacySignature: '0'.repeat(128),
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('signature_mismatch');
  });

  test('rejects malformed legacy signatures', async () => {
    const result = await verifyPaystackWebhook({
      rawBody,
      legacySignature: 'not-hex',
      webhookSecret: WEBHOOK_SECRET,
      paystackSecretKey: SECRET,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('malformed_signature');
  });
});

describe('Signature header parser and helpers', () => {
  test('parses modern header with multiple v1 key identifiers and millisecond timestamp', () => {
    const parsed = parsePaystackSignatureHeader(
      `t=1800000000000,v1=whk_old:${'a'.repeat(128)},v1=whk_new:${'b'.repeat(128)}`
    );
    expect(parsed?.timestamp).toBe(1_800_000_000);
    expect(parsed?.signatures).toEqual([
      { keyId: 'whk_old', signature: 'a'.repeat(128) },
      { keyId: 'whk_new', signature: 'b'.repeat(128) },
    ]);
    expect(parsePaystackSignatureHeader('garbage')).toBeNull();
  });

  test('constant-time comparison helper matches equal values only', () => {
    expect(timingSafeEqualString('abc', 'abc')).toBe(true);
    expect(timingSafeEqualString('abc', 'abd')).toBe(false);
    expect(timingSafeEqualString('abc', 'abcd')).toBe(false);
  });
});
