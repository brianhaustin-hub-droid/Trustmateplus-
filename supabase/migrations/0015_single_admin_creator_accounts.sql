-- ============================================================================
-- TrustMatePlus — 0015 Single administrator and optional creator accounts
-- Makes the platform administrator-only for public access and protects the
-- sole platform owner account. Adds the optional creator-login request field
-- to public provider applications. Additive only.
-- ============================================================================

alter table public.provider_applications
  add column if not exists creator_login_interest boolean not null default false;

-- ---------------------------------------------------------------------------
-- 1. The platform owner administrator is the only valid administrator.
-- ---------------------------------------------------------------------------
create or replace function public.bootstrap_first_admin(p_user_email text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_user_id uuid;
  v_admin_count integer;
begin
  -- Only the database owner or the service role can run this function.
  if session_user not in ('postgres', 'supabase_admin')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'bootstrap_first_admin can only be run by the database owner or service role.'
      using errcode = '42501';
  end if;

  v_email := lower(trim(coalesce(p_user_email, '')));
  if v_email <> 'brianhaustin360@gmail.com' then
    raise exception 'Only the configured TrustMatePlus platform owner email can receive the administrator role.'
      using errcode = '42501';
  end if;

  select count(*) into v_admin_count
  from public.user_roles
  where role = 'admin';
  if v_admin_count > 0 then
    raise exception 'An administrator already exists. The platform owner role cannot be created again.'
      using errcode = '42501';
  end if;

  select u.id into v_user_id
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = v_email
    and lower(p.email) = v_email
    and u.email_confirmed_at is not null
    and p.status = 'active';
  if v_user_id is null then
    raise exception 'The platform owner Auth user must exist, have a verified email, and have an active profile before bootstrap.'
      using errcode = '42501';
  end if;

  -- The platform owner should not carry the ordinary customer role.
  delete from public.user_roles
  where user_id = v_user_id
    and role <> 'admin';

  insert into public.user_roles (user_id, role, granted_by, granted_at)
  values (v_user_id, 'admin', null, now());

  insert into public.admin_audit_logs
    (actor_user_id, actor_role, action, entity_type, entity_id, after_state)
  values
    (null, 'system', 'user_role.bootstrap_admin', 'profile', v_user_id::text,
     jsonb_build_object('email', v_email, 'verified', true, 'sole_admin', true));

  return v_user_id;
end;
$$;

revoke all on function public.bootstrap_first_admin(text) from public, anon, authenticated;
grant execute on function public.bootstrap_first_admin(text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Only the configured owner account can hold the admin role.
-- ---------------------------------------------------------------------------
create or replace function public.guard_admin_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_confirmed timestamptz;
begin
  if TG_OP = 'DELETE' and old.role = 'admin' then
    if coalesce(auth.role(), '') <> 'service_role' then
      raise exception 'The platform owner administrator role cannot be removed by client code.'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if TG_OP = 'INSERT' or TG_OP = 'UPDATE' then
    if new.role = 'admin' then
      select u.email, u.email_confirmed_at
        into v_email, v_confirmed
      from auth.users u
      join public.profiles p on p.id = u.id
      where u.id = new.user_id
        and p.status = 'active';

      if lower(coalesce(v_email, '')) <> 'brianhaustin360@gmail.com'
         or v_confirmed is null then
        raise exception 'Only the verified platform owner account can hold the administrator role.'
          using errcode = '42501';
      end if;
    end if;
  end if;

  if TG_OP = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_admin_role() from public, anon, authenticated;

drop trigger if exists user_roles_guard_admin_role on public.user_roles;
create trigger user_roles_guard_admin_role
  before insert or update or delete on public.user_roles
  for each row execute function public.guard_admin_role();

-- Prevent a second admin row at the database level.
create unique index if not exists user_roles_single_admin_uidx
  on public.user_roles (role)
  where role = 'admin';

-- admin_assign_role may not grant or modify the administrator role.
create or replace function public.admin_assign_role(
  p_user_id uuid,
  p_role public.app_role,
  p_remove_other_roles boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Only an administrator can change user roles.' using errcode = '42501';
  end if;

  if p_role = 'admin' then
    raise exception 'The administrator role is reserved for the platform owner bootstrap process.'
      using errcode = '42501';
  end if;

  -- The sole platform owner role is immutable through this function.
  if exists (select 1 from public.user_roles where user_id = p_user_id and role = 'admin') then
    raise exception 'The platform owner administrator role cannot be changed through account management.'
      using errcode = '42501';
  end if;

  if p_role <> 'customer' and p_user_id = auth.uid() then
    raise exception 'Administrators cannot elevate their own role.' using errcode = '42501';
  end if;

  if p_remove_other_roles then
    delete from public.user_roles
    where user_id = p_user_id
      and role <> p_role
      and role <> 'admin';
  end if;

  insert into public.user_roles (user_id, role, granted_by, granted_at)
  values (p_user_id, p_role, auth.uid(), now())
  on conflict (user_id, role) do nothing;

  -- Keep the customer role from being removed by mistake when adding a provider role.
  if p_role = 'provider' then
    insert into public.user_roles (user_id, role, granted_by, granted_at)
    values (p_user_id, 'customer', auth.uid(), now())
    on conflict (user_id, role) do nothing;
  end if;

  insert into public.admin_audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, after_state)
  values (auth.uid(), 'admin', 'user_role.assign', 'profile', p_user_id::text,
          jsonb_build_object('role', p_role, 'removed_other_roles', p_remove_other_roles));
end;
$$;

revoke all on function public.admin_assign_role(uuid, public.app_role, boolean) from public, anon;
grant execute on function public.admin_assign_role(uuid, public.app_role, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Provider-owned profile updates cannot change publication or ownership.
-- ---------------------------------------------------------------------------
create or replace function public.guard_provider_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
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
     or new.verified_by is distinct from old.verified_by
     or new.ownership_type is distinct from old.ownership_type
     or new.source_application_id is distinct from old.source_application_id
     or new.archived_at is distinct from old.archived_at
     or new.deletion_requested_at is distinct from old.deletion_requested_at
     or new.deletion_requested_by is distinct from old.deletion_requested_by
     or new.claim_invited is distinct from old.claim_invited then
    raise exception 'Only an administrator can change verification, listing, ownership or lifecycle fields.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists provider_profiles_guard_privileged on public.provider_profiles;
create trigger provider_profiles_guard_privileged
  before update on public.provider_profiles
  for each row execute function public.guard_provider_profile_privileged_fields();
