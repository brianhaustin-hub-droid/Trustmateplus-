-- ============================================================================
-- TrustMatePlus — 0008 Row Level Security policies
-- Roles: customer, provider, administrator.
-- Server-side Edge Functions use the service role and still verify the caller.
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.locations enable row level security;
alter table public.categories enable row level security;
alter table public.video_categories enable row level security;
alter table public.provider_profiles enable row level security;
alter table public.provider_profile_categories enable row level security;
alter table public.provider_applications enable row level security;
alter table public.provider_application_categories enable row level security;
alter table public.provider_availability enable row level security;
alter table public.media_assets enable row level security;
alter table public.media_upload_sessions enable row level security;
alter table public.payments enable row level security;
alter table public.contact_unlocks enable row level security;
alter table public.paystack_webhook_events enable row level security;
alter table public.bookings enable row level security;
alter table public.platform_settings enable row level security;
alter table public.safety_reports enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.storage_usage_snapshots enable row level security;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()));

create policy profiles_update_own_or_admin on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()))
  with check (id = auth.uid() or public.is_admin(auth.uid()));

-- Profile rows are created by the signup trigger, never by direct client insert.
create policy profiles_admin_insert on public.profiles
  for insert to authenticated
  with check (public.is_admin(auth.uid()));

create policy profiles_admin_delete on public.profiles
  for delete to authenticated
  using (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- User roles: users may read their own roles; only admins read all.
-- No client INSERT/UPDATE/DELETE policies exist. Role changes go through
-- public.admin_assign_role() or the service role. Users cannot self-promote.
-- ---------------------------------------------------------------------------
create policy user_roles_select_own_or_admin on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- Locations: public directory reads published, active locations.
-- ---------------------------------------------------------------------------
create policy locations_public_read on public.locations
  for select to anon, authenticated
  using (is_active = true and public_display = true);

create policy locations_admin_all on public.locations
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- Categories and video categories
-- ---------------------------------------------------------------------------
create policy categories_public_read on public.categories
  for select to anon, authenticated
  using (is_active = true);

create policy categories_admin_all on public.categories
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy video_categories_public_read on public.video_categories
  for select to anon, authenticated
  using (is_active = true);

create policy video_categories_admin_all on public.video_categories
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- Provider profiles: customers browse published listings publicly.
-- Providers read and edit only their own authorized profile.
-- ---------------------------------------------------------------------------
create policy provider_profiles_public_read on public.provider_profiles
  for select to anon, authenticated
  using (listing_status = 'published');

create policy provider_profiles_owner_read on public.provider_profiles
  for select to authenticated
  using (owner_user_id = auth.uid());

create policy provider_profiles_admin_read on public.provider_profiles
  for select to authenticated
  using (public.is_admin(auth.uid()));

create policy provider_profiles_owner_update on public.provider_profiles
  for update to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());

create policy provider_profiles_admin_all on public.provider_profiles
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy provider_profile_categories_public_read on public.provider_profile_categories
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.provider_profiles p
      where p.id = provider_id and p.listing_status = 'published'
    )
  );

create policy provider_profile_categories_owner_read on public.provider_profile_categories
  for select to authenticated
  using (public.is_provider_owner(provider_id, auth.uid()));

create policy provider_profile_categories_admin_all on public.provider_profile_categories
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy provider_profile_categories_owner_write on public.provider_profile_categories
  for all to authenticated
  using (public.is_provider_owner(provider_id, auth.uid()))
  with check (public.is_provider_owner(provider_id, auth.uid()));

-- ---------------------------------------------------------------------------
-- Provider applications
-- ---------------------------------------------------------------------------
create policy provider_applications_insert_own on public.provider_applications
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending_review'
    and contact_verification_status = 'unverified'
    and linked_provider_id is null
  );

create policy provider_applications_select_own on public.provider_applications
  for select to authenticated
  using (user_id = auth.uid());

create policy provider_applications_admin_all on public.provider_applications
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy provider_application_categories_owner_read on public.provider_application_categories
  for select to authenticated
  using (
    exists (
      select 1 from public.provider_applications a
      where a.id = application_id and a.user_id = auth.uid()
    )
  );

create policy provider_application_categories_owner_insert on public.provider_application_categories
  for insert to authenticated
  with check (
    exists (
      select 1 from public.provider_applications a
      where a.id = application_id and a.user_id = auth.uid()
    )
  );

create policy provider_application_categories_admin_all on public.provider_application_categories
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- Provider availability
-- ---------------------------------------------------------------------------
create policy provider_availability_public_read on public.provider_availability
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.provider_profiles p
      where p.id = provider_id and p.listing_status = 'published'
    )
  );

create policy provider_availability_owner_all on public.provider_availability
  for all to authenticated
  using (public.is_provider_owner(provider_id, auth.uid()))
  with check (public.is_provider_owner(provider_id, auth.uid()));

create policy provider_availability_admin_all on public.provider_availability
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- Media assets: ONLY approved and published media is public.
-- All mutations happen through the backend (service role) after validation.
-- ---------------------------------------------------------------------------
create policy media_assets_public_read on public.media_assets
  for select to anon, authenticated
  using (
    bucket = 'public'
    and lifecycle_status = 'published'
    and publication_status = 'published'
    and (
      provider_id is null
      or exists (
        select 1 from public.provider_profiles p
        where p.id = provider_id and p.listing_status = 'published'
      )
    )
  );

create policy media_assets_owner_read on public.media_assets
  for select to authenticated
  using (
    owner_user_id = auth.uid()
    or (provider_id is not null and public.is_provider_owner(provider_id, auth.uid()))
    or exists (
      select 1 from public.provider_applications a
      where a.id = application_id and a.user_id = auth.uid()
    )
  );

create policy media_assets_admin_read on public.media_assets
  for select to authenticated
  using (public.is_admin(auth.uid()));

create policy media_upload_sessions_admin_read on public.media_upload_sessions
  for select to authenticated
  using (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- Payments and contact unlocks
-- ---------------------------------------------------------------------------
create policy payments_select_own_or_admin on public.payments
  for select to authenticated
  using (user_id = auth.uid() or claimed_by_user_id = auth.uid() or public.is_admin(auth.uid()));

create policy contact_unlocks_select_own_or_admin on public.contact_unlocks
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

create policy paystack_webhook_events_admin_read on public.paystack_webhook_events
  for select to authenticated
  using (public.is_admin(auth.uid()));

-- No client write policies for payments, contact_unlocks or webhook events.
-- Guest access runs only through Edge Functions using the service role.

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
create policy bookings_select_own_or_admin on public.bookings
  for select to authenticated
  using (
    customer_user_id = auth.uid()
    or public.is_provider_owner(provider_id, auth.uid())
    or public.is_admin(auth.uid())
  );

create policy bookings_customer_update_own on public.bookings
  for update to authenticated
  using (customer_user_id = auth.uid())
  with check (customer_user_id = auth.uid());

create policy bookings_provider_update_own on public.bookings
  for update to authenticated
  using (public.is_provider_owner(provider_id, auth.uid()))
  with check (public.is_provider_owner(provider_id, auth.uid()));

create policy bookings_admin_all on public.bookings
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- Guests use the bookings-create Edge Function; no anonymous table access.

-- ---------------------------------------------------------------------------
-- Platform settings: public read for marketplace content, admin write.
-- The KES 100 fee is read on the server and never trusted from the client.
-- ---------------------------------------------------------------------------
create policy platform_settings_public_read on public.platform_settings
  for select to anon, authenticated
  using (true);

create policy platform_settings_admin_all on public.platform_settings
  for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- Safety reports
-- ---------------------------------------------------------------------------
create policy safety_reports_insert_own on public.safety_reports
  for insert to authenticated
  with check (reporter_user_id = auth.uid() and status = 'open');

create policy safety_reports_select_own_or_admin on public.safety_reports
  for select to authenticated
  using (reporter_user_id = auth.uid() or public.is_admin(auth.uid()));

create policy safety_reports_admin_update on public.safety_reports
  for update to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- Guest reports use the backend function with the service role.

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create policy notifications_select_own_or_admin on public.notifications
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Admin audit logs and storage usage reports: admins read, backend writes.
-- ---------------------------------------------------------------------------
create policy admin_audit_logs_admin_read on public.admin_audit_logs
  for select to authenticated
  using (public.is_admin(auth.uid()));

create policy storage_usage_snapshots_admin_read on public.storage_usage_snapshots
  for select to authenticated
  using (public.is_admin(auth.uid()));
