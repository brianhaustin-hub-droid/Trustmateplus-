-- TrustMatePlus — 0019 Phase 3 RLS hardening
-- Booking status changes and safety report inserts now go through Edge Functions
-- (service role). Remove direct client mutation policies that could bypass
-- server validation, rate limits, transitions and audit logging.

drop policy if exists bookings_customer_update_own on public.bookings;
drop policy if exists bookings_provider_update_own on public.bookings;

drop policy if exists safety_reports_insert_own on public.safety_reports;

-- Keep admin all-access and service-role operations intact.