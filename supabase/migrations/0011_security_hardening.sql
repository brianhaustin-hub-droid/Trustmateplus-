-- ============================================================================
-- TrustMatePlus — 0011 Security hardening (Phase 1 validation)
-- 1. Move private provider contact details out of the publicly readable table.
-- 2. Add server-issued guest sessions (token stored only as SHA-256 hash).
-- 3. Enforce payment status transitions and contact-unlock integrity.
-- 4. Enforce admin-recorded media moderation.
-- 5. Hide boundary-review locations from public reads.
-- 6. Lock down privileged function EXECUTE permissions.
-- 7. Add a safe first-admin bootstrap procedure (no hardcoded accounts).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Private provider contacts (never readable by anon/authenticated public)
-- ---------------------------------------------------------------------------
create table if not exists public.provider_private_contacts (
  provider_id uuid primary key references public.provider_profiles (id) on delete cascade,
  phone_number text not null default '',
  whatsapp_number text not null default '',
  contact_visibility text not null default 'paid_unlock'
    check (contact_visibility in ('paid_unlock', 'admin_only', 'hidden')),
  legal_name_private text not null default '',
  email_private text not null default '',
  updated_at timestamptz not null default now()
);

drop trigger if exists provider_private_contacts_set_updated_at on public.provider_private_contacts;
create trigger provider_private_contacts_set_updated_at
  before update on public.provider_private_contacts
  for each row execute function public.set_updated_at();

-- Preserve existing values if this migration runs on a database that already
-- has provider_profiles rows with private columns. (No-op on a fresh database.)
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'provider_profiles'
      and column_name = 'phone_private'
  ) then
    execute $migrate$
      insert into public.provider_private_contacts
        (provider_id, phone_number, whatsapp_number, contact_visibility, legal_name_private, email_private)
      select id,
             coalesce(phone_private, ''),
             coalesce(whatsapp_private, ''),
             'paid_unlock',
             coalesce(full_name_private, ''),
             coalesce(email_private, '')
      from public.provider_profiles
      on conflict (provider_id) do nothing
    $migrate$;

    execute 'alter table public.provider_profiles drop column if exists phone_private';
    execute 'alter table public.provider_profiles drop column if exists whatsapp_private';
    execute 'alter table public.provider_profiles drop column if exists full_name_private';
    execute 'alter table public.provider_profiles drop column if exists email_private';
  end if;
end;
$$;

alter table public.provider_private_contacts enable row level security;

create policy provider_private_contacts_owner_read on public.provider_private_contacts
  for select to authenticated
  using (public.is_provider_owner(provider_id, auth.uid()));

create policy provider_private_contacts_admin_all on public.provider_private_contacts
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- No anonymous policy. No provider direct write policy: contact changes go
-- through the provider-profile-manage Edge Function (service role) so every
-- change is validated and audited. Release to customers only after a verified
-- paid unlock through unlock-provider-contact.

-- ---------------------------------------------------------------------------
-- 2. Server-issued guest sessions
-- The browser holds a random 256-bit token. Only its SHA-256 hash is stored.
-- ---------------------------------------------------------------------------
create table if not exists public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz,
  revoked_at timestamptz
);

create index if not exists guest_sessions_expires_idx on public.guest_sessions (expires_at);

alter table public.guest_sessions enable row level security;
-- No policies: only the service role (Edge Functions) reads or writes sessions.

-- ---------------------------------------------------------------------------
-- 3. Payment and contact-unlock integrity triggers
-- ---------------------------------------------------------------------------
create or replace function public.enforce_payment_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.amount_minor is distinct from old.amount_minor
       or new.currency is distinct from old.currency
       or new.reference is distinct from old.reference
       or new.provider_id is distinct from old.provider_id
       or new.payment_type is distinct from old.payment_type
       or new.payer_type is distinct from old.payer_type
       or new.user_id is distinct from old.user_id
       or new.guest_session_id is distinct from old.guest_session_id
       or new.guest_email is distinct from old.guest_email then
      raise exception 'Payment identity and financial fields are immutable.'
        using errcode = '42501';
    end if;

    if new.status is distinct from old.status then
      if old.status <> 'pending' then
        raise exception 'Finalized payment status cannot change (from % to %).', old.status, new.status
          using errcode = '23514';
      end if;
      if new.status not in ('successful', 'failed', 'expired') then
        raise exception 'Invalid payment status transition from pending to %.', new.status
          using errcode = '23514';
      end if;
      if new.status = 'successful' and new.verified_at is null then
        new.verified_at := now();
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_payment_integrity() from public, anon, authenticated;

drop trigger if exists payments_enforce_integrity on public.payments;
create trigger payments_enforce_integrity
  before insert or update on public.payments
  for each row execute function public.enforce_payment_integrity();

-- A contact unlock may only be created for a successful payment that matches
-- the provider, amount, currency and actor.
create or replace function public.enforce_contact_unlock_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pay public.payments%rowtype;
begin
  select * into pay from public.payments where id = new.payment_id;
  if not found then
    raise exception 'Payment does not exist.' using errcode = '23503';
  end if;
  if pay.status <> 'successful' then
    raise exception 'Contact unlock requires a successful verified payment.'
      using errcode = '23514';
  end if;
  if pay.provider_id is distinct from new.provider_id then
    raise exception 'Contact unlock provider does not match the payment.'
      using errcode = '23514';
  end if;
  if pay.amount_minor is distinct from new.amount_minor
     or pay.currency is distinct from new.currency then
    raise exception 'Contact unlock amount or currency does not match the payment.'
      using errcode = '23514';
  end if;
  if new.user_id is not null and pay.user_id is not null and new.user_id <> pay.user_id then
    raise exception 'Contact unlock user does not match the payment.'
      using errcode = '23514';
  end if;
  if new.user_id is null and (pay.guest_session_id is null or new.guest_session_id is distinct from pay.guest_session_id) then
    raise exception 'Guest contact unlock session does not match the payment.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_contact_unlock_integrity() from public, anon, authenticated;

drop trigger if exists contact_unlocks_enforce_integrity on public.contact_unlocks;
create trigger contact_unlocks_enforce_integrity
  before insert on public.contact_unlocks
  for each row execute function public.enforce_contact_unlock_integrity();

-- ---------------------------------------------------------------------------
-- 4. Admin moderation must be recorded on moderated media
-- ---------------------------------------------------------------------------
alter table public.media_assets
  drop constraint if exists media_moderation_requires_reviewer;
alter table public.media_assets
  add constraint media_moderation_requires_reviewer check (
    lifecycle_status not in ('approved', 'published', 'rejected') or reviewed_by is not null
  );

-- ---------------------------------------------------------------------------
-- 5. Locations: hide unresolved review rows from public reads
-- ---------------------------------------------------------------------------
drop policy if exists locations_public_read on public.locations;
create policy locations_public_read on public.locations
  for select to anon, authenticated
  using (
    is_active = true
    and public_display = true
    and review_status = 'approved'
    and boundary_review is null
  );

-- ---------------------------------------------------------------------------
-- 6. Explicit EXECUTE permission lockdown
-- Supabase default privileges grant function EXECUTE to anon/authenticated
-- directly, so REVOKE must name those roles, not only PUBLIC.
-- ---------------------------------------------------------------------------
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;
revoke all on function public.is_provider_owner(uuid, uuid) from public, anon;
grant execute on function public.is_provider_owner(uuid, uuid) to authenticated;
revoke all on function public.admin_assign_role(uuid, public.app_role, boolean) from public, anon;
grant execute on function public.admin_assign_role(uuid, public.app_role, boolean) to authenticated;
revoke all on function public.current_contact_unlock_fee_minor() from public, anon, authenticated;
grant execute on function public.current_contact_unlock_fee_minor() to service_role;
revoke all on function public.guard_provider_profile_privileged_fields() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Safe first-admin bootstrap procedure
-- Run manually by the project owner through the Supabase SQL editor or a
-- service-role script AFTER the chosen user has signed up. It never creates
-- accounts, never accepts a password, and refuses to run when an admin exists.
--
--   select public.bootstrap_first_admin('owner@your-domain.example');
-- ---------------------------------------------------------------------------
create or replace function public.bootstrap_first_admin(p_user_email text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_admin_count integer;
  v_email text;
begin
  -- Allow only the database owner (SQL editor) or the service role.
  if session_user not in ('postgres', 'supabase_admin')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'bootstrap_first_admin can only be run by the database owner or service role.'
      using errcode = '42501';
  end if;

  v_email := lower(trim(coalesce(p_user_email, '')));
  if v_email = '' then
    raise exception 'A user email is required.';
  end if;

  select count(*) into v_admin_count from public.user_roles where role = 'admin';
  if v_admin_count > 0 then
    raise exception 'An administrator already exists. Use admin_assign_role instead.';
  end if;

  select id into v_user_id
  from public.profiles
  where lower(email) = v_email and status = 'active';
  if v_user_id is null then
    raise exception 'No active profile exists for that email. Sign up first.';
  end if;

  insert into public.user_roles (user_id, role, granted_by, granted_at)
  values (v_user_id, 'admin', null, now());

  insert into public.admin_audit_logs
    (actor_user_id, actor_role, action, entity_type, entity_id, after_state)
  values
    (null, 'system', 'user_role.bootstrap_admin', 'profile', v_user_id::text,
     jsonb_build_object('email', v_email));

  return v_user_id;
end;
$$;

revoke all on function public.bootstrap_first_admin(text) from public, anon, authenticated;
grant execute on function public.bootstrap_first_admin(text) to service_role;
