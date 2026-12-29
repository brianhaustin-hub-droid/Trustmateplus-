import { test, expect } from 'bun:test';
import { runProviderSync, runAllEnabledSyncs, createDefaultState, shouldRun, computeNextRun } from '../src/services/syncScheduler';
import { buildSyncDependencies, createMemoryStores } from '../src/services/catalogueService';
import { ProviderKey } from '../src/services/catalogueTypes';

function makeFetcher(body: any, status = 200) {
  return async (_input: string, _init?: RequestInit): Promise<Response> => {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
}

const neutralBody = {
  count: 1,
  total_count: 1,
  videos: [
    {
      id: 'neutral-1',
      title: 'Neutral Test Record',
      keywords: 'neutral,test',
      added: '2026-01-01',
      url: 'https://example.com/v/neutral-1',
      embed: 'https://example.com/e/neutral-1',
      default_thumb: { src: 'https://example.com/t/neutral-1.jpg' },
      length_sec: 30,
    },
  ],
};

test('shouldRun true when no nextScheduledAt', () => {
  const s = createDefaultState('eporner');
  expect(shouldRun(s)).toBe(true);
});

test('computeNextRun adds interval', () => {
  const s = createDefaultState('eporner', 60);
  const next = computeNextRun(s, new Date('2026-01-01T00:00:00Z'));
  expect(next).toBe('2026-01-01T01:00:00.000Z');
});

test('sync disabled provider rejected and audited', async () => {
  const stores = createMemoryStores();
  const deps = buildSyncDependencies(stores, makeFetcher(neutralBody));
  const res = await runProviderSync('avgle', deps);
  expect(res.ok).toBe(false);
  expect(res.error).toContain('disabled');
  expect(stores.audit.load()).toHaveLength(1);
  expect(stores.audit.load()[0].action).toBe('sync.rejected');
});

test('sync enabled provider succeeds with neutral fixture', async () => {
  const stores = createMemoryStores();
  const deps = buildSyncDependencies(stores, makeFetcher(neutralBody), { checkThumbnails: false });
  const res = await runProviderSync('eporner', deps);
  expect(res.ok).toBe(true);
  expect(res.snapshot?.records).toHaveLength(1);
  expect(res.snapshot?.records[0].title).toBe('Neutral Test Record');
  expect(res.diff?.newCount).toBe(1);
  expect(stores.snapshots.load('eporner')).not.toBeNull();
});

test('sync detects removal feed', async () => {
  const stores = createMemoryStores();
  // First sync
  const deps = buildSyncDependencies(stores, makeFetcher(neutralBody));
  await runProviderSync('eporner', deps);

  // Second sync: removal feed returns the id
  const removalBody = { ...neutralBody };
  const fetcher = async (input: string, init?: RequestInit) => {
    if (input.includes('/video/removed/')) {
      return new Response(JSON.stringify({ ids: ['neutral-1'] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify(neutralBody), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const deps2 = buildSyncDependencies(stores, fetcher);
  const res = await runProviderSync('eporner', deps2);
  expect(res.ok).toBe(true);
  expect(res.diff?.removedByProvider).toContain('eporner:neutral-1');
});

test('runAllEnabledSyncs only runs enabled providers', async () => {
  const stores = createMemoryStores();
  const deps = buildSyncDependencies(stores, makeFetcher(neutralBody));
  const results = await runAllEnabledSyncs(deps);
  expect(results).toHaveLength(1);
  expect(results[0].providerKey).toBe('eporner');
});