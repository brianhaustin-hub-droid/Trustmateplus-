import { test, expect } from 'bun:test';
import { isEnabled, listEnabledProviders, listDisabledProviders, assertEnabled, PROVIDER_REGISTRY } from '../src/services/providerRegistry';

test('eporner is enabled', () => {
  expect(isEnabled('eporner')).toBe(true);
});

test('disabled providers remain disabled', () => {
  for (const key of ['xxxtv', 'perverzija', 'avgle', 'apiajav', 'lustpress'] as const) {
    expect(isEnabled(key)).toBe(false);
  }
});

test('disabled list contains the five unresolved providers', () => {
  const disabled = listDisabledProviders().map((p) => p.key);
  expect(disabled).toContain('xxxtv');
  expect(disabled).toContain('perverzija');
  expect(disabled).toContain('avgle');
  expect(disabled).toContain('apiajav');
  expect(disabled).toContain('lustpress');
  expect(listEnabledProviders().map((p) => p.key)).toEqual(['eporner']);
});

test('assertEnabled throws for disabled provider', () => {
  expect(() => assertEnabled('avgle')).toThrow();
});

test('registry has liveFetchEnabled false for disabled', () => {
  expect(PROVIDER_REGISTRY.avgle.liveFetchEnabled).toBe(false);
  expect(PROVIDER_REGISTRY.eporner.liveFetchEnabled).toBe(true);
});