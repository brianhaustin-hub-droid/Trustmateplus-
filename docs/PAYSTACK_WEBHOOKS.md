# Paystack Webhook Handling and Guest M-PESA Flow

Reference: Paystack official Kenyan M-PESA integration
(`https://paystack.com/docs/payments/accept-mobile-money/` and
`https://paystack.com/docs/payments/webhooks/`). Do not implement direct
Safaricom Daraja STK Push. Do not connect live keys in this phase.

## 1. Payment rules

- Fee: KES 100 per provider contact unlock, read from
  `platform_settings.contact_unlock_fee_kes`. The client never sends the amount.
- Smallest currency unit: KES 100 = `amount: 10000`. `currency: "KES"`.
- Channel: `mobile_money` (M-PESA in Kenya).
- Guest-first: the payer supplies an email and optional phone. No customer auth
  account is created.
- Statuses: `pending`, `successful`, `failed`, `expired`.

## 2. Flow

0. Guest calls `POST /functions/v1/guest-session-create`. The server returns a
   random 256-bit token and stores only its SHA-256 hash in `guest_sessions`.
   The browser sends the token as `x-guest-session`. A predictable localStorage
   ID is rejected.
1. `POST /functions/v1/payments-create-guest-unlock`
   - Header: `x-guest-session: <server-issued token>`.
   - Body: `{ providerId, guestEmail, guestPhone?, channel }`.
   - Server resolves the hashed session, creates a `payments` row: unique
     `reference` (`TMP-...`), `amount_minor = 10000`, `currency = KES`,
     `status = pending`, `expires_at = now + 30 min`, guest fields,
     `guest_session_id`.
   - Server calls Paystack `/transaction/initialize` with server secret.
   - Returns `authorizationUrl`, `accessCode`, `reference`, `amountMinor`.
2. Browser opens Paystack Checkout and the customer approves the M-PESA prompt.
3. Paystack sends `POST /functions/v1/paystack-webhook` with
   `x-paystack-signature`.
4. Webhook verification and processing (below) marks the payment `successful` and
   creates the `contact_unlocks` row. DB triggers enforce status transitions,
   immutable amount/currency/reference/provider and unlock integrity.
5. Browser calls `POST /functions/v1/payments-verify` with `{ reference }` and
   the guest session token. On first success the server issues a one-time
   random unlock token, stores only its SHA-256 hash in
   `contact_unlocks.unlock_token_hash`, and returns it once.
6. Browser calls `POST /functions/v1/unlock-provider-contact` with
   `{ providerId }`, the guest session token and `x-unlock-token`. The server
   requires a successful matching payment AND the matching unlock token hash
   (or an authenticated owner session). It then reads phone/WhatsApp from
   `provider_private_contacts`, which anonymous users cannot read.

Never unlock contact from a browser redirect, URL parameter, or local state.

## 3. Webhook verification steps

In `supabase/functions/paystack-webhook/index.ts`:

1. Read the RAW request body as text before any JSON parsing.
2. Compute HMAC SHA-512 with `PAYSTACK_WEBHOOK_SECRET` and compare with the
   `x-paystack-signature` header in constant time (`verifyPaystackWebhookSignature`).
   Reject with 401 on mismatch.
3. Compute SHA-256 of the raw body. Insert into `paystack_webhook_events` with
   `payload_sha256` unique. If the insert conflicts, it is a replay/retry:
   return 200 without reprocessing.
4. Only handle `event = "charge.success"`. Other events are stored with status
   `ignored`.
5. Find the payment by `data.reference`. If missing, mark the event `failed` and
   return 200 (so Paystack stops retrying).
6. Verify all three values match the stored payment:
   - `data.reference === payments.reference`
   - `data.amount === payments.amount_minor`
   - `data.currency === payments.currency`
   On mismatch mark the payment `failed` (only if still `pending`) and log the
   event as failed.
7. Idempotent transition:
   - `UPDATE payments SET status='successful', verified_at=now()
     WHERE id = ? AND status = 'pending' RETURNING id`.
   - Only if a row was updated, insert `contact_unlocks` with `payment_id`
     unique (`onConflict: payment_id, ignoreDuplicates: true`).
8. Mark the webhook event `processed` with `processed_at`.

Concurrent duplicate webhooks are safe: only one update from `pending` wins and
the `contact_unlocks.payment_id` unique constraint prevents duplicates.

## 4. Failure and expiry handling

- `charge.failed` or verify status `failed`/`reversed`: set payment `failed`
  with `failed_reason` / `failure_code`.
- Pending payments older than `expires_at`: a scheduled job marks them
  `expired`. Do not create unlocks for expired payments.
- Amount/currency mismatch: fail the payment and alert admins. Never unlock.
- Unknown references: ignore and log; do not create records.

## 5. Testing (Paystack test mode)

1. Use test keys only: `PAYSTACK_SECRET_KEY=sk_test_...`, `PAYSTACK_PUBLIC_KEY=pk_test_...`.
2. Register the webhook URL in the Paystack Dashboard (test mode):
   `https://<project-ref>.supabase.co/functions/v1/paystack-webhook`.
3. Set `PAYSTACK_WEBHOOK_SECRET` to the same secret configured in Paystack.
4. Test M-PESA numbers provided by Paystack test mode. Confirm:
   - success creates one unlock and returns contact details;
   - callback-only visit without webhook does not unlock;
   - duplicate webhook returns 200 and creates no second unlock;
   - wrong signature returns 401;
   - wrong amount/currency fails the payment;
   - failed payment shows no contact details;
   - pending payment expires after 30 minutes.
5. Use Paystack's test webhook trigger to send `charge.success` and verify
   signature handling.

## 6. Security checklist

- `PAYSTACK_SECRET_KEY` and `PAYSTACK_WEBHOOK_SECRET` exist only in backend
  secrets. Only `PAYSTACK_PUBLIC_KEY` may appear in frontend config, and even
  that is not required if Paystack Checkout is opened by authorization URL.
- Never trust `amount`, `currency`, `status` from the browser.
- Never expose admin endpoints to guests.
- Log payment and unlock events. Rate-limit create/verify/unlock endpoints.
- Guest unlock tokens are random (256-bit), bound to the guest session and
  provider by database rows, stored hashed, and never derived from the payment
  reference. A guest cannot switch provider IDs or payment references to read
  another provider's contact details.
- Consider adding an HttpOnly/Secure cookie proxy for the guest session token
  when the frontend and Edge Functions share a site domain. Never put tokens in
  URLs or R2 object keys.
