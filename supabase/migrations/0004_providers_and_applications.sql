-- ============================================================================
-- TrustMatePlus — 0004 Provider profiles, applications and availability
-- Admin-managed profiles may exist without a provider login account.
-- They require recorded provider consent and default to unverified.
-- ============================================================================

create table if not exists public.provider_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references public.profiles (id) on delete set null,
  managed_by_admin boolean not null default false,
  claim_invited boolean not null default false,
  claim_status text not null default 'unclaimed'
    check (claim_status in ('unclaimed', 'invited', 'claimed')),
  consent_status public.consent_status not null default 'pending',
  consent_recorded_at timestamptz,
  consent_recorded_by uuid references public.profiles (id) on delete set null,
  full_name_private text not null default '',
  display_name text not null,
  email_private text not null default '',
  phone_private text not null default '',
  whatsapp_private text not null default '',
  city text not null default '',
  neighborhood text,
  county_id text references public.locations (id) on delete set null,
  town_id text references public.locations (id) on delete set null,
  neighbourhood_id text references public.locations (id) on delete set null,
  public_map_enabled boolean not null default false,
  public_map_latitude double precision,
  public_map_longitude double precision,
  location_precision text not null default 'town'
    check (location_precision in ('neighbourhood', 'town', 'county')),
  tagline text not null default '',
  description text not null default '',
  experience text not null default '',
  interests text[] not null default '{}',
  languages text[] not null default '{}',
  hourly_rate_kes numeric(12, 2) not null default 0 check (hourly_rate_kes >= 0),
  event_rate_kes numeric(12, 2) not null default 0 check (event_rate_kes >= 0),
  avatar_url text not null default '',
  verification_status public.verification_status not null default 'unverified',
  verified_at timestamptz,
  verified_by uuid references public.profiles (id) on delete set null,
  listing_status public.listing_status not null default 'draft',
  application_status public.application_status not null default 'pending_review',
  availability_label text not null default 'By request'
    check (availability_label in ('Available this week', 'Limited availability', 'By request')),
  is_available_now boolean not null default false,
  profile_views integer not null default 0 check (profile_views >= 0),
  response_time_label text not null default 'New profile',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Admin-managed profiles never become verified without real review.
  constraint admin_managed_requires_consent_default check (
    managed_by_admin = false or consent_status in ('pending', 'granted', 'revoked')
  )
);

create index if not exists provider_profiles_owner_idx on public.provider_profiles (owner_user_id);
create index if not exists provider_profiles_listing_idx on public.provider_profiles (listing_status);
create index if not exists provider_profiles_verification_idx on public.provider_profiles (verification_status);
create index if not exists provider_profiles_county_idx on public.provider_profiles (county_id);
create index if not exists provider_profiles_town_idx on public.provider_profiles (town_id);
create index if not exists provider_profiles_neighbourhood_idx on public.provider_profiles (neighbourhood_id);

-- Ownership helper. Created here because it reads provider_profiles.
create or replace function public.is_provider_owner(p_provider_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null and exists (
    select 1 from public.provider_profiles p
    where p.id = p_provider_id and p.owner_user_id = p_user_id
  );
$$;

revoke all on function public.is_provider_owner(uuid, uuid) from public, anon;
grant execute on function public.is_provider_owner(uuid, uuid) to authenticated;

drop trigger if exists provider_profiles_set_updated_at on public.provider_profiles;
create trigger provider_profiles_set_updated_at
  before update on public.provider_profiles
  for each row execute function public.set_updated_at();

-- Guard privileged columns from non-admin profile updates.
create or replace function public.guard_provider_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Service role and admins may change everything. Direct client updates by a
  -- provider owner may not change moderation, verification or ownership fields.
  if auth.role() = 'service_role' or public.is_admin(auth.uid()) then
    return new;
  end if;

  if new.verification_status is distinct from old.verification_status
     or new.listing_status is distinct from old.listing_status
     or new.application_status is distinct from old.application_status
     or new.owner_user_id is distinct from old.owner_user_id
     or new.managed_by_admin is distinct from old.managed_by_admin
     or new.claim_status is distinct from old.claim_status
     or new.consent_status is distinct from old.consent_status
     or new.profile_views is distinct from old.profile_views
     or new.created_by is distinct from old.created_by
     or new.verified_at is distinct from old.verified_at
     or new.verified_by is distinct from old.verified_by then
    raise exception 'Only an administrator can change verification, listing, ownership or consent fields.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists provider_profiles_guard_privileged on public.provider_profiles;
create trigger provider_profiles_guard_privileged
  before update on public.provider_profiles
  for each row execute function public.guard_provider_profile_privileged_fields();

create table if not exists public.provider_profile_categories (
  provider_id uuid not null references public.provider_profiles (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  primary key (provider_id, category_id)
);

create index if not exists provider_profile_categories_category_idx
  on public.provider_profile_categories (category_id);

-- Provider applications ------------------------------------------------------
create table if not exists public.provider_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  full_name text not null,
  display_name text not null,
  email text not null,
  phone_private text not null,
  city text not null default '',
  neighborhood text,
  county_id text references public.locations (id) on delete set null,
  town_id text references public.locations (id) on delete set null,
  neighbourhood_id text references public.locations (id) on delete set null,
  description text not null default '',
  hourly_rate_kes numeric(12, 2) not null default 0 check (hourly_rate_kes >= 0),
  event_rate_kes numeric(12, 2) not null default 0 check (event_rate_kes >= 0),
  availability_notes text not null default '',
  avatar_url text not null default '',
  gallery_urls text[] not null default '{}',
  consent_confirmed boolean not null default false,
  adult_confirmed boolean not null default false,
  contact_verification_status public.verification_status not null default 'unverified',
  status public.application_status not null default 'pending_review',
  admin_notes text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  linked_provider_id uuid references public.provider_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists provider_applications_user_idx on public.provider_applications (user_id);
create index if not exists provider_applications_status_idx on public.provider_applications (status);

drop trigger if exists provider_applications_set_updated_at on public.provider_applications;
create trigger provider_applications_set_updated_at
  before update on public.provider_applications
  for each row execute function public.set_updated_at();

create table if not exists public.provider_application_categories (
  application_id uuid not null references public.provider_applications (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  primary key (application_id, category_id)
);

-- Provider availability ------------------------------------------------------
create table if not exists public.provider_availability (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (id) on delete cascade,
  date date not null,
  status public.availability_slot_status not null default 'available',
  time_slots text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, date)
);

create index if not exists provider_availability_provider_date_idx
  on public.provider_availability (provider_id, date);

drop trigger if exists provider_availability_set_updated_at on public.provider_availability;
create trigger provider_availability_set_updated_at
  before update on public.provider_availability
  for each row execute function public.set_updated_at();
