-- ============================================================================
-- TrustMatePlus — 0016 One-time owner administrator bootstrap
-- Adds a database-enforced setup state so the owner administrator can be
-- created exactly once. All privileged writes happen through a service-role
-- function with an advisory lock for atomicity.
-- ============================================================================

create table if not exists public.admin_setup_state (
  id integer primary key default 1 check (id = 1),
  initialized boolean not null default false,
  initialized_at timestamptz,
  initialized_by uuid references public.profiles (id) on delete set null,
  owner_email text not null default 'brianhaustin360@gmail.com',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.admin_setup_state (id, initialized, owner_email)
values (1, false, 'brianhaustin360@gmail.com')
on conflict (id) do nothing;

alter table public.admin_setup_state enable row level security;

revoke all on table public.admin_setup_state from public, anon, authenticated;
grant select, insert, update on table public.admin_setup_state to service_role;

drop trigger if exists admin_setup_state_set_updated_at on public.admin_setup_state;
create trigger admin_setup_state_set_updated_at
  before update on public.admin_setup_state
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Atomic one-time owner administrator bootstrap.
-- Only the service role (Edge Function) may call this. It serializes
-- concurrent attempts with an advisory lock and refuses to run twice.
-- ---------------------------------------------------------------------------
create or replace function public.admin_bootstrap_owner(p_user_id uuid, p_email text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_initialized boolean;
  v_existing_admin uuid;
begin
  if session_user not in ('postgres', 'supabase_admin')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'admin_bootstrap_owner can only be run by the service role.'
      using errcode = '42501';
  end if;

  -- Serialize concurrent setup attempts.
  perform pg_advisory_xact_lock(hashtext('trustmateplus_admin_bootstrap_owner'));

  v_email := lower(trim(coalesce(p_email, '')));
  if v_email <> 'brianhaustin360@gmail.com' then
    raise exception 'Only the configured TrustMatePlus owner email can receive the administrator role.'
      using errcode = '42501';
  end if;

  select initialized into v_initialized
  from public.admin_setup_state
  where id = 1;
  if coalesce(v_initialized, false) then
    raise exception 'Administrator setup has already been completed.'
      using errcode = '42501';
  end if;

  -- Allow claiming the existing sole owner account during the one-time setup,
  -- but never allow a second administrator account.
  select user_id into v_existing_admin
  from public.user_roles
  where role = 'admin'
  limit 1;
  if v_existing_admin is not null and v_existing_admin <> p_user_id then
    raise exception 'Another administrator already exists. Setup cannot be repeated.'
      using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'A user id is required.'
      using errcode = '22023';
  end if;

  -- Ensure a profile row exists for the Auth user (service role bypasses
  -- the privileged-field guard). Never overwrite an existing display name.
  insert into public.profiles (id, full_name, display_name, email, auth_provider, status)
  values (p_user_id, 'TrustMatePlus Administrator', 'Administrator', v_email, 'email', 'active')
  on conflict (id) do nothing;

  update public.profiles
  set email = v_email,
      status = 'active',
      auth_provider = 'email'
  where id = p_user_id;

  -- Remove any non-admin role carried by the owner account.
  delete from public.user_roles
  where user_id = p_user_id
    and role <> 'admin';

  -- The unique partial index on user_roles (role = 'admin') guarantees a
  -- single administrator row at the database level.
  insert into public.user_roles (user_id, role, granted_by, granted_at)
  values (p_user_id, 'admin', null, now())
  on conflict (user_id, role) do nothing;

  -- Mark setup permanently completed.
  update public.admin_setup_state
  set initialized = true,
      initialized_at = now(),
      initialized_by = p_user_id,
      owner_email = v_email,
      updated_at = now()
  where id = 1;

  insert into public.admin_audit_logs
    (actor_user_id, actor_role, action, entity_type, entity_id, after_state)
  values
    (p_user_id, 'system', 'admin.setup.completed', 'profile', p_user_id::text,
     jsonb_build_object('email', v_email, 'sole_admin', true, 'one_time', true));

  return p_user_id;
end;
$$;

revoke all on function public.admin_bootstrap_owner(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_bootstrap_owner(uuid, text) to service_role;