-- ============================================================================
-- TrustMatePlus — 0002 Profiles and roles
-- Admin roles can only be granted through a protected server-side process.
-- A new signup always starts as a customer; admin is never self-assigned.
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  display_name text not null default '',
  email text not null,
  status public.account_status not null default 'active',
  city text,
  phone_private text,
  linked_provider_id uuid,
  auth_provider text not null default 'email',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_email_lower_idx on public.profiles (lower(email));
create index if not exists profiles_status_idx on public.profiles (status);

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create index if not exists user_roles_role_idx on public.user_roles (role);

-- New auth user -> profile + default customer role (never admin).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_display_name text;
begin
  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), '');
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(v_full_name, ' ', 1), ''),
    split_part(coalesce(new.email, 'member'), '@', 1)
  );

  insert into public.profiles (id, full_name, display_name, email, auth_provider)
  values (
    new.id,
    v_full_name,
    v_display_name,
    coalesce(new.email, ''),
    coalesce(new.raw_app_meta_data ->> 'provider', 'email')
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role, granted_by, granted_at)
  values (new.id, 'customer', null, now())
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role helper functions. SECURITY DEFINER avoids recursive RLS reads.
create or replace function public.has_role(p_user_id uuid, p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role = p_role
  );
$$;

create or replace function public.is_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user_id is not null and public.has_role(p_user_id, 'admin');
$$;

-- NOTE: public.is_provider_owner() is created in 0004, after provider_profiles
-- exists. PostgreSQL validates SQL function bodies at creation time.

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.has_role(uuid, public.app_role) from public, anon;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.is_admin(uuid) to authenticated;

-- Protected admin role assignment. Only a current admin can call this.
-- Bootstrap the first admin from the Supabase SQL editor / service role.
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

  if p_role <> 'customer' and p_user_id = auth.uid() then
    raise exception 'Administrators cannot elevate their own role.' using errcode = '42501';
  end if;

  if p_remove_other_roles then
    delete from public.user_roles where user_id = p_user_id and role <> p_role;
  end if;

  insert into public.user_roles (user_id, role, granted_by, granted_at)
  values (p_user_id, p_role, auth.uid(), now())
  on conflict (user_id, role) do nothing;

  insert into public.admin_audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, after_state)
  values (auth.uid(), 'admin', 'user_role.assign', 'profile', p_user_id::text,
          jsonb_build_object('role', p_role, 'removed_other_roles', p_remove_other_roles));
end;
$$;

revoke all on function public.admin_assign_role(uuid, public.app_role, boolean) from public, anon;
grant execute on function public.admin_assign_role(uuid, public.app_role, boolean) to authenticated;

-- updated_at helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
