-- ============================================================================
-- TrustMatePlus — 0021 Transaction-safe payment finalization
-- Used by BOTH paystack-webhook and payments-verify.
--
-- 1. finalize_payment(): row-locked, idempotent finalization.
--    - validates exact reference, amount and currency against the DB row
--    - recognizes successful / pending / abandoned / failed / reversed / expired
--    - pending -> successful happens exactly once (row lock + status guard)
--    - creates exactly one contact_unlocks row per successful payment
--    - a reversed successful payment loses contact authorization
-- 2. issue_guest_unlock_token(): atomically issues or rotates (recovery) the
--    hashed one-time guest unlock token only for a successful guest payment.
-- 3. Webhook event audit columns and revised payment transition trigger.
-- ============================================================================

alter table public.payments
  add column if not exists reversed_at timestamptz;

alter table public.paystack_webhook_events
  add column if not exists payment_id uuid references public.payments (id) on delete set null;
alter table public.paystack_webhook_events
  add column if not exists signature_scheme text;
alter table public.paystack_webhook_events
  add column if not exists signature_timestamp timestamptz;
alter table public.paystack_webhook_events
  add column if not exists processing_note text;

-- ---------------------------------------------------------------------------
-- Payment status transitions: pending -> successful/failed/expired and
-- successful -> reversed. All other finalized transitions stay blocked.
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
      if old.status = 'pending' then
        if new.status not in ('successful', 'failed', 'expired') then
          raise exception 'Invalid payment status transition from pending to %.', new.status
            using errcode = '23514';
        end if;
      elsif old.status = 'successful' then
        if new.status <> 'reversed' then
          raise exception 'Finalized payment status cannot change (from % to %).', old.status, new.status
            using errcode = '23514';
        end if;
      else
        raise exception 'Finalized payment status cannot change (from % to %).', old.status, new.status
          using errcode = '23514';
      end if;

      if new.status = 'successful' and new.verified_at is null then
        new.verified_at := now();
      end if;
      if new.status = 'reversed' and new.reversed_at is null then
        new.reversed_at := now();
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_payment_integrity() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Transaction-safe finalization
-- ---------------------------------------------------------------------------
create or replace function public.finalize_payment(
  p_reference text,
  p_paystack_amount bigint,
  p_currency text,
  p_paystack_reference text,
  p_source text,
  p_gateway_status text,
  p_gateway_response text default null,
  p_paid_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay public.payments%rowtype;
  v_gateway text := lower(coalesce(p_gateway_status, 'unknown'));
  v_unlock_id uuid;
  v_created boolean := false;
  v_actor_user uuid;
  v_actor_guest text;
  v_channel public.contact_unlock_channel;
  v_existing_status text;
begin
  if p_reference is null or btrim(p_reference) = '' then
    return jsonb_build_object('result', 'rejected', 'reason', 'missing_reference');
  end if;

  -- Row lock: serializes simultaneous webhook and verify requests.
  select * into v_pay from public.payments where reference = p_reference for update;
  if not found then
    return jsonb_build_object('result', 'not_found', 'reference', p_reference);
  end if;

  -- Exact transaction reference check.
  if p_paystack_reference is not null
     and btrim(p_paystack_reference) <> ''
     and btrim(p_paystack_reference) <> v_pay.reference then
    if v_pay.status = 'pending' then
      update public.payments
        set status = 'failed',
            failed_reason = 'Paystack reference mismatch.',
            failure_code = 'reference_mismatch'
        where id = v_pay.id;
    end if;
    return jsonb_build_object(
      'result', 'rejected',
      'reason', 'reference_mismatch',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', case when v_pay.status = 'pending' then 'failed' else v_pay.status::text end
    );
  end if;

  -- Canonical gateway status.
  if v_gateway in ('success', 'successful', 'completed') then
    v_gateway := 'success';
  elsif v_gateway in ('pending', 'ongoing', 'queued', 'processing', 'awaiting', 'pay_offline', 'pay_pending') then
    v_gateway := 'pending';
  elsif v_gateway in ('failed', 'declined', 'error', 'cancelled', 'canceled', 'pay_failed') then
    v_gateway := 'failed';
  elsif v_gateway = 'abandoned' then
    v_gateway := 'abandoned';
  elsif v_gateway in ('reversed', 'reversal', 'refunded') then
    v_gateway := 'reversed';
  elsif v_gateway = 'expired' then
    v_gateway := 'expired';
  else
    v_gateway := 'unknown';
  end if;

  -- A successful finalization requires the Paystack amount and currency.
  if v_gateway = 'success' then
    if p_paystack_amount is null or p_currency is null or btrim(p_currency) = '' then
      return jsonb_build_object(
        'result', 'rejected',
        'reason', 'missing_amount_or_currency',
        'payment_id', v_pay.id,
        'reference', v_pay.reference,
        'status', v_pay.status::text
      );
    end if;
  end if;

  if p_paystack_amount is not null and p_paystack_amount <> v_pay.amount_minor then
    if v_pay.status = 'pending' then
      update public.payments
        set status = 'failed',
            failed_reason = 'Paystack amount mismatch.',
            failure_code = 'amount_mismatch'
        where id = v_pay.id;
    end if;
    return jsonb_build_object(
      'result', 'rejected',
      'reason', 'amount_mismatch',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', case when v_pay.status = 'pending' then 'failed' else v_pay.status::text end
    );
  end if;

  if p_currency is not null and btrim(p_currency) <> ''
     and upper(btrim(p_currency)) <> upper(v_pay.currency::text) then
    if v_pay.status = 'pending' then
      update public.payments
        set status = 'failed',
            failed_reason = 'Paystack currency mismatch.',
            failure_code = 'currency_mismatch'
        where id = v_pay.id;
    end if;
    return jsonb_build_object(
      'result', 'rejected',
      'reason', 'currency_mismatch',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', case when v_pay.status = 'pending' then 'failed' else v_pay.status::text end
    );
  end if;

  if v_gateway = 'pending' then
    return jsonb_build_object(
      'result', 'pending',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', v_pay.status::text
    );
  end if;

  if v_gateway = 'unknown' then
    return jsonb_build_object(
      'result', 'ignored',
      'reason', 'unsupported_gateway_status',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', v_pay.status::text
    );
  end if;

  -- -------------------------------------------------------------------------
  -- SUCCESS
  -- -------------------------------------------------------------------------
  if v_gateway = 'success' then
    if v_pay.status = 'successful' then
      -- Idempotent repeat: ensure the single unlock row exists.
      select id into v_unlock_id from public.contact_unlocks where payment_id = v_pay.id;
      if v_unlock_id is null and v_pay.payment_type = 'contact_unlock' and v_pay.provider_id is not null then
        v_actor_user := v_pay.user_id;
        v_actor_guest := case when v_pay.user_id is null then v_pay.guest_session_id else null end;
        v_channel := case coalesce(v_pay.metadata->>'channel', 'both')
          when 'whatsapp' then 'whatsapp'::public.contact_unlock_channel
          when 'call' then 'call'::public.contact_unlock_channel
          else 'both'::public.contact_unlock_channel
        end;
        begin
          insert into public.contact_unlocks
            (payment_id, provider_id, user_id, guest_session_id, channel, amount_minor, currency, unlocked_at)
          values
            (v_pay.id, v_pay.provider_id, v_actor_user, v_actor_guest, v_channel, v_pay.amount_minor, v_pay.currency, coalesce(v_pay.verified_at, now()))
          on conflict (payment_id) do nothing
          returning id into v_unlock_id;
          if v_unlock_id is not null then v_created := true; end if;
        exception when unique_violation then
          v_unlock_id := null;
        end;
        if v_unlock_id is null then
          select id into v_unlock_id from public.contact_unlocks where payment_id = v_pay.id;
        end if;
      end if;
      return jsonb_build_object(
        'result', 'already_finalized',
        'payment_id', v_pay.id,
        'reference', v_pay.reference,
        'status', 'successful',
        'unlock_id', v_unlock_id,
        'unlock_created', v_created
      );
    end if;

    if v_pay.status <> 'pending' then
      return jsonb_build_object(
        'result', 'already_finalized',
        'payment_id', v_pay.id,
        'reference', v_pay.reference,
        'status', v_pay.status::text,
        'unlock_id', null,
        'unlock_created', false
      );
    end if;

    update public.payments
      set status = 'successful',
          verified_at = coalesce(p_paid_at, now()),
          paystack_reference = coalesce(nullif(btrim(p_paystack_reference), ''), paystack_reference),
          metadata = coalesce(metadata, '{}'::jsonb)
            || jsonb_build_object('finalized_source', coalesce(nullif(btrim(p_source), ''), 'unknown'))
      where id = v_pay.id;

    if v_pay.payment_type = 'contact_unlock' and v_pay.provider_id is not null then
      v_actor_user := v_pay.user_id;
      v_actor_guest := case when v_pay.user_id is null then v_pay.guest_session_id else null end;
      v_channel := case coalesce(v_pay.metadata->>'channel', 'both')
        when 'whatsapp' then 'whatsapp'::public.contact_unlock_channel
        when 'call' then 'call'::public.contact_unlock_channel
        else 'both'::public.contact_unlock_channel
      end;

      begin
        insert into public.contact_unlocks
          (payment_id, provider_id, user_id, guest_session_id, channel, amount_minor, currency, unlocked_at)
        values
          (v_pay.id, v_pay.provider_id, v_actor_user, v_actor_guest, v_channel, v_pay.amount_minor, v_pay.currency, coalesce(p_paid_at, now()))
        on conflict (payment_id) do nothing
        returning id into v_unlock_id;
        if v_unlock_id is not null then
          v_created := true;
        end if;
      exception when unique_violation then
        v_unlock_id := null;
      end;

      if v_unlock_id is null then
        select id into v_unlock_id from public.contact_unlocks where payment_id = v_pay.id;
      end if;
      if v_unlock_id is null and v_actor_user is not null then
        select id into v_unlock_id from public.contact_unlocks
          where user_id = v_actor_user and provider_id = v_pay.provider_id;
      elsif v_unlock_id is null and v_actor_guest is not null then
        select id into v_unlock_id from public.contact_unlocks
          where guest_session_id = v_actor_guest and provider_id = v_pay.provider_id;
      end if;

      if v_created and v_actor_user is not null then
        insert into public.notifications (user_id, title, message, link)
        values (
          v_actor_user,
          'Contact unlocked',
          'Your M-PESA payment was confirmed. Provider contact details are now available.',
          '/dashboard/customer'
        );
      end if;
    end if;

    return jsonb_build_object(
      'result', 'finalized',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', 'successful',
      'unlock_id', v_unlock_id,
      'unlock_created', v_created
    );
  end if;

  -- -------------------------------------------------------------------------
  -- FAILED / ABANDONED
  -- -------------------------------------------------------------------------
  if v_gateway in ('failed', 'abandoned') then
    if v_pay.status = 'pending' then
      update public.payments
        set status = 'failed',
            failed_reason = coalesce(nullif(btrim(p_gateway_response), ''), 'Payment was not completed.'),
            failure_code = v_gateway
        where id = v_pay.id;
      return jsonb_build_object(
        'result', 'failed',
        'payment_id', v_pay.id,
        'reference', v_pay.reference,
        'status', 'failed',
        'reason', v_gateway
      );
    end if;
    return jsonb_build_object(
      'result', 'already_finalized',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', v_pay.status::text,
      'reason', v_gateway
    );
  end if;

  -- -------------------------------------------------------------------------
  -- REVERSED
  -- -------------------------------------------------------------------------
  if v_gateway = 'reversed' then
    if v_pay.status = 'pending' then
      update public.payments
        set status = 'failed',
            failed_reason = coalesce(nullif(btrim(p_gateway_response), ''), 'Payment was reversed.'),
            failure_code = 'reversed'
        where id = v_pay.id;
      return jsonb_build_object(
        'result', 'reversed',
        'payment_id', v_pay.id,
        'reference', v_pay.reference,
        'status', 'failed',
        'reason', 'reversed'
      );
    elsif v_pay.status = 'successful' then
      update public.payments
        set status = 'reversed',
            reversed_at = now(),
            failed_reason = coalesce(nullif(btrim(p_gateway_response), ''), 'Payment was reversed by the payment provider.'),
            failure_code = 'reversed'
        where id = v_pay.id;
      -- Revoke any guest unlock token; access checks also require status=successful.
      update public.contact_unlocks set unlock_token_hash = null where payment_id = v_pay.id;
      return jsonb_build_object(
        'result', 'reversed',
        'payment_id', v_pay.id,
        'reference', v_pay.reference,
        'status', 'reversed',
        'reason', 'reversed'
      );
    end if;
    return jsonb_build_object(
      'result', 'already_finalized',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', v_pay.status::text,
      'reason', 'reversed'
    );
  end if;

  -- -------------------------------------------------------------------------
  -- EXPIRED (approval window ended while still pending)
  -- -------------------------------------------------------------------------
  if v_gateway = 'expired' then
    if v_pay.status = 'pending' then
      update public.payments
        set status = 'expired',
            failed_reason = 'Payment approval window expired.',
            failure_code = 'expired'
        where id = v_pay.id;
      return jsonb_build_object(
        'result', 'expired',
        'payment_id', v_pay.id,
        'reference', v_pay.reference,
        'status', 'expired'
      );
    end if;
    return jsonb_build_object(
      'result', 'already_finalized',
      'payment_id', v_pay.id,
      'reference', v_pay.reference,
      'status', v_pay.status::text
    );
  end if;

  v_existing_status := v_pay.status::text;
  return jsonb_build_object(
    'result', 'ignored',
    'payment_id', v_pay.id,
    'reference', v_pay.reference,
    'status', v_existing_status
  );
end;
$$;

revoke all on function public.finalize_payment(text, bigint, text, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.finalize_payment(text, bigint, text, text, text, text, text, timestamptz)
  to service_role;

-- ---------------------------------------------------------------------------
-- Guest unlock token issuance / recovery (token is stored only as SHA-256 hash)
-- ---------------------------------------------------------------------------
create or replace function public.issue_guest_unlock_token(
  p_payment_id uuid,
  p_token_hash text,
  p_reissue boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay public.payments%rowtype;
  v_unlock public.contact_unlocks%rowtype;
begin
  if p_payment_id is null then
    return jsonb_build_object('issued', false, 'reason', 'missing_payment');
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('issued', false, 'reason', 'invalid_token_hash');
  end if;

  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('issued', false, 'reason', 'payment_not_found');
  end if;
  if v_pay.status <> 'successful' then
    return jsonb_build_object('issued', false, 'reason', 'payment_not_successful');
  end if;
  if v_pay.guest_session_id is null then
    return jsonb_build_object('issued', false, 'reason', 'not_a_guest_payment');
  end if;

  select * into v_unlock from public.contact_unlocks where payment_id = p_payment_id for update;
  if not found then
    return jsonb_build_object('issued', false, 'reason', 'unlock_missing');
  end if;
  if v_unlock.guest_session_id is distinct from v_pay.guest_session_id then
    return jsonb_build_object('issued', false, 'reason', 'guest_session_mismatch');
  end if;
  if v_unlock.unlock_token_hash is not null and not coalesce(p_reissue, false) then
    return jsonb_build_object('issued', false, 'reason', 'already_issued', 'unlock_id', v_unlock.id);
  end if;

  update public.contact_unlocks set unlock_token_hash = p_token_hash where id = v_unlock.id;
  return jsonb_build_object('issued', true, 'unlock_id', v_unlock.id);
end;
$$;

revoke all on function public.issue_guest_unlock_token(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.issue_guest_unlock_token(uuid, text, boolean)
  to service_role;
