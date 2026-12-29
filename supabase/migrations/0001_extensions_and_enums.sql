-- ============================================================================
-- TrustMatePlus — 0001 Extensions and enum types
-- Supabase = PostgreSQL database + authentication ONLY.
-- All binary media storage is Cloudflare R2 (see docs/R2_BUCKET_SETUP.md).
-- ============================================================================

-- gen_random_uuid() is built into PostgreSQL 13+; no extension is required.

-- Identity and roles ---------------------------------------------------------
do $$ begin
  create type public.app_role as enum ('customer', 'provider', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('active', 'suspended');
exception when duplicate_object then null; end $$;

-- Provider lifecycle ---------------------------------------------------------
do $$ begin
  create type public.verification_status as enum ('unverified', 'pending_review', 'verified');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.listing_status as enum ('draft', 'published', 'unpublished', 'suspended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.application_status as enum ('pending_review', 'approved', 'rejected', 'more_info_required');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.consent_status as enum ('pending', 'granted', 'revoked');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.availability_slot_status as enum ('available', 'unavailable');
exception when duplicate_object then null; end $$;

-- Locations ------------------------------------------------------------------
do $$ begin
  create type public.location_level as enum ('county', 'town', 'neighbourhood');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.coordinate_source as enum ('verified_public', 'admin_map_picker', 'imported', 'unset');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.location_source_classification as enum (
    'KNBS_CENSUS_2019',
    'COUNTY_DOCUMENT',
    'CURATED_SUPPLEMENTAL',
    'ADMIN_REVIEW_REQUIRED'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.location_review_status as enum ('approved', 'boundary_review', 'needs_verification');
exception when duplicate_object then null; end $$;

-- Media ----------------------------------------------------------------------
do $$ begin
  create type public.media_kind as enum ('image', 'video');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.media_tier as enum ('public', 'private');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.media_lifecycle_status as enum (
    'draft',
    'uploading',
    'uploaded',
    'pending_review',
    'approved',
    'published',
    'rejected',
    'archived'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.media_publication_status as enum ('published', 'unpublished');
exception when duplicate_object then null; end $$;

-- Bookings and payments ------------------------------------------------------
do $$ begin
  create type public.booking_status as enum ('pending', 'accepted', 'declined', 'completed', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.contact_unlock_channel as enum ('whatsapp', 'call', 'both');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_type as enum ('contact_unlock', 'booking');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('pending', 'successful', 'failed', 'expired');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_payer_type as enum ('guest', 'customer');
exception when duplicate_object then null; end $$;

-- Safety and administration --------------------------------------------------
do $$ begin
  create type public.report_target_type as enum ('provider', 'user');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_status as enum ('open', 'reviewed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.storage_connection_status as enum ('not_connected', 'configuration_pending', 'connected', 'error');
exception when duplicate_object then null; end $$;
