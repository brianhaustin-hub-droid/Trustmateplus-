import { CatalogueSnapshot, ProviderKey } from './catalogueTypes';

export interface Fetcher {
  (input: string, init?: RequestInit): Promise<Response>;
}

export interface ProviderAdapter {
  readonly key: ProviderKey;
  /** Fetch a catalogue snapshot using the documented API. Must honour terms. */
  fetchCatalogue(
    fetcher: Fetcher,
    options?: { page?: number; query?: string; thumbsize?: string }
  ): Promise<CatalogueSnapshot>;
  /** Check the documented removal feed; return provider record ids reported removed. */
  fetchRemovals(fetcher: Fetcher): Promise<string[]>;
  /** Check whether a thumbnail URL is reachable. */
  checkThumbnail(fetcher: Fetcher, url: string): Promise<boolean>;
}

export interface AdapterRegistry {
  get(key: ProviderKey): ProviderAdapter | undefined;
}