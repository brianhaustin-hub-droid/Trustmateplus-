-- ============================================================================
-- TrustMatePlus — 0005 Media metadata and upload sessions
-- Media binaries live ONLY in Cloudflare R2 (public or private bucket).
-- Supabase Storage is not used.
-- ============================================================================

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid references public.provider_profiles (id) on delete cascade,
  application_id uuid references public.provider_applications (id) on delete set null,
  owner_user_id uuid references public.profiles (id) on delete set null,
  category_id uuid references public.categories (id) on delete set null,
  video_category_id uuid references public.video_categories (id) on delete set null,
  kind public.media_kind not null,
  tier public.media_tier not null default 'private',
  bucket text not null default 'private' check (bucket in ('public', 'private')),
  object_key text not null unique,
  original_object_key text,
  thumbnail_object_key text,
  mime_type text not null,
  file_extension text not null,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  checksum_sha256 text,
  width integer,
  height integer,
  duration_seconds numeric(10, 2),
  title text not null default '',
  description text not null default '',
  alt_text text not null default '',
  tags text[] not null default '{}',
  is_primary boolean not null default false,
  display_order integer not null default 1,
  lifecycle_status public.media_lifecycle_status not null default 'draft',
  publication_status public.media_publication_status not null default 'unpublished',
  rights_confirmed boolean not null default false,
  consent_confirmed boolean not null default false,
  submitted_by_role public.app_role not null default 'provider',
  uploaded_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Only published media may be public.
  constraint media_public_requires_published check (
    bucket = 'private' or (lifecycle_status = 'published' and publication_status = 'published')
  ),
  constraint media_published_requires_consent check (
    kind <> 'video' or lifecycle_status <> 'published' or (rights_confirmed and consent_confirmed)
  )
);

create index if not exists media_assets_provider_idx on public.media_assets (provider_id);
create index if not exists media_assets_application_idx on public.media_assets (application_id);
create index if not exists media_assets_owner_idx on public.media_assets (owner_user_id);
create index if not exists media_assets_kind_idx on public.media_assets (kind);
create index if not exists media_assets_lifecycle_idx on public.media_assets (lifecycle_status);
create index if not exists media_assets_publication_idx on public.media_assets (publication_status);
create index if not exists media_assets_bucket_idx on public.media_assets (bucket);
create index if not exists media_assets_video_category_idx on public.media_assets (video_category_id);

-- Only one primary image per provider.
create unique index if not exists media_assets_one_primary_image_per_provider
  on public.media_assets (provider_id)
  where kind = 'image' and is_primary = true and provider_id is not null;

drop trigger if exists media_assets_set_updated_at on public.media_assets;
create trigger media_assets_set_updated_at
  before update on public.media_assets
  for each row execute function public.set_updated_at();

alter table public.categories
  drop constraint if exists categories_image_media_fk;
alter table public.categories
  add constraint categories_image_media_fk
  foreign key (image_media_id) references public.media_assets (id) on delete set null;

alter table public.video_categories
  drop constraint if exists video_categories_image_media_fk;
alter table public.video_categories
  add constraint video_categories_image_media_fk
  foreign key (image_media_id) references public.media_assets (id) on delete set null;

-- Tracks presigned single and multipart uploads until completion.
create table if not exists public.media_upload_sessions (
  id uuid primary key default gen_random_uuid(),
  media_asset_id uuid not null references public.media_assets (id) on delete cascade,
  bucket text not null check (bucket in ('public', 'private')),
  object_key text not null,
  upload_mode text not null default 'single'
    check (upload_mode in ('single', 'multipart')),
  r2_upload_id text,
  part_size_bytes bigint,
  parts jsonb not null default '[]'::jsonb,
  status text not null default 'initialized'
    check (status in ('initialized', 'uploading', 'completed', 'aborted', 'expired')),
  expires_at timestamptz not null,
  completed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists media_upload_sessions_asset_idx on public.media_upload_sessions (media_asset_id);
create index if not exists media_upload_sessions_status_idx on public.media_upload_sessions (status);

drop trigger if exists media_upload_sessions_set_updated_at on public.media_upload_sessions;
create trigger media_upload_sessions_set_updated_at
  before update on public.media_upload_sessions
  for each row execute function public.set_updated_at();
