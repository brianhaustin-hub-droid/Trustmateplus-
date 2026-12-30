# Edge Function Review (Phase 1 + Phase 2 + Phase 3)

All 19 functions pass `npx --yes deno check --node-modules-dir=none
supabase/functions/*/index.ts` with Deno 2.9.10. The Supabase CLI 3.8.0 runs
through `npx --yes supabase@3.8.0`. The 11 ready functions are deployed and
ACTIVE on the hosted project (`evcfdrcnvnioiawvujsq`); public endpoint probes
pass (405, 401 and CORS preflight 204). Full actions with a real user are not
tested yet.

Phase 3 completed the Paystack Kenyan M-PESA payment functions:
`payments-create-guest-unlock`, `payments-verify` and `paystack-webhook` use
the Charge API `mobile_money` object with `provider: "mpesa"`, the shared SQL
function `finalize_payment()` and timestamped/legacy webhook signature checks.
They are deployed and ACTIVE, but return `SERVICE_NOT_CONFIGURED` (501) until
`PAYSTACK_SECRET_KEY` and `PAYSTACK_WEBHOOK_SECRET` are added as server secrets.
`claim-guest-payments` still needs a separate security review. Unfinished R2
paths return 501/502, never fake success. Phase 2 added `auth-username-login` and
`account-manage` and expanded `admin-manage` user management. Details are in
`docs/AUTHENTICATION_PHASE2.md`.

| Function | Auth / verify_jwt | Classification | Notes |
| --- | --- | --- | --- |
| `guest-session-create` | public (false) | Ready for local testing | Issues 256-bit random token; stores SHA-256 hash in `guest_sessions`. Needs real Supabase local test. |
| `media-presign-upload` | user JWT | Depends on Cloudflare R2 / Requires implementation | Validates owner, MIME/extension and size, creates private `media_assets` + `media_upload_sessions`, returns 501 until SigV4 presign signing is finished. |
| `media-complete-upload` | user JWT | Depends on Cloudflare R2 / Requires implementation | Now fails closed until R2 env exists. Must complete multipart upload and HEAD-verify object before changing status. |
| `media-delete` | user JWT | Depends on Cloudflare R2 / Requires implementation | Soft-archive works on DB; R2 object delete must be added before hard delete. |
| `media-moderate` | user JWT, admin only | Depends on Cloudflare R2 (publish only) | Approve/reject/archive record `reviewed_by` and audit log. Publish returns 501 until private-to-public R2 copy exists. |
| `payments-create-guest-unlock` | public (false) | Deployed / needs Paystack test secrets | Server reads KES 100 from settings, validates/normalizes Kenyan phone, inserts pending payment with 180s window and calls Paystack Charge API `/charge` with `mobile_money` + `provider: "mpesa"`. Returns `pay_offline` as pending, never success. |
| `payments-verify` | public (false) | Deployed / needs Paystack test secrets | Authorizes guest session or user, verifies with Paystack `/transaction/verify/:reference`, validates reference/amount/currency, calls shared `finalize_payment()` and issues/rotates the hashed one-time guest unlock token for recovery. |
| `paystack-webhook` | Paystack signature (false) | Deployed / needs Paystack webhook secret | Reads raw body, verifies timestamped `Paystack-Signature` (tolerance + HMAC SHA-512 constant time) or legacy `x-paystack-signature`, replay-protects by payload hash, validates amount/currency/reference, calls shared `finalize_payment()` idempotently and records results for admins. |
| `unlock-provider-contact` | public (false) | Ready for local testing | Requires user JWT OR guest session + paid unlock token. Reads `provider_private_contacts` (admin/owner only) and releases numbers only for `contact_visibility = 'paid_unlock'` and a successful matching payment. |
| `bookings-create` | public (false) | Ready for local testing | Requires user JWT or valid guest session token. Creates pending booking only. |
| `bookings-update` | user JWT | Ready for local testing | Customer may cancel own booking; provider owner may accept/decline/complete; admin may update. |
| `provider-applications-submit` | user JWT | Ready for local testing | Always `pending_review`; consent/adult checks. |
| `provider-profile-manage` | user JWT | Ready for local testing | Owner fields only; privileged fields rejected by DB trigger. Private contact fields go to `provider_private_contacts` through service role. |
| `provider-availability-manage` | user JWT | Ready for local testing | Owner or admin only. |
| `admin-manage` | user JWT, admin only | Ready for local testing (Phase 2 user actions) | Implemented: create_provider (writes contacts table; no login), list_users, list_providers, create_provider_login, verify_provider_phone, reset_provider_password, disable_provider_login, reactivate_provider_login, revoke_sessions, set_user_role, set_user_status, update_settings, review_application, resolve_report, record_usage_snapshot. Other content/usage actions still TODO. |
| `auth-username-login` | public (false) | Ready for local testing / depends on Supabase Phone auth | Server-side username → phone lookup (service role), Supabase phone+password check, hashed rate limiting, uniform errors, returns only Supabase session tokens. Phone provider must be enabled in Supabase Auth settings. |
| `account-manage` | user JWT | Ready for local testing | Own-account actions: change_password (verifies current password, clears must_change_password after Auth confirms), finish_password_reset, request_deactivation. Never logs or stores passwords. |
| `safety-report-submit` | public (false) | Ready for local testing | Requires user JWT or valid guest session token. |
| `claim-guest-payments` | user JWT | Requires security review | Requires verified account email matching guest email. Consider also requiring the guest session token to prove possession, and handle an existing unlock for the same provider before moving `user_id`. |

## Common checks performed

- All functions using the service role call `requireUser` or `requireAdmin`
  first, or verify a guest session / Paystack signature.
- Guest endpoints no longer accept the old predictable `guest-...` localStorage
  ID. They require a server-issued random token resolved through
  `_shared/guest.ts`.
- No function returns R2 keys or Paystack secrets.
- No function writes private provider phone numbers into public rows.
- Unfinished R2 and Paystack paths return 501/502, not success.

## Remaining before full deployment

1. Test the deployed hosted functions with a disposable user (the setup
   script already set Auth settings, the 3 Edge Function secrets and deployed
   the 11 ready functions). Rerun `node scripts/deploy-supabase-backend.mjs`
   after any function change.
2. Test the ready functions locally with `supabase functions serve` and a
   disposable local database.
3. Implement R2 SigV4 signing (`media-presign-upload`, `media-complete-upload`,
   `media-delete`, `media-moderate` public copy).
4. Add Paystack test secrets and complete a real test-mode M-PESA transaction; see `docs/PAYSTACK_WEBHOOKS.md`.
5. Finish `admin-manage` actions and whitelist payload keys.
6. Review `claim-guest-payments` proof requirements.
