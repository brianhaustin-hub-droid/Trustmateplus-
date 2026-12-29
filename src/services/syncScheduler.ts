import {
  AuditEntry,
  CatalogueDiff,
  CatalogueSnapshot,
  HealthReport,
  ProviderKey,
  SyncRunResult,
  SyncState,
} from './catalogueTypes';
import { ProviderAdapter, Fetcher, AdapterRegistry } from './providerAdapter';
import { assertEnabled } from './providerRegistry';
import { diffSnapshots, hasSchemaChanged } from './changeDetector';
import { buildHealthReport, ApiProbeResult } from './healthMonitor';
import { appendAuditEntry, AuditStorage } from './auditLog';

export interface SyncDependencies {
  adapterRegistry: AdapterRegistry;
  fetcher: Fetcher;
  auditStorage: AuditStorage;
  /** Load the previous snapshot for a provider (or null). */
  loadPreviousSnapshot: (key: ProviderKey) => CatalogueSnapshot | null;
  /** Persist the new snapshot. */
  saveSnapshot: (snapshot: CatalogueSnapshot) => void;
  /** Load sync state. */
  loadState: (key: ProviderKey) => SyncState | null;
  /** Save sync state. */
  saveState: (state: SyncState) => void;
  /** Optional thumbnail checker override. */
  checkThumbnails?: boolean;
  /** Actor label for audit. */
  actor?: string;
}

export function createDefaultState(key: ProviderKey, intervalMinutes = 1440): SyncState {
  return {
    providerKey: key,
    consecutiveFailures: 0,
    intervalMinutes,
  };
}

export function shouldRun(state: SyncState, now: Date = new Date()): boolean {
  if (!state.nextScheduledAt) return true;
  return new Date(state.nextScheduledAt).getTime() <= now.getTime();
}

export function computeNextRun(state: SyncState, from: Date = new Date()): string {
  const ms = state.intervalMinutes * 60 * 1000;
  return new Date(from.getTime() + ms).toISOString();
}

export async function runProviderSync(
  key: ProviderKey,
  deps: SyncDependencies
): Promise<SyncRunResult> {
  const startedAt = new Date().toISOString();
  const actor = deps.actor ?? 'system';

  // Reject disabled providers up front and audit the attempt.
  let adapter: ProviderAdapter | undefined;
  try {
    assertEnabled(key);
    adapter = deps.adapterRegistry.get(key);
    if (!adapter) {
      throw new Error(`No adapter registered for provider "${key}".`);
    }
  } catch (err) {
    const audit = appendAuditEntry(deps.auditStorage, {
      actor,
      action: 'sync.rejected',
      providerKey: key,
      details: { reason: err instanceof Error ? err.message : String(err) },
      reversible: false,
    });
    return {
      providerKey: key,
      startedAt,
      finishedAt: new Date().toISOString(),
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      auditEntryId: audit.id,
    };
  }

  const previous = deps.loadPreviousSnapshot(key);
  const state = deps.loadState(key) || createDefaultState(key);

  let snapshot: CatalogueSnapshot | undefined;
  let diff: CatalogueDiff | undefined;
  let health: HealthReport | undefined;
  let error: string | undefined;
  let ok = false;

  try {
    // Probe API availability via a lightweight fetch of the catalogue.
    const probeStart = Date.now();
    snapshot = await adapter.fetchCatalogue(deps.fetcher);
    const probe: ApiProbeResult = {
      available: snapshot.apiAvailable,
      httpStatus: snapshot.httpStatus,
      latencyMs: Date.now() - probeStart,
      errorMessage: snapshot.errorMessage,
    };

    // Removal feed check (documented obligation).
    let removedIds: string[] = [];
    try {
      removedIds = await adapter.fetchRemovals(deps.fetcher);
    } catch {
      removedIds = [];
    }
    if (removedIds.length > 0 && snapshot) {
      const removedSet = new Set(removedIds);
      snapshot = {
        ...snapshot,
        records: snapshot.records.map((r) =>
          removedSet.has(r.providerRecordId) ? { ...r, removed: true } : r
        ),
      };
    }

    // Thumbnail availability checks.
    const thumbnailResults: Array<{ recordId: string; url: string; available: boolean; httpStatus?: number; checkedAt: string }> = [];
    if (deps.checkThumbnails && snapshot) {
      for (const rec of snapshot.records) {
        const available = await adapter.checkThumbnail(deps.fetcher, rec.thumbnailUrl);
        thumbnailResults.push({
          recordId: rec.id,
          url: rec.thumbnailUrl,
          available,
          checkedAt: snapshot.fetchedAt,
        });
      }
    }

    diff = diffSnapshots(previous, snapshot);
    health = buildHealthReport(
      snapshot,
      probe,
      thumbnailResults as any,
      previous,
      state.lastSuccessfulSyncAt
    );

    // Schema change flagging (owner-admin review, not auto-modify).
    const schema = hasSchemaChanged(previous, snapshot);
    if (schema.changed) {
      appendAuditEntry(deps.auditStorage, {
        actor,
        action: 'schema.change.detected',
        providerKey: key,
        details: { notes: schema.notes },
        reversible: false,
      });
    }

    deps.saveSnapshot(snapshot);
    ok = snapshot.apiAvailable;

    // Update state.
    const nextState: SyncState = {
      ...state,
      providerKey: key,
      lastAttemptAt: snapshot.fetchedAt,
      lastSuccessfulSyncAt: ok ? snapshot.fetchedAt : state.lastSuccessfulSyncAt,
      lastError: ok ? undefined : snapshot.errorMessage,
      consecutiveFailures: ok ? 0 : state.consecutiveFailures + 1,
      nextScheduledAt: computeNextRun(
        { ...state, intervalMinutes: state.intervalMinutes },
        new Date(snapshot.fetchedAt)
      ),
    };
    deps.saveState(nextState);

    // Audit new/changed/removed.
    appendAuditEntry(deps.auditStorage, {
      actor,
      action: 'sync.completed',
      providerKey: key,
      details: {
        newCount: diff.newCount,
        changedCount: diff.changedCount,
        removedCount: diff.removedCount,
        removedByProvider: diff.removedByProvider,
        apiAvailable: snapshot.apiAvailable,
        recordCount: snapshot.records.length,
      },
      reversible: true,
    });

    // Flag removed videos for admin review.
    if (diff.removedByProvider.length > 0) {
      appendAuditEntry(deps.auditStorage, {
        actor,
        action: 'videos.removed.flagged',
        providerKey: key,
        details: { ids: diff.removedByProvider },
        reversible: false,
      });
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
    ok = false;
    const nextState = deps.loadState(key) || createDefaultState(key);
    deps.saveState({
      ...nextState,
      providerKey: key,
      lastAttemptAt: new Date().toISOString(),
      lastError: error,
      consecutiveFailures: nextState.consecutiveFailures + 1,
    });
    appendAuditEntry(deps.auditStorage, {
      actor,
      action: 'sync.failed',
      providerKey: key,
      details: { error },
      reversible: false,
    });
  }

  const auditEntries = deps.auditStorage.load();
  const lastAudit = auditEntries[auditEntries.length - 1];

  const finishedAt = new Date().toISOString();
  const result: SyncRunResult = {
    providerKey: key,
    startedAt,
    finishedAt,
    ok,
    snapshot,
    diff,
    health,
    error,
    auditEntryId: lastAudit?.id ?? '',
  };
  return result;
}

/**
 * Run sync for all enabled providers only.
 */
export async function runAllEnabledSyncs(deps: SyncDependencies): Promise<SyncRunResult[]> {
  const { listEnabledProviders } = await import('./providerRegistry');
  const results: SyncRunResult[] = [];
  for (const p of listEnabledProviders()) {
    const r = await runProviderSync(p.key, deps);
    results.push(r);
  }
  return results;
}