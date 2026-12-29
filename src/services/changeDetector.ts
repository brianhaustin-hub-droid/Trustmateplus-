import {
  CatalogueDiff,
  CatalogueRecord,
  CatalogueSnapshot,
} from './catalogueTypes';

const METADATA_FIELDS: Array<keyof CatalogueRecord> = [
  'title',
  'description',
  'thumbnailUrl',
  'originalPageUrl',
  'embedUrl',
  'durationSeconds',
  'tags',
  'categories',
  'publishedAt',
  'removed',
];

function stableString(value: unknown): string {
  if (Array.isArray(value)) return JSON.stringify([...value].sort());
  if (value === undefined) return '';
  if (typeof value === 'object' && value !== null) return JSON.stringify(value);
  return String(value);
}

function recordHash(record: Omit<CatalogueRecord, 'contentHash' | 'lastSeenAt'>): string {
  const parts = METADATA_FIELDS.map((f) => `${f}=${stableString(record[f as keyof typeof record])}`);
  return parts.join('|');
}

export function computeContentHash(
  record: Omit<CatalogueRecord, 'contentHash' | 'lastSeenAt'>
): string {
  return recordHash(record);
}

export function diffSnapshots(
  previous: CatalogueSnapshot | null,
  current: CatalogueSnapshot
): CatalogueDiff {
  const prevMap = new Map<string, CatalogueRecord>();
  if (previous) {
    for (const r of previous.records) prevMap.set(r.id, r);
  }
  const currMap = new Map<string, CatalogueRecord>();
  for (const r of current.records) currMap.set(r.id, r);

  const added: string[] = [];
  const removed: string[] = [];
  const removedByProvider: string[] = [];
  const metadataChanged: Array<{ id: string; fields: string[] }> = [];

  for (const [id, rec] of currMap) {
    const prev = prevMap.get(id);
    if (!prev) {
      added.push(id);
      continue;
    }
    const fields: string[] = [];
    for (const f of METADATA_FIELDS) {
      if (stableString(prev[f]) !== stableString(rec[f])) {
        fields.push(String(f));
      }
    }
    if (fields.length > 0) {
      metadataChanged.push({ id, fields });
    }
  }

  for (const [id, rec] of prevMap) {
    if (!currMap.has(id)) {
      removed.push(id);
      if (rec.removed) removedByProvider.push(id);
    }
  }

  // Records present in current but flagged removed by provider.
  for (const rec of current.records) {
    if (rec.removed && prevMap.has(rec.id) && !prevMap.get(rec.id)!.removed) {
      if (!removedByProvider.includes(rec.id)) removedByProvider.push(rec.id);
    }
  }

  return {
    providerKey: current.providerKey,
    comparedAt: current.fetchedAt,
    previousFetchedAt: previous?.fetchedAt,
    added,
    removed,
    metadataChanged,
    removedByProvider,
    newCount: added.length,
    changedCount: metadataChanged.length,
    removedCount: removed.length + removedByProvider.length,
  };
}

export function hasSchemaChanged(
  previous: CatalogueSnapshot | null,
  current: CatalogueSnapshot
): { changed: boolean; notes: string } {
  if (!previous) {
    return { changed: false, notes: 'No previous snapshot to compare.' };
  }
  if (previous.schemaVersion !== current.schemaVersion) {
    return {
      changed: true,
      notes: `Schema version changed from ${previous.schemaVersion} to ${current.schemaVersion}.`,
    };
  }
  // Heuristic: record key-set changed significantly.
  const prevKeys = new Set(Object.keys(previous.records[0] || {}));
  const currKeys = new Set(Object.keys(current.records[0] || {}));
  const addedKeys = [...currKeys].filter((k) => !prevKeys.has(k));
  const removedKeys = [...prevKeys].filter((k) => !currKeys.has(k));
  if (addedKeys.length || removedKeys.length) {
    return {
      changed: true,
      notes: `Record keys changed. Added: [${addedKeys.join(',')}]. Removed: [${removedKeys.join(',')}].`,
    };
  }
  return { changed: false, notes: 'No schema change detected.' };
}