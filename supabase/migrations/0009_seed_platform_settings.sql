-- ============================================================================
-- TrustMatePlus — 0009 Seed platform settings, categories and video categories
-- No fake accounts, providers, bookings, payments or transactions are created.
-- ============================================================================

insert into public.platform_settings (
  id,
  platform_name,
  tagline,
  contact_unlock_fee_kes,
  require_identity_verification_for_badge,
  auto_approve_providers,
  enable_new_applications,
  enable_public_registration,
  email_notifications_enabled,
  safety_alert_notifications_enabled,
  support_email,
  payment_provider_label,
  site_content,
  map_tile_config,
  branding_settings,
  storage_provider,
  storage_quota_gb,
  storage_warning_thresholds_percent,
  storage_settings
)
values (
  true,
  'TrustMatePlus',
  'Trust. Connection. Convenience.',
  100,
  true,
  false,
  true,
  true,
  true,
  true,
  'trust@trustmateplus.ke',
  'M-Pesa via Paystack (Planned)',
  jsonb_build_object(
    'heroHeadline', 'Find the Right Companion for Your Next Experience.',
    'heroSubheadline', 'Discover independent adult companions for dinners, events, travel and social experiences across Kenya.',
    'featuredProviderIds', '[]'::jsonb,
    'faqs', '[]'::jsonb
  ),
  jsonb_build_object(
    'providerName', 'OpenStreetMap',
    'tileUrlTemplate', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    'attribution', '&copy; OpenStreetMap contributors',
    'maxZoom', 19
  ),
  jsonb_build_object('logoDataUrl', null, 'faviconDataUrl', null, 'logoAltText', 'TrustMatePlus'),
  'cloudflare_r2',
  10,
  array[70, 85, 95],
  jsonb_build_object(
    'primaryVideoHost', 'r2_public',
    'imageStorageHost', 'r2_public',
    'acceptedVideoFormats', jsonb_build_array('MP4', 'MOV', 'WEBM', 'M4V'),
    'acceptedImageFormats', jsonb_build_array('JPG', 'JPEG', 'PNG', 'WEBP'),
    'maxVideoSizeMb', 250,
    'maxImageSizeMb', 10,
    'requireConsentForPublish', true
  )
)
on conflict (id) do nothing;

-- Service categories (public reference data only; images stay empty until R2 upload)
insert into public.categories (name, slug, description, icon_key, is_active, display_order)
values
  ('Dinner Companion', 'dinner-companion', 'Refined conversation and poised company for restaurant dinners, tastings, and evenings out.', 'utensils', true, 1),
  ('Event Companion', 'event-companion', 'Thoughtful plus-one accompaniment for weddings, galas, launches, and formal receptions.', 'sparkles', true, 2),
  ('Travel Companion', 'travel-companion', 'Dependable, well-informed companions for coastal getaways, road trips, and weekend escapes.', 'compass', true, 3),
  ('Social Outings', 'social-outings', 'Easygoing company for coffee meetups, brunches, concerts, markets, and daytime explorations.', 'users', true, 4),
  ('Cultural Experiences', 'cultural-experiences', 'Explore Kenyan art galleries, theatre nights, museums, and heritage walks with an engaging host.', 'landmark', true, 5),
  ('Professional Networking', 'professional-networking', 'Polished social company for executive mixers, conferences, and industry hospitality events.', 'briefcase', true, 6)
on conflict (slug) do nothing;

-- Video categories stay empty intentionally. The administrator creates them.
