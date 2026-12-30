-- ============================================================================
-- TrustMatePlus — 0022 Phase 4 payment operations & live readiness
-- 1. Server-side emergency switch: platform_settings.live_checkout_enabled.
--    Only NEW checkout (STK Push) requests are paused. Existing payments can
--    still be verified, finalized by webhooks and unlocked.
-- 2. Verified webhook event diagnostics: signature_verified, verification_result,
--    duplicate_count, last_duplicate_at. Raw signature headers are not stored.
-- 3. Separate unverified webhook security-event table (never processed as a
--    payment event) with safe fields only, dedupe/attempt counting and a
--    bounded size guard.
-- 4. Service-role-only admin read RPCs with server-side masking of payer PII.
--    Raw provider phone numbers, guest sessions, unlock tokens/hashes, raw
--    signature headers and payment metadata never leave the database.
-- ============================================================================

alter table public.platform_settings
  add column if not exists live_checkout_enabled boolean not null default true;

alter table public.platform_settings
  add column if not exists live_checkout_note text;

-- Audit direct database changes to the checkout switch (admin gateway changes
-- are audited by admin-manage itself with the acting administrator).
create or replace function public.audit_live_checkout_switch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.live_checkout_enabled is distinct from old.live_checkout_enabled
     and coalesce(auth.role(), '') <> 'service_role' then
    insert into public.admin_audit_logs
      (actor_user_id, actor_role, action, entity_type, entity_id, before_state, after_state, reason)
    values
      (auth.uid(), 'admin', 'payment_settings.checkout_changed', 'payment_settings', 'singleton',
       jsonb_build_object('live_checkout_enabled', old.live_checkout_enabled),
       jsonb_build_object('live_checkout_enabled', new.live_checkout_enabled),
       'Direct platform_settings update');
  end if;
  return new;
end;
$$;

revoke all on function public.audit_live_checkout_switch() from public, anon, authenticated;

drop trigger if exists platform_settings_audit_live_checkout on public.platform_settings;
create trigger platform_settings_audit_live_checkout
  after update of live_checkout_enabled on public.platform_settings
  for each row execute function public.audit_live_checkout_switch();

-- Verified webhook event diagnostics (table holds verified events only).
alter table public.paystack_webhook_events
  add column if not exists signature_verified boolean not null default true;
alter table public.paystack_webhook_events
  add column if not exists verification_result text not null default 'verified';
alter table public.paystack_webhook_events
  add column if not exists duplicate_count integer not null default 0;
alter table public.paystack_webhook_events
  add column if not exists last_duplicate_at timestamptz;

-- Remove any legacy full signature headers that were stored before Phase 4.
update public.paystack_webhook_events set signature = null where signature is not null;

create index if not exists paystack_webhook_events_received_idx
  on public.paystack_webhook_events (received_at desc);

-- ---------------------------------------------------------------------------
-- Unverified webhook security events (separate from payment processing)
-- ---------------------------------------------------------------------------
create table if not exists public.paystack_webhook_security_events (
  id bigserial primary key,
  event_type text not null default 'unknown',
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  candidate_reference text,
  reference_unverified boolean not null default true check (reference_unverified = true),
  signature_scheme text not null default 'none'
    check (signature_scheme in ('timestamped', 'legacy', 'none')),
  verification_result text not null
    check (verification_result in (
      'invalid_signature', 'malformed_signature', 'missing_signature',
      'timestamp_out_of_tolerance', 'not_configured'
    )),
  failure_reason text not null default '',
  status text not null default 'rejected' check (status in ('rejected')),
  attempt_count integer not null default 1 check (attempt_count >= 1),
  first_received_at timestamptz not null default now(),
  last_received_at timestamptz not null default now(),
  unique (payload_sha256, verification_result, signature_scheme)
);

create index if not exists paystack_webhook_security_events_received_idx
  on public.paystack_webhook_security_events (last_received_at desc);
create index if not exists paystack_webhook_security_events_reference_idx
  on public.paystack_webhook_security_events (candidate_reference);

alter table public.paystack_webhook_security_events enable row level security;

drop policy if exists paystack_webhook_security_events_admin_read on public.paystack_webhook_security_events;
create policy paystack_webhook_security_events_admin_read on public.paystack_webhook_security_events
  for select to authenticated
  using (public.is_admin(auth.uid()));

-- No client write policies. Only the service-role webhook logs events.
revoke all on table public.paystack_webhook_security_events from public, anon, authenticated;
grant select on table public.paystack_webhook_security_events to authenticated;
grant select, insert, update, delete on table public.paystack_webhook_security_events to service_role;
grant usage, select on sequence public.paystack_webhook_security_events_id_seq to service_role;

create or replace function public.log_webhook_security_event(
  p_event_type text,
  p_payload_sha256 text,
  p_candidate_reference text,
  p_signature_scheme text,
  p_verification_result text,
  p_failure_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
  v_attempts integer;
  v_event_type text;
  v_candidate text;
  v_scheme text;
  v_result text;
  v_reason text;
  v_count bigint;
begin
  if p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid payload hash.' using errcode = '22023';
  end if;

  v_event_type := left(coalesce(nullif(btrim(p_event_type), ''), 'unknown'), 100);
  if v_event_type !~ '^[A-Za-z0-9_.-]{1,100}$' then
    v_event_type := 'unknown';
  end if;

  v_candidate := nullif(btrim(coalesce(p_candidate_reference, '')), '');
  if v_candidate is not null then
    v_candidate := left(v_candidate, 100);
    if v_candidate !~ '^[A-Za-z0-9_.:-]{1,100}$' then
      v_candidate := null;
    end if;
  end if;

  v_scheme := case
    when p_signature_scheme in ('timestamped', 'legacy', 'none') then p_signature_scheme
    else 'none'
  end;

  v_result := case
    when p_verification_result in (
      'invalid_signature', 'malformed_signature', 'missing_signature',
      'timestamp_out_of_tolerance', 'not_configured'
    ) then p_verification_result
    else 'invalid_signature'
  end;

  v_reason := left(coalesce(nullif(btrim(p_failure_reason), ''), v_result), 200);
  if v_reason !~ '^[a-z0-9_]{1,100}$' then
    v_reason := v_result;
  end if;

  -- Storage-abuse guard: identical failed payloads dedupe into attempt_count.
  -- If unique failures reach 20,000 rows, drop the oldest 5,000.
  select count(*) into v_count from public.paystack_webhook_security_events;
  if v_count >= 20000 and not exists (
    select 1 from public.paystack_webhook_security_events
    where payload_sha256 = p_payload_sha256
      and verification_result = v_result
      and signature_scheme = v_scheme
  ) then
    delete from public.paystack_webhook_security_events
    where id in (
      select id from public.paystack_webhook_security_events
      order by last_received_at asc
      limit 5000
    );
  end if;

  insert into public.paystack_webhook_security_events as se
    (event_type, payload_sha256, candidate_reference, signature_scheme, verification_result, failure_reason, status)
  values
    (v_event_type, p_payload_sha256, v_candidate, v_scheme, v_result, v_reason, 'rejected')
  on conflict (payload_sha256, verification_result, signature_scheme) do update set
    event_type = excluded.event_type,
    candidate_reference = coalesce(excluded.candidate_reference, se.candidate_reference),
    failure_reason = excluded.failure_reason,
    attempt_count = se.attempt_count + 1,
    last_received_at = now()
  returning se.id, se.attempt_count into v_id, v_attempts;

  return jsonb_build_object(
    'logged', true,
    'id', v_id,
    'attempt_count', v_attempts,
    'duplicate', v_attempts > 1
  );
end;
$$;

revoke all on function public.log_webhook_security_event(text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.log_webhook_security_event(text, text, text, text, text, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- Admin payment summary (service-role only, behind admin-manage)
-- ---------------------------------------------------------------------------
create or replace function public.admin_payment_summary()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'successful_count', (select count(*) from public.payments where status = 'successful'),
    'pending_count', (select count(*) from public.payments where status = 'pending'),
    'failed_count', (select count(*) from public.payments where status = 'failed'),
    'expired_count', (select count(*) from public.payments where status = 'expired'),
    'reversed_count', (select count(*) from public.payments where status = 'reversed'),
    'total_collected_minor', coalesce((select sum(amount_minor) from public.payments where status = 'successful'), 0),
    'total_collected_kes', coalesce((select sum(amount_minor) from public.payments where status = 'successful'), 0) / 100.0,
    'verified_webhook_count', (select count(*) from public.paystack_webhook_events),
    'unverified_webhook_count', (select count(*) from public.paystack_webhook_security_events),
    'duplicate_webhook_deliveries', coalesce((select sum(duplicate_count) from public.paystack_webhook_events), 0),
    'active_unlock_count', (
      select count(*) from public.contact_unlocks cu
      join public.payments p on p.id = cu.payment_id
      where p.status = 'successful'
    ),
    'revoked_unlock_count', (
      select count(*) from public.contact_unlocks cu
      join public.payments p on p.id = cu.payment_id
      where p.status = 'reversed'
    ),
    'live_checkout_enabled', coalesce((select live_checkout_enabled from public.platform_settings where id = true), true),
    'contact_unlock_fee_kes', coalesce((select contact_unlock_fee_kes from public.platform_settings where id = true), 100)
  );
$$;

revoke all on function public.admin_payment_summary() from public, anon, authenticated;
grant execute on function public.admin_payment_summary() to service_role;

-- ---------------------------------------------------------------------------
-- Admin payment transaction listing (masked PII, search, filters, pagination)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_payment_transactions(
  p_search text default '',
  p_status text default 'all',
  p_from date default null,
  p_to date default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_total bigint;
  v_items jsonb;
begin
  if p_status is not null
     and p_status not in ('', 'all', 'pending', 'successful', 'failed', 'expired', 'reversed') then
    return jsonb_build_object('total', 0, 'items', '[]'::jsonb);
  end if;

  with filtered as (
    select
      p.*,
      pp.display_name as provider_name,
      pr.full_name as payer_full_name,
      pr.display_name as payer_display_name,
      pr.email as payer_email,
      pr.phone_private as payer_phone,
      cu.id as unlock_id,
      cu.channel as unlock_channel,
      cu.unlocked_at as unlock_unlocked_at,
      cu.unlock_token_hash as unlock_token_hash,
      (select we.status from public.paystack_webhook_events we
        where we.payment_id = p.id or we.paystack_reference = p.reference
        order by we.received_at desc limit 1) as last_webhook_status,
      (select count(*) from public.paystack_webhook_events we
        where we.payment_id = p.id or we.paystack_reference = p.reference) as webhook_event_count,
      (select coalesce(sum(we.duplicate_count), 0) from public.paystack_webhook_events we
        where we.payment_id = p.id or we.paystack_reference = p.reference) as duplicate_deliveries
    from public.payments p
    left join public.provider_profiles pp on pp.id = p.provider_id
    left join public.profiles pr on pr.id = coalesce(p.user_id, p.claimed_by_user_id)
    left join public.contact_unlocks cu on cu.payment_id = p.id
    where (p_status is null or p_status in ('', 'all') or p.status::text = p_status)
      and (p_from is null or p.created_at::date >= p_from)
      and (p_to is null or p.created_at::date <= p_to)
      and (
        v_search = ''
        or p.reference ilike '%' || v_search || '%'
        or coalesce(p.paystack_reference, '') ilike '%' || v_search || '%'
        or coalesce(pp.display_name, '') ilike '%' || v_search || '%'
        or coalesce(p.guest_email, '') ilike '%' || v_search || '%'
        or coalesce(p.guest_phone, '') ilike '%' || v_search || '%'
        or coalesce(pr.email, '') ilike '%' || v_search || '%'
        or coalesce(pr.full_name, '') ilike '%' || v_search || '%'
        or coalesce(pr.display_name, '') ilike '%' || v_search || '%'
      )
  ),
  paged as (
    select
      f.created_at,
      jsonb_build_object(
        'id', f.id,
        'reference', f.reference,
        'paystack_reference', f.paystack_reference,
        'provider_id', f.provider_id,
        'provider_name', f.provider_name,
        'payment_type', f.payment_type::text,
        'payer_type', f.payer_type::text,
        'payer_name', case
          when f.payer_type = 'guest' then 'Guest'
          else coalesce(nullif(btrim(f.payer_full_name), ''), nullif(btrim(f.payer_display_name), ''), 'Customer')
        end,
        'masked_email', case
          when coalesce(f.payer_email, f.guest_email) is null
            or position('@' in coalesce(f.payer_email, f.guest_email)) <= 1 then null
          else left(coalesce(f.payer_email, f.guest_email), 1) || '***@'
               || split_part(coalesce(f.payer_email, f.guest_email), '@', 2)
        end,
        'masked_phone', case
          when coalesce(f.guest_phone, f.payer_phone) is null
            or length(regexp_replace(coalesce(f.guest_phone, f.payer_phone), '[^0-9]', '', 'g')) < 3 then null
          else '***' || right(regexp_replace(coalesce(f.guest_phone, f.payer_phone), '[^0-9]', '', 'g'), 3)
        end,
        'amount_minor', f.amount_minor,
        'amount_kes', f.amount_minor / 100.0,
        'currency', f.currency::text,
        'status', f.status::text,
        'channel', f.channel,
        'description', f.description,
        'mpesa_status', coalesce(
          nullif(coalesce(f.metadata, '{}'::jsonb) ->> 'stk_push_status', ''),
          case f.status::text
            when 'successful' then 'success'
            when 'pending' then 'pending'
            when 'expired' then 'expired'
            when 'reversed' then 'reversed'
            when 'failed' then coalesce(nullif(f.failure_code, ''), 'failed')
            else f.status::text
          end
        ),
        'verification_result', case
          when f.status = 'successful' or f.verified_at is not null then 'verified'
          else 'not_verified'
        end,
        'finalized_source', nullif(coalesce(f.metadata, '{}'::jsonb) ->> 'finalized_source', ''),
        'initialized_at', f.initialized_at,
        'verified_at', f.verified_at,
        'expires_at', f.expires_at,
        'reversed_at', f.reversed_at,
        'failed_reason', f.failed_reason,
        'failure_code', f.failure_code,
        'created_at', f.created_at,
        'updated_at', f.updated_at,
        'unlock_id', f.unlock_id,
        'unlock_status', case
          when f.unlock_id is null then 'none'
          when f.status = 'successful' then 'active'
          when f.status = 'reversed' then 'revoked'
          else 'inactive'
        end,
        'unlock_channel', f.unlock_channel::text,
        'unlocked_at', f.unlock_unlocked_at,
        'unlock_token_issued', (f.unlock_token_hash is not null),
        'webhook_event_count', f.webhook_event_count,
        'last_webhook_status', f.last_webhook_status,
        'duplicate_webhook_deliveries', f.duplicate_deliveries
      ) as item
    from filtered f
    order by f.created_at desc
    limit v_limit offset v_offset
  )
  select
    (select count(*) from filtered),
    (select coalesce(jsonb_agg(paged.item order by paged.created_at desc), '[]'::jsonb) from paged)
  into v_total, v_items;

  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

revoke all on function public.admin_list_payment_transactions(text, text, date, date, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admin_list_payment_transactions(text, text, date, date, integer, integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- Admin webhook event history (verified + unverified security events)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_webhook_events(
  p_search text default '',
  p_status text default 'all',
  p_verified text default 'all',
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_status text := coalesce(nullif(btrim(p_status), ''), 'all');
  v_verified text := coalesce(nullif(btrim(p_verified), ''), 'all');
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_total bigint;
  v_items jsonb;
begin
  if v_status not in ('all', 'received', 'processed', 'ignored', 'failed', 'rejected')
     or v_verified not in ('all', 'verified', 'unverified') then
    return jsonb_build_object('total', 0, 'items', '[]'::jsonb);
  end if;

  with combined as (
    select
      'verified'::text as source,
      we.id::text as id,
      we.event_type,
      we.paystack_reference as reference,
      false as reference_unverified,
      coalesce(we.signature_scheme, 'legacy') as signature_scheme,
      we.signature_timestamp,
      we.status,
      coalesce(we.verification_result, 'verified') as verification_result,
      coalesce(we.error_message, '') as failure_reason,
      we.processing_note,
      we.duplicate_count,
      1 as attempt_count,
      we.payment_id,
      we.received_at,
      we.processed_at,
      coalesce(we.processed_at, we.received_at) as last_seen_at
    from public.paystack_webhook_events we
    union all
    select
      'unverified'::text as source,
      'security-' || se.id::text as id,
      se.event_type,
      se.candidate_reference as reference,
      true as reference_unverified,
      se.signature_scheme,
      null::timestamptz as signature_timestamp,
      se.status,
      se.verification_result,
      se.failure_reason,
      'Signature verification failed; event was not processed.'::text as processing_note,
      0 as duplicate_count,
      se.attempt_count,
      null::uuid as payment_id,
      se.first_received_at as received_at,
      null::timestamptz as processed_at,
      se.last_received_at as last_seen_at
    from public.paystack_webhook_security_events se
  ),
  filtered as (
    select c.*
    from combined c
    where (v_status = 'all' or c.status = v_status)
      and (v_verified = 'all' or c.source = v_verified)
      and (
        v_search = ''
        or coalesce(c.reference, '') ilike '%' || v_search || '%'
        or c.event_type ilike '%' || v_search || '%'
        or c.verification_result ilike '%' || v_search || '%'
        or coalesce(c.failure_reason, '') ilike '%' || v_search || '%'
        or c.source ilike '%' || v_search || '%'
      )
  ),
  paged as (
    select
      f.received_at,
      jsonb_build_object(
        'source', f.source,
        'id', f.id,
        'event_type', f.event_type,
        'reference', f.reference,
        'reference_unverified', f.reference_unverified,
        'signature_scheme', f.signature_scheme,
        'signature_timestamp', f.signature_timestamp,
        'signature_verified', (f.source = 'verified'),
        'status', f.status,
        'verification_result', f.verification_result,
        'failure_reason', f.failure_reason,
        'processing_note', f.processing_note,
        'duplicate_count', f.duplicate_count,
        'attempt_count', f.attempt_count,
        'payment_id', f.payment_id,
        'received_at', f.received_at,
        'processed_at', f.processed_at,
        'last_seen_at', f.last_seen_at
      ) as item
    from filtered f
    order by f.received_at desc
    limit v_limit offset v_offset
  )
  select
    (select count(*) from filtered),
    (select coalesce(jsonb_agg(paged.item order by paged.received_at desc), '[]'::jsonb) from paged)
  into v_total, v_items;

  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

revoke all on function public.admin_list_webhook_events(text, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admin_list_webhook_events(text, text, text, integer, integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- Admin contact-unlock history (never returns unlock token hashes)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_contact_unlocks(
  p_search text default '',
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_total bigint;
  v_items jsonb;
begin
  with filtered as (
    select
      cu.id,
      cu.payment_id,
      cu.provider_id,
      cu.channel,
      cu.amount_minor,
      cu.currency,
      cu.unlocked_at,
      cu.created_at,
      cu.unlock_token_hash,
      p.reference as payment_reference,
      p.status as payment_status,
      p.payer_type,
      p.guest_email,
      p.guest_phone,
      pp.display_name as provider_name,
      pr.full_name as payer_full_name,
      pr.display_name as payer_display_name,
      pr.email as payer_email
    from public.contact_unlocks cu
    join public.payments p on p.id = cu.payment_id
    left join public.provider_profiles pp on pp.id = cu.provider_id
    left join public.profiles pr on pr.id = cu.user_id
    where (
      v_search = ''
      or p.reference ilike '%' || v_search || '%'
      or coalesce(pp.display_name, '') ilike '%' || v_search || '%'
      or coalesce(p.guest_email, '') ilike '%' || v_search || '%'
      or coalesce(pr.email, '') ilike '%' || v_search || '%'
      or coalesce(pr.full_name, '') ilike '%' || v_search || '%'
      or coalesce(pr.display_name, '') ilike '%' || v_search || '%'
    )
  ),
  paged as (
    select
      f.unlocked_at,
      jsonb_build_object(
        'id', f.id,
        'payment_id', f.payment_id,
        'payment_reference', f.payment_reference,
        'provider_id', f.provider_id,
        'provider_name', f.provider_name,
        'payer_type', f.payer_type::text,
        'payer_name', case
          when f.payer_type = 'guest' then 'Guest'
          else coalesce(nullif(btrim(f.payer_full_name), ''), nullif(btrim(f.payer_display_name), ''), 'Customer')
        end,
        'masked_email', case
          when coalesce(f.payer_email, f.guest_email) is null
            or position('@' in coalesce(f.payer_email, f.guest_email)) <= 1 then null
          else left(coalesce(f.payer_email, f.guest_email), 1) || '***@'
               || split_part(coalesce(f.payer_email, f.guest_email), '@', 2)
        end,
        'masked_phone', case
          when f.guest_phone is null
            or length(regexp_replace(f.guest_phone, '[^0-9]', '', 'g')) < 3 then null
          else '***' || right(regexp_replace(f.guest_phone, '[^0-9]', '', 'g'), 3)
        end,
        'channel', f.channel::text,
        'amount_minor', f.amount_minor,
        'amount_kes', f.amount_minor / 100.0,
        'currency', f.currency::text,
        'unlocked_at', f.unlocked_at,
        'payment_status', f.payment_status::text,
        'authorization_active', (f.payment_status = 'successful'),
        'unlock_token_issued', (f.unlock_token_hash is not null),
        'created_at', f.created_at
      ) as item
    from filtered f
    order by f.unlocked_at desc
    limit v_limit offset v_offset
  )
  select
    (select count(*) from filtered),
    (select coalesce(jsonb_agg(paged.item order by paged.unlocked_at desc), '[]'::jsonb) from paged)
  into v_total, v_items;

  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

revoke all on function public.admin_list_contact_unlocks(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admin_list_contact_unlocks(text, integer, integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- Payment-related admin audit history
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_payment_audit_logs(
  p_search text default '',
  p_action text default '',
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_total bigint;
  v_items jsonb;
begin
  if v_action <> '' and v_action !~ '^[a-z0-9_.-]{1,80}$' then
    v_action := '';
  end if;

  with filtered as (
    select a.*
    from public.admin_audit_logs a
    where (
        a.action like 'payment.%'
        or a.action like 'payment_settings.%'
        or a.entity_type in ('payment', 'payment_settings', 'webhook_event')
      )
      and (v_action = '' or a.action = v_action)
      and (
        v_search = ''
        or a.action ilike '%' || v_search || '%'
        or a.entity_type ilike '%' || v_search || '%'
        or coalesce(a.entity_id, '') ilike '%' || v_search || '%'
        or coalesce(a.reason, '') ilike '%' || v_search || '%'
      )
  ),
  paged as (
    select
      f.created_at,
      jsonb_build_object(
        'id', f.id,
        'actor_user_id', f.actor_user_id,
        'actor_role', f.actor_role,
        'action', f.action,
        'entity_type', f.entity_type,
        'entity_id', f.entity_id,
        'before_state', f.before_state,
        'after_state', f.after_state,
        'reason', f.reason,
        'created_at', f.created_at
      ) as item
    from filtered f
    order by f.created_at desc
    limit v_limit offset v_offset
  )
  select
    (select count(*) from filtered),
    (select coalesce(jsonb_agg(paged.item order by paged.created_at desc), '[]'::jsonb) from paged)
  into v_total, v_items;

  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

revoke all on function public.admin_list_payment_audit_logs(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admin_list_payment_audit_logs(text, text, integer, integer)
  to service_role;
