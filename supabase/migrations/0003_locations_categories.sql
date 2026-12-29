-- ============================================================================
-- TrustMatePlus — 0003 Location directory, categories and video categories
-- Preserves the existing 914 Kenyan locations and their identifiers.
-- Hierarchy: Country -> County -> Town/City -> Neighbourhood.
-- ============================================================================

create table if not exists public.locations (
  id text primary key,
  parent_id text references public.locations (id) on delete set null,
  county_id text not null,
  name text not null,
  country text not null default 'Kenya',
  county text not null,
  town text not null default '',
  neighbourhood text not null default '',
  level public.location_level not null,
  location_type text,
  alternate_names text[] not null default '{}',
  latitude double precision,
  longitude double precision,
  coordinate_source public.coordinate_source not null default 'unset',
  source_classification public.location_source_classification,
  review_status public.location_review_status not null default 'approved',
  boundary_review jsonb,
  approximate_location boolean not null default true,
  description text,
  map_visible boolean not null default false,
  public_display boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Unresolved cross-county "Boundary Review" queue rows (county
  -- 'Boundary Review') are intentionally parentless until an admin assigns a
  -- county. They stay hidden from public queries via review_status.
  constraint locations_county_level_check check (
    (level = 'county' and parent_id is null and county_id = id)
    or (level <> 'county' and (
      parent_id is not null
      or review_status = 'boundary_review'
      or boundary_review is not null
    ))
  )
);

create index if not exists locations_parent_idx on public.locations (parent_id);
create index if not exists locations_county_id_idx on public.locations (county_id);
create index if not exists locations_level_idx on public.locations (level);
create index if not exists locations_county_town_idx on public.locations (county, town);
create index if not exists locations_public_idx on public.locations (is_active, public_display, map_visible);
create index if not exists locations_name_lower_idx on public.locations (lower(name));

drop trigger if exists locations_set_updated_at on public.locations;
create trigger locations_set_updated_at
  before update on public.locations
  for each row execute function public.set_updated_at();

-- Categories (service categories) -------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  image_url text,
  image_media_id uuid,
  icon_key text not null default 'sparkles',
  is_active boolean not null default true,
  display_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists categories_active_order_idx on public.categories (is_active, display_order);

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- Video categories (strictly separate from service categories) --------------
create table if not exists public.video_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  image_url text,
  image_media_id uuid,
  is_active boolean not null default true,
  display_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists video_categories_active_order_idx on public.video_categories (is_active, display_order);

drop trigger if exists video_categories_set_updated_at on public.video_categories;
create trigger video_categories_set_updated_at
  before update on public.video_categories
  for each row execute function public.set_updated_at();
