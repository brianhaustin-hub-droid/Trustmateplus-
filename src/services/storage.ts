import {
  Booking,
  BrandingSettings,
  Category,
  ContactUnlock,
  ImageAsset,
  LocationNode,
  MapTileConfig,
  NotificationItem,
  PaymentTransaction,
  PlatformSettings,
  ProviderApplication,
  ProviderProfile,
  ReportRecord,
  SiteContent,
  StorageSettings,
  User,
  VideoAsset,
  VideoCategory,
} from '../types';
import { buildKenyaSeedLocations, DEFAULT_MAP_TILE_CONFIG } from '../data/kenyaLocations';
import { mergeAndNormalizeLocations } from './locationService';
import {
  AUTH_CONFIGURED,
  LEGACY_DEMO_BOOKING_REF_PREFIX,
  LEGACY_DEMO_PAYMENT_REF_PREFIX,
  LEGACY_SEED_APPLICATION_IDS,
  LEGACY_SEED_BOOKING_IDS,
  LEGACY_SEED_IMAGE_PREFIX,
  LEGACY_SEED_NOTIFICATION_IDS,
  LEGACY_SEED_PROVIDER_IDS,
  LEGACY_SEED_TRANSACTION_IDS,
  LEGACY_SEED_UNLOCK_IDS,
  LEGACY_SEED_USER_IDS,
} from '../config/runtime';

/**
 * Generated local editorial imagery (bundled via Vite copy plugin).
 * No fragile external stock URLs.
 */
export const MEDIA_ASSETS = {
  heroTerrace: '/src/assets/images/hero_nairobi_terrace_1798409416956.jpg',
  amara: '/src/assets/images/provider_amara_nairobi_1798409418273.jpg',
  david: '/src/assets/images/provider_david_nairobi_1798409417818.jpg',
  zawadi: '/src/assets/images/provider_zawadi_mombasa_1798409417992.jpg',
  brian: '/src/assets/images/provider_brian_kisumu_1798409417235.jpg',
  imani: '/src/assets/images/provider_imani_nakuru_1798409418213.jpg',
};

export const KENYAN_CITIES = [
  'Nairobi',
  'Mombasa',
  'Kisumu',
  'Nakuru',
  'Eldoret',
  'Nanyuki',
  'Diani',
  'Naivasha',
];

export interface AppDatabase {
  users: User[];
  categories: Category[];
  providers: ProviderProfile[];
  applications: ProviderApplication[];
  bookings: Booking[];
  unlocks: ContactUnlock[];
  transactions: PaymentTransaction[];
  notifications: NotificationItem[];
  reports: ReportRecord[];
  savedProviderIdsByUser: Record<string, string[]>;
  blockedProviderIdsByUser: Record<string, string[]>;
  content: SiteContent;
  settings: PlatformSettings;
  // Phase 2: Admin-controlled media & video hosting
  videoCategories: VideoCategory[];
  videos: VideoAsset[];
  images: ImageAsset[];
  storageSettings: StorageSettings;
  // Phase 1 Continuation: Kenya Location Directory, OSM Tiles & Branding
  locations: LocationNode[];
  mapTileConfig: MapTileConfig;
  brandingSettings: BrandingSettings;
}

const STORAGE_KEY = 'trustmateplus_prototype_db_v1';

export function createSeedDatabase(): AppDatabase {
  const now = new Date().toISOString();
  const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

  const categories: Category[] = [
    {
      id: 'cat-dinner',
      name: 'Dinner Companion',
      slug: 'dinner-companion',
      description: 'Refined conversation and poised company for restaurant dinners, tastings, and evenings out.',
      imageUrl: MEDIA_ASSETS.heroTerrace,
      iconKey: 'utensils',
      isActive: true,
      displayOrder: 1,
      createdAt: daysAgo(60),
    },
    {
      id: 'cat-event',
      name: 'Event Companion',
      slug: 'event-companion',
      description: 'Thoughtful plus-one accompaniment for weddings, galas, launches, and formal receptions.',
      imageUrl: MEDIA_ASSETS.david,
      iconKey: 'sparkles',
      isActive: true,
      displayOrder: 2,
      createdAt: daysAgo(58),
    },
    {
      id: 'cat-travel',
      name: 'Travel Companion',
      slug: 'travel-companion',
      description: 'Dependable, well-informed companions for coastal getaways, road trips, and weekend escapes.',
      imageUrl: MEDIA_ASSETS.zawadi,
      iconKey: 'compass',
      isActive: true,
      displayOrder: 3,
      createdAt: daysAgo(55),
    },
    {
      id: 'cat-social',
      name: 'Social Outings',
      slug: 'social-outings',
      description: 'Easygoing company for coffee meetups, brunches, concerts, markets, and daytime explorations.',
      imageUrl: MEDIA_ASSETS.brian,
      iconKey: 'users',
      isActive: true,
      displayOrder: 4,
      createdAt: daysAgo(52),
    },
    {
      id: 'cat-cultural',
      name: 'Cultural Experiences',
      slug: 'cultural-experiences',
      description: 'Explore Kenyan art galleries, theatre nights, museums, and heritage walks with an engaging host.',
      imageUrl: MEDIA_ASSETS.imani,
      iconKey: 'landmark',
      isActive: true,
      displayOrder: 5,
      createdAt: daysAgo(49),
    },
    {
      id: 'cat-networking',
      name: 'Professional Networking',
      slug: 'professional-networking',
      description: 'Polished social company for executive mixers, conferences, and industry hospitality events.',
      imageUrl: MEDIA_ASSETS.amara,
      iconKey: 'briefcase',
      isActive: true,
      displayOrder: 6,
      createdAt: daysAgo(45),
    },
  ];

  // Production cleanup: zero seeded demo users, fictional listings, applications, bookings, unlocks, or fake transactions
  const users: User[] = [];
  const providers: ProviderProfile[] = [];
  const applications: ProviderApplication[] = [];
  const bookings: Booking[] = [];
  const unlocks: ContactUnlock[] = [];
  const transactions: PaymentTransaction[] = [];
  const notifications: NotificationItem[] = [];

  const content: SiteContent = {
    heroHeadline: 'Find the Right Companion for Your Next Experience.',
    heroSubheadline:
      'Discover independent adult companions for dinners, events, travel and social experiences across Kenya.',
    marketplaceIntro:
      'Browse publicly available listings across all 47 Kenyan counties. Filter by county, town, neighbourhood, experience category, availability, or verification status.',
    featuredProviderIds: [],
    safetySummary:
      'TrustMatePlus is strictly for adults aged 18 and above seeking non-sexual social companionship in respectful, public settings.',
    safetyGuidelines: [
      'Meet in well-lit, reputable public venues such as restaurants, hotels, galleries, or event spaces.',
      'Private contact numbers remain hidden until an authorized contact-access unlock is completed.',
      'Always confirm schedule, duration, location, and expectations clearly in writing before meeting.',
      'Identity-verified badges are granted only after administrator review—never automatically.',
      'TrustMatePlus strictly prohibits sexual services, explicit content, harassment, or minors.',
      'Use the in-profile Report or Block controls if you observe suspicious or disrespectful conduct.',
    ],
    faqs: [
      {
        id: 'faq-1',
        question: 'What kind of services are allowed on TrustMatePlus?',
        answer:
          'TrustMatePlus exclusively supports non-sexual adult companionship such as dinner outings, weddings, galas, corporate networking, cultural tours, and social travel. All users must be 18 or older.',
        audience: 'general',
        order: 1,
      },
      {
        id: 'faq-2',
        question: 'How does the KES 100 contact unlock work?',
        answer:
          'Browsing profiles is free and public with no account required. When you want to reach a specific provider via WhatsApp or Phone, a one-time KES 100 contact-access fee per provider unlocks their details. Pay securely with M-PESA via Paystack; details are released only after server verification.',
        audience: 'customers',
        order: 2,
      },
      {
        id: 'faq-3',
        question: 'Do customers need an account to browse?',
        answer:
          'No. TrustMatePlus is a guest-first marketplace. Visitors can browse listings, search locations across Kenya, view maps, and unlock contacts as guests once secure checkout is enabled.',
        audience: 'general',
        order: 3,
      },
      {
        id: 'faq-4',
        question: 'How do independent providers join the marketplace?',
        answer:
          'Submit an application on the Become a Provider page once secure account authentication is connected. Applications are never published automatically—an administrator reviews details, consent confirmation, and verification status before publishing.',
        audience: 'providers',
        order: 4,
      },
      {
        id: 'faq-5',
        question: 'How will payments be processed?',
        answer:
          'M-Pesa payments run through Paystack securely on the server. A verified payment webhook or server verification unlocks contact details exactly once. Checkout shows a clear unavailable state if payment configuration is missing.',
        audience: 'safety',
        order: 5,
      },
    ],
  };

  const settings: PlatformSettings = {
    platformName: 'TrustMatePlus',
    tagline: 'Trust. Connection. Convenience.',
    contactUnlockFeeKes: 100,
    requireIdentityVerificationForBadge: true,
    autoApproveProviders: false,
    enableNewApplications: true,
    enablePublicRegistration: true,
    emailNotificationsEnabled: true,
    safetyAlertNotificationsEnabled: true,
    supportEmail: 'trust@trustmateplus.ke',
    paymentProviderLabel: 'M-Pesa via Paystack (Planned)',
  };

  // No fictional seeded provider images in production cleanup
  const images: ImageAsset[] = [];

  // Intentionally EMPTY so the administrator creates video categories and enters video details manually
  const videoCategories: VideoCategory[] = [];
  const videos: VideoAsset[] = [];

  const storageSettings: StorageSettings = {
    storageProvider: 'cloudflare_r2',
    primaryVideoHost: 'r2_public',
    secondaryVideoHost: 'local_demo',
    imageStorageHost: 'r2_public',
    acceptedVideoFormats: ['MP4', 'MOV', 'WEBM', 'M4V'],
    maxVideoSizeMb: 250,
    requireConsentForPublish: true,
    quotaGb: 10,
    warningThresholdsPercent: [70, 85, 95],
    externalVideoTestingEnabled: false,
    showExternalCatalogueInVideoSection: false,
    usage: {
      totalBytes: 0,
      publicBytes: 0,
      privateBytes: 0,
      imageCount: 0,
      videoCount: 0,
      uploadOperations: 0,
      readOperations: 0,
      failedUploads: 0,
      updatedAt: now,
    },
    services: [
      {
        id: 'r2_public',
        name: 'Cloudflare R2 — Public Media',
        role: 'Public bucket for approved and published media',
        website: 'https://developers.cloudflare.com/r2/',
        status: 'not_connected',
        notes:
          'Exclusive planned storage for approved provider profile photos, galleries, video thumbnails, category images and published MP4 videos. Delivered through a Cloudflare-managed custom domain, never r2.dev.',
        backendRequirements: [
          'CLOUDFLARE_R2_BUCKET_PUBLIC, CLOUDFLARE_R2_ACCESS_KEY_ID and CLOUDFLARE_R2_SECRET_ACCESS_KEY stored only as backend secrets',
          'CLOUDFLARE_R2_PUBLIC_DOMAIN custom domain attached to the public bucket (no r2.dev delivery)',
          'Short-lived presigned PUT URLs from the media-presign-upload function after server-side validation of owner, MIME type, extension and size',
          'CORS restricted to the TrustMatePlus website origins',
        ],
      },
      {
        id: 'r2_private',
        name: 'Cloudflare R2 — Private Media',
        role: 'Private bucket for drafts, applications and originals',
        website: 'https://developers.cloudflare.com/r2/',
        status: 'not_connected',
        notes:
          'Private bucket for provider application media, draft images, pending review uploads, rejected or archived files and original video uploads. Never exposed publicly.',
        backendRequirements: [
          'CLOUDFLARE_R2_BUCKET_PRIVATE secret on the backend only; no public bucket access and no public custom domain',
          'Presigned upload URLs and short-lived signed read URLs issued only after user authorization',
          'Resumable multipart uploads for large videos using short-lived part URLs',
          'Backend-only copy or promote step to the public bucket after administrator approval and publication',
        ],
      },
    ],
  };

  return {
    users,
    categories,
    providers,
    applications,
    bookings,
    unlocks,
    transactions,
    notifications,
    reports: [],
    savedProviderIdsByUser: {},
    blockedProviderIdsByUser: {},
    content,
    settings,
    videoCategories,
    videos,
    images,
    storageSettings,
    locations: buildKenyaSeedLocations(),
    mapTileConfig: { ...DEFAULT_MAP_TILE_CONFIG },
    brandingSettings: {
      logoDataUrl: null,
      faviconDataUrl: null,
      logoAltText: 'TrustMatePlus',
      updatedAt: now,
    },
  };
}

export function loadDatabase(): AppDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedDatabase();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<AppDatabase>;
    const seed = createSeedDatabase();
    // Idempotently merge Phase 1 location directory without overwriting admin edits or creating duplicates
    const locationMerge = mergeAndNormalizeLocations(
      Array.isArray(parsed.locations) ? parsed.locations : [],
      seed.locations
    );
    const remapLocId = (id?: string) => (id ? locationMerge.remappedIds[id] || id : undefined);

    const isLegacyDemoEmail = (email?: string) =>
      Boolean(email && email.toLowerCase().endsWith('.demo'));

    // Strip only known seeded demo users — preserve any genuine user records
    const cleanedUsers = Array.isArray(parsed.users)
      ? parsed.users.filter(
          (u) => !LEGACY_SEED_USER_IDS.has(u.id) && !isLegacyDemoEmail(u.email) && !u.isDemo
        )
      : [];

    // Strip only clearly fictional seeded provider IDs.
    // Preserve genuine admin-created & user-submitted provider records intact;
    // flag ambiguous records for admin review instead of deleting them.
    const cleanedProviders = Array.isArray(parsed.providers)
      ? parsed.providers
          .filter((p) => !LEGACY_SEED_PROVIDER_IDS.has(p.id))
          .map((p) => {
            const remapped: ProviderProfile = {
              ...p,
              countyId: remapLocId(p.countyId),
              townId: remapLocId(p.townId),
              neighbourhoodId: remapLocId(p.neighbourhoodId),
            };
            if (isLegacyDemoEmail(remapped.emailPrivate)) {
              return {
                ...remapped,
                listingStatus: 'unpublished' as const,
                applicationStatus: 'pending_review' as const,
              };
            }
            return remapped;
          })
      : [];

    const cleanedApplications = Array.isArray(parsed.applications)
      ? parsed.applications.filter(
          (a) => !LEGACY_SEED_APPLICATION_IDS.has(a.id) && !isLegacyDemoEmail(a.email)
        )
      : [];

    const cleanedBookings = Array.isArray(parsed.bookings)
      ? parsed.bookings.filter((b) => !LEGACY_SEED_BOOKING_IDS.has(b.id))
      : [];

    const cleanedUnlocks = Array.isArray(parsed.unlocks)
      ? parsed.unlocks.filter(
          (u) =>
            !LEGACY_SEED_UNLOCK_IDS.has(u.id) &&
            !String(u.paymentReference || '').startsWith(LEGACY_DEMO_PAYMENT_REF_PREFIX)
        )
      : [];

    const cleanedTransactions = Array.isArray(parsed.transactions)
      ? parsed.transactions.filter(
          (t) =>
            !LEGACY_SEED_TRANSACTION_IDS.has(t.id) &&
            !String(t.reference || '').startsWith(LEGACY_DEMO_PAYMENT_REF_PREFIX) &&
            !String(t.reference || '').startsWith(LEGACY_DEMO_BOOKING_REF_PREFIX)
        )
      : [];

    const cleanedNotifications = Array.isArray(parsed.notifications)
      ? parsed.notifications.filter((n) => !LEGACY_SEED_NOTIFICATION_IDS.has(n.id))
      : [];

    const cleanedImages = Array.isArray(parsed.images)
      ? parsed.images.filter((img) => !String(img.id || '').startsWith(LEGACY_SEED_IMAGE_PREFIX))
      : [];

    const cleanedSaved: Record<string, string[]> = {};
    if (parsed.savedProviderIdsByUser && typeof parsed.savedProviderIdsByUser === 'object') {
      for (const [uid, list] of Object.entries(parsed.savedProviderIdsByUser)) {
        if (!LEGACY_SEED_USER_IDS.has(uid) && Array.isArray(list)) {
          cleanedSaved[uid] = list.filter((pid) => !LEGACY_SEED_PROVIDER_IDS.has(pid));
        }
      }
    }

    const parsedFeatured = Array.isArray(parsed.content?.featuredProviderIds)
      ? parsed.content.featuredProviderIds.filter((pid) => !LEGACY_SEED_PROVIDER_IDS.has(pid))
      : [];

    return {
      ...seed,
      ...parsed,
      users: cleanedUsers,
      providers: cleanedProviders,
      applications: cleanedApplications,
      bookings: cleanedBookings,
      unlocks: cleanedUnlocks,
      transactions: cleanedTransactions,
      notifications: cleanedNotifications,
      savedProviderIdsByUser: cleanedSaved,
      content: {
        ...seed.content,
        ...(parsed.content || {}),
        featuredProviderIds: parsedFeatured,
      },
      settings: { ...seed.settings, ...(parsed.settings || {}) },
      videoCategories: Array.isArray(parsed.videoCategories) ? parsed.videoCategories : seed.videoCategories,
      videos: Array.isArray(parsed.videos)
        ? parsed.videos.map((v) =>
            v.hostingProvider === 'local_demo' || v.hostingProvider === 'r2_public'
              ? v
              : { ...v, hostingProvider: 'local_demo' as const }
          )
        : seed.videos,
      images: cleanedImages,
      storageSettings: (() => {
        const parsedStorage = parsed.storageSettings as Partial<StorageSettings> | undefined;
        if (!parsedStorage) return seed.storageSettings;
        return {
          ...seed.storageSettings,
          ...parsedStorage,
          storageProvider: 'cloudflare_r2' as const,
          // Old FileMoon / Bunny values collapse back to the R2 plan; local demo stays local demo.
          primaryVideoHost:
            parsedStorage.primaryVideoHost === 'local_demo' ? 'local_demo' : 'r2_public',
          secondaryVideoHost: 'local_demo' as const,
          imageStorageHost:
            parsedStorage.imageStorageHost === 'local_demo' ? 'local_demo' : 'r2_public',
          services: seed.storageSettings.services,
          quotaGb: seed.storageSettings.quotaGb,
          warningThresholdsPercent: seed.storageSettings.warningThresholdsPercent,
          usage: { ...seed.storageSettings.usage, ...(parsedStorage.usage || {}) },
          externalVideoTestingEnabled: parsedStorage.externalVideoTestingEnabled === true,
          showExternalCatalogueInVideoSection: parsedStorage.showExternalCatalogueInVideoSection === true,
        };
      })(),
      locations: locationMerge.locations,
      mapTileConfig: parsed.mapTileConfig
        ? { ...seed.mapTileConfig, ...parsed.mapTileConfig }
        : seed.mapTileConfig,
      brandingSettings: parsed.brandingSettings
        ? { ...seed.brandingSettings, ...parsed.brandingSettings }
        : seed.brandingSettings,
    };
  } catch {
    return createSeedDatabase();
  }
}

export function saveDatabase(db: AppDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Gracefully ignore storage quota issues in demo mode
  }
}

export function resetDatabase(): AppDatabase {
  const seed = createSeedDatabase();
  saveDatabase(seed);
  return seed;
}

const SESSION_KEY = 'trustmateplus_demo_session_user_id';

export function loadSessionUserId(): string | null {
  if (!AUTH_CONFIGURED) {
    // Prevent stale or manually edited localStorage session IDs from granting access
    try {
      const existing = window.localStorage.getItem(SESSION_KEY);
      if (existing && LEGACY_SEED_USER_IDS.has(existing)) {
        window.localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // Ignore storage error
    }
    return null;
  }
  try {
    return window.localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveSessionUserId(userId: string | null): void {
  try {
    if (userId) {
      window.localStorage.setItem(SESSION_KEY, userId);
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage error
  }
}

const GUEST_SESSION_KEY = 'trustmateplus_guest_session_id';

export function loadGuestSessionId(): string {
  try {
    const existing = window.localStorage.getItem(GUEST_SESSION_KEY);
    if (existing && existing.startsWith('guest-')) {
      return existing;
    }
    const created = `guest-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.localStorage.setItem(GUEST_SESSION_KEY, created);
    return created;
  } catch {
    return 'guest-ephemeral';
  }
}
