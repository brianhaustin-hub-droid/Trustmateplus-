# Integration Testing Plan

Use staging/test resources only. Do not run these tests against production
data or live Paystack keys. Each section lists the expected result.

## 0. Local automated validation (already run in Phase 1)

Docker, the Supabase CLI and psql are not available in this VM. A PGlite
(PostgreSQL WASM) harness with Supabase auth/role shims is in
`scripts/db-validation/`:

```bash
PGLITE_DIR=/tmp/pgtest node scripts/db-validation/run-validation.mjs
bun run scripts/db-validation/location-parity.ts
PGLITE_DIR=/tmp/pgtest node scripts/db-validation/generate-db-types.mjs
```

The harness applies all 11 migrations and runs 150 checks covering seed
counts, hierarchy, RLS for anon/customer/provider/admin, private contact
isolation, guest session hashes, payment/unlock triggers, media constraints
and admin bootstrap. Re-run the same checks on a real Supabase local stack or
staging project before production.

Additional Phase 1 checks to repeat on staging:

| Test | Expected |
| --- | --- |
| `select * from provider_private_contacts` as anon | 0 rows or permission error |
| Guest calls `payments-create-guest-unlock` with old `guest-xxxx` value | 401 |
| Guest calls `unlock-provider-contact` with session token only | 401/402 |
| Guest calls `unlock-provider-contact` with another providerId | 402 |
| Guest calls `payments-verify` twice | unlock token returned once only |
| Set `contact_visibility = 'hidden'` | no contact numbers returned |
| First admin bootstrap by non-owner | 42501 error |

## 1. Pre-flight checks

| Check | Expected |
| --- | --- |
| Migrations apply in order on a fresh Supabase database | All 10 files succeed, no errors |
| `select count(*) from locations` | 914 |
| `select level, count(*) from locations group by level` | county 47, town 592, neighbourhood 275 |
| Rerun `0010_seed_locations.sql` | 0 new rows (idempotent, no duplicates) |
| `select * from platform_settings` | One row, `contact_unlock_fee_kes = 100`, `storage_provider = 'cloudflare_r2'` |
| `storage_provider` constraint | Any value other than `cloudflare_r2` is rejected |
| No Supabase Storage buckets created | Storage section stays empty |
| No FileMoon/Byse/Bunny secrets or config | None present |

## 2. Authentication and role tests

| Test | Expected |
| --- | --- |
| Email signup | `profiles` row created, `user_roles` = `customer` only |
| Attempt to insert `user_roles` row as customer | Blocked by RLS |
| Customer calls `admin_assign_role` | Error `Only an administrator can change user roles.` |
| Admin assigns `provider` role | Succeeds, audit log row created |
| Admin tries to change own role | Error `Administrators cannot elevate their own role.` |
| Suspended user | Cannot access protected endpoints (enforce in function checks) |

## 3. Row Level Security tests

Run with `anon`, `authenticated` customer, `authenticated` provider, and
`authenticated` admin roles.

| Test | Expected |
| --- | --- |
| Anon reads unpublished provider profile | No row |
| Anon reads published provider profile | Visible |
| Anon reads `media_assets` private/draft rows | No rows |
| Anon reads published public-bucket media | Visible |
| Provider A updates Provider B profile | 0 rows updated / blocked |
| Provider updates own `verification_status` | Trigger error 42501 |
| Provider updates own availability | Allowed |
| Customer reads another customer's bookings/payments | No rows |
| Customer inserts payment directly | Blocked (no policy) |
| Guest calls `unlock-provider-contact` without payment | 402 |
| Anon calls `admin-manage` | 403 |
| Provider calls `media-moderate` | 403 |

## 4. Cloudflare R2 media tests (staging bucket)

| Test | Expected |
| --- | --- |
| Presign image with wrong MIME/extension pair | 400 |
| Presign file over size limit | 400 |
| Presign for another provider's profile | 403 |
| Presign valid image | Short-lived URL, `bucket = private`, `lifecycle_status = uploading` |
| Upload with expired URL | R2 rejects |
| Complete upload | Status becomes `uploaded` or `pending_review` |
| Attempt public URL before publish | Not available |
| Admin approves then publishes | Object copied to public bucket, URL uses `CLOUDFLARE_R2_PUBLIC_DOMAIN` |
| Reject media | Stays private, status `rejected` |
| Delete/archive | Public copy removed, original still in private bucket |
| Multipart large video | Parts upload, complete succeeds, seek works in browser via range requests |
| CORS from disallowed origin | Browser upload blocked |

## 5. Storage usage and cost controls

| Test | Expected |
| --- | --- |
| Record snapshot below 70% | `warning_level = 0` |
| Record snapshot at 70%, 85%, 95% | `warning_level` stores the highest crossed threshold |
| Admin dashboard | Shows total/public/private bytes, counts, operations, failed uploads |
| No automatic purchase behavior | Only warnings are shown |

## 6. Guest payment tests (Paystack test mode)

| Test | Expected |
| --- | --- |
| Create guest unlock | Payment row `pending`, amount 10000 KES minor, no auth user created |
| Client sends different amount | Ignored; server fee used |
| Paystack success webhook | Payment `successful`, one `contact_unlocks` row, `verified_at` set |
| Duplicate webhook | 200, no second unlock, no state change |
| Invalid signature | 401 |
| Amount/currency mismatch | Payment failed, no unlock |
| Failed payment | No unlock; contact endpoint returns 402 |
| Callback URL visited without payment | Contact endpoint returns 402 |
| Verify endpoint | Returns authoritative status from database/Paystack |
| Unlock with same guest session | Returns phone/WhatsApp |
| Unlock with another session | 402 |
| Pending payment after expiry | Marked `expired` by job, no unlock |
| Verified customer claims guest payments with matching email | `claimed_by_user_id` set, unlock linked |
| Claim with different email | 403 |

## 7. Booking tests

| Test | Expected |
| --- | --- |
| Guest creates booking request | Pending booking stored with guest fields |
| Customer creates booking | Stored with `customer_user_id` |
| Provider accepts/declines | Status updated, customer notified |
| Customer cancels own booking | Status `cancelled`, cancellation fields set |
| Customer tries to accept own booking | 403 |
| Guest accesses another booking | Blocked |

## 8. Frontend regression tests

- Existing marketplace, provider profile, auth screens, dashboards, admin
  panels, location manager, media library and unlock modal still render.
- `npm run lint` (`tsc --noEmit`) passes.
- `npm run build` succeeds.
- No FileMoon, Byse, Bunny Storage, Bunny Stream or Supabase Storage options in
  active UI or service adapters.
- Storage settings shows Cloudflare R2 buckets and usage fields with 70/85/95%
  warnings.
