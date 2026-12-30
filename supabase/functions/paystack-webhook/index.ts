// POST /functions/v1/paystack-webhook   (PUBLIC endpoint, verify_jwt = false)
// Paystack signs the RAW request body bytes. Verify the signature first:
// - Modern `Paystack-Signature`: t=<unix>,v1=whk_<id>:<hex> (HMAC SHA-512 over
//   "<timestamp>.<raw body>" with PAYSTACK_WEBHOOK_SECRET only).
// - Legacy `X-Paystack-Signature` (only when the modern header is absent):
//   HMAC SHA-512 of the raw body with PAYSTACK_SECRET_KEY.
// Unverified deliveries are logged as safe security events and never processed.
// Verified events are replay-protected by payload hash, validated for
// reference/amount/currency, then finalized through the shared SQL function
// public.finalize_payment() (idempotent; one unlock only).
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';
import { sha256Hex, verifyPaystackWebhook } from '../_shared/paystack.ts';
import { finalizePaymentFromGateway } from '../_shared/payments.ts';
import {
  buildUnverifiedWebhookLog,
  logUnverifiedWebhookEvent,
  sanitizeCandidateReference,
  sanitizeClaimedEventType,
} from '../_shared/webhookEvents.ts';

function eventGatewayStatus(eventType: string, dataStatus: string | null): string | null {
  if (eventType === 'charge.success') return 'success';
  if (eventType === 'charge.failed') return 'failed';
  if (eventType === 'charge.abandoned') return 'abandoned';
  if (eventType === 'charge.reversed' || eventType === 'refund.processed') return 'reversed';
  if (eventType === 'charge.pending') return 'pending';
  if (dataStatus) return dataStatus;
  return null;
}

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv('PAYSTACK_WEBHOOK_SECRET') && !hasEnv('PAYSTACK_SECRET_KEY')) {
    return notConfigured(request, 'Paystack');
  }

  const admin = adminClient();

  // Read the raw body BYTES before JSON parsing: the signature covers these.
  const rawBodyBytes = new Uint8Array(await request.arrayBuffer());
  const rawBody = new TextDecoder().decode(rawBodyBytes);
  const paystackSignature = request.headers.get('Paystack-Signature');
  const legacySignature = request.headers.get('x-paystack-signature');

  const verification = await verifyPaystackWebhook({
    rawBodyBytes,
    paystackSignature,
    legacySignature,
  });

  if (!verification.valid) {
    // Safe security-event logging: no raw body, full signature header, key
    // identifier, secret or customer credentials are stored. Logging failure
    // never changes the 401 response and never processes the event.
    try {
      const payloadSha = await sha256Hex(rawBodyBytes);
      const entry = buildUnverifiedWebhookLog({
        rawBody,
        payloadSha256: payloadSha,
        scheme: verification.scheme,
        reason: verification.reason,
      });
      await logUnverifiedWebhookEvent(admin, entry);
    } catch {
      // Ignore diagnostic logging errors on rejected requests.
    }
    return errorResponse(
      request,
      401,
      'INVALID_SIGNATURE',
      `Webhook signature verification failed (${verification.reason ?? 'invalid'}).`
    );
  }

  let event: {
    event?: string;
    data?: {
      reference?: string;
      amount?: number | string;
      currency?: string;
      status?: string;
      gateway_response?: string | null;
      paid_at?: string | null;
      id?: number;
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return errorResponse(request, 400, 'INVALID_BODY', 'Webhook body is not valid JSON.');
  }

  const eventType = sanitizeClaimedEventType(event.event);
  const reference = sanitizeCandidateReference(event.data?.reference);
  const payloadSha = await sha256Hex(rawBodyBytes);

  // Verified event path. Replay protection: unique payload_sha256. Duplicate
  // deliveries return 200 and increment the duplicate counter.
  const { data: inserted, error: eventError } = await admin
    .from('paystack_webhook_events')
    .insert({
      event_type: eventType,
      payload_sha256: payloadSha,
      signature: null,
      signature_scheme: verification.scheme,
      signature_timestamp:
        verification.timestamp != null
          ? new Date(verification.timestamp * 1000).toISOString()
          : null,
      signature_verified: true,
      verification_result: 'verified',
      status: 'received',
      paystack_reference: reference,
    })
    .select('id')
    .single();

  if (eventError || !inserted) {
    const { data: existing } = await admin
      .from('paystack_webhook_events')
      .select('id, duplicate_count')
      .eq('payload_sha256', payloadSha)
      .maybeSingle();
    if (existing) {
      const nextCount = Number(existing.duplicate_count ?? 0) + 1;
      await admin
        .from('paystack_webhook_events')
        .update({ duplicate_count: nextCount, last_duplicate_at: new Date().toISOString() })
        .eq('id', existing.id);
      return json(request, { ok: true, data: { duplicate: true, duplicateCount: nextCount } });
    }
    return errorResponse(request, 500, 'DB_ERROR', 'Could not record the webhook event.');
  }

  const finish = async (
    status: 'processed' | 'ignored' | 'failed',
    patch: {
      payment_id?: string | null;
      error_message?: string | null;
      processing_note?: string | null;
    } = {}
  ) => {
    await admin
      .from('paystack_webhook_events')
      .update({
        status,
        processed_at: new Date().toISOString(),
        ...(patch.payment_id !== undefined ? { payment_id: patch.payment_id } : {}),
        ...(patch.error_message !== undefined ? { error_message: patch.error_message } : {}),
        ...(patch.processing_note !== undefined ? { processing_note: patch.processing_note } : {}),
      })
      .eq('id', inserted.id);
  };

  const gatewayStatus = eventGatewayStatus(eventType, event.data?.status ? String(event.data.status) : null);
  if (!gatewayStatus || !reference) {
    await finish('ignored', { processing_note: 'Event type not handled or missing reference.' });
    return json(request, { ok: true, data: { ignored: true } });
  }

  const result = await finalizePaymentFromGateway(admin, {
    reference,
    paystackReference: reference,
    amountMinor: event.data?.amount ?? null,
    currency: event.data?.currency ?? null,
    gatewayStatus,
    gatewayResponse: event.data?.gateway_response ?? null,
    paidAt: event.data?.paid_at ?? null,
    source: 'webhook',
  });

  const paymentId = result.payment_id ?? null;

  if (result.result === 'error') {
    await finish('failed', {
      payment_id: paymentId,
      error_message: result.error ?? 'Finalization error.',
    });
    // Return 500 so Paystack retries a transient database failure.
    return errorResponse(request, 500, 'FINALIZE_ERROR', 'Could not finalize the payment.');
  }

  if (result.result === 'not_found') {
    await finish('failed', { error_message: 'Unknown payment reference.' });
    return json(request, { ok: true, data: { unmatched: true } });
  }

  if (result.result === 'rejected') {
    await finish('failed', {
      payment_id: paymentId,
      error_message: `Rejected: ${result.reason ?? 'validation mismatch'}`,
      processing_note: 'Reference, amount or currency did not match the stored payment.',
    });
    return json(request, { ok: true, data: { rejected: true, reason: result.reason ?? null } });
  }

  if (result.result === 'ignored') {
    await finish('ignored', { payment_id: paymentId, processing_note: result.reason ?? 'ignored' });
    return json(request, { ok: true, data: { ignored: true } });
  }

  const note =
    result.result === 'already_finalized'
      ? 'Duplicate delivery; no second unlock created.'
      : `Finalized (${result.result}); unlock created: ${result.unlock_created === true}.`;
  await finish('processed', {
    payment_id: paymentId,
    processing_note: note,
  });

  return json(request, {
    ok: true,
    data: {
      processed: true,
      result: result.result,
      paymentId,
      status: result.status ?? null,
      unlockCreated: result.unlock_created === true,
    },
  });
});
