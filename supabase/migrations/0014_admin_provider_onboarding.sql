-- ============================================================================
-- TrustMatePlus — 0014 Administrator-controlled provider onboarding
-- Public provider applications without an account, richer application data,
-- administrator-created provider profiles without login, separate lifecycle
-- states (suspend / archive / deletion request / permanent delete), and
-- server-only submission rate limiting.
--
-- Additive only: existing profiles, applications, locations (914 rows),
-- payments, bookings and audit logs are preserved.
-- ============================================================================

-- Application status: add archived for applications that are filed away.
alter type public.application_status add value if not exists 'archived';

-- ---------------------------------------------------------------------------
-- 1. Provider applications: public submission fields and reference
-- ---------------------------------------------------------------------------
alter table public.provider_applications
  add column if not exists reference text,
  add column if not exists whatsapp_private text not null default '',
  add column if not exists short_bio text not null default '',
  add column if not exists interests text[] not null default '{}',
  add column if not exists languages text[] not null default '{}',
  add column if not exists minimum_booking_duration text not null default '',
  add column if not exists daily_rate_kes numeric(12, 2) not null default 0
    check (daily_rate_kes >= 0),
  add column if not exists additional_rates jsonb not null default '[]'::jsonb,
  add column if not exists available_days text[] not null default '{}',
  add column if not exists available_hours text not null default '',
  add column if not exists preferred_booking_arrangements text not null default '',
  add column if not exists publication_consent boolean not null default false,
  add column if not exists platform_rules_confirmed boolean not null default false,
  add column if not exists media_rights_confirmed boolean not null default false,
  add column if not exists source text not null default 'public_form'
    check (source in ('public_form', 'account', 'admin')),
  add column if not exists internal_notes text,
  add column if not exists archived_at timestamptz,
  add column if not exists phone_hash text,
  add column if not exists ip_hash text;

-- Email is optional for public applications.
alter table public.provider_applications alter column email drop not null;
alter table public.provider_applications alter column email set default '';

-- Rate limiting / duplicate detection helper columns are server-only.
create index if not exists provider_applications_reference_idx
  on public.provider_applications (reference);
create index if not exists provider_applications_phone_hash_idx
  on public.provider_applications (phone_hash);
create index if not exists provider_applications_submitted_idx
  on public.provider_applications (submitted_at desc);

create sequence if not exists public.provider_application_reference_seq start 100001;

update public.provider_applications
set reference = 'TMP-APP-LEG-' || upper(left(replace(id::text, '-', ''), 12))
where reference is null;

alter table public.provider_applications
  alter column reference set default (
    'TMP-APP-' || lpad(nextval('public.provider_application_reference_seq')::text, 6, '0')
  );
alter table public.provider_applications alter column reference set not null;

create unique index if not exists provider_applications_reference_uidx
  on public.provider_applications (reference);
grant usage, select on sequence public.provider_application_reference_seq to service_role;

-- ---------------------------------------------------------------------------
-- 2. Provider profiles: onboarding fields, admin-managed ownership, lifecycle
-- ---------------------------------------------------------------------------
alter table public.provider_profiles
  add column if not exists source_application_id uuid
    references public.provider_applications (id) on delete set null,
  add column if not exists ownership_type text not null default 'administrator_managed'
    check (ownership_type in ('administrator_managed', 'provider_account')),
  add column if not exists short_bio text not null default '',
  add column if not exists minimum_booking_duration text not null default '',
  add column if not exists daily_rate_kes numeric(12, 2) not null default 0
    check (daily_rate_kes >= 0),
  add column if not exists additional_rates jsonb not null default '[]'::jsonb,
  add column if not exists available_days text[] not null default '{}',
  add column if not exists available_hours text not null default '',
  add column if not exists preferred_booking_arrangements text not null default '',
  add column if not exists archived_at timestamptz,
  add column if not exists deletion_requested_at timestamptz,
  add column if not exists deletion_requested_by uuid
    references public.profiles (id) on delete set null;

update public.provider_profiles
set ownership_type = 'provider_account'
where owner_user_id is not null and ownership_type = 'administrator_managed';

create index if not exists provider_profiles_source_application_idx
  on public.provider_profiles (source_application_id);
create index if not exists provider_profiles_archived_idx
  on public.provider_profiles (archived_at);

-- ---------------------------------------------------------------------------
-- 3. Preserve booking history when a provider is permanently deleted.
--    Bookings are not financial transaction records; payments are kept and
--    already use ON DELETE SET NULL for provider_id.
-- ---------------------------------------------------------------------------
alter table public.bookings alter column provider_id drop not null;
alter table public.bookings drop constraint if exists bookings_provider_id_fkey;
alter table public.bookings
  add constraint bookings_provider_id_fkey
  foreign key (provider_id) references public.provider_profiles (id) on delete set null;

-- ---------------------------------------------------------------------------
-- 4. Server-only application submission rate limiting.
--    Stores only SHA-256 hashes, never raw IP addresses or phone numbers.
-- ---------------------------------------------------------------------------
create table if not exists public.provider_application_rate_limits (
  id bigserial primary key,
  kind text not null default 'submission'
    check (kind in ('submission', 'validation_failure')),
  ip_hash text,
  phone_hash text,
  reference text,
  created_at timestamptz not null default now()
);

create index if not exists provider_application_rate_limits_ip_idx
  on public.provider_application_rate_limits (ip_hash, created_at desc);
create index if not exists provider_application_rate_limits_phone_idx
  on public.provider_application_rate_limits (phone_hash, created_at desc);
create index if not exists provider_application_rate_limits_time_idx
  on public.provider_application_rate_limits (created_at);

alter table public.provider_application_rate_limits enable row level security;
revoke all on table public.provider_application_rate_limits from public, anon, authenticated;
grant select, insert, delete on table public.provider_application_rate_limits to service_role;
grant usage, select on sequence public.provider_application_rate_limits_id_seq to service_role;

-- Keep server-only tables locked as new objects are added later.
grant select, insert, update, delete on table public.provider_application_rate_limits to service_role;
