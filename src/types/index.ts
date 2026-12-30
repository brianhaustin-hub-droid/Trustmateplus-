export type UserRole = 'customer' | 'provider' | 'admin';

export type AccountStatus = 'active' | 'suspended';

export type AuthMethod = 'email' | 'username_phone' | 'google';

export interface User {
  id: string;
  fullName: string;
  displayName: string;
  email: string;
  role: UserRole;
  roles?: UserRole[];
  status: AccountStatus;
  city?: string;
  phonePrivate?: string; // Private account setting; never exposed publicly
  username?: string | null;
  authProvider: 'email' | 'google_demo' | 'username_phone' | 'google';
  authMethod?: AuthMethod;
  mustChangePassword?: boolean;
  linkedProviderId?: string;
  deactivationRequestedAt?: string | null;
  createdAt: string;
  isDemo: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string;
  iconKey: 'utensils' | 'sparkles' | 'compass' | 'users' | 'landmark' | 'briefcase' | 'coffee' | 'music' | 'map' | 'heart';
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
}

export type VerificationStatus = 'unverified' | 'pending_review' | 'verified';
export type ListingStatus = 'draft' | 'published' | 'unpublished' | 'suspended';
export type ApplicationStatus = 'pending_review' | 'approved' | 'rejected' | 'more_info_required' | 'archived';
export type ConsentStatus = 'pending' | 'granted' | 'revoked';

export type LocationLevel = 'county' | 'town' | 'neighbourhood';
export type CoordinateSource = 'verified_public' | 'admin_map_picker' | 'imported' | 'unset';
export type LocationPrecision = 'neighbourhood' | 'town' | 'county';
export type LocationSourceClassification =
  | 'KNBS_CENSUS_2019'
  | 'COUNTY_DOCUMENT'
  | 'CURATED_SUPPLEMENTAL'
  | 'ADMIN_REVIEW_REQUIRED';
export type LocationReviewStatus = 'approved' | 'boundary_review' | 'needs_verification';
export type LocationType =
  | 'county'
  | 'city'
  | 'municipality'
  | 'town'
  | 'urban_centre'
  | 'trading_centre'
  | 'neighbourhood'
  | 'estate'
  | 'ward_locality'
  | 'island_settlement'
  | 'border_locality'
  | 'cross_county_centre';

export interface BoundaryReviewInfo {
  candidateCounties: string[];
  reason: string;
  referenceSource?: string;
  isReferenceNoteOnly?: boolean; // True when existing Phase 1/2 record is kept assigned while flagged for review
  resolvedAt?: string;
  evidenceNote?: string;
}

export interface LocationNode {
  id: string;
  parentId: string | null; // null for counties; countyId for towns; townId for neighbourhoods
  countyId: string; // own id for counties; owning county id for towns & neighbourhoods
  name: string; // Canonical display name for this hierarchy level
  country: string;
  county: string;
  town: string; // Empty string for county-level records
  neighbourhood: string; // Empty string for county/town-level records
  level: LocationLevel;
  locationType?: LocationType;
  alternateNames: string[]; // Alternate spellings, short names, and legacy labels for tolerant search
  latitude: number | null; // Null when coordinates are not verified; no fabricated pins
  longitude: number | null;
  coordinateSource: CoordinateSource;
  sourceClassification?: LocationSourceClassification;
  reviewStatus?: LocationReviewStatus;
  boundaryReview?: BoundaryReviewInfo;
  approximateLocation: boolean; // Always true for public area-level privacy
  description?: string;
  mapVisible: boolean;
  publicDisplay: boolean; // Controls public visibility independently from active status
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MapTileConfig {
  providerName: string;
  tileUrlTemplate: string;
  attribution: string;
  maxZoom: number;
}

export interface BrandingSettings {
  logoDataUrl: string | null; // Uploaded custom logo; null displays clean text placeholder
  faviconDataUrl: string | null; // Uploaded custom favicon
  logoAltText: string;
  updatedAt: string;
}

export interface AvailabilitySlot {
  date: string; // YYYY-MM-DD
  status: 'available' | 'unavailable';
  timeSlots: string[]; // e.g. ['12:00 - 15:00', '18:00 - 21:00']
}

export interface ProviderProfile {
  id: string;
  ownerUserId?: string | null; // null when admin-created without provider auth
  managedByAdmin: boolean;
  claimInvited?: boolean;
  claimStatus?: 'unclaimed' | 'invited' | 'claimed';
  consentStatus: ConsentStatus;
  fullNamePrivate: string; // Admin/owner only
  displayName: string;
  emailPrivate: string; // Admin/owner only
  city: string;
  neighborhood?: string;
  // Structured approximate public location (synced with LocationNode directory)
  countyId?: string;
  townId?: string;
  neighbourhoodId?: string;
  publicMapEnabled?: boolean;
  publicMapLatitude?: number | null;
  publicMapLongitude?: number | null;
  locationPrecision?: LocationPrecision;
  tagline: string;
  description: string;
  experience: string;
  interests: string[];
  languages: string[];
  categoryIds: string[];
  hourlyRateKes: number;
  eventRateKes: number;
  avatarUrl: string;
  galleryUrls: string[];
  verificationStatus: VerificationStatus;
  listingStatus: ListingStatus;
  applicationStatus: ApplicationStatus;
  availabilityLabel: 'Available this week' | 'Limited availability' | 'By request';
  availabilityCalendar: AvailabilitySlot[];
  isAvailableNow: boolean;
  profileViews: number;
  responseTimeLabel: string;
  shortBio?: string;
  minimumBookingDuration?: string;
  dailyRateKes?: number;
  additionalRates?: Array<{ label: string; amountKes: number }>;
  availableDays?: string[];
  availableHours?: string;
  preferredBookingArrangements?: string;
  ownershipType?: 'administrator_managed' | 'provider_account';
  sourceApplicationId?: string | null;
  archivedAt?: string | null;
  deletionRequestedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
  /**
   * Demo-only placeholder contact values.
   * Never rendered publicly before unlock authorization.
   * In production, fetched via authenticated server endpoint only after Paystack webhook verification.
   */
  demoContactLabel: {
    phoneDisplay: string;
    whatsappDisplay: string;
  };
}

export interface ProviderApplication {
  id: string;
  reference?: string;
  userId?: string;
  fullName: string;
  displayName: string;
  email?: string;
  phonePrivate: string;
  whatsappPrivate?: string;
  city: string;
  neighborhood?: string;
  countyId?: string;
  townId?: string;
  neighbourhoodId?: string;
  categoryIds: string[];
  shortBio?: string;
  description: string;
  interests?: string[];
  languages?: string[];
  hourlyRateKes: number;
  eventRateKes: number;
  dailyRateKes?: number;
  minimumBookingDuration?: string;
  additionalRates?: Array<{ label: string; amountKes: number }>;
  availableDays?: string[];
  availableHours?: string;
  preferredBookingArrangements?: string;
  availabilityNotes: string;
  avatarUrl: string;
  galleryUrls: string[];
  consentConfirmed: boolean;
  adultConfirmed: boolean;
  publicationConsent?: boolean;
  platformRulesConfirmed?: boolean;
  mediaRightsConfirmed?: boolean;
  contactVerificationStatus?: VerificationStatus;
  creatorLoginInterest?: boolean;
  status: ApplicationStatus;
  adminNotes?: string;
  internalNotes?: string;
  archivedAt?: string | null;
  source?: string;
  submittedAt: string;
  reviewedAt?: string;
  linkedProviderId?: string;
  isDemo: boolean;
}

export type BookingStatus = 'pending' | 'accepted' | 'declined' | 'completed' | 'cancelled';

export interface Booking {
  id: string;
  customerId: string;
  customerName: string;
  providerId: string;
  providerName: string;
  categoryId: string;
  date: string;
  timeSlot: string;
  durationHours: number;
  city: string;
  venueNote: string;
  message: string;
  totalAmountKes: number;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

export interface ContactUnlock {
  id: string;
  userId: string;
  providerId: string;
  providerName: string;
  amountKes: number;
  channel: 'whatsapp' | 'call' | 'both';
  paymentReference: string;
  unlockedAt: string;
  isDemo: boolean;
}

export type PaymentStatus = 'completed' | 'pending' | 'failed';
export type PaymentType = 'contact_unlock' | 'booking_demo';

export interface PaymentTransaction {
  id: string;
  userId: string;
  userName: string;
  providerId: string;
  providerName: string;
  type: PaymentType;
  amountKes: number;
  provider: 'paystack_mpesa';
  reference: string;
  status: PaymentStatus;
  description: string;
  createdAt: string;
  isDemo: boolean;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  link?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  audience: 'general' | 'customers' | 'providers' | 'safety';
  order: number;
}

export interface SiteContent {
  heroHeadline: string;
  heroSubheadline: string;
  marketplaceIntro: string;
  featuredProviderIds: string[];
  safetySummary: string;
  safetyGuidelines: string[];
  faqs: FaqItem[];
}

export interface PlatformSettings {
  platformName: string;
  tagline: string;
  contactUnlockFeeKes: number;
  requireIdentityVerificationForBadge: boolean;
  autoApproveProviders: boolean; // Always false by policy
  enableNewApplications: boolean;
  enablePublicRegistration: boolean;
  emailNotificationsEnabled: boolean;
  safetyAlertNotificationsEnabled: boolean;
  supportEmail: string;
  paymentProviderLabel: string;
}

export interface ReportRecord {
  id: string;
  reporterUserId?: string;
  targetType: 'provider' | 'user';
  targetId: string;
  targetName: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewed';
  createdAt: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

/* ============================================================================
 * PHASE 2: ADMIN-CONTROLLED MEDIA, VIDEO & HOSTING ADAPTER TYPES
 * ============================================================================ */

// Cloudflare R2 is the exclusive planned file-storage provider.
// 'local_demo' stays for in-browser previews only until R2 is connected.
export type VideoHostingProvider = 'local_demo' | 'r2_public';
export type ImageHostingProvider = 'local_demo' | 'r2_public';
export type MediaStorageProvider = 'cloudflare_r2';
export type MediaStorageTier = 'public' | 'private';

export type MediaUploadStatus = 'queued' | 'uploading' | 'processing' | 'ready' | 'failed';

export type MediaModerationStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'published'
  | 'rejected'
  | 'archived';

export type MediaPublicationStatus = 'published' | 'unpublished';

export interface VideoCategory {
  id: string;
  name: string;
  description: string;
  imageUrl?: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface VideoAsset {
  id: string;
  providerId: string;
  title: string;
  description: string;
  categoryId: string; // References admin-created VideoCategory.id (empty string if unassigned)
  thumbnailUrl: string;
  playbackUrl: string; // Temporary browser blob/object URL in demo mode or future R2 delivery URL
  embedUrl: string; // Reserved for a future streaming provider; empty for direct R2 MP4 playback
  hostingProvider: VideoHostingProvider;
  remoteAssetId: string; // R2 object key once Cloudflare R2 is connected
  duration: string; // e.g. "0:42" or formatted length
  fileSize: number; // bytes
  fileName: string;
  mimeType: string;
  tags: string[];
  hasLocalPreview?: boolean; // True when temporary preview blob exists in IndexedDB / session
  rightsConfirmed: boolean;
  consentConfirmed: boolean;
  submittedByRole: UserRole;
  uploadStatus: MediaUploadStatus;
  moderationStatus: MediaModerationStatus;
  publicationStatus: MediaPublicationStatus;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

export interface ImageAsset {
  id: string;
  providerId: string;
  imageUrl: string;
  description: string;
  isPrimary: boolean;
  displayOrder: number;
  publicationStatus: MediaPublicationStatus;
  hostingProvider: ImageHostingProvider;
  remoteAssetId: string;
  fileName?: string;
  fileSize?: number;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

export type StorageConnectionStatus =
  | 'not_connected'
  | 'configuration_pending'
  | 'connected'
  | 'error';

export interface HostingServiceInfo {
  id: 'r2_public' | 'r2_private';
  name: string;
  role: string;
  website: string;
  status: StorageConnectionStatus;
  notes: string;
  backendRequirements: string[];
}

export interface StorageUsageSummary {
  totalBytes: number;
  publicBytes: number;
  privateBytes: number;
  imageCount: number;
  videoCount: number;
  uploadOperations: number;
  readOperations: number;
  failedUploads: number;
  updatedAt: string;
}

export interface StorageSettings {
  storageProvider: MediaStorageProvider;
  primaryVideoHost: VideoHostingProvider;
  secondaryVideoHost: VideoHostingProvider;
  imageStorageHost: ImageHostingProvider;
  acceptedVideoFormats: string[];
  maxVideoSizeMb: number;
  requireConsentForPublish: boolean;
  /** Initial Cloudflare R2 Standard free allowance in GB. No automatic purchase. */
  quotaGb: number;
  /** Usage warning thresholds as percentages of the quota. */
  warningThresholdsPercent: number[];
  /** Admin-only switch for trying external catalogue adapters in the video section. */
  externalVideoTestingEnabled?: boolean;
  /** Keep third-party catalogue content hidden from the public video section. */
  showExternalCatalogueInVideoSection?: boolean;
  usage: StorageUsageSummary;
  services: HostingServiceInfo[];
}
