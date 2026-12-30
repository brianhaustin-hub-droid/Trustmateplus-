/**
 * TrustMatePlus — Typed backend service contracts
 * -----------------------------------------------------------------------------
 * Stable interfaces the frontend consumes. A concrete adapter (Supabase,
 * Edge Functions, Cloudflare R2, Paystack) can be connected later without
 * changing UI components or tying them to one provider's SDK.
 *
 * Planned mapping:
 *   AuthService          -> Supabase Auth (email, Google OAuth, password recovery)
 *   DatabaseService      -> Supabase PostgreSQL (PostgREST / Edge Functions)
 *   MediaStorageService  -> Supabase Edge Functions + Cloudflare R2
 *   PaymentService       -> Supabase Edge Functions + Paystack (M-Pesa, guest-first)
 *   BookingService       -> Supabase Edge Functions + PostgreSQL
 *   LocationService      -> Supabase PostgreSQL locations directory
 *   AdminService         -> Supabase Edge Functions (admin-only, audited)
 *
 * None of these adapters are connected yet. Do not place secrets in frontend code.
 */

import type {
  ApplicationStatus,
  Booking,
  BookingStatus,
  Category,
  ContactUnlock,
  LocationNode,
  MediaModerationStatus,
  PaymentStatus,
  PaymentTransaction,
  PlatformSettings,
  ProviderApplication,
  ProviderProfile,
  ReportRecord,
  SiteContent,
  StorageUsageSummary,
  User,
  UserRole,
  VideoAsset,
  VideoCategory,
  ImageAsset,
} from '../../types';

/* ----------------------------------------------------------------------------
 * Shared result and availability types
 * -------------------------------------------------------------------------- */

export interface ApiError {
  code: string;
  message: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export type ServiceMode = 'not_configured' | 'local_demo' | 'backend';

export interface ServiceStatus {
  configured: boolean;
  mode: ServiceMode;
  message: string;
}

/* ----------------------------------------------------------------------------
 * Authentication service (Supabase Auth)
 * -------------------------------------------------------------------------- */

export interface SignUpParams {
  fullName: string;
  email: string;
  password: string;
  redirectTo?: string;
}

export interface SignInParams {
  email: string;
  password: string;
}

export interface AuthSession {
  userId: string;
  email: string;
  roles: UserRole[];
  accessTokenExpiresAt: string;
}

export interface AuthService {
  getStatus(): ServiceStatus;
  signUpWithEmail(params: SignUpParams): Promise<ApiResult<{ needsEmailVerification: boolean }>>;
  verifyEmailCode(email: string, token: string): Promise<ApiResult<AuthSession>>;
  resendVerificationEmail(email: string): Promise<ApiResult<{ sent: boolean }>>;
  signInWithEmail(params: SignInParams): Promise<ApiResult<AuthSession>>;
  startGoogleOAuth(params: { redirectTo: string; intendedRole?: 'customer' | 'provider' }): Promise<ApiResult<{ authorizationUrl: string }>>;
  handleOAuthCallback(code: string): Promise<ApiResult<AuthSession>>;
  requestPasswordReset(email: string): Promise<ApiResult<{ sent: boolean }>>;
  completePasswordReset(newPassword: string): Promise<ApiResult<{ updated: boolean }>>;
  signOut(): Promise<ApiResult<{ signedOut: boolean }>>;
  getSession(): Promise<ApiResult<AuthSession | null>>;
  /** Roles come only from the server-verified session/user_roles table. */
  hasRole(role: UserRole): Promise<ApiResult<boolean>>;
}

/* ----------------------------------------------------------------------------
 * Database service (Supabase PostgreSQL)
 * -------------------------------------------------------------------------- */

export interface ProviderListQuery {
  countyId?: string;
  townId?: string;
  neighbourhoodId?: string;
  categoryId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface DatabaseService {
  getStatus(): ServiceStatus;
  getPublicProfile(userId: string): Promise<ApiResult<User | null>>;
  updateOwnProfile(updates: Partial<Pick<User, 'fullName' | 'displayName' | 'city' | 'phonePrivate'>>): Promise<ApiResult<User>>;
  listPublishedProviders(query?: ProviderListQuery): Promise<ApiResult<ProviderProfile[]>>;
  getPublishedProvider(providerId: string): Promise<ApiResult<ProviderProfile | null>>;
  listActiveCategories(): Promise<ApiResult<Category[]>>;
  listActiveVideoCategories(): Promise<ApiResult<VideoCategory[]>>;
  getPublishedVideosForProvider(providerId: string): Promise<ApiResult<VideoAsset[]>>;
  getPublishedImagesForProvider(providerId: string): Promise<ApiResult<ImageAsset[]>>;
  getPlatformSettings(): Promise<ApiResult<PlatformSettings>>;
  getSiteContent(): Promise<ApiResult<SiteContent>>;
  listOwnNotifications(): Promise<ApiResult<import('../../types').NotificationItem[]>>;
  markNotificationRead(notificationId: string): Promise<ApiResult<void>>;
}

/* ----------------------------------------------------------------------------
 * Media storage service (Cloudflare R2 through Edge Functions)
 * -------------------------------------------------------------------------- */

export type MediaAssetKind = 'image' | 'video';
export type MediaLifecycleStatus =
  | 'draft'
  | 'uploading'
  | 'uploaded'
  | 'pending_review'
  | 'approved'
  | 'published'
  | 'rejected'
  | 'archived';

export interface PresignUploadRequest {
  providerId?: string;
  applicationId?: string;
  kind: MediaAssetKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** true for large videos that need resumable multipart uploads */
  multipart?: boolean;
  purpose?: 'profile' | 'gallery' | 'video' | 'thumbnail' | 'category' | 'application';
}

export interface PresignUploadResponse {
  assetId: string;
  uploadSessionId: string;
  objectKey: string;
  bucket: 'public' | 'private';
  uploadMode: 'single' | 'multipart';
  /** Short-lived presigned PUT URL, or multipart part descriptors */
  uploadUrl?: string;
  multipart?: {
    uploadId: string;
    partSizeBytes: number;
    partUrls: Array<{ partNumber: number; url: string }>;
  };
  expiresAt: string;
}

export interface CompleteUploadRequest {
  assetId: string;
  uploadSessionId: string;
  parts?: Array<{ partNumber: number; etag: string }>;
  title?: string;
  description?: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
}

export interface MediaStorageService {
  getStatus(): ServiceStatus;
  requestPresignedUpload(request: PresignUploadRequest): Promise<ApiResult<PresignUploadResponse>>;
  completeUpload(request: CompleteUploadRequest): Promise<ApiResult<{ assetId: string; lifecycleStatus: MediaLifecycleStatus }>>;
  /** Manage a multipart session: list uploaded parts or abort an unfinished upload. */
  refreshMultipartUpload(assetId: string, uploadSessionId: string): Promise<ApiResult<PresignUploadResponse>>;
  abortUpload(assetId: string, uploadSessionId: string): Promise<ApiResult<{ aborted: boolean }>>;
  deleteMedia(assetId: string): Promise<ApiResult<{ deleted: boolean }>>;
  submitForReview(assetId: string): Promise<ApiResult<{ lifecycleStatus: MediaLifecycleStatus }>>;
  approveMedia(assetId: string, note?: string): Promise<ApiResult<{ lifecycleStatus: MediaLifecycleStatus }>>;
  publishMedia(assetId: string): Promise<ApiResult<{ publicUrl: string; publishedAt: string }>>;
  rejectMedia(assetId: string, reason: string): Promise<ApiResult<{ lifecycleStatus: MediaLifecycleStatus }>>;
  archiveMedia(assetId: string): Promise<ApiResult<{ lifecycleStatus: MediaLifecycleStatus }>>;
  /** Resolve a display URL. Only approved and published media has a public URL. */
  getDeliveryUrl(assetId: string): Promise<ApiResult<{ url: string; cacheControl?: string }>>;
}

/* ----------------------------------------------------------------------------
 * Payment service (Paystack M-Pesa, guest-first)
 * -------------------------------------------------------------------------- */

export interface GuestSession {
  guestSessionId: string;
  /** Random 256-bit server-issued token. Send as the x-guest-session header. */
  guestSessionToken: string;
  expiresAt: string;
}

export interface GuestUnlockCheckoutRequest {
  providerId: string;
  guestEmail: string;
  guestPhone?: string;
  /** Server-issued guest session token (sent as x-guest-session header). */
  guestSessionToken: string;
  channel: 'whatsapp' | 'call' | 'both';
}

export interface GuestUnlockCheckoutResponse {
  paymentId?: string;
  reference?: string;
  /** KES 100 is decided server-side; client shows this amount only. */
  amountMinor: number;
  currency: 'KES';
  status: 'pending' | 'failed';
  /** Paystack Charge API status, e.g. pay_offline (awaiting customer approval). */
  paystackStatus?: string;
  awaitingApproval?: boolean;
  instruction?: string;
  failureReason?: string;
  expiresAt?: string;
  alreadyUnlocked?: boolean;
}

export interface VerifyPaymentResponse {
  paymentId: string;
  reference: string;
  status: 'pending' | 'successful' | 'failed' | 'expired' | 'reversed' | string;
  amountMinor: number;
  currency: string;
  verified: boolean;
  providerId?: string | null;
  channel?: string;
  expiresAt?: string | null;
  failureReason?: string | null;
  paystackStatus?: string | null;
  awaitingApproval?: boolean;
  gatewayUnavailable?: boolean;
  unlockId?: string;
  /**
   * One-time guest unlock credential, issued only after a verified successful
   * payment for the same guest session. Stored server-side as a SHA-256 hash.
   * Send as the x-unlock-token header. Not derived from the payment reference.
   */
  unlockToken?: string;
}

export interface UnlockProviderContactResponse {
  providerId: string;
  displayName: string;
  whatsappNumber?: string;
  phoneNumber?: string;
  channel: 'whatsapp' | 'call' | 'both';
  unlockedAt: string;
  notice?: string;
}

export interface PaymentService {
  getStatus(): ServiceStatus;
  /** Create a server-issued, short-lived guest session token. */
  startGuestSession(): Promise<ApiResult<GuestSession>>;
  /** Guest or authenticated customer: start a Paystack M-Pesa contact unlock. */
  createGuestUnlockCheckout(request: GuestUnlockCheckoutRequest): Promise<ApiResult<GuestUnlockCheckoutResponse>>;
  /** Poll or confirm payment status from the server. Never unlocks from redirect alone. */
  verifyPayment(reference: string, guestSessionToken?: string): Promise<ApiResult<VerifyPaymentResponse>>;
  /** Release private contact details only after a verified successful payment. */
  unlockProviderContact(params: { providerId: string; guestSessionToken?: string; unlockToken?: string }): Promise<ApiResult<UnlockProviderContactResponse>>;
  listOwnTransactions(): Promise<ApiResult<PaymentTransaction[]>>;
  listOwnUnlocks(): Promise<ApiResult<ContactUnlock[]>>;
  /** Link past guest payments to a verified customer account. */
  claimGuestTransactions(params: { guestSessionId: string; guestEmail: string }): Promise<ApiResult<{ claimedCount: number }>>;
}

/* ----------------------------------------------------------------------------
 * Booking service
 * -------------------------------------------------------------------------- */

export interface CreateBookingRequest {
  providerId: string;
  categoryId: string;
  date: string;
  timeSlot: string;
  durationHours: number;
  city: string;
  venueNote: string;
  message: string;
  guestSessionId?: string;
  guestName?: string;
  guestEmail?: string;
  guestPhone?: string;
}

export interface BookingService {
  getStatus(): ServiceStatus;
  createBooking(request: CreateBookingRequest & { guestSessionToken?: string }): Promise<ApiResult<Booking>>;
  updateBookingStatus(params: { bookingId: string; status: BookingStatus; note?: string }): Promise<ApiResult<Booking>>;
  listOwnBookings(): Promise<ApiResult<Booking[]>>;
  listProviderBookings(providerId: string): Promise<ApiResult<Booking[]>>;
}

/* ----------------------------------------------------------------------------
 * Location service contract (directory reads + admin mutations)
 * -------------------------------------------------------------------------- */

export interface LocationDirectoryService {
  getStatus(): ServiceStatus;
  listLocations(): Promise<ApiResult<LocationNode[]>>;
  searchLocations(query: string): Promise<ApiResult<LocationNode[]>>;
}

/* ----------------------------------------------------------------------------
 * Provider application + admin service contract
 * -------------------------------------------------------------------------- */

export interface ProviderApplicationService {
  submitApplication(application: Omit<ProviderApplication, 'id' | 'status' | 'submittedAt' | 'isDemo'>): Promise<ApiResult<ProviderApplication>>;
  createProviderProfileForAdmin(profile: Omit<ProviderProfile, 'id' | 'createdAt' | 'updatedAt' | 'isDemo'>): Promise<ApiResult<ProviderProfile>>;
  reviewApplication(params: { applicationId: string; status: ApplicationStatus; adminNotes?: string }): Promise<ApiResult<ProviderApplication>>;
  updateOwnProviderProfile(providerId: string, updates: Partial<ProviderProfile>): Promise<ApiResult<ProviderProfile>>;
  updateOwnAvailability(params: { providerId: string; date: string; status: 'available' | 'unavailable'; timeSlots: string[] }): Promise<ApiResult<void>>;
}

export interface AdminService {
  getUsageSummary(): Promise<ApiResult<StorageUsageSummary>>;
  updateSettings(updates: Partial<PlatformSettings>): Promise<ApiResult<PlatformSettings>>;
  updateSiteContent(updates: Partial<SiteContent>): Promise<ApiResult<SiteContent>>;
  listSafetyReports(): Promise<ApiResult<ReportRecord[]>>;
  resolveSafetyReport(reportId: string): Promise<ApiResult<ReportRecord>>;
  assignUserRole(userId: string, role: UserRole): Promise<ApiResult<void>>;
  setUserStatus(userId: string, status: User['status']): Promise<ApiResult<User>>;
  listAuditLogs(): Promise<ApiResult<Array<Record<string, unknown>>>>;
  /** Admin-only review action; media is moved to pending moderation fields. */
  reviewMediaAsset(assetId: string, decision: Extract<MediaModerationStatus, 'approved' | 'rejected'>): Promise<ApiResult<void>>;
}

/* ----------------------------------------------------------------------------
 * Backend endpoint map
 * -------------------------------------------------------------------------- */

export type EdgeFunctionName =
  | 'guest-session-create'
  | 'auth-username-login'
  | 'account-manage'
  | 'media-presign-upload'
  | 'media-complete-upload'
  | 'media-delete'
  | 'media-moderate'
  | 'payments-create-guest-unlock'
  | 'payments-verify'
  | 'paystack-webhook'
  | 'unlock-provider-contact'
  | 'bookings-create'
  | 'bookings-update'
  | 'provider-applications-submit'
  | 'provider-profile-manage'
  | 'provider-availability-manage'
  | 'admin-manage'
  | 'admin-bootstrap-owner'
  | 'safety-report-submit'
  | 'claim-guest-payments';

export const EDGE_FUNCTION_NAMES: readonly EdgeFunctionName[] = [
  'guest-session-create',
  'auth-username-login',
  'account-manage',
  'media-presign-upload',
  'media-complete-upload',
  'media-delete',
  'media-moderate',
  'payments-create-guest-unlock',
  'payments-verify',
  'paystack-webhook',
  'unlock-provider-contact',
  'bookings-create',
  'bookings-update',
  'provider-applications-submit',
  'provider-profile-manage',
  'provider-availability-manage',
  'admin-manage',
  'admin-bootstrap-owner',
  'safety-report-submit',
  'claim-guest-payments',
];

// Schema types generated from the validated local migrations (see
// scripts/db-validation/generate-db-types.mjs). UI types stay in src/types.
export type {
  Database,
  Enums as DatabaseEnums,
  Json as DatabaseJson,
  PublicSchema,
  Tables,
  TablesInsert,
  TablesUpdate,
} from './database.types';
