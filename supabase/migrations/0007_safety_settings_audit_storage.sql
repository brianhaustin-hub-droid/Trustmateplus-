-- ============================================================================
-- TrustMatePlus — 0007 Safety reports, notifications, settings, audit logs
-- and storage usage reporting.
-- ============================================================================

create table if not exists public.platform_settings (
  id boolean primary key default true check (id = true),
  platform_name text not null default 'TrustMatePlus',
  tagline text not null default 'Trust. Connection. Convenience.',
  contact_unlock_fee_kes integer not null default 100 check (contact_unlock_fee_kes > 0),
  require_identity_verification_for_badge boolean not null default true,
  auto_approve_providers boolean not null default false check (auto_approve_providers = false),
  enable_new_applications boolean not null default true,
  enable_public_registration boolean not null default true,
  email_notifications_enabled boolean not null default true,
  safety_alert_notifications_enabled boolean not null default true,
  support_email text not null default '',
  payment_provider_label text not null default 'M-Pesa via Paystack (Planned)',
  site_content jsonb not null default '{}'::jsonb,
  map_tile_config jsonb not null default '{}'::jsonb,
  branding_settings jsonb not null default '{}'::jsonb,
  storage_provider text not null default 'cloudflare_r2'
    check (storage_provider = 'cloudflare_r2'),
  storage_quota_gb integer not null default 10 check (storage_quota_gb > 0),
  storage_warning_thresholds_percent integer[] not null default array[70, 85, 95],
  storage_settings jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists platform_settings_set_updated_at on public.platform_settings;
create trigger platform_settings_set_updated_at
  before update on public.platform_settings
  for each row execute function public.set_updated_at();

-- Authoritative contact-unlock fee helper (server-side source of truth).
create or replace function public.current_contact_unlock_fee_minor()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select (contact_unlock_fee_kes::bigint * 100)
  from public.platform_settings
  where id = true;
$$;

revoke all on function public.current_contact_unlock_fee_minor() from public, anon, authenticated;
grant execute on function public.current_contact_unlock_fee_minor() to service_role;

create table if not exists public.safety_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid references public.profiles (id) on delete set null,
  reporter_guest_session_id text,
  target_type public.report_target_type not null,
  target_id uuid not null,
  target_name text not null default '',
  reason text not null,
  details text not null default '',
  status public.report_status not null default 'open',
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists safety_reports_status_idx on public.safety_reports (status);
create index if not exists safety_reports_reporter_idx on public.safety_reports (reporter_user_id);
create index if not exists safety_reports_target_idx on public.safety_reports (target_type, target_id);

drop trigger if exists safety_reports_set_updated_at on public.safety_reports;
create trigger safety_reports_set_updated_at
  before update on public.safety_reports
  for each row execute function public.set_updated_at();

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  guest_session_id text,
  title text not null,
  message text not null default '',
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now(),
  constraint notifications_recipient_check check (user_id is not null or guest_session_id is not null)
);

create index if not exists notifications_user_idx on public.notifications (user_id, read);
create index if not exists notifications_guest_idx on public.notifications (guest_session_id);

-- Admin audit logs -----------------------------------------------------------
create table if not exists public.admin_audit_logs (
  id bigserial primary key,
  actor_user_id uuid references public.profiles (id) on delete set null,
  actor_role text not null default 'admin',
  action text not null,
  entity_type text not null,
  entity_id text,
  before_state jsonb,
  after_state jsonb,
  reason text,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_actor_idx on public.admin_audit_logs (actor_user_id);
create index if not exists admin_audit_logs_entity_idx on public.admin_audit_logs (entity_type, entity_id);
create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);

-- Storage usage reporting (Cloudflare R2 Standard, initial 10 GB allowance)
create table if not exists public.storage_usage_snapshots (
  id bigserial primary key,
  total_bytes bigint not null default 0,
  public_bytes bigint not null default 0,
  private_bytes bigint not null default 0,
  image_count integer not null default 0,
  video_count integer not null default 0,
  upload_operations bigint not null default 0,
  read_operations bigint not null default 0,
  failed_uploads bigint not null default 0,
  quota_gb integer not null default 10,
  usage_percent numeric(6, 2) not null default 0,
  warning_level integer not null default 0,
  source text not null default 'manual' check (source in ('manual', 'r2_metrics', 'backend_job')),
  recorded_at timestamptz not null default now()
);

create index if not exists storage_usage_snapshots_recorded_idx
  on public.storage_usage_snapshots (recorded_at desc);
