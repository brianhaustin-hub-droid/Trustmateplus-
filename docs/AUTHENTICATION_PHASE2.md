# Phase 2 — Authentication and Account Management

This document describes the TrustMatePlus Supabase authentication integration.
No R2, Paystack, FileMoon, Bunny or Firebase features are connected.

## Browser configuration (public values only)

The browser client uses only:

- `VITE_SUPABASE_URL` — Supabase project URL.
- `VITE_SUPABASE_ANON_KEY` — publishable / anon key.

`vite.config.ts` fills these from `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY` if present. As a fallback it reads the non-`VITE_`
project file values `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` /
`UPABASE_PUBLISHABLE_KEY` (the saved project secret spelling). It never reads
or exposes `SUPABASE_SECRET_KEY`, `DATABASE_URL` or any server secret. A key
that starts with `sb_secret_` is rejected.

Server-only Edge Function secrets (Supabase Dashboard → Edge Functions →
Secrets): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
Do not copy the service-role key into any `VITE_` variable.

## Database migration

`supabase/migrations/0012_auth_accounts.sql` adds:

- `profiles.username`, `profiles.must_change_password`,
  `profiles.auth_method`, `profiles.deactivation_requested_at`.
- `provider_login_identities` (username → phone mapping, RLS on, no anon or
  authenticated access, service role only).
- `auth_login_attempts` (hashed username/IP failure counters for rate limiting).
- Profile privilege guard trigger (users cannot change username, status,
  auth method, linked provider, email or the forced-password flag directly).
- Active/ready account helpers used by RLS (`is_admin`, `is_provider_owner`)
  so suspended accounts and accounts that must change their password lose
  privileged access at the database level.
- `admin_revoke_user_sessions(uuid)` (service role only; deletes
  `auth.sessions` rows).

The existing `profiles.status` column (account status enum) remains the account
status field.

## Email/password authentication

Implemented with Supabase Auth in `src/services/authService.ts`:

- Registration: full name, email, password, confirm password, city, account
  type (customer or provider applicant), adult 18+ confirmation, Terms and
  Privacy consent. New accounts always receive the `customer` role from the
  database trigger. Provider applicants must submit an application and wait
  for administrator approval.
- Email verification: Supabase confirmation email with PKCE callback to
  `/?auth_callback=1`. The callback exchanges the code for a session.
- Login, logout, session restore, token refresh and auth-state detection.
- Password recovery: `resetPasswordForEmail`; the recovery callback opens the
  reset-password screen. Recovery links are single-use and expire.
- Session persistence uses Supabase storage with a "Remember my session"
  switch (localStorage vs sessionStorage). Tokens refresh automatically.

## Administrator-created provider login accounts

1. The administrator opens **Admin Portal → Users → Create Provider Login
   Account**.
2. The `admin-manage` Edge Function (`create_provider_login`) validates the
   inputs, creates a Supabase Auth user with a phone identity (phone NOT
   confirmed), stores the username and phone in the protected
   `provider_login_identities` table, sets `must_change_password`, assigns the
   `provider` role and links the provider profile. It does not accept or store
   passwords in application tables and never logs them.
3. Login stays disabled until the administrator completes **Verify phone**.
   This separate action requires a verification method and a written note,
   calls Supabase Auth `phone_confirm: true`, marks the identity verified and
   writes an audit record.
4. The provider signs in with **username + password**. The public
   `auth-username-login` Edge Function resolves the username to the phone
   server-side, validates the password with Supabase Auth
   (`signInWithPassword({ phone, password })`), applies rate limiting
   (5 failures per username per 15 minutes; 20 per IP) and returns only the
   genuine Supabase session tokens. The phone number and user object are not
   returned. Unknown username, wrong password, unverified phone and disabled
   account return the same error.
5. On first login, `must_change_password` redirects the provider to the
   change-password screen. Protected dashboard routes and Edge Functions stay
   blocked until the server updates the password and clears the flag.

Administrator actions in `admin-manage`: reset temporary password, disable
login (Auth ban + session revocation + status suspended), reactivate, revoke
sessions and set role (blocked for own account; last admin cannot be demoted).
All actions write `admin_audit_logs`.

### Phone verification limitation

Supabase password sign-in with a phone number requires the **Phone** provider
to be enabled in Supabase Dashboard → Authentication → Providers. At the time
of this phase, the configured project reported `phone: false`. Phone-backed
username login will not work until Phone auth is enabled there. The
administrator attestation step above is the documented verification step; there
is no SMS OTP flow in this phase.

If neither an email nor a phone identity exists, no fallback password system is
implemented. Account creation stays unavailable.

## Google OAuth (prepared, not active)

`GOOGLE_AUTH_ENABLED = false` in `src/config/runtime.ts`. Selecting Google
shows "Google sign-in will be available soon." and never fakes a session. The
PKCE redirect (`/?auth_callback=1`) and callback handler are already in place.
To activate later: add Google credentials in Supabase Dashboard → Authentication
→ Providers, add the redirect URLs from `supabase/config.toml`, then set
`GOOGLE_AUTH_ENABLED = true`. No auth rewrite is needed.

## Ready Edge Functions to deploy

`supabase/config.toml` contains the `verify_jwt` settings. The deployment
script `scripts/deploy-supabase-backend.mjs` deploys only these 11 ready
functions:

| Function | `verify_jwt` |
| --- | --- |
| `guest-session-create` | `false` |
| `unlock-provider-contact` | `false` |
| `bookings-create` | `false` |
| `bookings-update` | `true` |
| `provider-applications-submit` | `true` |
| `provider-profile-manage` | `true` |
| `provider-availability-manage` | `true` |
| `safety-report-submit` | `false` |
| `admin-manage` | `true` |
| `account-manage` | `true` |
| `auth-username-login` | `false` |

These 8 unfinished functions stay undeployed: `media-presign-upload`,
`media-complete-upload`, `media-delete`, `media-moderate`,
`payments-create-guest-unlock`, `payments-verify`, `paystack-webhook` and
`claim-guest-payments`. The script never passes `--prune`, so it never deletes
other functions.

## Backend setup script

Run:

```bash
node scripts/deploy-supabase-backend.mjs
```

It reads `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`)
and `SUPABASE_ACCESS_TOKEN` from the environment. It does not print secret
values. Every step is safe to rerun.

1. **Auth settings** — sends one `PATCH` to the Management API
   `/config/auth` with these exact values, then reads `/config/auth` back and
   checks each value:
   - Site URL: `https://www.trustmateplus.ke`
   - Redirect allow list: `http://localhost:3000`,
     `http://localhost:3000/?auth_callback=1`,
     `https://www.trustmateplus.ke`,
     `https://www.trustmateplus.ke/?auth_callback=1`,
     `https://trustmateplus.ke`, `https://trustmateplus.ke/?auth_callback=1`
   - Email provider enabled; signup enabled; email confirmation required
   - Phone provider disabled; Google provider disabled
   - Password minimum length 10, with letters and digits required
2. **Edge Function secrets** — upserts only `APP_ORIGINS`
   (`https://www.trustmateplus.ke,https://trustmateplus.ke`),
   `APP_DEV_ORIGIN` (`http://localhost:3000`) and `GUEST_SESSION_TTL_HOURS`
   (`24`), then reads the secret list back and checks the names. Secret values
   are never printed. Supabase default secrets (`SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) are provided by Supabase
   and are not set by the script.
3. **Ready functions** — checks that `supabase/config.toml` has the expected
   `verify_jwt` value for each ready function, then deploys the 11 functions
   with `npx --yes supabase@3.8.0 functions deploy ... --remote=<ref> --use-api
   --jobs 4 --yes`. The CLI version is pinned.
4. **Function list check** — reads `/functions` and checks that each ready
   function exists with the expected `verify_jwt` value and is not removed.
5. **Endpoint checks** — checks that `guest-session-create` GET returns 405,
   `account-manage` POST without a user JWT returns 401, CORS preflight returns
   204 and allows `https://www.trustmateplus.ke` and `http://localhost:3000`,
   and CORS preflight returns 204 without an allow-origin header for an unknown
   origin. Each check retries for about 15 seconds so deployment and secret
   changes can apply.

### Token permissions

Save `SUPABASE_ACCESS_TOKEN` in Freebuff Settings → Project settings → Secrets.
Do not paste it in chat. A standard Supabase personal access token works. A
fine-grained token needs these permissions:

- `auth_config_read`, `auth_config_write`, `project_admin_write` (Auth settings)
- `edge_functions_secrets_read`, `edge_functions_secrets_write` (Edge secrets)
- `edge_functions_read`, `edge_functions_write` (function list and deploy)
- `projects_read` (Supabase CLI project read)

## Deployment status (official project)

- The official Supabase project is `evcfdrcnvnioiawvujsq`
  (`https://evcfdrcnvnioiawvujsq.supabase.co`).
- Migrations `0001`-`0012` were applied in order on a clean database.
  `0013_table_privileges.sql` was then added because fresh Supabase projects
  do not grant DML table privileges to `anon`/`authenticated`/`service_role`
  by default. It grants only the commands required by existing RLS policies
  and keeps the service-only tables revoked.
- Hosted Auth: email provider enabled, signup enabled, email confirmations
  required, phone provider disabled, Google disabled. Live email/password
  sign-in, RLS reads, token refresh, logout and profile guards were verified
  with a temporary confirmed email user; the user was deleted afterwards.
- Auth redirect URLs, password policy, phone/Google provider off, and email
  confirmation required are now set and confirmed by the script. SMTP
  delivery is still not configured or tested.
- Edge Function secrets `APP_ORIGINS`, `APP_DEV_ORIGIN` and
  `GUEST_SESSION_TTL_HOURS` are set and confirmed by name.
- The 11 ready Edge Functions are deployed and ACTIVE on the hosted project
  with the expected `verify_jwt` values. Endpoint checks pass: 405 for
  `guest-session-create` GET, 401 for `account-manage` POST without a user JWT,
  and CORS preflight 204 for both allowed origins with no allow-origin header
  for an unknown origin. The 8 unfinished functions stay undeployed.
- Probes created one test guest session row in the hosted database; it was
  deleted after the checks.
- All 19 functions pass `npx --yes deno check --node-modules-dir=none
  supabase/functions/*/index.ts` (Deno 2.9.10). The local PGlite database suite
  passes 181 checks with 0 failures.

## Remaining limitations

- Hosted functions were checked with endpoint probes only. Full actions with a
  disposable user are still to be tested.
- Phone auth is disabled in the hosted project, so administrator-created
  provider username login cannot work until the Phone provider is enabled.
- SMTP is not configured, so email confirmation and recovery links were not
  tested. They use PKCE, so the link should be opened in the same browser
  where the request started.
- Cloudflare R2 and Paystack functions remain unfinished and undeployed.
- Booking, payment, photo and video flows remain in their honest
  not-yet-connected state.
