/**
 * Provider-neutral catalogue synchronisation types.
 * ---------------------------------------------------------------------
 * These types describe a neutral record shape that any third-party provider
 * adapter must map its documented API response into. They deliberately avoid
 * provider-specific or adult-content-specific fields beyond generic metadata.
 *
 * The architecture is provider-neutral: Eporner is the only enabled provider
 * (documented public API v2, no API key). xxxtv-api, Perverzija DB, Avgle,
 * apiJAV and Lustpress remain disabled until verified.
 */

export type ProviderKey =
  | 'eporner'
  | 'xxxtv'
  | 'perverzija'
  | 'avgle'
  | 'apiajav'
  | 'lustpress';

export type ProviderStatus = 'enabled' | 'disabled';

export interface ProviderDescriptor {
  key: ProviderKey;
  displayName: string;
  status: ProviderStatus;
  /** Human-readable reason recorded for owner-admin review. */
  reason: string;
  /** Documented API base URL when available. */
  apiBaseUrl?: string;
  /** Whether live network fetch is permitted in this prototype. */
  liveFetchEnabled: boolean;
  /** Documented terms obligations that the adapter must honour. */
  termsObligations: string[];
}

export interface CatalogueRecord {
  /** Provider-neutral stable id: `${providerKey}:${providerRecordId}`. */
  id: string;
  providerKey: ProviderKey;
  providerRecordId: string;
  title: string;
  description?: string;
  thumbnailUrl: string;
  originalPageUrl: string;
  embedUrl?: string;
  durationSeconds?: number;
  tags: string[];
  categories: string[];
  publishedAt?: string;
  removed: boolean;
  lastSeenAt: string;
  contentHash: string;
}

export interface CatalogueSnapshot {
  providerKey: ProviderKey;
  fetchedAt: string;
  schemaVersion: string;
  records: CatalogueRecord[];
  apiAvailable: boolean;
  httpStatus?: number;
  errorMessage?: string;
}

export interface CatalogueDiff {
  providerKey: ProviderKey;
  comparedAt: string;
  previousFetchedAt?: string;
  added: string[];
  removed: string[];
  metadataChanged: Array<{ id: string; fields: string[] }>;
  removedByProvider: string[];
  newCount: number;
  changedCount: number;
  removedCount: number;
}

export interface ThumbnailCheckResult {
  recordId: string;
  url: string;
  available: boolean;
  httpStatus?: number;
  checkedAt: string;
}

export interface HealthReport {
  providerKey: ProviderKey;
  checkedAt: string;
  apiAvailable: boolean;
  httpStatus?: number;
  latencyMs?: number;
  thumbnailFailures: ThumbnailCheckResult[];
  schemaChanged: boolean;
  schemaNotes?: string;
  lastSuccessfulSync?: string;
  removedCount: number;
  recordCount: number;
}

export interface SyncState {
  providerKey: ProviderKey;
  lastAttemptAt?: string;
  lastSuccessfulSyncAt?: string;
  lastError?: string;
  consecutiveFailures: number;
  nextScheduledAt?: string;
  intervalMinutes: number;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  providerKey?: ProviderKey;
  details: Record<string, unknown>;
  reversible: boolean;
}

export interface SyncRunResult {
  providerKey: ProviderKey;
  startedAt: string;
  finishedAt: string;
  ok: boolean;
  snapshot?: CatalogueSnapshot;
  diff?: CatalogueDiff;
  health?: HealthReport;
  error?: string;
  auditEntryId: string;
}