-- ============================================================================
-- TrustMatePlus — 0012 Authentication and account management (Phase 2)
-- Adds profile auth metadata, protected username/phone login identities,
-- auth login rate limiting, profile privilege guards and session revocation.
-- Existing tables and RLS policies are strengthened, not weakened.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Profile columns for real authentication and forced password change
--    Note: public.profiles.status already stores account status
--    (account_status enum: active | suspended). Existing status is kept.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists username text,
  add column if not exists must_change_password boolean not null default false,
  add column if not exists auth_method text not null default 'email'
    check (auth_method in ('email', 'username_phone', 'google')),
  add column if not exists deactivation_requested_at timestamptz;

create unique index if not exists profiles_username_lower_uidx
  on public.profiles (lower(username))
  where username is not null;

alter table public.profiles
  drop constraint if exists profiles_username_format_check;
alter table public.profiles
  add constraint profiles_username_format_check check (
    username is null or username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'
  );

create index if not exists profiles_linked_provider_idx
  on public.profiles (linked_provider_id);

-- ---------------------------------------------------------------------------
-- 2. Signup trigger now fills city, username and auth method.
--    New ordinary signups still get the customer role ONLY. No role is taken
--    from user_metadata. Phone-backed accounts are detected from auth.users.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_display_name text;
  v_username text;
  v_city text;
  v_auth_method text;
begin
  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), '');
  v_username := lower(nullif(trim(new.raw_user_meta_data ->> 'username'), ''));
  if v_username is not null and v_username !~ '^[a-z0-9][a-z0-9._-]{2,31}$' then
    v_username := null;
  end if;
  v_city := nullif(trim(new.raw_user_meta_data ->> 'city'), '');
  v_auth_method := case
    when coalesce(new.email, '') = '' and coalesce(new.phone, '') <> '' then 'username_phone'
    else 'email'
  end;
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(v_full_name, ' ', 1), ''),
    v_username,
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Member'
  );

  insert into public.profiles
    (id, full_name, display_name, email, city, username, auth_method, auth_provider)
  values (
    new.id,
    v_full_name,
    v_display_name,
    coalesce(new.email, ''),
    v_city,
    v_username,
    v_auth_method,
    coalesce(new.raw_app_meta_data ->> 'provider', 'email')
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role, granted_by, granted_at)
  values (new.id, 'customer', null, now())
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Account readiness helpers. Suspended accounts and accounts that have
--    not completed a forced password change lose privileged access at the
--    database level, not only in the browser.
-- ---------------------------------------------------------------------------
create or replace function public.account_is_active(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null and exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.status = 'active'
  );
$$;

create or replace function public.account_is_ready(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null and exists (
    select 1 from public.profiles p
    where p.id = p_user_id
      and p.status = 'active'
      and p.must_change_password = false
  );
$$;

create or replace function public.has_role(p_user_id uuid, p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles r
    join public.profiles p on p.id = r.user_id
    where r.user_id = p_user_id
      and r.role = p_role
      and p.status = 'active'
  );
$$;

create or replace function public.is_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null
    and public.has_role(p_user_id, 'admin')
    and public.account_is_ready(p_user_id);
$$;

create or replace function public.is_provider_owner(p_provider_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null
    and public.account_is_ready(p_user_id)
    and exists (
      select 1 from public.provider_profiles p
      where p.id = p_provider_id and p.owner_user_id = p_user_id
    );
$$;

revoke all on function public.account_is_active(uuid) from public, anon;
grant execute on function public.account_is_active(uuid) to authenticated;
revoke all on function public.account_is_ready(uuid) from public, anon;
grant execute on function public.account_is_ready(uuid) to authenticated;
revoke all on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;
revoke all on function public.is_provider_owner(uuid, uuid) from public, anon;
grant execute on function public.is_provider_owner(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Guard privileged profile columns from direct client updates.
--    Account status, username, auth method, linked provider, email and the
--    forced-password flag may only be changed by trusted server code (service
--    role Edge Functions or SQL owner). Users may edit only their own normal
--    profile fields. Roles are still stored only in user_roles.
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- SECURITY INVOKER on purpose: current_user must show the real caller.
  if auth.role() = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  if new.username is distinct from old.username
     or new.status is distinct from old.status
     or new.auth_method is distinct from old.auth_method
     or new.auth_provider is distinct from old.auth_provider
     or new.must_change_password is distinct from old.must_change_password
     or new.linked_provider_id is distinct from old.linked_provider_id
     or new.email is distinct from old.email
     or new.deactivation_requested_at is distinct from old.deactivation_requested_at
     or new.id is distinct from old.id then
    raise exception 'This account field can only be changed by trusted server code.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_profile_privileged_fields() from public, anon, authenticated;

drop trigger if exists profiles_guard_privileged_fields on public.profiles;
create trigger profiles_guard_privileged_fields
  before update on public.profiles
  for each row execute function public.guard_profile_privileged_fields();

-- Update policy: own profile edit requires an active account; admins require
-- a ready admin account. The guard trigger still limits which columns change.
drop policy if exists profiles_update_own_or_admin on public.profiles;
create policy profiles_update_own_or_admin on public.profiles
  for update to authenticated
  using (
    (id = auth.uid() and public.account_is_active(auth.uid()))
    or public.is_admin(auth.uid())
  )
  with check (
    (id = auth.uid() and public.account_is_active(auth.uid()))
    or public.is_admin(auth.uid())
  );

drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()));

-- Provider owners must be active and must have completed any forced password
-- change before editing their provider profile.
drop policy if exists provider_profiles_owner_update on public.provider_profiles;
create policy provider_profiles_owner_update on public.provider_profiles
  for update to authenticated
  using (owner_user_id = auth.uid() and public.account_is_ready(auth.uid()))
  with check (owner_user_id = auth.uid() and public.account_is_ready(auth.uid()));

-- ---------------------------------------------------------------------------
-- 5. Protected username -> phone identity table.
--    RLS enabled, no policies and no grants for anon/authenticated. Only the
--    service role (server-side username login and admin functions) can read
--    or write it. The phone number is never returned to browsers by username
--    lookup.
-- ---------------------------------------------------------------------------
create table if not exists public.provider_login_identities (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  username text not null,
  username_lower text generated always as (lower(username)) stored,
  phone_e164 text not null unique,
  phone_verified boolean not null default false,
  phone_verified_at timestamptz,
  phone_verified_by uuid references public.profiles (id) on delete set null,
  phone_verification_method text
    check (phone_verification_method in ('in_person', 'verified_call', 'official_document')),
  phone_verification_note text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint provider_login_identities_username_format check (
    username = lower(username) and username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'
  ),
  constraint provider_login_identities_phone_e164 check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  constraint provider_login_identities_verified_fields check (
    phone_verified = false
    or (phone_verified_at is not null and phone_verification_method is not null)
  )
);

create unique index if not exists provider_login_identities_username_lower_uidx
  on public.provider_login_identities (username_lower);
create index if not exists provider_login_identities_user_idx
  on public.provider_login_identities (user_id);

drop trigger if exists provider_login_identities_set_updated_at on public.provider_login_identities;
create trigger provider_login_identities_set_updated_at
  before update on public.provider_login_identities
  for each row execute function public.set_updated_at();

alter table public.provider_login_identities enable row level security;
revoke all on table public.provider_login_identities from public, anon, authenticated;
grant select, insert, update, delete on table public.provider_login_identities to service_role;

-- ---------------------------------------------------------------------------
-- 6. Auth login rate-limit events (server-only; hashed identifiers, no raw
--    usernames or IP addresses). Edge Functions write and read this table
--    with the service role.
-- ---------------------------------------------------------------------------
create table if not exists public.auth_login_attempts (
  id bigserial primary key,
  identifier_hash text not null,
  ip_hash text,
  success boolean not null default false,
  attempted_at timestamptz not null default now()
);

create index if not exists auth_login_attempts_identifier_idx
  on public.auth_login_attempts (identifier_hash, attempted_at desc);
create index if not exists auth_login_attempts_ip_idx
  on public.auth_login_attempts (ip_hash, attempted_at desc)
  where ip_hash is not null;
create index if not exists auth_login_attempts_time_idx
  on public.auth_login_attempts (attempted_at);

alter table public.auth_login_attempts enable row level security;
revoke all on table public.auth_login_attempts from public, anon, authenticated;
grant select, insert, delete on table public.auth_login_attempts to service_role;
grant usage, select on sequence public.auth_login_attempts_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- 7. Admin session revocation. Deletes auth.sessions for a target user, which
--    cascades to refresh tokens. Only the service role may execute it.
-- ---------------------------------------------------------------------------
create or replace function public.admin_revoke_user_sessions(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the service role can revoke sessions.' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'A user id is required.' using errcode = '22023';
  end if;

  delete from auth.sessions where user_id = p_user_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.admin_revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.admin_revoke_user_sessions(uuid) to service_role;
