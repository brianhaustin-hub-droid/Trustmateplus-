import { CatalogueSnapshot, SyncState } from './catalogueTypes';

export interface SnapshotStorage {
  load(key: string): CatalogueSnapshot | null;
  save(key: string, snapshot: CatalogueSnapshot): void;
  clear(key: string): void;
}

export class MemorySnapshotStorage implements SnapshotStorage {
  private data = new Map<string, CatalogueSnapshot>();
  load(key: string): CatalogueSnapshot | null {
    return this.data.get(key) ?? null;
  }
  save(key: string, snapshot: CatalogueSnapshot): void {
    this.data.set(key, snapshot);
  }
  clear(key: string): void {
    this.data.delete(key);
  }
}

export class LocalStorageSnapshotStorage implements SnapshotStorage {
  constructor(private prefix: string) {}
  private fullKey(key: string): string {
    return `${this.prefix}:${key}`;
  }
  load(key: string): CatalogueSnapshot | null {
    try {
      if (typeof window === 'undefined') return null;
      const raw = window.localStorage.getItem(this.fullKey(key));
      if (!raw) return null;
      return JSON.parse(raw) as CatalogueSnapshot;
    } catch {
      return null;
    }
  }
  save(key: string, snapshot: CatalogueSnapshot): void {
    try {
      if (typeof window === 'undefined') return;
      window.localStorage.setItem(this.fullKey(key), JSON.stringify(snapshot));
    } catch {
      // Ignore quota.
    }
  }
  clear(key: string): void {
    try {
      if (typeof window === 'undefined') return;
      window.localStorage.removeItem(this.fullKey(key));
    } catch {
      // Ignore.
    }
  }
}

export interface StateStorage {
  load(key: string): SyncState | null;
  save(key: string, state: SyncState): void;
}

export class MemoryStateStorage implements StateStorage {
  private data = new Map<string, SyncState>();
  load(key: string): SyncState | null {
    return this.data.get(key) ?? null;
  }
  save(key: string, state: SyncState): void {
    this.data.set(key, state);
  }
}

export class LocalStorageStateStorage implements StateStorage {
  constructor(private prefix: string) {}
  private fullKey(key: string): string {
    return `${this.prefix}:${key}`;
  }
  load(key: string): SyncState | null {
    try {
      if (typeof window === 'undefined') return null;
      const raw = window.localStorage.getItem(this.fullKey(key));
      if (!raw) return null;
      return JSON.parse(raw) as SyncState;
    } catch {
      return null;
    }
  }
  save(key: string, state: SyncState): void {
    try {
      if (typeof window === 'undefined') return;
      window.localStorage.setItem(this.fullKey(key), JSON.stringify(state));
    } catch {
      // Ignore.
    }
  }
}