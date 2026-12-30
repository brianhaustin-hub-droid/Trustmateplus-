# TrustMatePlus — Backend Architecture and Integration Plan

Status: Phase 2 auth is connected to the official Supabase project
`evcfdrcnvnioiawvujsq`. Migrations `0001`-`0013` are applied, email/password
auth is live, and the 914 Kenyan locations are imported. Edge Functions, R2,
Paystack, Google OAuth and media uploads are not deployed or connected yet.

## 1. Technology decisions

| Area | Decision |
| --- | --- |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth: email, Google OAuth, password recovery |
| Server logic | Supabase Edge Functions (Deno) for secure server-side work |
| File storage | Cloudflare R2 ONLY (S3-compatible API), public + private buckets |
| Payments | Paystack Kenya M-PESA (one-time KES 100 contact unlock, guest-first) |
| Removed | Supabase Storage, FileMoon, Byse, Bunny Storage, Bunny Stream |

Cloudflare R2 is the exclusive media store. Supabase keeps database records and
authentication only. The browser never receives R2 or Paystack secret keys.

## 2. Supabase architecture

- `auth.users` is managed by Supabase Auth.
- A trigger (`handle_new_user`) creates a `profiles` row and gives every new
  signup the `customer` role in `user_roles`.
- Admin roles are never self-assigned. Role changes go through the protected
  `public.admin_assign_role()` function (admin caller only) or the service
  role. The first admin is bootstrapped from the Supabase SQL editor.
- All application tables live in schema `public` with Row Level Security on.
- Edge Functions use the service role only after verifying the caller's JWT and
  role. Guest endpoints verify a guest session header or a Paystack signature.

How the frontend will talk to the backend:

- Auth: Supabase Auth client (public anon key only).
- Reads: Supabase PostgREST under RLS (`src/services/contracts/index.ts`).
- Sensitive writes: Edge Functions (`src/services/apiClient.ts`).
- Media upload/download: Edge Functions issue short-lived URLs to Cloudflare R2.

Service layer separation (already scaffolded):

| Interface | Frontend files | Backend owner |
| --- | --- | --- |
| Auth service | `src/services/authService.ts` | Supabase Auth |
| Database service | `src/services/storage.ts` (local) | Supabase PostgreSQL |
| Media storage service | `src/services/mediaStorageService.ts` | Edge Functions + Cloudflare R2 |
| Payment service | `src/services/paymentService.ts` | Edge Functions + Paystack |
| Booking service | `src/context/AppContext.tsx` (local) | Edge Functions + PostgreSQL |
| Location service | `src/services/locationService.ts` | `locations` table |

Stable interfaces live in `src/services/contracts/index.ts`. No interface imports
a vendor SDK, so a provider can be replaced without UI changes.

## 3. Database tables

Migrations are in `supabase/migrations/` (run in name order).

| Table | Purpose |
| --- | --- |
| `profiles` | One row per auth user: names, email, status, city, private phone, linked provider |
| `user_roles` | Roles `customer`, `provider`, `admin`; unique per user |
| `locations` | 914 Kenyan locations (47 counties, 592 towns, 275 neighbourhoods), same IDs |
| `categories` | Service categories (Dinner, Event, Travel, Social, Cultural, Networking) |
| `video_categories` | Admin-created video categories, separate from service categories |
| `provider_profiles` | Public listing data, consent, verification, listing status (no private phone/email columns) |
| `provider_private_contacts` | Private phone, WhatsApp, legal name and email; no anonymous read; released only by the unlock function |
| `guest_sessions` | Server-issued guest session tokens stored as SHA-256 hashes with expiry |
| `provider_profile_categories` | Provider ↔ service category link |
| `provider_applications` | Provider applications with consent and adult confirmation |
| `provider_application_categories` | Application ↔ service category link |
| `provider_availability` | One availability row per provider per date |
| `media_assets` | Media metadata for R2 objects: bucket, object key, status, consent |
| `media_upload_sessions` | Presigned single/multipart upload tracking, expiry and parts |
| `payments` | Guest and customer payments, Paystack reference, amount in minor units |
| `contact_unlocks` | One unlock per verified payment, with user or guest session |
| `paystack_webhook_events` | Webhook audit trail, unique payload hash for replay protection |
| `bookings` | Customer or guest booking requests and status |
| `safety_reports` | User or guest safety reports |
| `notifications` | Per-user notifications |
| `platform_settings` | Single row: fees, feature flags, content, storage quota and thresholds |
| `admin_audit_logs` | Append-only record of administrator actions |
| `storage_usage_snapshots` | R2 usage reports and 70/85/95% warnings |

Notes:

- The KES 100 fee is stored in `platform_settings.contact_unlock_fee_kes`. A
  helper `current_contact_unlock_fee_minor()` returns 10000 (smallest unit).
- `payments.amount_minor` and `currency` are validated on the server and in the
  webhook. The browser never supplies the amount.
- `media_assets` has a check constraint: only `published` + `published` media
  may sit in the public bucket.
- All foreign keys use `on delete cascade`, `set null`, or `restrict` as
  appropriate. Indexes cover ownership, status, dates and search fields.
- The location seed is generated from the existing TypeScript dataset. Run
  `bun run scripts/export-locations-sql.ts` to regenerate
  `supabase/migrations/0010_seed_locations.sql`. It is idempotent.

## 4. Row Level Security summary

Full policies: `supabase/migrations/0008_rls_policies.sql`.

| Role | Grants |
| --- | --- |
| Public / guest | Read active categories, active video categories, active approved public locations (boundary-review rows hidden), published provider profiles (no private contact columns), availability and published media metadata. Read platform settings (public content only). Never reads `provider_private_contacts`, `guest_sessions`, payments, unlocks or bookings. |
| Customer | Own profile (read/update), own roles (read), own applications, own payments, own unlocks, own bookings, own notifications (read/mark read), own saved safety reports create/read. |
| Provider | Own provider profile (read/update, guarded columns), own profile categories, own availability, own media metadata, own provider bookings, own notifications. Cannot change verification, listing status, ownership or consent fields. |
| Administrator | Full access to directory, categories, providers, applications, media metadata, reports, settings, bookings and audit logs through protected server functions. Admin flag itself cannot be self-granted. |
| Service role only | Writes to `payments`, `contact_unlocks`, `paystack_webhook_events`, `media_assets`, `media_upload_sessions`, `notifications`, `admin_audit_logs`, `storage_usage_snapshots`, `guest_sessions`. Private contact writes go through `provider-profile-manage` / `admin-manage` (service role); providers read only their own private contact row. |

Trigger `guard_provider_profile_privileged_fields` blocks non-admin changes to
verification, listing, ownership, claim, consent and view-count fields.

## 5. Cloudflare R2 bucket architecture

Details and setup steps: `docs/R2_BUCKET_SETUP.md`.

Two buckets:

- `CLOUDFLARE_R2_BUCKET_PUBLIC` — approved, published media only. Served by a
  Cloudflare-managed custom domain (`CLOUDFLARE_R2_PUBLIC_DOMAIN`), never
  `r2.dev`.
- `CLOUDFLARE_R2_BUCKET_PRIVATE` — all new uploads, drafts, applications,
  pending review, rejected/archived files, video originals and thumbnails before
  approval. No public access and no public domain.

Object path convention (generated IDs only, no emails, phones, names):

```
public/providers/{providerId}/profile/{assetId}.webp
public/providers/{providerId}/gallery/{assetId}.webp
public/providers/{providerId}/videos/{assetId}.mp4
public/categories/{assetId}.webp
private/applications/{applicationId}/{assetId}
private/providers/{providerId}/pending/{assetId}.webp
private/videos/{providerId}/originals/{assetId}.mp4
private/providers/{providerId}/thumbnails/{assetId}.webp
```

All uploads go to the private bucket first. `media-moderate` (admin only) copies
approved media into the public bucket and updates the metadata.

## 6. Secure browser upload flow

1. Browser asks `media-presign-upload` for an upload. It sends file name, MIME
   type, size, kind and target provider/application.
2. The function verifies the user JWT, checks provider ownership (or admin),
   checks extension + MIME match, checks size limits, and checks the R2 quota
   warning level.
3. The function creates a `media_assets` row (`uploading`, private bucket) and a
   `media_upload_sessions` row.
4. The function signs a short-lived presigned `PUT` URL (300 s default), or for
   large videos signs multipart part URLs (8 MB parts).
5. Browser uploads directly to R2 with that URL. No R2 key ever reaches the
   browser.
6. Browser calls `media-complete-upload`. The server confirms the object and sets
   `uploaded` or `pending_review`.
7. Admin approves with `media-moderate`. Only `publish` copies the object to the
   public bucket and sets `published`.

File validation happens both before signing and again at completion. CORS on
both buckets allows only the TrustMatePlus website origins.

## 7. Public and private media separation

- Media states: `draft`, `uploading`, `uploaded`, `pending_review`, `approved`,
  `published`, `rejected`, `archived`.
- RLS exposes media metadata publicly only when `bucket = 'public'`,
  `lifecycle_status = 'published'` and `publication_status = 'published'`.
- Private media is reachable only through short-lived signed URLs from the
  backend after ownership or admin checks.
- `media_assets.public_url` is built from `CLOUDFLARE_R2_PUBLIC_DOMAIN` +
  object key. Do not store or return `r2.dev` links.
- Originals stay in `original_object_key`; deleting or archiving public copies
  does not remove the original without an explicit admin hard delete.

## 8. Video playback

- Cloudflare R2 stores objects only. It does not transcode video and does not
  create adaptive HLS/DASH streams.
- Phase 1 playback: published MP4 files from the public bucket through the
  custom domain. The browser `<video>` element uses HTTP range requests; R2 and
  Cloudflare cache support range responses, so seeking works.
- Cache rules: long immutable cache on versioned/unique keys (assets use unique
  IDs), `Cache-Control: public, max-age=31536000, immutable` for public assets.
- The video adapter (`getPlaybackUrl`) is a single interface, so a dedicated
  streaming provider can replace direct R2 MP4 playback later without UI work.
- Uploaded MOV/WEBM/M4V files should be converted to MP4 or limited to MP4 for
  publication. Do not claim adaptive streaming.

## 9. Paystack guest-first M-PESA checkout

Details and test cases: `docs/PAYSTACK_WEBHOOKS.md`.

1. Guest calls `guest-session-create` once. The server returns a random
   256-bit guest session token and stores only its SHA-256 hash in
   `guest_sessions` (short expiry). The browser sends the token as the
   `x-guest-session` header; a predictable localStorage ID is not accepted.
2. Guest clicks WhatsApp/Call unlock. The browser sends `providerId`, guest
   email, Kenyan M-PESA phone and the guest session token to
   `payments-create-guest-unlock`.
3. Server reads the KES 100 fee from `platform_settings` (10000 minor units),
   creates a `pending` payment row with a 180-second window, and calls Paystack
   Charge API `POST /charge` with `mobile_money: { phone, provider: "mpesa" }`.
4. A `pay_offline` response means the customer must approve the M-PESA prompt
   on their phone. No TrustMatePlus account is created.
5. Paystack sends a signed `charge.success` webhook to `paystack-webhook`.
6. The function verifies the timestamped `Paystack-Signature` or legacy
   `x-paystack-signature` HMAC SHA-512 signature on the raw body, stores the
   payload hash (unique, replay protection), verifies reference, amount and
   currency, and calls the shared SQL function `finalize_payment()` which
   updates the payment to `successful` only if still `pending` under a row lock
   and inserts one `contact_unlocks` row (unique on `payment_id`).
7. Browser polls `payments-verify` (which also verifies with Paystack and calls
   `finalize_payment()`). On first success for the same guest session, the
   server creates a one-time random 256-bit unlock token, stores only its
   SHA-256 hash in `contact_unlocks.unlock_token_hash`, and returns it once.
   `reissueUnlockToken: true` rotates the hash for safe recovery.
8. Browser calls `unlock-provider-contact` with the guest session token and
   `x-unlock-token`. The function requires a `successful` payment, matching
   provider and a matching token hash (or the authenticated owner), then reads
   phone/WhatsApp from `provider_private_contacts`.
9. A redirect or “success” screen alone never unlocks a contact.
10. A signed-in customer with a verified matching email can call
   `claim-guest-payments` to link past guest payments to the account.

Statuses supported: `pending`, `successful`, `failed`, `expired`, `reversed`.

## 10. API and Edge Function plan

All paths are relative to `/functions/v1/`. `verify_jwt` settings are in
`supabase/config.toml`.

| Function | Auth | Purpose |
| --- | --- | --- |
| Supabase Auth endpoints | Public | Registration, email verification, login, Google OAuth callback, password recovery |
| `guest-session-create` | Public | Issue server-generated guest session token (hashed in DB) |
| `media-presign-upload` | User JWT (provider owner/admin) | Validate file and create short-lived R2 upload URL(s) |
| `media-complete-upload` | User JWT (owner/admin) | Confirm upload, update media status |
| `media-delete` | User JWT (owner/admin) | Archive/delete media; admin hard delete |
| `media-moderate` | User JWT (admin) | Approve, publish, reject, archive; copies to public R2 |
| `payments-create-guest-unlock` | Guest session or user | Create payment server-side and start Paystack M-PESA |
| `payments-verify` | Guest session or user | Verify payment with Paystack, return status |
| `paystack-webhook` | Paystack HMAC signature | Receive and process payment events idempotently |
| `unlock-provider-contact` | Guest session or user | Release contact only after verified unlock |
| `bookings-create` | Guest session or user | Create real pending booking request |
| `bookings-update` | User JWT (customer/provider/admin) | Update booking status or cancel |
| `provider-applications-submit` | User JWT | Submit provider application for review |
| `provider-profile-manage` | User JWT (provider owner/admin) | Edit own profile fields; admin edits all |
| `provider-availability-manage` | User JWT (provider owner/admin) | Update own availability days |
| `admin-manage` | User JWT (admin) | Admin actions with audit log |
| `safety-report-submit` | Guest session or user | Submit safety report |
| `claim-guest-payments` | User JWT (verified customer) | Claim past guest transactions |

Registration, login, Google OAuth callback, email verification, contact
verification and password recovery are handled by Supabase Auth. Provider
application forms call `provider-applications-submit`; email/contact
verification state is stored in profiles/applications, never auto-granted.

## 11. Environment variables

Frontend template: `.env.example` (`VITE_` values only, public):
`VITE_APP_URL`, `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY`.

Backend template: `supabase/.env.example` (server secrets only):

- Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`
- Cloudflare R2: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`,
  `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET_PUBLIC`,
  `CLOUDFLARE_R2_BUCKET_PRIVATE`, `CLOUDFLARE_R2_ENDPOINT`,
  `CLOUDFLARE_R2_PUBLIC_DOMAIN`, `CLOUDFLARE_R2_REGION`
- Paystack: `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_SECRET_KEY`,
  `PAYSTACK_WEBHOOK_SECRET`, `PAYSTACK_BASE_URL`, `PAYSTACK_CALLBACK_URL`
- Origins and guest sessions: `APP_ORIGINS`, `APP_DEV_ORIGIN`,
  `GUEST_SESSION_TTL_HOURS`
- Media and quota: `MEDIA_PRESIGN_TTL_SECONDS`, `MEDIA_MULTIPART_PART_SIZE_MB`,
  `MEDIA_MAX_IMAGE_SIZE_MB`, `MEDIA_MAX_VIDEO_SIZE_MB`, `R2_QUOTA_GB`,
  `R2_WARNING_THRESHOLDS_PERCENT`, `STORAGE_USAGE_SYNC_SCHEDULE`

## 12. Storage cost and usage controls

- Initial tier: Cloudflare R2 Standard, 10 GB free allowance.
- Usage dashboard in `AdminStorageSettings` shows total, public and private
  bytes, image/video counts, upload/read operations and failed uploads.
- Warnings at 70%, 85% and 95% of the quota. The backend records snapshots in
  `storage_usage_snapshots`.
- No automatic purchase of extra storage. Admins review usage before uploading.
- Original uploads stay recoverable in the private bucket.

## 13. Migration files

| File | Contents |
| --- | --- |
| `0001_extensions_and_enums.sql` | Extensions and enum types |
| `0002_profiles_and_roles.sql` | Profiles, roles, signup trigger, admin role function |
| `0003_locations_categories.sql` | Locations, categories, video categories |
| `0004_providers_and_applications.sql` | Provider profiles, applications, availability |
| `0005_media_assets.sql` | Media metadata, upload sessions, constraints |
| `0006_payments_bookings_unlocks.sql` | Payments, contact unlocks, webhook events, bookings |
| `0007_safety_settings_audit_storage.sql` | Settings, reports, notifications, audit, usage |
| `0008_rls_policies.sql` | All Row Level Security policies |
| `0009_seed_platform_settings.sql` | Settings singleton, 6 service categories, empty video categories |
| `0010_seed_locations.sql` | Generated seed of all 914 Kenyan locations |
| `0011_security_hardening.sql` | Private contacts table, guest sessions, payment/unlock triggers, moderation reviewer check, location policy tightening, function EXECUTE lockdown, first-admin bootstrap |
| `0012_auth_accounts.sql` | Phase 2 auth: profile username/forced-password/auth-method fields, protected username-phone login identities, login rate-limit events, profile privilege guards, active/ready account RLS helpers, session revocation function |
| `0013_table_privileges.sql` | Explicit Data API table/sequence grants matching existing RLS policies; service-only tables stay revoked |

## 14. Remaining setup tasks (your action)

1. Supabase project setup is done: migrations `0001`-`0013` are applied to the
   official project. Do not re-run them. `node scripts/deploy-supabase-backend.mjs`
   was run: it set the Auth redirect URLs and password policy, the 3 Edge
   Function secrets, deployed the 11 ready functions and the endpoint checks
   passed. Rerun it after any function change; it is safe to rerun and never
   deploys the 8 unfinished functions. See `docs/AUTHENTICATION_PHASE2.md` for
   the exact settings. SMTP is still a dashboard step.
2. Create a Cloudflare account, the two R2 buckets, S3 API token, custom domain
   and CORS rules (see `docs/R2_BUCKET_SETUP.md`).
3. Create the Paystack Kenya account and get test keys. Register the webhook URL
   and secret (see `docs/PAYSTACK_WEBHOOKS.md`).
4. Save all backend secrets in the Supabase Dashboard → Edge Functions → Secrets.
   Save only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the frontend.
5. Configure Google OAuth in Supabase Auth and add the site and redirect URLs.
6. Finish the marked `TODO(connect R2)` SigV4 signing in `media-presign-upload`,
   `media-complete-upload`, `media-moderate`, `media-delete`, and the shared
   payment finalize helper. Deploy those unfinished functions only after they
   are ready (the setup script deploys only the 11 ready functions).
7. Create the first administrator safely: the chosen owner signs up first, then
   run `select public.bootstrap_first_admin('owner@your-domain.example');` in
   the Supabase SQL editor or with the service role. The function rejects
   callers other than the database owner/service role, refuses to run when an
   admin already exists, creates no accounts and uses no hardcoded email. After
   that, assign roles only through `admin_assign_role`.
8. Wire the frontend adapters to the contracts and test with Paystack test mode
   and a staging R2 bucket before going live.

Local SQL validation (PGlite, no Docker required) is in `scripts/db-validation/`:
`PGLITE_DIR=/tmp/pgtest node scripts/db-validation/run-validation.mjs` applies all
13 migrations and runs 181 schema, seed, RLS, auth-account and constraint checks.
See `docs/AUTHENTICATION_PHASE2.md` for Supabase Auth setup and limitations.

## 15. Risks and limitations

- R2 does not transcode or make adaptive streams. Direct MP4 playback depends on
  browser codec support; MOV/WEBM files may not play in every browser.
- R2 free tier is limited (10 GB storage; operation allowances also apply). Video
  files consume it quickly. The 70/85/95% warnings are advisory only.
- `unlock-provider-contact` exposes phone numbers after payment. Rate-limit this
  endpoint and log access to reduce abuse.
- RLS alone cannot restrict columns. Sensitive writes therefore go through Edge
  Functions, and a trigger guards provider privileged columns.
- Guest access relies on a browser-stored guest session ID. Someone with the same
  session ID and a successful payment can view the unlocked contact. Treat the
  session ID as a bearer token and do not use it in URLs.
- Paystack webhooks can arrive late or twice. Idempotency is enforced by the
  payment status transition and unique constraints; reconciliation jobs should
  still check pending payments older than 30 minutes.
- Email deliverability for Supabase Auth depends on SMTP configuration.
- Auth and profiles are now backed by Supabase. Most directory, booking and
  payment flows still use localStorage until their Edge Functions are deployed.
