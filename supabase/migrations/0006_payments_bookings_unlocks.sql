-- ============================================================================
-- TrustMatePlus — 0006 Guest-first payments, contact unlocks and bookings
-- KES 100 contact-unlock fee lives in platform_settings and is read on the
-- server. Paystack amounts are stored in the smallest currency unit
-- (KES 100 = 10000, i.e. 1/100 of a shilling).
-- ============================================================================

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  paystack_reference text unique,
  provider_id uuid references public.provider_profiles (id) on delete set null,
  payment_type public.payment_type not null default 'contact_unlock',
  payer_type public.payment_payer_type not null default 'guest',
  user_id uuid references public.profiles (id) on delete set null,
  guest_session_id text,
  guest_email text,
  guest_phone text,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'KES',
  status public.payment_status not null default 'pending',
  channel text not null default 'mobile_money',
  description text not null default '',
  paystack_access_code text,
  paystack_authorization_url text,
  metadata jsonb not null default '{}'::jsonb,
  initialized_at timestamptz not null default now(),
  verified_at timestamptz,
  expires_at timestamptz,
  failed_reason text,
  failure_code text,
  -- Optional claim of a past guest transaction by a verified customer account.
  claimed_by_user_id uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_contact_unlock_requires_provider check (
    payment_type <> 'contact_unlock' or provider_id is not null
  ),
  constraint payments_guest_identity check (
    payer_type <> 'guest' or (guest_email is not null and guest_session_id is not null)
  )
);

create index if not exists payments_provider_idx on public.payments (provider_id);
create index if not exists payments_user_idx on public.payments (user_id);
create index if not exists payments_guest_session_idx on public.payments (guest_session_id);
create index if not exists payments_guest_email_idx on public.payments (lower(guest_email));
create index if not exists payments_status_idx on public.payments (status);
create index if not exists payments_claimed_by_idx on public.payments (claimed_by_user_id);

drop trigger if exists payments_set_updated_at on public.payments;
create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- Contact unlocks: created ONLY by the backend after a verified payment.
create table if not exists public.contact_unlocks (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.payments (id) on delete restrict,
  provider_id uuid not null references public.provider_profiles (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  guest_session_id text,
  unlock_token_hash text,
  channel public.contact_unlock_channel not null default 'both',
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'KES',
  unlocked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint contact_unlocks_actor_check check (
    user_id is not null or guest_session_id is not null
  )
);

create unique index if not exists contact_unlocks_user_provider_unique
  on public.contact_unlocks (user_id, provider_id)
  where user_id is not null;
create unique index if not exists contact_unlocks_guest_provider_unique
  on public.contact_unlocks (guest_session_id, provider_id)
  where user_id is null and guest_session_id is not null;
create index if not exists contact_unlocks_provider_idx on public.contact_unlocks (provider_id);
create index if not exists contact_unlocks_token_idx on public.contact_unlocks (unlock_token_hash);

-- Paystack webhook idempotency and replay protection.
create table if not exists public.paystack_webhook_events (
  id bigserial primary key,
  event_type text not null,
  paystack_reference text,
  payload_sha256 text not null unique,
  signature text,
  status text not null default 'received'
    check (status in ('received', 'processed', 'ignored', 'failed')),
  error_message text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists paystack_webhook_events_reference_idx
  on public.paystack_webhook_events (paystack_reference);
create index if not exists paystack_webhook_events_status_idx
  on public.paystack_webhook_events (status);

-- Bookings -------------------------------------------------------------------
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid references public.profiles (id) on delete set null,
  guest_session_id text,
  customer_name text not null default '',
  guest_email text,
  guest_phone text,
  provider_id uuid not null references public.provider_profiles (id) on delete restrict,
  category_id uuid references public.categories (id) on delete set null,
  requested_date date not null,
  requested_time time,
  requested_time_slot text not null default '',
  duration_hours numeric(6, 2) not null default 1 check (duration_hours > 0),
  city text not null default '',
  venue_note text not null default '',
  message text not null default '',
  total_amount_minor bigint not null default 0 check (total_amount_minor >= 0),
  currency char(3) not null default 'KES',
  status public.booking_status not null default 'pending',
  cancellation_status text not null default 'none'
    check (cancellation_status in ('none', 'requested', 'cancelled')),
  cancellation_reason text,
  cancelled_at timestamptz,
  payment_id uuid references public.payments (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_actor_check check (
    customer_user_id is not null or guest_session_id is not null
  )
);

create index if not exists bookings_customer_idx on public.bookings (customer_user_id);
create index if not exists bookings_guest_session_idx on public.bookings (guest_session_id);
create index if not exists bookings_provider_idx on public.bookings (provider_id);
create index if not exists bookings_status_idx on public.bookings (status);
create index if not exists bookings_date_idx on public.bookings (requested_date);
create index if not exists bookings_payment_idx on public.bookings (payment_id);

drop trigger if exists bookings_set_updated_at on public.bookings;
create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- NOTE: public.current_contact_unlock_fee_minor() is created in 0007, after
-- platform_settings exists. PostgreSQL validates SQL function bodies at creation.
