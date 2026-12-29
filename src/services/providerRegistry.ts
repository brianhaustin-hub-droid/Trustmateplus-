import { ProviderDescriptor, ProviderKey, ProviderStatus } from './catalogueTypes';

/**
 * Provider registry. This is the single source of truth for which third-party
 * catalogue providers are permitted to run in this prototype.
 *
 * Rules (controlled prototype):
 *  - Eporner: documented public API v2, no API key. Enabled. Terms obligations
 *    must be honoured by the adapter (link back, unchanged player, preserve ads,
 *    daily removal feed, remove reported videos).
 *  - xxxtv-api: disabled until content and embedding permissions verified.
 *  - Perverzija DB, Avgle, apiJAV, Lustpress: disabled while official access,
 *    availability or permissions remain unresolved. Do not scrape or bypass.
 *
 * Disabled providers are never called. Any attempt to run them is recorded as an
 * audit entry and rejected.
 */
export const PROVIDER_REGISTRY: Record<ProviderKey, ProviderDescriptor> = {
  eporner: {
    key: 'eporner',
    displayName: 'Eporner',
    status: 'enabled',
    reason: 'Documented public API v2 available without an API key for standard requests.',
    apiBaseUrl: 'https://www.eporner.com/api/v2',
    liveFetchEnabled: true,
    termsObligations: [
      'Link back to the original video page.',
      'Use the provider player unchanged.',
      'Preserve provider advertising.',
      'Check the removal feed daily and remove videos reported as removed.',
    ],
  },
  xxxtv: {
    key: 'xxxtv',
    displayName: 'xxxtv-api',
    status: 'disabled',
    reason: 'Content and embedding permissions not yet verified.',
    liveFetchEnabled: false,
    termsObligations: [],
  },
  perverzija: {
    key: 'perverzija',
    displayName: 'Perverzija DB',
    status: 'disabled',
    reason: 'Official access, availability and permissions unresolved.',
    liveFetchEnabled: false,
    termsObligations: [],
  },
  avgle: {
    key: 'avgle',
    displayName: 'Avgle',
    status: 'disabled',
    reason: 'Official access, availability and permissions unresolved.',
    liveFetchEnabled: false,
    termsObligations: [],
  },
  apiajav: {
    key: 'apiajav',
    displayName: 'apiJAV',
    status: 'disabled',
    reason: 'Official access, availability and permissions unresolved.',
    liveFetchEnabled: false,
    termsObligations: [],
  },
  lustpress: {
    key: 'lustpress',
    displayName: 'Lustpress',
    status: 'disabled',
    reason: 'Official access, availability and permissions unresolved.',
    liveFetchEnabled: false,
    termsObligations: [],
  },
};

export function getProvider(key: ProviderKey): ProviderDescriptor {
  return PROVIDER_REGISTRY[key];
}

export function isEnabled(key: ProviderKey): boolean {
  return PROVIDER_REGISTRY[key]?.status === 'enabled';
}

export function listEnabledProviders(): ProviderDescriptor[] {
  return Object.values(PROVIDER_REGISTRY).filter((p) => p.status === 'enabled');
}

export function listDisabledProviders(): ProviderDescriptor[] {
  return Object.values(PROVIDER_REGISTRY).filter((p) => p.status === 'disabled');
}

/**
 * Guard used by adapters and the scheduler. Throws for disabled providers so
 * they can never be invoked accidentally.
 */
export function assertEnabled(key: ProviderKey): void {
  if (!isEnabled(key)) {
    throw new Error(`Provider "${key}" is disabled: ${getProvider(key).reason}`);
  }
}