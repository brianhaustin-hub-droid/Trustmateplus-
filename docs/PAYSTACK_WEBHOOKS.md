# Paystack Webhooks and Guest M-PESA Flow

Reference: Paystack official Kenyan M-PESA integration
(`https://paystack.com/docs/v2/ke/payments/channels/mpesa`,
`https://paystack.com/docs/payments/verify-payments/`,
`https://paystack.com/docs/payments/webhooks/`).
Do not implement direct Safaricom Daraja STK Push. Do not commit live keys.

## 1. Payment rules

- Fee: KES 100 per provider contact unlock, read from
  `platform_settings.contact_unlock_fee_kes` on the server. The client never
  sends or decides the amount.
- Smallest currency unit: KES 100 = `amount: 10000`. `currency: "KES"`.
- Channel: Paystack Charge API `mobile_money` object with `provider: "mpesa"`.
- Phone: validated Kenyan mobile number, normalized to E.164 (`+2547...`).
- Guest-first: the payer supplies an email and Kenyan phone. No customer auth
  account is created. Signed-in customers can use the same endpoints.
- Payment statuses: `pending`, `successful`, `failed`, `expired`, `reversed`.

## 2. Flow

0. Guest calls `POST /functions/v1/guest-session-create`. The server returns a
   random 256-bit token and stores only its SHA-256 hash in `guest_sessions`.
   The browser sends the token as `x-guest-session`. A predictable localStorage
   ID is rejected.
1. `POST /functions/v1/payments-create-guest-unlock`
   - Header: `x-guest-session: <server-issued token>` (or a signed-in JWT).
   - Body: `{ providerId, guestEmail, guestPhone, channel }`.
   - Server resolves the session, validates the Kenyan phone, reads the fee
     from `current_contact_unlock_fee_minor()`, creates a `payments` row:
     unique `reference` (`TMP-...`), `amount_minor = 10000`, `currency = KES`,
     `status = pending`, `expires_at = now + 180 seconds`.
   - Server calls Paystack Charge API: `POST https://api.paystack.co/charge`
     with `mobile_money: { phone, provider: "mpesa" }`.
   - A `pay_offline` (or `pay_pending` / `pending`) response is returned as a
     PENDING payment with a clear instruction and the 180-second window. It is
     never reported as successful.
2. Customer checks their phone and approves the M-PESA prompt with their PIN.
3. Paystack sends `charge.success` to `POST /functions/v1/paystack-webhook`.
4. `payments-verify` polls `GET /transaction/verify/:reference` from the server
   and validates reference, amount and currency. Both the webhook and verify
   endpoint call the shared SQL function `public.finalize_payment()`.
5. The browser calls `POST /functions/v1/payments-verify` with `{ reference }`
   and the guest session header. On first success the server issues a one-time
   random unlock token, stores only its SHA-256 hash in
   `contact_unlocks.unlock_token_hash`, and returns it once.
6. The browser calls `POST /functions/v1/unlock-provider-contact` with
   `{ providerId }`, the guest session token and `x-unlock-token`. The server
   requires a successful matching payment AND the matching unlock token hash
   (or an authenticated owner session). It then reads phone/WhatsApp from
   `provider_private_contacts`, which anonymous users cannot read.

Never unlock contact from a browser redirect, URL parameter, callback, or local
state. A callback-only visit returns `PAYMENT_REQUIRED` (402).

## 3. Webhook verification steps

In `supabase/functions/paystack-webhook/index.ts`:

1. Read the RAW request body as text before any JSON parsing.
2. Verify the signature (`verifyPaystackWebhook`):
   - Timestamped `Paystack-Signature` header (`t=<unix>,v1=<hex>` or `s=<hex>`):
     reject stale or future timestamps outside
     `PAYSTACK_WEBHOOK_TOLERANCE_SECONDS` (default 300 seconds), then verify
     HMAC SHA-512 in constant time.
   - Legacy `x-paystack-signature`: HMAC SHA-512 of the raw body, constant time.
   - Uses `PAYSTACK_WEBHOOK_SECRET`, with `PAYSTACK_SECRET_KEY` as fallback.
   - Reject unsigned, malformed, stale and tampered events with 401.
3. Compute SHA-256 of the raw body. Insert into `paystack_webhook_events` with
   `payload_sha256` unique. If the insert conflicts, it is a replay/retry:
   return 200 without reprocessing.
4. Handle `charge.success`, `charge.failed`, `charge.abandoned`,
   `charge.reversed`, `charge.pending` and `refund.processed`. Other events are
   stored with status `ignored`.
5. Find the payment by `data.reference` inside `finalize_payment()`:
   - `data.reference` must equal `payments.reference`
   - `data.amount` must equal `payments.amount_minor`
   - `data.currency` must equal `payments.currency` (case-insensitive `KES`)
   On mismatch mark the payment `failed` (only if still `pending`) and log the
   event as failed. Never unlock.
6. Idempotent finalize (row lock `SELECT ... FOR UPDATE`):
   - `pending -> successful` happens exactly once and sets `verified_at`.
   - Creates exactly one `contact_unlocks` row per successful payment.
   - Repeated or simultaneous webhook/verify requests return
     `already_finalized` and create no second unlock.
   - A `reversed` successful payment becomes `reversed` and its guest unlock
     token hash is cleared; contact access is denied.
7. Mark the webhook event `processed` (or `failed` / `ignored`) with
   `processing_note`, `payment_id`, `signature_scheme` and timestamp so
   administrators can review results.

## 4. Failure and expiry handling

- `charge.failed` / `charge.abandoned` / verify `failed` or `abandoned`: set
  pending payment to `failed` with `failed_reason` / `failure_code`.
- Pending payments past `expires_at` (180-second approval window): verify marks
  them `expired` when Paystack still reports pending. No unlock is created.
- Amount/currency/reference mismatch: fail the pending payment and log the
  event. Never unlock.
- Unknown references: log and ignore; do not create records.
- Reversed transactions: `reversed` pending becomes `failed`; `reversed`
  successful becomes `reversed` and loses authorization.

## 5. Safe recovery (browser lost the verification response)

- The browser saves the payment reference per provider
  (`trustmateplus_pending_payments_v1`) and stores the one-time unlock token in
  sessionStorage only.
- On reopening, the modal calls `payments-verify` with the same server-issued
  guest session token. If the payment succeeded and the token is missing, it
  calls again with `reissueUnlockToken: true`. The SQL function
  `issue_guest_unlock_token()` atomically rotates the stored hash so the old
  token stops working. No predictable localStorage ID is accepted as proof.
- Signed-in customers do not need a token: their verified session and matching
  successful `contact_unlocks` row are enough.

## 6. Security checklist

- `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET` and
  `SUPABASE_SERVICE_ROLE_KEY` exist only in server-side Edge Function secrets.
- Never trust `amount`, `currency`, `status` or phone from the browser.
- Never expose admin endpoints to guests.
- Guest unlock tokens are random (256-bit), bound to the guest session and
  provider by database rows, stored hashed, and never derived from the payment
  reference.
- `finalize_payment` and `issue_guest_unlock_token` are executable only by
  `service_role`; RLS has no client write policy for payments, unlocks or
  webhook events.
- Configure the webhook URL in the Paystack Dashboard:
  `https://<project-ref>.supabase.co/functions/v1/paystack-webhook`.
- Use Paystack test credentials first. Do not enable live keys until a real
  test transaction is verified end-to-end.
