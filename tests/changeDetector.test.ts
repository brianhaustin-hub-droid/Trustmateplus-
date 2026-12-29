import { test, expect } from 'bun:test';
import { diffSnapshots, computeContentHash, hasSchemaChanged } from '../src/services/changeDetector';
import { CatalogueSnapshot, CatalogueRecord } from '../src/services/catalogueTypes';

function rec(id: string, title: string, removed = false): CatalogueRecord {
  const base: Omit<CatalogueRecord, 'contentHash' | 'lastSeenAt'> = {
    id,
    providerKey: 'eporner',
    providerRecordId: id.split(':')[1],
    title,
    description: undefined,
    thumbnailUrl: `https://example.com/t/${id}.jpg`,
    originalPageUrl: `https://example.com/v/${id}`,
    embedUrl: undefined,
    durationSeconds: 10,
    tags: ['tag'],
    categories: [],
    publishedAt: '2026-01-01',
    removed,
  };
  return { ...base, contentHash: computeContentHash(base), lastSeenAt: '2026-01-01T00:00:00Z' };
}

function snap(records: CatalogueRecord[], schema = 'v1'): CatalogueSnapshot {
  return {
    providerKey: 'eporner',
    fetchedAt: '2026-01-02T00:00:00Z',
    schemaVersion: schema,
    records,
    apiAvailable: true,
  };
}

test('diff detects added records', () => {
  const prev = snap([rec('eporner:1', 'one')]);
  const curr = snap([rec('eporner:1', 'one'), rec('eporner:2', 'two')]);
  const d = diffSnapshots(prev, curr);
  expect(d.added).toEqual(['eporner:2']);
  expect(d.newCount).toBe(1);
});

test('diff detects removed records', () => {
  const prev = snap([rec('eporner:1', 'one'), rec('eporner:2', 'two')]);
  const curr = snap([rec('eporner:1', 'one')]);
  const d = diffSnapshots(prev, curr);
  expect(d.removed).toEqual(['eporner:2']);
  expect(d.removedCount).toBe(1);
});

test('diff detects metadata changes', () => {
  const prev = snap([rec('eporner:1', 'one')]);
  const curr = snap([rec('eporner:1', 'changed')]);
  const d = diffSnapshots(prev, curr);
  expect(d.metadataChanged).toHaveLength(1);
  expect(d.metadataChanged[0].fields).toContain('title');
});

test('diff flags provider-removed videos', () => {
  const prev = snap([rec('eporner:1', 'one')]);
  const curr = snap([rec('eporner:1', 'one', true)]);
  const d = diffSnapshots(prev, curr);
  expect(d.removedByProvider).toContain('eporner:1');
});

test('first sync has no previous', () => {
  const curr = snap([rec('eporner:1', 'one')]);
  const d = diffSnapshots(null, curr);
  expect(d.added).toEqual(['eporner:1']);
  expect(d.previousFetchedAt).toBeUndefined();
});

test('schema change detected', () => {
  const prev = snap([rec('eporner:1', 'one')], 'v1');
  const curr = snap([rec('eporner:1', 'one')], 'v2');
  const s = hasSchemaChanged(prev, curr);
  expect(s.changed).toBe(true);
});