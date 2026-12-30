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

1. Read the RAW request body BYTES (`request.arrayBuffer()`) before any JSON
   parsing. The HMAC covers these exact bytes.
2. Verify the signature (`verifyPaystackWebhook`):
   - Modern `Paystack-Signature` header, when present:
     `t=<unix>,v1=whk_<key-id>:<hex>[,v1=whk_<key-id>:<hex>...]`.
     - Timestamp `t` is required. Reject timestamps outside 300 seconds
       (`PAYSTACK_WEBHOOK_TOLERANCE_SECONDS`, clamped to 300).
     - Every `v1` value is split at its first colon into the `whk_` key
       identifier and the 128-character hexadecimal signature.
     - Verify HMAC-SHA512 over `<timestamp>.<raw body bytes>` using the full
       `PAYSTACK_WEBHOOK_SECRET` (`whsec_...`) as the key.
     - Every `v1` candidate is checked with constant-time comparison, so
       multiple signatures work during secret rotation.
     - Modern signatures never use `PAYSTACK_SECRET_KEY`. If the modern header
       is present but invalid, the request is rejected without downgrading to
       the legacy header.
   - Legacy `x-paystack-signature`, only when the modern header is absent:
     HMAC-SHA512 of the raw body using `PAYSTACK_SECRET_KEY`, constant time.
   - Reject unsigned, malformed, stale, tampered and unconfigured events with 401.
3. Unverified deliveries are logged to `paystack_webhook_security_events` via
   the service-role `log_webhook_security_event()` RPC. Only the claimed event
   type, payload SHA-256, candidate reference (marked unverified), signature
   scheme, verification result, failure reason, timestamps, status and attempt
   count are stored. Raw bodies, full signature headers, key identifiers,
   secrets and customer PINs are never stored. Identical failed payloads
   dedupe into `attempt_count`; the table is capped at 20,000 unique rows.
   Unverified events never change payment state.
4. For a verified event, compute SHA-256 of the raw bytes. Insert into
   `paystack_webhook_events` with `payload_sha256` unique, `signature_verified`
   true and `verification_result = 'verified'`. No raw signature header is
   stored. If the insert conflicts, it is a replay/retry: increment
   `duplicate_count`, set `last_duplicate_at`, and return 200 without
   reprocessing.
5. Handle `charge.success`, `charge.failed`, `charge.abandoned`,
   `charge.reversed`, `charge.pending` and `refund.processed`. Other events are
   stored with status `ignored`.
6. Find the payment by `data.reference` inside `finalize_payment()`:
   - `data.reference` must equal `payments.reference`
   - `data.amount` must equal `payments.amount_minor`
   - `data.currency` must equal `payments.currency` (case-insensitive `KES`)
   On mismatch mark the payment `failed` (only if still `pending`) and log the
   event as failed. Never unlock.
7. Idempotent finalize (row lock `SELECT ... FOR UPDATE`):
   - `pending -> successful` happens exactly once and sets `verified_at`.
   - Creates exactly one `contact_unlocks` row per successful payment.
   - Repeated or simultaneous webhook/verify requests return
     `already_finalized` and create no second unlock.
   - A `reversed` successful payment becomes `reversed` and its guest unlock
     token hash is cleared; contact access is denied.
8. Mark the webhook event `processed` (or `failed` / `ignored`) with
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
- Configure the webhook URL in the Paystack Dashboard (live mode):
  `https://evcfdrcnvnioiawvujsq.supabase.co/functions/v1/paystack-webhook`.
- Create the webhook signing secret in the Paystack Dashboard under
  Developers -> API configuration -> Webhook signing secret, then save it in
  Supabase Dashboard -> project `evcfdrcnvnioiawvujsq` -> Edge Functions ->
  Secrets as `PAYSTACK_WEBHOOK_SECRET`. Do not paste the value into chat or
  commit it.

## 7. Admin payment operations (Phase 4)

Migration `0022_phase4_payment_operations.sql` adds:

- `platform_settings.live_checkout_enabled` (default true).
  `payments-create-guest-unlock` rejects only NEW checkout requests with
  `503 CHECKOUT_DISABLED` when it is false. `payments-verify`, the webhook and
  `unlock-provider-contact` are unaffected, so existing paid customers keep
  access and pending payments can still finalize.
- `paystack_webhook_security_events` for rejected/unverified deliveries.
- Service-role-only RPCs behind `admin-manage`: payment listing/search/date
  filters/pagination, webhook history, contact-unlock history, payment audit
  history, payment summary and unverified-event logging.

Admin dashboard (Payments & unlocks tab, `AdminPaymentsDashboard`):

- Summary cards: successful, pending, failed, expired, reversed and total KES
  collected.
- Transaction table: reference, masked provider/payer identity, date, amount,
  payment status, M-PESA status, verification result, unlock status, action.
- Reconcile button calls `admin-manage` action `reconcile_payment`: the server
  verifies with Paystack `/transaction/verify/:reference`, checks exact
  reference/amount/currency and finalizes only through `finalize_payment()`.
  An administrator can never manually mark an unverified payment successful.
- Webhook history: verified vs unverified source, signature result/failure
  reason, duplicate count or attempt count, processing note. Unverified
  references are labelled as unverified claims.
- Contact-unlock history: authorization active/revoked, token issued boolean
  (never the hash or token).
- Payment audit log: `payment.reconcile` and
  `payment_settings.checkout_changed`, plus other payment-related actions.
- Live checkout control shows `enabled`, `disabled` or `blocked` when
  `PAYSTACK_SECRET_KEY` or `PAYSTACK_WEBHOOK_SECRET` is missing. New checkout
  also returns `503 PAYMENT_CONFIGURATION_INCOMPLETE` until both secret names
  are configured.

All admin responses are masked server-side; raw provider contacts, payer email
or phone numbers, guest sessions, unlock tokens/hashes, metadata and signature
headers are never returned to the browser.
