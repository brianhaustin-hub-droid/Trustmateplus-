import { AuditEntry } from './catalogueTypes';

export interface AuditStorage {
  load(): AuditEntry[];
  save(entries: AuditEntry[]): void;
}

export class MemoryAuditStorage implements AuditStorage {
  private entries: AuditEntry[] = [];
  load(): AuditEntry[] {
    return [...this.entries];
  }
  save(entries: AuditEntry[]): void {
    this.entries = [...entries];
  }
}

export class LocalStorageAuditStorage implements AuditStorage {
  constructor(private key: string) {}
  load(): AuditEntry[] {
    try {
      if (typeof window === 'undefined') return [];
      const raw = window.localStorage.getItem(this.key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AuditEntry[]) : [];
    } catch {
      return [];
    }
  }
  save(entries: AuditEntry[]): void {
    try {
      if (typeof window === 'undefined') return;
      window.localStorage.setItem(this.key, JSON.stringify(entries));
    } catch {
      // Ignore quota errors.
    }
  }
}

let idCounter = 0;
export function newAuditId(): string {
  idCounter += 1;
  return `audit-${Date.now().toString(36)}-${idCounter}`;
}

export function appendAuditEntry(
  storage: AuditStorage,
  entry: Omit<AuditEntry, 'id' | 'timestamp'> & { id?: string; timestamp?: string }
): AuditEntry {
  const full: AuditEntry = {
    id: entry.id ?? newAuditId(),
    timestamp: entry.timestamp ?? new Date().toISOString(),
    actor: entry.actor,
    action: entry.action,
    providerKey: entry.providerKey,
    details: entry.details,
    reversible: entry.reversible,
  };
  const current = storage.load();
  current.push(full);
  storage.save(current);
  return full;
}

export function listAuditEntries(
  storage: AuditStorage,
  filter?: { providerKey?: string; action?: string; limit?: number }
): AuditEntry[] {
  let entries = storage.load();
  if (filter?.providerKey) {
    entries = entries.filter((e) => e.providerKey === filter.providerKey);
  }
  if (filter?.action) {
    entries = entries.filter((e) => e.action === filter.action);
  }
  if (filter?.limit && filter.limit > 0) {
    entries = entries.slice(-filter.limit);
  }
  return entries;
}

export function clearAuditLog(storage: AuditStorage): void {
  storage.save([]);
}