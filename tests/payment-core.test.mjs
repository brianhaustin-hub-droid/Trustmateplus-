import { describe, expect, test } from 'bun:test';
import { normalizeKenyanPhone as backendNormalize } from '../supabase/functions/_shared/phone.ts';
import { normalizeKenyanPhone as frontendNormalize, KENYAN_PHONE_ERROR } from '../src/utils/phone.ts';
import {
  MPESA_APPROVAL_WINDOW_SECONDS,
  buildMpesaPendingInstruction,
  classifyGatewayStatus,
  isPaymentAuthorized,
  paymentExpiryIso,
  validatePaymentMatch,
} from '../supabase/functions/_shared/paymentLogic.ts';

describe('Kenyan M-PESA phone validation', () => {
  test('2. normalizes valid Kenyan numbers to +254 E.164', () => {
    for (const value of [
      '0712345678',
      '0112345678',
      '712345678',
      '112345678',
      '254712345678',
      '+254712345678',
      '00254712345678',
      '0712 345 678',
    ]) {
      const normalized = backendNormalize(value);
      expect(normalized).toBe(value.startsWith('01') || value.startsWith('112') || value.startsWith('0112345678') ? '+254112345678' : '+254712345678');
      expect(frontendNormalize(value)).toBe(normalized);
    }
    expect(KENYAN_PHONE_ERROR).toContain('Kenyan M-PESA phone number');
  });

  test('2. rejects missing, malformed and non-Kenyan numbers', () => {
    for (const value of ['', null, undefined, '   ', '12345', '071234567', '07123456789', '+2348012345678', '071234567a', '0812345678']) {
      expect(backendNormalize(value)).toBeNull();
      expect(frontendNormalize(value)).toBeNull();
    }
  });
});

describe('Paystack gateway status classification', () => {
  test('3. pay_offline is pending and is never success', () => {
    expect(classifyGatewayStatus('pay_offline')).toBe('pending');
    expect(classifyGatewayStatus('pay_pending')).toBe('pending');
    expect(classifyGatewayStatus('pending')).toBe('pending');
    expect(classifyGatewayStatus('ongoing')).toBe('pending');
    expect(classifyGatewayStatus('queued')).toBe('pending');
  });

  test('4. successful statuses', () => {
    expect(classifyGatewayStatus('success')).toBe('success');
    expect(classifyGatewayStatus('successful')).toBe('success');
  });

  test('5/6. failed, abandoned and reversed statuses', () => {
    expect(classifyGatewayStatus('failed')).toBe('failed');
    expect(classifyGatewayStatus('abandoned')).toBe('failed');
    expect(classifyGatewayStatus('declined')).toBe('failed');
    expect(classifyGatewayStatus('reversed')).toBe('reversed');
    expect(classifyGatewayStatus('refunded')).toBe('reversed');
  });

  test('unknown / empty status is never success', () => {
    expect(classifyGatewayStatus('')).toBe('unknown');
    expect(classifyGatewayStatus('weird_status')).toBe('unknown');
  });
});

describe('Server-side payment value validation', () => {
  const base = {
    paymentReference: 'TMP-ABC123',
    paymentAmountMinor: 10000,
    paymentCurrency: 'KES',
  };

  test('1. exact KES 100 (10000 minor) matches', () => {
    expect(
      validatePaymentMatch({
        ...base,
        gatewayReference: 'TMP-ABC123',
        gatewayAmountMinor: 10000,
        gatewayCurrency: 'KES',
        requireAmountAndCurrency: true,
      })
    ).toEqual({ ok: true });
  });

  test('7. incorrect amount is rejected', () => {
    const res = validatePaymentMatch({ ...base, gatewayAmountMinor: 5000, gatewayCurrency: 'KES' });
    expect(res).toEqual({ ok: false, reason: 'amount_mismatch' });
  });

  test('8. incorrect currency is rejected', () => {
    const res = validatePaymentMatch({ ...base, gatewayAmountMinor: 10000, gatewayCurrency: 'USD' });
    expect(res).toEqual({ ok: false, reason: 'currency_mismatch' });
  });

  test('9. invalid transaction reference is rejected', () => {
    const res = validatePaymentMatch({ ...base, gatewayReference: 'TMP-OTHER', gatewayAmountMinor: 10000, gatewayCurrency: 'KES' });
    expect(res).toEqual({ ok: false, reason: 'reference_mismatch' });
  });

  test('success requires amount and currency', () => {
    const res = validatePaymentMatch({ ...base, requireAmountAndCurrency: true });
    expect(res).toEqual({ ok: false, reason: 'missing_amount_or_currency' });
  });
});

describe('Payment ownership and M-PESA instructions', () => {
  const payment = { user_id: null, guest_session_id: 'session-a', claimed_by_user_id: null };

  test('14. unauthorized guest (no/mismatched session) is rejected', () => {
    expect(isPaymentAuthorized(payment, { guestSessionId: null })).toBe(false);
    expect(isPaymentAuthorized(payment, { guestSessionId: 'session-b' })).toBe(false);
  });

  test('15. guest cannot use another guest session; owner session allowed', () => {
    expect(isPaymentAuthorized(payment, { guestSessionId: 'session-a' })).toBe(true);
    expect(isPaymentAuthorized(payment, { userId: 'user-1' })).toBe(false);
    expect(isPaymentAuthorized({ ...payment, user_id: 'user-1' }, { userId: 'user-1' })).toBe(true);
    expect(isPaymentAuthorized({ ...payment, claimed_by_user_id: 'user-2' }, { userId: 'user-2' })).toBe(true);
  });

  test('supports the 180-second approval window and clear instruction', () => {
    expect(MPESA_APPROVAL_WINDOW_SECONDS).toBe(180);
    const from = Date.UTC(2026, 0, 1, 0, 0, 0);
    expect(new Date(paymentExpiryIso(from)).getTime() - from).toBe(180000);
    const text = buildMpesaPendingInstruction(100, 'Approve the prompt on your phone');
    expect(text).toContain('Approve the prompt on your phone');
    expect(text).toContain('180 seconds');
    const fallback = buildMpesaPendingInstruction(100);
    expect(fallback).toContain('Check your phone');
    expect(fallback).toContain('M-PESA PIN');
    expect(fallback).toContain('KES 100');
  });
});
