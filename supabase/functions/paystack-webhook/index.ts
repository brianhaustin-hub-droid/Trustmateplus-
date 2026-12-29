// POST /functions/v1/paystack-webhook   (PUBLIC endpoint, verify_jwt = false)
// Paystack signs the RAW body. Verify HMAC SHA-512 first, store each payload
// hash once (replay protection), then verify reference, amount and currency
// before finalizing the payment idempotently.
// Full step list: docs/PAYSTACK_WEBHOOKS.md
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';
import {
  sha256Hex,
  verifyPaystackWebhookSignature,
} from '../_shared/paystack.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv('PAYSTACK_WEBHOOK_SECRET')) return notConfigured(request, 'Paystack');

  const rawBody = await request.text();
  const signature = request.headers.get('x-paystack-signature');
  const validSignature = await verifyPaystackWebhookSignature(rawBody, signature);
  if (!validSignature) {
    return errorResponse(request, 401, 'INVALID_SIGNATURE', 'Webhook signature verification failed.');
  }

  const payloadSha = await sha256Hex(rawBody);
  const admin = adminClient();

  // Replay protection: unique payload_sha256. Duplicate deliveries return 200.
  const { data: inserted, error: eventError } = await admin
    .from('paystack_webhook_events')
    .insert({
      event_type: 'unknown',
      payload_sha256: payloadSha,
      signature,
      status: 'received',
    })
    .select('id')
    .single();
  if (eventError || !inserted) {
    const { data: existing } = await admin
      .from('paystack_webhook_events')
      .select('id')
      .eq('payload_sha256', payloadSha)
      .maybeSingle();
    if (existing) return json(request, { ok: true, data: { duplicate: true } });
    return errorResponse(request, 500, 'DB_ERROR', 'Could not record the webhook event.');
  }

  const event = JSON.parse(rawBody) as {
    event?: string;
    data?: { reference?: string; amount?: number; currency?: string; status?: string };
  };
  const eventType = event.event ?? 'unknown';
  const reference = event.data?.reference ?? null;

  await admin
    .from('paystack_webhook_events')
    .update({ event_type: eventType, paystack_reference: reference })
    .eq('id', inserted.id);

  if (eventType !== 'charge.success' || !reference) {
    await admin
      .from('paystack_webhook_events')
      .update({ status: 'ignored', processed_at: new Date().toISOString() })
      .eq('id', inserted.id);
    return json(request, { ok: true, data: { ignored: true } });
  }

  const { data: payment } = await admin
    .from('payments')
    .select('id, reference, amount_minor, currency, status, provider_id, payment_type, user_id, guest_session_id, metadata, verified_at')
    .eq('reference', reference)
    .maybeSingle();

  if (!payment) {
    await admin
      .from('paystack_webhook_events')
      .update({ status: 'failed', error_message: 'Unknown payment reference', processed_at: new Date().toISOString() })
      .eq('id', inserted.id);
    return json(request, { ok: true, data: { unmatched: true } });
  }

  const amountOk = Number(event.data?.amount) === Number(payment.amount_minor);
  const currencyOk = (event.data?.currency ?? '').toUpperCase() === String(payment.currency).toUpperCase();
  if (!amountOk || !currencyOk) {
    await admin.from('payments').update({ status: 'failed', failed_reason: 'Webhook amount or currency mismatch.' }).eq('id', payment.id).eq('status', 'pending');
    await admin
      .from('paystack_webhook_events')
      .update({ status: 'failed', error_message: 'Amount/currency mismatch', processed_at: new Date().toISOString() })
      .eq('id', inserted.id);
    return json(request, { ok: true, data: { rejected: true } });
  }

  // Idempotent finalize: only a pending payment is transitioned.
  const now = new Date().toISOString();
  if (payment.status === 'pending') {
    const { data: updated } = await admin
      .from('payments')
      .update({ status: 'successful', verified_at: now })
      .eq('id', payment.id)
      .eq('status', 'pending')
      .select('id');

    if (updated && updated.length > 0 && payment.payment_type === 'contact_unlock' && payment.provider_id) {
      // Unique (payment_id) makes the unlock insert idempotent as well.
      // The DB trigger also verifies the payment is successful and matches the
      // provider, amount, currency and actor. Guest unlock tokens are issued
      // once by payments-verify after this row exists (stored hashed only).
      await admin.from('contact_unlocks').upsert(
        {
          payment_id: payment.id,
          provider_id: payment.provider_id,
          user_id: payment.user_id,
          guest_session_id: payment.user_id ? null : payment.guest_session_id,
          channel: ((payment.metadata as { channel?: string } | null)?.channel as 'whatsapp' | 'call' | 'both') ?? 'both',
          amount_minor: payment.amount_minor,
          currency: payment.currency,
          unlocked_at: now,
        },
        { onConflict: 'payment_id', ignoreDuplicates: true }
      );
    }
  }

  await admin
    .from('paystack_webhook_events')
    .update({ status: 'processed', processed_at: now })
    .eq('id', inserted.id);

  return json(request, { ok: true, data: { processed: true } });
});
