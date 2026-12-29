import { EpornerAdapter } from './providers/epornerAdapter';
import { ProviderAdapter, AdapterRegistry } from './providerAdapter';
import { ProviderKey } from './catalogueTypes';
import { MemorySnapshotStorage, MemoryStateStorage, SnapshotStorage, StateStorage } from './catalogueStore';
import { MemoryAuditStorage, AuditStorage } from './auditLog';
import { SyncDependencies } from './syncScheduler';

export class SimpleAdapterRegistry implements AdapterRegistry {
  private adapters = new Map<ProviderKey, ProviderAdapter>();
  register(adapter: ProviderAdapter): void {
    this.adapters.set(adapter.key, adapter);
  }
  get(key: ProviderKey): ProviderAdapter | undefined {
    return this.adapters.get(key);
  }
}

export function createDefaultRegistry(): SimpleAdapterRegistry {
  const reg = new SimpleAdapterRegistry();
  reg.register(new EpornerAdapter());
  return reg;
}

export interface CatalogueServiceStores {
  snapshots: SnapshotStorage;
  states: StateStorage;
  audit: AuditStorage;
}

export function createMemoryStores(): CatalogueServiceStores {
  return {
    snapshots: new MemorySnapshotStorage(),
    states: new MemoryStateStorage(),
    audit: new MemoryAuditStorage(),
  };
}

export function buildSyncDependencies(
  stores: CatalogueServiceStores,
  fetcher: (input: string, init?: RequestInit) => Promise<Response>,
  options?: { checkThumbnails?: boolean; actor?: string }
): SyncDependencies {
  return {
    adapterRegistry: createDefaultRegistry(),
    fetcher,
    auditStorage: stores.audit,
    loadPreviousSnapshot: (key) => stores.snapshots.load(key),
    saveSnapshot: (snapshot) => stores.snapshots.save(snapshot.providerKey, snapshot),
    loadState: (key) => stores.states.load(key),
    saveState: (state) => stores.states.save(state.providerKey, state),
    checkThumbnails: options?.checkThumbnails ?? false,
    actor: options?.actor ?? 'system',
  };
}