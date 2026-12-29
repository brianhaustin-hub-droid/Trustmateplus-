/**
 * Public provider application + public published provider directory.
 * The application submission goes through the `provider-applications-submit`
 * Edge Function. Visitors do not need an account and no Auth user is created.
 */
import { invokeEdgeFunction } from './apiClient';
import { supabase } from './supabase';
import type { ApiResult } from './contracts';
import type { Category, ListingStatus, ProviderProfile, VerificationStatus } from '../types';

export interface PublicApplicationInput {
  fullName: string;
  displayName: string;
  phonePrivate: string;
  whatsappPrivate?: string;
  email?: string;
  countyId: string;
  townId: string;
  neighbourhoodId?: string;
  categorySlugs: string[];
  shortBio: string;
  description: string;
  interests: string[];
  languages: string[];
  hourlyRateKes: number;
  minimumBookingDuration: string;
  dailyRateKes?: number;
  eventRateKes?: number;
  additionalRates?: Array<{ label: string; amountKes: number }>;
  availableDays: string[];
  availableHours: string;
  preferredBookingArrangements?: string;
  adultConfirmed: boolean;
  consentConfirmed: boolean;
  publicationConsent: boolean;
  platformRulesConfirmed: boolean;
  mediaRightsConfirmed: boolean;
  creatorLoginInterest?: boolean;
  website?: string; // Honeypot: real visitors leave this empty.
}

export interface PublicApplicationResult {
  reference: string;
  status: string;
  submittedAt: string;
}

export async function submitPublicProviderApplication(
  input: PublicApplicationInput
): Promise<ApiResult<PublicApplicationResult>> {
  return invokeEdgeFunction<PublicApplicationResult>('provider-applications-submit', input);
}

interface PublicProviderRow {
  id: string;
  display_name: string;
  tagline: string | null;
  short_bio: string | null;
  description: string | null;
  county_id: string | null;
  town_id: string | null;
  neighbourhood_id: string | null;
  city: string | null;
  neighborhood: string | null;
  public_map_enabled: boolean | null;
  public_map_latitude: number | null;
  public_map_longitude: number | null;
  location_precision: ProviderProfile['locationPrecision'] | null;
  interests: string[] | null;
  languages: string[] | null;
  hourly_rate_kes: number | null;
  event_rate_kes: number | null;
  daily_rate_kes: number | null;
  minimum_booking_duration: string | null;
  additional_rates: Array<{ label: string; amountKes: number }> | null;
  available_days: string[] | null;
  available_hours: string | null;
  preferred_booking_arrangements: string | null;
  avatar_url: string | null;
  verification_status: VerificationStatus | null;
  listing_status: ListingStatus | null;
  availability_label: ProviderProfile['availabilityLabel'] | null;
  is_available_now: boolean | null;
  response_time_label: string | null;
  created_at: string;
  updated_at: string;
  provider_profile_categories?: Array<{ category_id: string }> | null;
}

/**
 * Loads published provider profiles from Supabase (RLS: public read only).
 * Private contact details are never requested and never returned.
 */
export async function fetchPublishedProviderProfiles(
  localCategories: Category[]
): Promise<ProviderProfile[] | null> {
  if (!supabase) return null;
  try {
    const [{ data: rows, error }, { data: backendCategories }] = await Promise.all([
      supabase
        .from('provider_profiles')
        .select(
          'id, display_name, tagline, short_bio, description, county_id, town_id, neighbourhood_id, city, neighborhood, public_map_enabled, public_map_latitude, public_map_longitude, location_precision, interests, languages, hourly_rate_kes, event_rate_kes, daily_rate_kes, minimum_booking_duration, additional_rates, available_days, available_hours, preferred_booking_arrangements, avatar_url, verification_status, listing_status, availability_label, is_available_now, response_time_label, created_at, updated_at, provider_profile_categories(category_id)'
        )
        .eq('listing_status', 'published'),
      supabase.from('categories').select('id, slug, name'),
    ]);
    if (error || !rows) return null;

    const localBySlug = new Map(localCategories.map((c) => [c.slug.toLowerCase(), c.id]));
    const localByName = new Map(localCategories.map((c) => [c.name.toLowerCase(), c.id]));
    const backendToLocalCategory = new Map<string, string>();
    for (const cat of backendCategories ?? []) {
      const slug = String(cat.slug ?? '').toLowerCase();
      const name = String(cat.name ?? '').toLowerCase();
      const localId = localBySlug.get(slug) ?? localByName.get(name);
      if (localId) backendToLocalCategory.set(String(cat.id), localId);
    }

    return (rows as unknown as PublicProviderRow[]).map((row) => {
      const categoryIds = (row.provider_profile_categories ?? [])
        .map((link) => link.category_id)
        .map((id) => backendToLocalCategory.get(id) ?? id);
      const avatarUrl = row.avatar_url || '';
      return {
        id: row.id,
        ownerUserId: null,
        managedByAdmin: true,
        claimInvited: false,
        claimStatus: 'unclaimed',
        consentStatus: 'granted',
        fullNamePrivate: '',
        displayName: row.display_name,
        emailPrivate: '',
        city: row.city || '',
        neighborhood: row.neighborhood || undefined,
        countyId: row.county_id || undefined,
        townId: row.town_id || undefined,
        neighbourhoodId: row.neighbourhood_id || undefined,
        publicMapEnabled: Boolean(row.public_map_enabled),
        publicMapLatitude: row.public_map_latitude ?? null,
        publicMapLongitude: row.public_map_longitude ?? null,
        locationPrecision: row.location_precision || 'town',
        tagline: row.tagline || row.short_bio || '',
        shortBio: row.short_bio || undefined,
        description: row.description || '',
        experience: '',
        interests: row.interests ?? [],
        languages: row.languages ?? [],
        categoryIds,
        hourlyRateKes: Number(row.hourly_rate_kes) || 0,
        eventRateKes: Number(row.event_rate_kes) || 0,
        dailyRateKes: Number(row.daily_rate_kes) || 0,
        minimumBookingDuration: row.minimum_booking_duration || undefined,
        additionalRates: Array.isArray(row.additional_rates) ? row.additional_rates : [],
        availableDays: row.available_days ?? [],
        availableHours: row.available_hours || undefined,
        preferredBookingArrangements: row.preferred_booking_arrangements || undefined,
        avatarUrl,
        galleryUrls: avatarUrl ? [avatarUrl] : [],
        verificationStatus: row.verification_status || 'unverified',
        listingStatus: 'published',
        applicationStatus: 'approved',
        availabilityLabel: row.availability_label || 'By request',
        availabilityCalendar: [],
        isAvailableNow: Boolean(row.is_available_now),
        profileViews: 0,
        responseTimeLabel: row.response_time_label || 'New profile',
        ownershipType: 'administrator_managed',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        isDemo: false,
        demoContactLabel: {
          phoneDisplay: 'Contact details are protected',
          whatsappDisplay: 'Contact details are protected',
        },
      };
    });
  } catch {
    return null;
  }
}
