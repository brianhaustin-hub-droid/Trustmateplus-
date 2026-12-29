-- ============================================================================
-- TrustMatePlus — 0017 Short-lived one-time administrator setup tokens
-- Replaces the shared bootstrap secret with a database-stored, hashed,
-- single-use, 15-minute setup token. The raw token is never stored.
-- ============================================================================

create table if not exists public.admin_setup_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  owner_email text not null default 'brianhaustin360@gmail.com'
    check (owner_email = 'brianhaustin360@gmail.com'),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.admin_setup_tokens enable row level security;

revoke all on table public.admin_setup_tokens from public, anon, authenticated;
grant select, insert, update, delete on table public.admin_setup_tokens to service_role;

create index if not exists admin_setup_tokens_hash_idx
  on public.admin_setup_tokens (token_hash);

-- Replace the bootstrap function so it requires a hashed, single-use,
-- short-lived setup token. The raw token is never passed to the database.
create or replace function public.admin_bootstrap_owner(
  p_user_id uuid,
  p_email text,
  p_setup_token_hash text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_initialized boolean;
  v_existing_admin uuid;
  v_token_id uuid;
  v_token_expires timestamptz;
  v_token_consumed timestamptz;
begin
  if session_user not in ('postgres', 'supabase_admin')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'admin_bootstrap_owner can only be run by the service role.'
      using errcode = '42501';
  end if;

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

  if coalesce(p_setup_token_hash, '') = '' then
    raise exception 'A setup token is required.'
      using errcode = '22023';
  end if;

  -- Validate the one-time setup token under the same lock.
  select id, expires_at, consumed_at
    into v_token_id, v_token_expires, v_token_consumed
  from public.admin_setup_tokens
  where token_hash = p_setup_token_hash
  for update;

  if v_token_id is null then
    raise exception 'The setup link is invalid or has expired.'
      using errcode = '42501';
  end if;
  if v_token_consumed is not null then
    raise exception 'This setup link has already been used.'
      using errcode = '42501';
  end if;
  if v_token_expires <= now() then
    raise exception 'This setup link has expired.'
      using errcode = '42501';
  end if;
  -- Consume the token atomically.
  update public.admin_setup_tokens
  set consumed_at = now()
  where id = v_token_id;

  insert into public.profiles (id, full_name, display_name, email, auth_provider, status)
  values (p_user_id, 'TrustMatePlus Administrator', 'Administrator', v_email, 'email', 'active')
  on conflict (id) do nothing;

  update public.profiles
  set email = v_email,
      status = 'active',
      auth_provider = 'email'
  where id = p_user_id;

  delete from public.user_roles
  where user_id = p_user_id
    and role <> 'admin';

  insert into public.user_roles (user_id, role, granted_by, granted_at)
  values (p_user_id, 'admin', null, now())
  on conflict (user_id, role) do nothing;

  update public.admin_setup_state
  set initialized = true,
      initialized_at = now(),
      initialized_by = p_user_id,
      owner_email = v_email,
      updated_at = now()
  where id = 1;

  -- Invalidate any remaining setup tokens.
  update public.admin_setup_tokens
  set consumed_at = now()
  where consumed_at is null;

  insert into public.admin_audit_logs
    (actor_user_id, actor_role, action, entity_type, entity_id, after_state)
  values
    (p_user_id, 'system', 'admin.setup.completed', 'profile', p_user_id::text,
     jsonb_build_object('email', v_email, 'sole_admin', true, 'one_time', true));

  return p_user_id;
end;
$$;

revoke all on function public.admin_bootstrap_owner(uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_bootstrap_owner(uuid, text, text) to service_role;
