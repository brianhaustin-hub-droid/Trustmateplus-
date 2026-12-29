/**
 * Administrator user-management actions. All calls go through the protected
 * `admin-manage` Edge Function. The service checks the admin role server-side
 * from user_roles; passwords are never returned, logged or stored here.
 */
import type { ApiResult } from './contracts';
import type { UserRole } from '../types';
import { invokeEdgeFunction } from './apiClient';

export interface AdminUserRow {
  id: string;
  full_name: string;
  display_name: string;
  email: string;
  username: string | null;
  role: UserRole;
  roles: string[];
  status: 'active' | 'suspended' | string;
  auth_method: 'email' | 'username_phone' | 'google' | string;
  auth_provider: string;
  must_change_password: boolean;
  linked_provider_id: string | null;
  linked_provider_name: string | null;
  linked_provider_city: string | null;
  deactivation_requested_at: string | null;
  created_at: string;
  phone_verified: boolean | null;
  phone_verification_method: string | null;
  phone_verified_at: string | null;
  is_self: boolean;
}

export interface AdminProviderOption {
  id: string;
  display_name: string;
  city: string;
  owner_user_id: string | null;
  listing_status: string;
  verification_status: string;
}

function adminAction<T>(action: string, payload: Record<string, unknown> = {}): Promise<ApiResult<T>> {
  return invokeEdgeFunction<T>('admin-manage', { action, payload });
}

export async function listAdminUsers(search = ''): Promise<ApiResult<{ users: AdminUserRow[] }>> {
  return adminAction<{ users: AdminUserRow[] }>('list_users', { search });
}

export async function listAdminProviders(): Promise<ApiResult<{ providers: AdminProviderOption[] }>> {
  return adminAction<{ providers: AdminProviderOption[] }>('list_providers');
}

export interface CreateProviderLoginParams {
  providerFullName: string;
  username: string;
  linkedProviderId: string;
  phoneNumber: string;
  email?: string;
  initialPassword: string;
  accountStatus: 'active' | 'suspended';
  requirePasswordChange: boolean;
}

export async function createProviderLoginAccount(
  params: CreateProviderLoginParams
): Promise<
  ApiResult<{
    userId: string;
    username: string;
    linkedProviderId: string;
    status: string;
    phoneVerified: boolean;
    mustChangePassword: boolean;
    message?: string;
  }>
> {
  return adminAction('create_provider_login', { ...params });
}

export async function verifyProviderPhone(params: {
  userId: string;
  method: 'in_person' | 'verified_call' | 'official_document';
  note: string;
}): Promise<ApiResult<{ userId: string; phoneVerified: boolean; method: string }>> {
  return adminAction('verify_provider_phone', { ...params });
}

export async function resetProviderPassword(
  userId: string,
  newPassword: string
): Promise<ApiResult<{ userId: string; mustChangePassword: boolean; sessionsRevoked: number }>> {
  return adminAction('reset_provider_password', { userId, newPassword });
}

export async function disableProviderLogin(
  userId: string
): Promise<ApiResult<{ userId: string; status: string }>> {
  return adminAction('disable_provider_login', { userId });
}

export async function reactivateProviderLogin(
  userId: string
): Promise<ApiResult<{ userId: string; status: string }>> {
  return adminAction('reactivate_provider_login', { userId });
}

export async function revokeUserSessions(
  userId: string
): Promise<ApiResult<{ userId: string; sessionsRevoked: number }>> {
  return adminAction('revoke_sessions', { userId });
}

export async function setUserRole(
  userId: string,
  role: UserRole
): Promise<ApiResult<{ userId: string; role: UserRole }>> {
  return adminAction('set_user_role', { userId, role });
}

/* ----------------------------------------------------------------------------
 * Administrator-controlled provider onboarding
 * All actions run through the admin-only `admin-manage` Edge Function and are
 * recorded in admin_audit_logs.
 * -------------------------------------------------------------------------- */

export type AdminApplicationStatus =
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'more_info_required'
  | 'archived';

export interface AdminApplicationRow {
  id: string;
  reference: string;
  user_id: string | null;
  full_name: string;
  display_name: string;
  email: string | null;
  phone_private: string;
  whatsapp_private: string;
  city: string;
  neighborhood: string | null;
  county_id: string | null;
  town_id: string | null;
  neighbourhood_id: string | null;
  short_bio: string;
  description: string;
  interests: string[];
  languages: string[];
  hourly_rate_kes: number;
  event_rate_kes: number;
  daily_rate_kes: number;
  minimum_booking_duration: string;
  additional_rates: Array<{ label: string; amountKes: number }>;
  available_days: string[];
  available_hours: string;
  preferred_booking_arrangements: string;
  availability_notes: string;
  adult_confirmed: boolean;
  consent_confirmed: boolean;
  publication_consent: boolean;
  platform_rules_confirmed: boolean;
  media_rights_confirmed: boolean;
  contact_verification_status: string;
  creator_login_interest?: boolean;
  status: AdminApplicationStatus;
  admin_notes: string | null;
  internal_notes: string | null;
  archived_at: string | null;
  source: string;
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  linked_provider_id: string | null;
  category_ids: string[];
  category_names: string[];
  category_slugs: string[];
}

export interface AdminApplicationAuditRow {
  id: number;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  reason: string | null;
  created_at: string;
}

export interface AdminProviderCategory {
  id: string;
  name: string;
  slug: string;
}

export interface AdminProviderContact {
  provider_id: string;
  legal_name_private: string;
  email_private: string;
  phone_number: string;
  whatsapp_number: string;
  contact_visibility: string;
}

export interface AdminProviderProfileRow {
  id: string;
  owner_user_id: string | null;
  managed_by_admin: boolean;
  ownership_type: string;
  claim_status: string;
  consent_status: string;
  full_name_private?: string;
  display_name: string;
  email_private?: string;
  city: string;
  neighborhood: string | null;
  county_id: string | null;
  town_id: string | null;
  neighbourhood_id: string | null;
  public_map_enabled: boolean;
  public_map_latitude: number | null;
  public_map_longitude: number | null;
  location_precision: string;
  tagline: string;
  short_bio: string;
  description: string;
  experience: string;
  interests: string[];
  languages: string[];
  hourly_rate_kes: number;
  event_rate_kes: number;
  daily_rate_kes: number;
  minimum_booking_duration: string;
  additional_rates: Array<{ label: string; amountKes: number }>;
  available_days: string[];
  available_hours: string;
  preferred_booking_arrangements: string;
  availability_label: string;
  is_available_now: boolean;
  avatar_url: string;
  gallery_urls: string[];
  verification_status: string;
  listing_status: string;
  application_status: string;
  response_time_label: string;
  source_application_id: string | null;
  archived_at: string | null;
  deletion_requested_at: string | null;
  created_at: string;
  updated_at: string;
  category_ids: string[];
  private_contact: AdminProviderContact | null;
}

export async function listAdminApplications(
  status = 'all'
): Promise<ApiResult<{ applications: AdminApplicationRow[]; categories: AdminProviderCategory[] }>> {
  return adminAction('list_applications', { status });
}

export async function getAdminApplication(
  applicationId: string
): Promise<ApiResult<{ application: AdminApplicationRow; audit_logs: AdminApplicationAuditRow[] }>> {
  return adminAction('get_application', { applicationId });
}

export async function reviewAdminApplication(params: {
  applicationId: string;
  status: AdminApplicationStatus;
  adminNotes?: string;
  internalNotes?: string;
}): Promise<ApiResult<AdminApplicationRow>> {
  return adminAction('review_application', { ...params });
}

export async function updateAdminApplication(params: {
  applicationId: string;
  updates: Record<string, unknown>;
  categoryIds?: string[];
}): Promise<ApiResult<AdminApplicationRow>> {
  return adminAction('update_application', { ...params });
}

export async function archiveAdminApplication(
  applicationId: string,
  reason?: string
): Promise<ApiResult<AdminApplicationRow>> {
  return adminAction('archive_application', { applicationId, reason });
}

export async function approveApplicationCreateProvider(
  applicationId: string,
  adminNotes?: string
): Promise<ApiResult<{ provider: AdminProviderProfileRow; application: AdminApplicationRow }>> {
  return adminAction('approve_application_create_provider', { applicationId, adminNotes });
}

export async function listAdminProviderProfiles(): Promise<
  ApiResult<{ providers: AdminProviderProfileRow[]; categories: AdminProviderCategory[] }>
> {
  return adminAction('list_providers');
}

export async function createAdminProvider(
  payload: Record<string, unknown>
): Promise<ApiResult<AdminProviderProfileRow>> {
  return adminAction('create_provider', payload);
}

export async function updateAdminProvider(params: {
  providerId: string;
  updates: Record<string, unknown>;
  contacts?: Record<string, unknown>;
  categoryIds?: string[];
}): Promise<ApiResult<AdminProviderProfileRow>> {
  return adminAction('update_provider', { ...params });
}

export async function setAdminProviderListingStatus(
  providerId: string,
  status: 'published' | 'unpublished' | 'suspended' | 'draft'
): Promise<ApiResult<AdminProviderProfileRow>> {
  return adminAction('set_provider_listing_status', { providerId, status });
}

export async function archiveAdminProvider(
  providerId: string
): Promise<ApiResult<AdminProviderProfileRow>> {
  return adminAction('archive_provider', { providerId });
}

export async function restoreArchivedAdminProvider(
  providerId: string
): Promise<ApiResult<AdminProviderProfileRow>> {
  return adminAction('restore_archived_provider', { providerId });
}

export async function requestAdminProviderDeletion(
  providerId: string,
  reason?: string
): Promise<ApiResult<AdminProviderProfileRow>> {
  return adminAction('request_provider_deletion', { providerId, reason });
}

export async function permanentlyDeleteAdminProvider(params: {
  providerId: string;
  confirmation: string;
  reason?: string;
}): Promise<ApiResult<{ providerId: string; deleted: boolean }>> {
  return adminAction('permanently_delete_provider', { ...params });
}


export interface AdminCategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  image_url: string | null;
  icon_key: string;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export async function listAdminCategories(): Promise<ApiResult<{ categories: AdminCategoryRow[] }>> {
  return adminAction<{ categories: AdminCategoryRow[] }>('list_categories');
}

export async function createAdminCategory(payload: {
  name: string;
  description?: string;
  iconKey?: string;
  imageUrl?: string | null;
  isActive?: boolean;
  displayOrder?: number;
  slug?: string;
}): Promise<ApiResult<AdminCategoryRow>> {
  return adminAction<AdminCategoryRow>('create_category', { ...payload });
}

export async function updateAdminCategory(params: {
  categoryId: string;
  updates: {
    name?: string;
    description?: string;
    iconKey?: string;
    imageUrl?: string | null;
    isActive?: boolean;
    displayOrder?: number;
    slug?: string;
  };
}): Promise<ApiResult<AdminCategoryRow>> {
  return adminAction<AdminCategoryRow>('update_category', {
    categoryId: params.categoryId,
    ...params.updates,
    // map nested keys
  });
}

export async function deleteAdminCategory(categoryId: string): Promise<ApiResult<{ deleted: boolean }>> {
  return adminAction<{ deleted: boolean }>('delete_category', { categoryId });
}

export async function reorderAdminCategories(orderedIds: string[]): Promise<ApiResult<{ reordered: boolean }>> {
  return adminAction<{ reordered: boolean }>('reorder_categories', { orderedIds });
}


export async function createAdminLocation(payload: Record<string, unknown>): Promise<ApiResult<any>> {
  return adminAction('create_location', payload);
}
export async function updateAdminLocation(locationId: string, updates: Record<string, unknown>): Promise<ApiResult<any>> {
  return adminAction('update_location', { locationId, ...updates });
}
export async function deleteAdminLocation(locationId: string): Promise<ApiResult<{ deleted: boolean }>> {
  return adminAction<{ deleted: boolean }>('delete_location', { locationId });
}
export async function toggleAdminLocationActive(locationId: string): Promise<ApiResult<any>> {
  return adminAction('toggle_location_active', { locationId });
}

export async function mergeAdminLocations(sourceId: string, targetId: string): Promise<ApiResult<{ merged: boolean }>> {
  return adminAction<{ merged: boolean }>('merge_locations', { sourceId, targetId });
}
export async function moveAdminLocationParent(locId: string, newParentId: string): Promise<ApiResult<{ moved: boolean }>> {
  return adminAction<{ moved: boolean }>('move_location_parent', { locId, newParentId });
}
export async function resolveAdminBoundaryReview(locId: string, confirmedCountyId: string, evidenceNote?: string): Promise<ApiResult<{ resolved: boolean }>> {
  return adminAction<{ resolved: boolean }>('resolve_boundary_review', { locId, confirmedCountyId, evidenceNote });
}
export async function importAdminLocations(locations: unknown[], dryRun = false): Promise<ApiResult<{ dryRun: boolean; created: number; updated: number; skipped: number; errors: string[]; total: number }>> {
  return adminAction('import_locations', { locations, dryRun });
}
export async function updateAdminPlatformSettings(payload: Record<string, unknown>): Promise<ApiResult<any>> {
  return adminAction('update_settings', payload);
}
