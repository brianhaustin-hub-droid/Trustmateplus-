-- ============================================================================
-- TrustMatePlus — 0013 Explicit Data API table and sequence privileges
-- Fresh Supabase projects create tables in public with only
-- TRUNCATE/REFERENCES/TRIGGER/MAINTAIN for anon, authenticated and service_role
-- (no SELECT/INSERT/UPDATE/DELETE). The RLS policies in 0008-0012 therefore
-- cannot take effect until the matching table privileges are granted.
--
-- These grants do NOT weaken RLS: every public table still has RLS enabled.
-- Only the commands already covered by an existing policy are granted to
-- anon/authenticated. service_role (server-side Edge Functions) receives DML
-- on all public tables and sequences. The service-only tables
-- (provider_login_identities, auth_login_attempts, guest_sessions) remain
-- inaccessible to anon and authenticated.
-- ============================================================================

-- Server-side Edge Functions (service role, bypasses RLS by design).
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Public / guest read-only tables (SELECT policies in 0008).
grant select on table
  public.categories,
  public.locations,
  public.media_assets,
  public.platform_settings,
  public.provider_availability,
  public.provider_profile_categories,
  public.provider_profiles,
  public.video_categories
to anon;

-- Authenticated reads for every table that has an authenticated SELECT policy.
grant select on table
  public.admin_audit_logs,
  public.bookings,
  public.categories,
  public.contact_unlocks,
  public.locations,
  public.media_assets,
  public.media_upload_sessions,
  public.notifications,
  public.payments,
  public.paystack_webhook_events,
  public.platform_settings,
  public.profiles,
  public.provider_application_categories,
  public.provider_applications,
  public.provider_availability,
  public.provider_private_contacts,
  public.provider_profile_categories,
  public.provider_profiles,
  public.safety_reports,
  public.storage_usage_snapshots,
  public.user_roles,
  public.video_categories
to authenticated;

-- Authenticated writes only for tables with matching INSERT/UPDATE/DELETE
-- policies. RLS still decides which rows each user may change.
grant insert, update, delete on table
  public.bookings,
  public.categories,
  public.locations,
  public.platform_settings,
  public.profiles,
  public.provider_application_categories,
  public.provider_applications,
  public.provider_availability,
  public.provider_private_contacts,
  public.provider_profile_categories,
  public.provider_profiles,
  public.video_categories
to authenticated;

grant update on table public.notifications to authenticated;

grant insert, update on table public.safety_reports to authenticated;

-- Keep service-only tables explicitly locked away from browser roles.
revoke all on table
  public.auth_login_attempts,
  public.guest_sessions,
  public.provider_login_identities
from public, anon, authenticated;
