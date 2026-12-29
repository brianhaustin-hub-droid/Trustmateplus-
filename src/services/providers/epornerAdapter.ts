import {
  CatalogueRecord,
  CatalogueSnapshot,
  ProviderKey,
} from '../catalogueTypes';
import { ProviderAdapter, Fetcher } from '../providerAdapter';
import { computeContentHash } from '../changeDetector';
import { assertEnabled } from '../providerRegistry';

const BASE = 'https://www.eporner.com/api/v2';

interface EpornerThumb {
  src?: string;
  size?: string;
  width?: number;
  height?: number;
}

interface EpornerVideo {
  id?: string;
  title?: string;
  keywords?: string;
  views?: number | string;
  rate?: number | string;
  added?: string;
  url?: string;
  embed?: string;
  default_thumb?: EpornerThumb;
  thumbs?: EpornerThumb[];
  length_sec?: number;
  length_min?: string;
}

interface EpornerSearchResponse {
  count?: number;
  total_count?: number;
  per_page?: number;
  current_page?: number;
  pages?: number;
  videos?: EpornerVideo[];
}

function toRecord(v: EpornerVideo, now: string): CatalogueRecord | null {
  const id = v.id ? String(v.id) : '';
  if (!id) return null;
  const title = v.title ? String(v.title) : '';
  const originalPageUrl = v.url ? String(v.url) : `${BASE.replace('/api/v2', '')}/video/${id}/`;
  const thumbnailUrl = v.default_thumb?.src ? String(v.default_thumb.src) : (v.thumbs?.[0]?.src ? String(v.thumbs[0].src) : '');
  const tags = v.keywords ? String(v.keywords).split(',').map((t) => t.trim()).filter(Boolean) : [];
  const base: Omit<CatalogueRecord, 'contentHash' | 'lastSeenAt'> = {
    id: `eporner:${id}`,
    providerKey: 'eporner',
    providerRecordId: id,
    title,
    description: undefined,
    thumbnailUrl,
    originalPageUrl,
    embedUrl: v.embed ? String(v.embed) : undefined,
    durationSeconds: typeof v.length_sec === 'number' ? v.length_sec : undefined,
    tags,
    categories: [],
    publishedAt: v.added ? String(v.added) : undefined,
    removed: false,
  };
  return {
    ...base,
    contentHash: computeContentHash(base),
    lastSeenAt: now,
  };
}

export class EpornerAdapter implements ProviderAdapter {
  readonly key: ProviderKey = 'eporner';

  async fetchCatalogue(
    fetcher: Fetcher,
    options?: { page?: number; query?: string; thumbsize?: string }
  ): Promise<CatalogueSnapshot> {
    assertEnabled('eporner');
    const now = new Date().toISOString();
    const page = options?.page ?? 1;
    const query = options?.query ?? '';
    const thumbsize = options?.thumbsize ?? 'medium';
    const url = `${BASE}/video/search/?query=${encodeURIComponent(query)}&page=${page}&thumbsize=${thumbsize}&order=latest&format=json`;

    let response: Response;
    try {
      response = await fetcher(url);
    } catch (err) {
      return {
        providerKey: 'eporner',
        fetchedAt: now,
        schemaVersion: 'unknown',
        records: [],
        apiAvailable: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }

    if (!response.ok) {
      return {
        providerKey: 'eporner',
        fetchedAt: now,
        schemaVersion: 'unknown',
        records: [],
        apiAvailable: false,
        httpStatus: response.status,
        errorMessage: `HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as EpornerSearchResponse;
    const videos = Array.isArray(data.videos) ? data.videos : [];
    const records = videos
      .map((v) => toRecord(v, now))
      .filter((r): r is CatalogueRecord => r !== null);

    // Schema version derived from top-level keys + per-record keys.
    const topKeys = Object.keys(data).sort().join(',');
    const recKeys = videos.length > 0 ? Object.keys(videos[0]).sort().join(',') : '';
    const schemaVersion = `top:${topKeys}|rec:${recKeys}`;

    return {
      providerKey: 'eporner',
      fetchedAt: now,
      schemaVersion,
      records,
      apiAvailable: true,
      httpStatus: response.status,
    };
  }

  async fetchRemovals(fetcher: Fetcher): Promise<string[]> {
    assertEnabled('eporner');
    const url = `${BASE}/video/removed/?format=json`;
    let response: Response;
    try {
      response = await fetcher(url);
    } catch {
      return [];
    }
    if (!response.ok) return [];
    const data = (await response.json()) as { videos?: EpornerVideo[]; ids?: string[] };
    if (Array.isArray(data.ids)) return data.ids.map(String);
    // Avoid misclassifying a search/catalogue response as a removal feed.
    const looksLikeSearch =
      typeof (data as { count?: unknown }).count !== 'undefined' ||
      typeof (data as { total_count?: unknown }).total_count !== 'undefined';
    if (!looksLikeSearch && Array.isArray(data.videos)) {
      return data.videos.map((v) => String(v.id ?? '')).filter(Boolean);
    }
    return [];
  }

  async checkThumbnail(fetcher: Fetcher, url: string): Promise<boolean> {
    if (!url) return false;
    try {
      const response = await fetcher(url, { method: 'HEAD' });
      return response.ok;
    } catch {
      // Fall back to GET if HEAD not supported.
      try {
        const response = await fetcher(url);
        return response.ok;
      } catch {
        return false;
      }
    }
  }
}