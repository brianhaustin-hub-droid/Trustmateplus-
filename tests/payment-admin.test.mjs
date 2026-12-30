import { describe, expect, test } from 'bun:test';
import {
  containsForbiddenAdminKeys,
  isAdminRoles,
  maskEmail,
  maskPhone,
  parseAuditFilters,
  parsePaymentFilters,
  parseWebhookFilters,
  stripForbiddenAdminKeys,
} from '../supabase/functions/_shared/paymentAdmin.ts';
import { planPaymentReconciliation } from '../supabase/functions/_shared/paymentReconcile.ts';
import {
  buildUnverifiedWebhookLog,
  mapVerificationResult,
  sanitizeCandidateReference,
  sanitizeClaimedEventType,
} from '../supabase/functions/_shared/webhookEvents.ts';

describe('Admin payment dashboard authorization and filters', () => {
  test('only the admin role passes the server role check', () => {
    expect(isAdminRoles(['admin'])).toBe(true);
    expect(isAdminRoles(['provider', 'admin'])).toBe(true);
    expect(isAdminRoles(['customer'])).toBe(false);
    expect(isAdminRoles(['provider'])).toBe(false);
    expect(isAdminRoles([])).toBe(false);
    expect(isAdminRoles(null)).toBe(false);
    expect(isAdminRoles('admin')).toBe(false);
  });

  test('payment filters validate status, dates, search and pagination bounds', () => {
    const parsed = parsePaymentFilters({
      search: '  TMP-ABC\u0000  ',
      status: 'successful',
      dateFrom: '2026-12-31',
      dateTo: '2026-12-01',
      page: '3',
      pageSize: '500',
    });
    expect(parsed).toMatchObject({
      search: 'TMP-ABC',
      status: 'successful',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
      page: 3,
      pageSize: 100,
      page: 3,
      offset: 200,
    });
    const fallback = parsePaymentFilters({ status: 'hacked', dateFrom: 'not-a-date', page: '-2', pageSize: 'x' });
    expect(fallback).toMatchObject({ status: 'all', dateFrom: null, dateTo: null, page: 1, pageSize: 25, offset: 0 });
  });

  test('webhook and audit filters clamp values', () => {
    expect(parseWebhookFilters({ verified: 'unverified', status: 'rejected', pageSize: 5 })).toMatchObject({
      verified: 'unverified',
      status: 'rejected',
      pageSize: 5,
      offset: 0,
    });
    expect(parseWebhookFilters({ verified: 'all-records', status: 'bad' })).toMatchObject({
      verified: 'all',
      status: 'all',
    });
    expect(parseAuditFilters({ action: 'PAYMENT.RECONCILE', page: 2 })).toMatchObject({
      action: 'payment.reconcile',
      page: 2,
      offset: 25,
    });
    expect(parseAuditFilters({ action: 'bad action!' }).action).toBe('');
  });
});

describe('Admin secret masking and response stripping', () => {
  test('masks email local part and phone digits', () => {
    expect(maskEmail('john.doe@example.com')).toBe('j***@example.com');
    expect(maskEmail('')).toBeNull();
    expect(maskEmail('not-an-email')).toBeNull();
    expect(maskPhone('+254712345678')).toBe('***678');
    expect(maskPhone('0712345678')).toBe('***678');
    expect(maskPhone('12')).toBeNull();
  });

  test('strips tokens, sessions, raw PII and signature fields from admin output', () => {
    const raw = {
      id: 'pay-1',
      reference: 'TMP-ABC',
      masked_email: 'j***@example.com',
      masked_phone: '***678',
      guest_session_id: 'session-secret',
      unlock_token_hash: 'a'.repeat(64),
      guest_email: 'john.doe@example.com',
      guest_phone: '+254712345678',
      signature: 'whk_live_abc:' + 'f'.repeat(128),
      metadata: { phone: '+254712345678' },
      nested: {
        raw_body: '{"event":"charge.success"}',
        authorization: 'Bearer sk_live_secret',
        unlock_token: 'unlock-secret-token',
        keep: 'visible',
      },
    };
    expect(containsForbiddenAdminKeys(raw)).toBe(true);
    const safe = stripForbiddenAdminKeys(raw);
    expect(containsForbiddenAdminKeys(safe)).toBe(false);
    expect(safe).toEqual({
      id: 'pay-1',
      reference: 'TMP-ABC',
      masked_email: 'j***@example.com',
      masked_phone: '***678',
      nested: { keep: 'visible' },
    });
    const text = JSON.stringify(safe);
    expect(text).not.toContain('session-secret');
    expect(text).not.toContain('john.doe@example.com');
    expect(text).not.toContain('+254712345678');
    expect(text).not.toContain('sk_live');
    expect(text).not.toContain('whk_live');
    expect(text).not.toContain('unlock-secret');
  });
});

describe('Unverified webhook security-event logging helper', () => {
  test('sanitizes claimed event type and candidate reference', () => {
    expect(sanitizeClaimedEventType('charge.success')).toBe('charge.success');
    expect(sanitizeClaimedEventType('charge.success<script>')).toBe('unknown');
    expect(sanitizeClaimedEventType('')).toBe('unknown');
    expect(sanitizeCandidateReference('TMP-ABC-123')).toBe('TMP-ABC-123');
    expect(sanitizeCandidateReference('TMP-ABC\nsecret')).toBeNull();
    expect(sanitizeCandidateReference('')).toBeNull();
  });

  test('maps verification failures to safe result codes', () => {
    expect(mapVerificationResult('timestamped', 'signature_mismatch')).toBe('invalid_signature');
    expect(mapVerificationResult('timestamped', 'malformed_signature')).toBe('malformed_signature');
    expect(mapVerificationResult('timestamped', 'timestamp_out_of_tolerance')).toBe('timestamp_out_of_tolerance');
    expect(mapVerificationResult('timestamped', 'not_configured')).toBe('not_configured');
    expect(mapVerificationResult(null, 'missing_signature')).toBe('missing_signature');
    expect(mapVerificationResult('legacy', 'signature_mismatch')).toBe('invalid_signature');
  });

  test('builds a safe log without raw body, signature header or secrets', () => {
    const rawBody = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'TMP-WH-9', amount: 10000, currency: 'KES', status: 'success' },
    });
    const hash = 'a'.repeat(64);
    const entry = buildUnverifiedWebhookLog({
      rawBody,
      payloadSha256: hash,
      scheme: 'timestamped',
      reason: 'signature_mismatch',
    });
    expect(entry).toEqual({
      eventType: 'charge.success',
      payloadSha256: hash,
      candidateReference: 'TMP-WH-9',
      signatureScheme: 'timestamped',
      verificationResult: 'invalid_signature',
      failureReason: 'signature_mismatch',
    });
    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain('10000');
    expect(serialized).not.toContain('currency');
    expect(serialized).not.toContain('whsec_');
    expect(serialized).not.toContain('sk_');
    expect(serialized).not.toContain('whk_');

    const malformed = buildUnverifiedWebhookLog({
      rawBody: 'not-json',
      payloadSha256: hash,
      scheme: null,
      reason: 'missing_signature',
    });
    expect(malformed).toMatchObject({
      eventType: 'unknown',
      candidateReference: null,
      signatureScheme: 'none',
      verificationResult: 'missing_signature',
    });
    const hostile = buildUnverifiedWebhookLog({
      rawBody: JSON.stringify({ event: '<script>', data: { reference: 'x'.repeat(200) } }),
      payloadSha256: hash,
      scheme: 'legacy',
      reason: 'signature_mismatch; DROP TABLE',
    });
    expect(hostile.eventType).toBe('unknown');
    expect(hostile.candidateReference).toBeNull();
    expect(hostile.failureReason).toBe('invalid_signature');
  });
});

describe('Server-side payment reconciliation planner', () => {
  const now = Date.UTC(2026, 11, 30, 12, 0, 0);
  const pending = {
    reference: 'TMP-REC-1',
    amount_minor: 10000,
    currency: 'KES',
    status: 'pending',
    expires_at: new Date(now + 60_000).toISOString(),
  };
  const successTx = {
    status: 'success',
    reference: 'TMP-REC-1',
    amount: 10000,
    currency: 'KES',
    paid_at: new Date(now).toISOString(),
  };

  test('successful Paystack verification finalizes a pending matching payment', () => {
    const plan = planPaymentReconciliation(pending, successTx, now);
    expect(plan.action).toBe('finalize');
    expect(plan.gatewayStatus).toBe('success');
    expect(plan.outcome).toBe('finalized_success');
  });

  test('amount, currency and reference mismatches fail pending payments and never unlock', () => {
    for (const [tx, outcome] of [
      [{ ...successTx, amount: 5000 }, 'rejected_mismatch'],
      [{ ...successTx, currency: 'USD' }, 'rejected_mismatch'],
      [{ ...successTx, reference: 'TMP-OTHER' }, 'rejected_mismatch'],
      [{ ...successTx, amount: null }, 'rejected_mismatch'],
    ]) {
      const plan = planPaymentReconciliation(pending, tx, now);
      expect(plan.action).toBe('finalize');
      expect(plan.outcome).toBe(outcome);
      expect(plan.gatewayStatus).toBe('failed');
    }
  });

  test('still-pending Paystack transaction stays pending until expiry, then expires', () => {
    const tx = { ...successTx, status: 'pay_offline', amount: 10000 };
    const beforeExpiry = planPaymentReconciliation(pending, tx, now);
    expect(beforeExpiry).toMatchObject({ action: 'none', outcome: 'still_pending' });
    const afterExpiry = planPaymentReconciliation(pending, tx, now + 120_000);
    expect(afterExpiry).toMatchObject({ action: 'finalize', gatewayStatus: 'expired', outcome: 'finalized_expired' });
  });

  test('successful local payment is never downgraded by a failed Paystack result', () => {
    const localSuccess = { ...pending, status: 'successful' };
    const plan = planPaymentReconciliation(localSuccess, { ...successTx, status: 'failed' }, now);
    expect(plan).toMatchObject({ action: 'none', outcome: 'already_settled' });
  });

  test('Paystack reversal reverses a successful payment and clears authorization via shared finalize', () => {
    const localSuccess = { ...pending, status: 'successful' };
    const plan = planPaymentReconciliation(localSuccess, { ...successTx, status: 'reversed' }, now);
    expect(plan).toMatchObject({ action: 'finalize', gatewayStatus: 'reversed', outcome: 'finalized_reversed' });
  });

  test('Paystack success does not overwrite an already reversed or failed local payment', () => {
    for (const status of ['reversed', 'failed', 'expired']) {
      const plan = planPaymentReconciliation({ ...pending, status }, successTx, now);
      expect(plan).toMatchObject({ action: 'none', outcome: 'settled_payment_conflict' });
    }
  });

  test('successful local payment goes through idempotent finalize to repair a missing unlock', () => {
    const plan = planPaymentReconciliation({ ...pending, status: 'successful' }, successTx, now);
    expect(plan).toMatchObject({ action: 'finalize', gatewayStatus: 'success', outcome: 'already_successful' });
  });

  test('unavailable, missing or unknown Paystack results never change payment status', () => {
    expect(planPaymentReconciliation(pending, null, now)).toMatchObject({ action: 'none', outcome: 'gateway_status_unknown' });
    expect(planPaymentReconciliation(pending, { ...successTx, status: 'weird_status' }, now)).toMatchObject({
      action: 'none',
      outcome: 'unsupported_gateway_status',
    });
    expect(planPaymentReconciliation(pending, { ...successTx, status: 'abandoned' }, now)).toMatchObject({
      action: 'finalize',
      gatewayStatus: 'abandoned',
      outcome: 'finalized_failed',
    });
  });
});
