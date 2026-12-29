import { test, expect } from 'bun:test';
import { EpornerAdapter } from '../src/services/providers/epornerAdapter';
import { assertEnabled } from '../src/services/providerRegistry';

test('adapter parses neutral fixture', async () => {
  const adapter = new EpornerAdapter();
  const body = {
    count: 1,
    videos: [
      {
        id: 'abc',
        title: 'Neutral',
        keywords: 'x,y',
        url: 'https://example.com/v/abc',
        embed: 'https://example.com/e/abc',
        default_thumb: { src: 'https://example.com/t/abc.jpg' },
        length_sec: 42,
        added: '2026-01-01',
      },
    ],
  };
  const fetcher = async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  const snap = await adapter.fetchCatalogue(fetcher);
  expect(snap.apiAvailable).toBe(true);
  expect(snap.records).toHaveLength(1);
  expect(snap.records[0].originalPageUrl).toBe('https://example.com/v/abc');
  expect(snap.records[0].embedUrl).toBe('https://example.com/e/abc');
  expect(snap.records[0].durationSeconds).toBe(42);
});

test('adapter reports unavailable on http error', async () => {
  const adapter = new EpornerAdapter();
  const fetcher = async () => new Response('nope', { status: 500 });
  const snap = await adapter.fetchCatalogue(fetcher);
  expect(snap.apiAvailable).toBe(false);
  expect(snap.httpStatus).toBe(500);
});

test('adapter handles network failure', async () => {
  const adapter = new EpornerAdapter();
  const fetcher = async () => { throw new Error('network down'); };
  const snap = await adapter.fetchCatalogue(fetcher);
  expect(snap.apiAvailable).toBe(false);
  expect(snap.errorMessage).toContain('network down');
});

test('disabled provider assertion throws', () => {
  expect(() => assertEnabled('xxxtv')).toThrow();
});