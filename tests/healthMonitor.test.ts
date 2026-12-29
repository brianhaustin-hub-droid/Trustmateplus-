import { test, expect } from 'bun:test';
import { buildHealthReport, isHealthy } from '../src/services/healthMonitor';
import { CatalogueSnapshot, CatalogueRecord } from '../src/services/catalogueTypes';

function snap(records: CatalogueRecord[] = []): CatalogueSnapshot {
  return { providerKey: 'eporner', fetchedAt: '2026-01-02T00:00:00Z', schemaVersion: 'v1', records, apiAvailable: true };
}

test('healthy when api ok and no thumbnail failures', () => {
  const r = buildHealthReport(snap([]), { available: true, httpStatus: 200, latencyMs: 10 }, [], null, undefined);
  expect(r.apiAvailable).toBe(true);
  expect(isHealthy(r)).toBe(true);
});

test('unhealthy on thumbnail failures', () => {
  const r = buildHealthReport(snap([]), { available: true, httpStatus: 200 }, [{ recordId: 'x', url: 'u', available: false, checkedAt: 't' }], null, undefined);
  expect(isHealthy(r)).toBe(false);
  expect(r.thumbnailFailures).toHaveLength(1);
});

test('schema change flagged', () => {
  const prev = snap([]);
  const curr = { ...snap([]), schemaVersion: 'v2' };
  const r = buildHealthReport(curr, { available: true, httpStatus: 200 }, [], prev, undefined);
  expect(r.schemaChanged).toBe(true);
});