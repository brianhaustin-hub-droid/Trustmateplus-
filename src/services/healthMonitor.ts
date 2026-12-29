import {
  CatalogueSnapshot,
  HealthReport,
  ThumbnailCheckResult,
} from './catalogueTypes';
import { hasSchemaChanged } from './changeDetector';

export interface ApiProbeResult {
  available: boolean;
  httpStatus?: number;
  latencyMs?: number;
  errorMessage?: string;
}

/**
 * Build a health report from a probe result and a snapshot.
 * Pure: no network calls. Callers perform the probe and pass the result.
 */
export function buildHealthReport(
  snapshot: CatalogueSnapshot,
  probe: ApiProbeResult,
  thumbnailResults: ThumbnailCheckResult[],
  previous: CatalogueSnapshot | null,
  lastSuccessfulSync?: string
): HealthReport {
  const schema = hasSchemaChanged(previous, snapshot);
  const thumbnailFailures = thumbnailResults.filter((t) => !t.available);
  return {
    providerKey: snapshot.providerKey,
    checkedAt: snapshot.fetchedAt,
    apiAvailable: probe.available,
    httpStatus: probe.httpStatus,
    latencyMs: probe.latencyMs,
    thumbnailFailures,
    schemaChanged: schema.changed,
    schemaNotes: schema.changed ? schema.notes : undefined,
    lastSuccessfulSync: probe.available ? snapshot.fetchedAt : lastSuccessfulSync,
    removedCount: snapshot.records.filter((r) => r.removed).length,
    recordCount: snapshot.records.length,
  };
}

export function summarizeThumbnailFailures(results: ThumbnailCheckResult[]): string[] {
  return results.filter((r) => !r.available).map((r) => `${r.recordId}: ${r.url} (${r.httpStatus ?? 'no response'})`);
}

export function isHealthy(report: HealthReport): boolean {
  return report.apiAvailable && report.thumbnailFailures.length === 0 && !report.schemaChanged;
}