import { LocationNode, ProviderProfile } from '../types';
import {
  isPriorityCounty,
  LEGACY_LOCATION_ID_ALIASES,
  slugifyLoc,
} from '../data/kenyaLocations';

/**
 * Location Directory Service Layer
 * Structured for seamless future migration from localStorage to Supabase / PostGIS
 * without changing UI components.
 */

export function hasValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined
): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function isWithinKenyaBounds(lat: number, lng: number): boolean {
  return lat >= -5.2 && lat <= 5.6 && lng >= 33.4 && lng <= 42.3;
}

/**
 * Case-, spacing-, apostrophe-, and punctuation-tolerant text normalization.
 * e.g. "Lang'ata" -> "langata", "Trans-Nzoia" -> "trans nzoia"
 */
export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[-_/.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function nodeMatchesQuery(node: LocationNode, rawQuery: string): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;
  const haystacks = [
    node.name,
    node.county,
    node.town,
    node.neighbourhood,
    node.description || '',
    ...(node.alternateNames || []),
  ];
  return haystacks.some((h) => normalizeSearchText(h).includes(q));
}

export function normalizeLocationNode(raw: Partial<LocationNode> & { county: string; level: LocationNode['level'] }): LocationNode {
  const county = (raw.county || '').trim();
  const town = raw.level === 'county' ? '' : (raw.town || '').trim();
  const neighbourhood = raw.level === 'neighbourhood' ? (raw.neighbourhood || '').trim() : '';
  const countyId =
    raw.level === 'county'
      ? raw.id || `loc-county-${slugifyLoc(county)}`
      : raw.countyId || `loc-county-${slugifyLoc(county)}`;
  const parentId =
    raw.level === 'county'
      ? null
      : raw.level === 'town'
      ? raw.parentId || countyId
      : raw.parentId || `loc-town-${slugifyLoc(county)}-${slugifyLoc(town || county)}`;
  const name =
    (raw.name || '').trim() ||
    (raw.level === 'neighbourhood' ? neighbourhood : raw.level === 'town' ? town : county);
  const id =
    raw.id ||
    (raw.level === 'county'
      ? `loc-county-${slugifyLoc(county)}`
      : raw.level === 'town'
      ? `loc-town-${slugifyLoc(county)}-${slugifyLoc(town || name)}`
      : `loc-nbh-${slugifyLoc(county)}-${slugifyLoc(town || county)}-${slugifyLoc(neighbourhood || name)}`);

  const validCoords = hasValidCoordinates(raw.latitude, raw.longitude);
  const now = new Date().toISOString();

  return {
    id,
    parentId,
    countyId,
    name,
    country: raw.country || 'Kenya',
    county,
    town,
    neighbourhood,
    level: raw.level,
    locationType:
      raw.locationType ||
      (raw.level === 'county'
        ? 'county'
        : raw.level === 'town'
        ? 'town'
        : 'neighbourhood'),
    alternateNames: Array.isArray(raw.alternateNames)
      ? Array.from(new Set(raw.alternateNames.map((a) => a.trim()).filter(Boolean)))
      : [],
    latitude: validCoords ? (raw.latitude as number) : null,
    longitude: validCoords ? (raw.longitude as number) : null,
    coordinateSource: validCoords ? raw.coordinateSource || 'verified_public' : 'unset',
    sourceClassification:
      raw.sourceClassification ||
      (raw.reviewStatus === 'boundary_review'
        ? 'ADMIN_REVIEW_REQUIRED'
        : 'CURATED_SUPPLEMENTAL'),
    reviewStatus: raw.reviewStatus || 'approved',
    ...(raw.boundaryReview ? { boundaryReview: raw.boundaryReview } : {}),
    approximateLocation: raw.approximateLocation !== false,
    description: raw.description,
    mapVisible: validCoords ? raw.mapVisible !== false : false,
    publicDisplay: raw.reviewStatus === 'boundary_review' ? false : raw.publicDisplay !== false,
    isActive: raw.isActive !== false,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  };
}

export function buildDedupKey(node: LocationNode): string {
  const nameKey = normalizeSearchText(
    node.level === 'county'
      ? node.county
      : node.level === 'town'
      ? node.town || node.name
      : node.neighbourhood || node.name
  );
  const parentKey =
    node.level === 'county'
      ? 'ke'
      : node.level === 'town'
      ? normalizeSearchText(node.county)
      : `${normalizeSearchText(node.county)}::${normalizeSearchText(node.town)}`;
  return `${node.level}::${parentKey}::${nameKey}`;
}

export interface MergeLocationsResult {
  locations: LocationNode[];
  addedCount: number;
  removedDuplicates: number;
  remappedIds: Record<string, string>;
}

/**
 * Idempotent startup merge & deduplication.
 * - Preserves admin-created and admin-edited records (existing values win over seed defaults).
 * - Resolves legacy alias IDs & exact duplicate nodes.
 * - Backfills parentId / countyId / name / alternateNames / publicDisplay.
 * - Returns remappedIds so provider location links are preserved without loss.
 */
export function mergeAndNormalizeLocations(
  existingRaw: LocationNode[] | undefined | null,
  seedLocations: LocationNode[]
): MergeLocationsResult {
  const normalizedSeed = seedLocations.map((s) => normalizeLocationNode(s));
  const seedById = new Map(normalizedSeed.map((s) => [s.id, s]));
  const seedByKey = new Map(normalizedSeed.map((s) => [buildDedupKey(s), s]));

  const remappedIds: Record<string, string> = {};
  const byId = new Map<string, LocationNode>();
  const byKey = new Map<string, string>(); // dedupKey -> surviving id
  let removedDuplicates = 0;

  // Step 1: Process existing records first so admin edits & custom records are preserved
  const existing = Array.isArray(existingRaw) ? existingRaw : [];
  for (const raw of existing) {
    if (!raw || !raw.county || !raw.level) continue;
    const aliasTargetId = LEGACY_LOCATION_ID_ALIASES[raw.id];
    if (aliasTargetId && seedById.has(aliasTargetId)) {
      const targetSeed = seedById.get(aliasTargetId)!;
      if (!byId.has(targetSeed.id)) {
        // Carry over custom alternate names or verified coords if seed had none
        const mergedAlt = Array.from(
          new Set([
            ...targetSeed.alternateNames,
            ...(Array.isArray(raw.alternateNames) ? raw.alternateNames : []),
            raw.name || raw.neighbourhood || raw.town || '',
          ].filter(Boolean))
        ).filter((a) => normalizeSearchText(a) !== normalizeSearchText(targetSeed.name));
        byId.set(targetSeed.id, {
          ...targetSeed,
          alternateNames: mergedAlt,
          ...(targetSeed.latitude === null && hasValidCoordinates(raw.latitude, raw.longitude)
            ? {
                latitude: raw.latitude,
                longitude: raw.longitude,
                coordinateSource: raw.coordinateSource || 'admin_map_picker',
                mapVisible: raw.mapVisible !== false,
              }
            : {}),
        });
        byKey.set(buildDedupKey(targetSeed), targetSeed.id);
      }
      if (raw.id !== targetSeed.id) {
        remappedIds[raw.id] = targetSeed.id;
        removedDuplicates++;
      }
      continue;
    }

    const norm = normalizeLocationNode(raw);
    const matchingSeedById = seedById.get(norm.id);
    const dedupKey = buildDedupKey(norm);

    // Check if this exact ID already processed
    if (byId.has(norm.id)) {
      removedDuplicates++;
      continue;
    }

    // Check if another node with identical (level, parent, name) already exists
    const existingSameKeyId = byKey.get(dedupKey);
    if (existingSameKeyId && existingSameKeyId !== norm.id) {
      remappedIds[norm.id] = existingSameKeyId;
      removedDuplicates++;
      continue;
    }

    // If this matches a canonical seed record by id, preserve admin edits while filling new metadata
    if (matchingSeedById) {
      const mergedAlt = Array.from(
        new Set([...matchingSeedById.alternateNames, ...norm.alternateNames])
      );
      const mergedNode: LocationNode = {
        ...matchingSeedById,
        ...norm,
        parentId: raw.parentId ?? matchingSeedById.parentId,
        countyId: raw.countyId ?? matchingSeedById.countyId,
        town: norm.town || matchingSeedById.town,
        name:
          norm.id === 'loc-town-nairobi-nairobi' && norm.name === 'Nairobi'
            ? matchingSeedById.name
            : norm.name || matchingSeedById.name,
        locationType: raw.locationType ?? matchingSeedById.locationType,
        sourceClassification: raw.sourceClassification ?? matchingSeedById.sourceClassification,
        reviewStatus: raw.reviewStatus ?? matchingSeedById.reviewStatus,
        ...(raw.boundaryReview || matchingSeedById.boundaryReview
          ? { boundaryReview: raw.boundaryReview || matchingSeedById.boundaryReview }
          : {}),
        alternateNames: mergedAlt,
        publicDisplay:
          (raw.reviewStatus ?? matchingSeedById.reviewStatus) === 'boundary_review'
            ? false
            : raw.publicDisplay !== undefined
            ? raw.publicDisplay
            : matchingSeedById.publicDisplay,
      };
      byId.set(mergedNode.id, mergedNode);
      byKey.set(buildDedupKey(mergedNode), mergedNode.id);
      continue;
    }

    // Check if legacy node matches a seed record by normalized key (e.g. different auto-id)
    const matchingSeedByKey = seedByKey.get(dedupKey);
    if (matchingSeedByKey && !byId.has(matchingSeedByKey.id)) {
      const mergedAlt = Array.from(
        new Set([...matchingSeedByKey.alternateNames, ...norm.alternateNames])
      );
      byId.set(matchingSeedByKey.id, {
        ...matchingSeedByKey,
        ...norm,
        id: matchingSeedByKey.id,
        parentId: matchingSeedByKey.parentId,
        countyId: matchingSeedByKey.countyId,
        alternateNames: mergedAlt,
      });
      byKey.set(dedupKey, matchingSeedByKey.id);
      remappedIds[norm.id] = matchingSeedByKey.id;
      continue;
    }

    // Otherwise this is an administrator-created custom location — keep untouched!
    byId.set(norm.id, norm);
    byKey.set(dedupKey, norm.id);
  }

  // Step 2: Insert any missing seed records (idempotent)
  let addedCount = 0;
  for (const s of normalizedSeed) {
    if (byId.has(s.id)) continue;
    const key = buildDedupKey(s);
    if (byKey.has(key)) continue;
    byId.set(s.id, s);
    byKey.set(key, s.id);
    addedCount++;
  }

  return {
    locations: Array.from(byId.values()),
    addedCount,
    removedDuplicates,
    remappedIds,
  };
}

export function getActiveCounties(locations: LocationNode[], publicOnly = false): LocationNode[] {
  return locations
    .filter(
      (l) =>
        l.level === 'county' &&
        l.isActive &&
        l.id !== 'loc-boundary-review' &&
        (!publicOnly || (l.publicDisplay && l.reviewStatus !== 'boundary_review'))
    )
    .sort((a, b) => a.county.localeCompare(b.county));
}

export function getAllCounties(locations: LocationNode[]): LocationNode[] {
  return locations
    .filter((l) => l.level === 'county' && l.id !== 'loc-boundary-review')
    .sort((a, b) => a.county.localeCompare(b.county));
}

export function getBoundaryReviewLocations(locations: LocationNode[]): LocationNode[] {
  return locations
    .filter((l) => l.reviewStatus === 'boundary_review' || Boolean(l.boundaryReview))
    .sort((a, b) => {
      const aUnresolved = a.reviewStatus === 'boundary_review' ? 0 : 1;
      const bUnresolved = b.reviewStatus === 'boundary_review' ? 0 : 1;
      if (aUnresolved !== bUnresolved) return aUnresolved - bUnresolved;
      return a.name.localeCompare(b.name);
    });
}

export function getTownsByCountyId(
  locations: LocationNode[],
  countyId: string,
  options?: { activeOnly?: boolean; publicOnly?: boolean }
): LocationNode[] {
  if (!countyId) return [];
  const activeOnly = options?.activeOnly ?? true;
  const publicOnly = options?.publicOnly ?? false;
  return locations
    .filter((l) => {
      if (l.level !== 'town') return false;
      if (activeOnly && !l.isActive) return false;
      if (publicOnly && (!l.publicDisplay || l.reviewStatus === 'boundary_review')) return false;
      return l.countyId === countyId || l.parentId === countyId;
    })
    .sort((a, b) => (a.name || a.town).localeCompare(b.name || b.town));
}

export function getTownsByCounty(locations: LocationNode[], countyName: string): LocationNode[] {
  if (!countyName) return [];
  const norm = normalizeSearchText(countyName);
  return locations
    .filter(
      (l) =>
        l.level === 'town' &&
        l.isActive &&
        normalizeSearchText(l.county) === norm
    )
    .sort((a, b) => (a.name || a.town).localeCompare(b.name || b.town));
}

export function getNeighbourhoodsByTownId(
  locations: LocationNode[],
  townId: string,
  options?: { activeOnly?: boolean; publicOnly?: boolean }
): LocationNode[] {
  if (!townId) return [];
  const activeOnly = options?.activeOnly ?? true;
  const publicOnly = options?.publicOnly ?? false;
  return locations
    .filter((l) => {
      if (l.level !== 'neighbourhood') return false;
      if (activeOnly && !l.isActive) return false;
      if (publicOnly && (!l.publicDisplay || l.reviewStatus === 'boundary_review')) return false;
      return l.parentId === townId;
    })
    .sort((a, b) => (a.name || a.neighbourhood).localeCompare(b.name || b.neighbourhood));
}

export function getNeighbourhoodsByCounty(
  locations: LocationNode[],
  countyName: string,
  townName?: string
): LocationNode[] {
  if (!countyName) return [];
  const cNorm = normalizeSearchText(countyName);
  const tNorm = townName ? normalizeSearchText(townName) : '';
  return locations
    .filter((l) => {
      if (l.level !== 'neighbourhood' || !l.isActive) return false;
      if (normalizeSearchText(l.county) !== cNorm) return false;
      if (tNorm && normalizeSearchText(l.town) !== tNorm) return false;
      return true;
    })
    .sort((a, b) => (a.name || a.neighbourhood).localeCompare(b.name || b.neighbourhood));
}

export function searchLocations(
  locations: LocationNode[],
  query: string,
  options?: {
    level?: LocationNode['level'] | '';
    county?: string;
    countyId?: string;
    townId?: string;
    activeOnly?: boolean;
    publicOnly?: boolean;
  }
): LocationNode[] {
  return locations.filter((l) => {
    if (options?.activeOnly && !l.isActive) return false;
    if (options?.publicOnly && (!l.publicDisplay || l.reviewStatus === 'boundary_review')) return false;
    if (options?.level && l.level !== options.level) return false;
    if (options?.countyId && l.countyId !== options.countyId) return false;
    if (options?.townId && l.id !== options.townId && l.parentId !== options.townId) return false;
    if (
      options?.county &&
      normalizeSearchText(l.county) !== normalizeSearchText(options.county)
    ) {
      return false;
    }
    return nodeMatchesQuery(l, query);
  });
}

/**
 * Checks whether a provider matches hierarchical marketplace/map location filters.
 * - County filter includes all child towns and neighbourhoods in that county.
 * - Town filter includes all child neighbourhoods under that town.
 * - Neighbourhood filter matches listings assigned to that specific area.
 */
export function providerMatchesLocationFilter(
  provider: ProviderProfile,
  locations: LocationNode[],
  filter: {
    countyId?: string;
    townId?: string;
    neighbourhoodId?: string;
    countyName?: string;
    townName?: string;
    neighbourhoodName?: string;
  }
): boolean {
  const { countyId, townId, neighbourhoodId, countyName, townName, neighbourhoodName } = filter;

  if (countyId) {
    if (provider.countyId) {
      if (provider.countyId !== countyId) return false;
    } else if (countyName) {
      const cNorm = normalizeSearchText(countyName);
      const cityNorm = normalizeSearchText(provider.city);
      if (!cityNorm.includes(cNorm) && !cNorm.includes(cityNorm)) return false;
    }
  } else if (countyName) {
    const cNorm = normalizeSearchText(countyName);
    const matchingCounty = locations.find(
      (l) => l.level === 'county' && normalizeSearchText(l.county) === cNorm
    );
    if (matchingCounty && provider.countyId) {
      if (provider.countyId !== matchingCounty.id) return false;
    } else {
      const cityNorm = normalizeSearchText(provider.city);
      if (!cityNorm.includes(cNorm) && !cNorm.includes(cityNorm)) return false;
    }
  }

  if (townId) {
    const childIds = new Set(
      locations.filter((l) => l.parentId === townId).map((l) => l.id)
    );
    const matchesDirectTown = provider.townId === townId;
    const matchesChildArea = Boolean(provider.neighbourhoodId && childIds.has(provider.neighbourhoodId));
    if (provider.townId || provider.neighbourhoodId) {
      if (!matchesDirectTown && !matchesChildArea) return false;
    } else if (townName) {
      const tNorm = normalizeSearchText(townName);
      const cityNorm = normalizeSearchText(provider.city);
      if (!cityNorm.includes(tNorm) && !tNorm.includes(cityNorm)) return false;
    }
  }

  if (neighbourhoodId) {
    if (provider.neighbourhoodId === neighbourhoodId) return true;
    const nNode = locations.find((l) => l.id === neighbourhoodId);
    if (nNode && provider.neighborhood) {
      const pNorm = normalizeSearchText(provider.neighborhood);
      const candidates = [nNode.name, nNode.neighbourhood, ...(nNode.alternateNames || [])].map(
        normalizeSearchText
      );
      if (candidates.includes(pNorm) && (!provider.countyId || provider.countyId === nNode.countyId)) {
        return true;
      }
    } else if (neighbourhoodName && provider.neighborhood) {
      if (normalizeSearchText(provider.neighborhood) === normalizeSearchText(neighbourhoodName)) {
        return true;
      }
    }
    return false;
  }

  return true;
}

/**
 * Checks whether a provider matches a tolerant free-text search query
 * across display name, location hierarchy (including alternate names/spellings),
 * categories, tagline, and description.
 */
export function providerMatchesSearchQuery(
  provider: ProviderProfile,
  rawQuery: string,
  locations: LocationNode[],
  categoryNameLookup: (catId: string) => string
): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;

  const directFields = [
    provider.displayName,
    provider.city,
    provider.neighborhood || '',
    provider.tagline,
    provider.description,
    ...provider.interests,
  ];
  if (directFields.some((f) => normalizeSearchText(f).includes(q))) return true;

  // Match service categories
  if (provider.categoryIds.some((cid) => normalizeSearchText(categoryNameLookup(cid)).includes(q))) {
    return true;
  }

  // Match linked county, town, or neighbourhood names + alternate spellings
  const linkedIds = [provider.countyId, provider.townId, provider.neighbourhoodId].filter(
    (id): id is string => Boolean(id)
  );
  for (const id of linkedIds) {
    const node = locations.find((l) => l.id === id);
    if (node && nodeMatchesQuery(node, q)) return true;
  }

  return false;
}

/**
 * Resolves the approximate public map coordinates for a provider.
 * Uses only explicitly approved approximate area-level coordinates.
 * Never fabricates GPS coordinates and never returns private home addresses.
 */
export function resolveProviderPublicCoordinates(
  provider: ProviderProfile,
  locations: LocationNode[]
): { lat: number; lng: number; precision: 'neighbourhood' | 'town' | 'county' } | null {
  if (provider.publicMapEnabled === false) return null;

  // Prefer explicit approved approximate coordinates stored on provider record
  if (
    hasValidCoordinates(provider.publicMapLatitude, provider.publicMapLongitude) &&
    typeof provider.publicMapLatitude === 'number' &&
    typeof provider.publicMapLongitude === 'number'
  ) {
    return {
      lat: provider.publicMapLatitude,
      lng: provider.publicMapLongitude,
      precision: provider.locationPrecision || 'neighbourhood',
    };
  }

  // Fallback to linked LocationNode hierarchy if active & mapVisible
  const lookupIds: Array<{ id?: string; precision: 'neighbourhood' | 'town' | 'county' }> = [
    { id: provider.neighbourhoodId, precision: 'neighbourhood' },
    { id: provider.townId, precision: 'town' },
    { id: provider.countyId, precision: 'county' },
  ];

  for (const item of lookupIds) {
    if (!item.id) continue;
    const node = locations.find((l) => l.id === item.id && l.isActive && l.mapVisible);
    if (
      node &&
      hasValidCoordinates(node.latitude, node.longitude) &&
      typeof node.latitude === 'number' &&
      typeof node.longitude === 'number'
    ) {
      return { lat: node.latitude, lng: node.longitude, precision: item.precision };
    }
  }

  // Fallback match by city/alternate name only if an active node has verified coords
  const cityNorm = normalizeSearchText(provider.city);
  const cityNode = locations.find(
    (l) =>
      l.isActive &&
      l.mapVisible &&
      hasValidCoordinates(l.latitude, l.longitude) &&
      (normalizeSearchText(l.town) === cityNorm ||
        normalizeSearchText(l.county) === cityNorm ||
        (l.alternateNames || []).some((a) => normalizeSearchText(a) === cityNorm))
  );
  if (
    cityNode &&
    typeof cityNode.latitude === 'number' &&
    typeof cityNode.longitude === 'number'
  ) {
    return {
      lat: cityNode.latitude,
      lng: cityNode.longitude,
      precision: cityNode.level === 'county' ? 'county' : 'town',
    };
  }

  return null;
}

export interface CountyCoverageRow {
  countyId: string;
  county: string;
  isPriority: boolean;
  phaseLabel: 'Phase 1' | 'Phase 2';
  townCount: number;
  neighbourhoodCount: number;
  activeListings: number;
  totalListings: number;
  verifiedPins: number;
  awaitingCoords: number;
  boundaryReviewCount: number;
  coverageStatus: 'Deeply populated' | 'Populated' | 'Initial coverage' | 'County record only';
}

export function getCountyCoverageSummary(
  locations: LocationNode[],
  providers: ProviderProfile[]
): CountyCoverageRow[] {
  const counties = getAllCounties(locations);
  return counties
    .map((county) => {
      const children = locations.filter(
        (l) => l.countyId === county.id && l.reviewStatus !== 'boundary_review'
      );
      const towns = children.filter((l) => l.level === 'town');
      const nbhs = children.filter((l) => l.level === 'neighbourhood');
      const verifiedPins = children.filter((l) =>
        hasValidCoordinates(l.latitude, l.longitude)
      ).length;
      const awaitingCoords = children.length - verifiedPins;
      const boundaryReviewCount = locations.filter(
        (l) =>
          (l.reviewStatus === 'boundary_review' || l.boundaryReview?.isReferenceNoteOnly) &&
          (l.countyId === county.id ||
            (l.boundaryReview?.candidateCounties || []).some(
              (c) => normalizeSearchText(c) === normalizeSearchText(county.county)
            ))
      ).length;
      const countyProviders = providers.filter(
        (p) =>
          p.countyId === county.id ||
          (!p.countyId &&
            normalizeSearchText(p.city).includes(normalizeSearchText(county.county)))
      );
      const activeListings = countyProviders.filter(
        (p) => p.listingStatus === 'published'
      ).length;

      const isP1 = isPriorityCounty(county.county);
      const coverageStatus: CountyCoverageRow['coverageStatus'] =
        nbhs.length >= 2 || towns.length >= 10
          ? 'Deeply populated'
          : towns.length >= 4
          ? 'Populated'
          : towns.length > 0 || nbhs.length > 0
          ? 'Initial coverage'
          : 'County record only';

      return {
        countyId: county.id,
        county: county.county,
        isPriority: isP1,
        phaseLabel: (isP1 ? 'Phase 1' : 'Phase 2') as CountyCoverageRow['phaseLabel'],
        townCount: towns.length,
        neighbourhoodCount: nbhs.length,
        activeListings,
        totalListings: countyProviders.length,
        verifiedPins,
        awaitingCoords,
        boundaryReviewCount,
        coverageStatus,
      };
    })
    .sort((a, b) => {
      if (a.isPriority !== b.isPriority) return a.isPriority ? -1 : 1;
      if (b.townCount + b.neighbourhoodCount !== a.townCount + a.neighbourhoodCount) {
        return b.townCount + b.neighbourhoodCount - (a.townCount + a.neighbourhoodCount);
      }
      return a.county.localeCompare(b.county);
    });
}

export function getProviderCountsByLocationId(
  locations: LocationNode[],
  providers: ProviderProfile[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const l of locations) counts[l.id] = 0;

  for (const p of providers) {
    if (p.countyId && p.countyId in counts) counts[p.countyId]++;
    if (p.townId && p.townId in counts) counts[p.townId]++;
    if (p.neighbourhoodId && p.neighbourhoodId in counts) counts[p.neighbourhoodId]++;
  }
  return counts;
}

/**
 * Haversine approximate distance in kilometres between two coordinates.
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatDistanceApprox(km: number): string {
  if (km < 1) return '< 1 km away (approx.)';
  if (km < 10) return `${km.toFixed(1)} km away (approx.)`;
  return `${Math.round(km)} km away (approx.)`;
}

/**
 * Builds a clean, de-duplicated approximate public area query (never home addresses or GPS).
 * Examples: "Karen, Nairobi, Kenya", "Westlands, Nairobi, Kenya", "Nyali, Mombasa, Kenya".
 */
export function buildPublicAreaQuery(areaLabel?: string, city?: string): string {
  const parts: string[] = [];
  const pushUnique = (val?: string) => {
    const clean = (val || '').trim();
    if (!clean) return;
    if (!parts.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      parts.push(clean);
    }
  };
  pushUnique(areaLabel);
  pushUnique(city);
  pushUnique('Kenya');
  return parts.join(', ');
}

export function getGoogleMapsExternalUrl(areaLabel?: string, city?: string): string {
  const query = encodeURIComponent(buildPublicAreaQuery(areaLabel, city));
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function getGoogleMapsDirectionsUrl(areaLabel?: string, city?: string): string {
  const destination = encodeURIComponent(buildPublicAreaQuery(areaLabel, city));
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}

export function formatLocationLabel(node: LocationNode): string {
  if (node.level === 'neighbourhood') {
    return `${node.neighbourhood}, ${node.town || node.county}`;
  }
  if (node.level === 'town') {
    return `${node.town}, ${node.county} County`;
  }
  return `${node.county} County`;
}

/**
 * Export locations directory as CSV (Supabase / PostGIS ready columns).
 */
export function exportLocationsToCsv(locations: LocationNode[]): string {
  const headers = [
    'id',
    'parentId',
    'countyId',
    'name',
    'country',
    'county',
    'town',
    'neighbourhood',
    'level',
    'locationType',
    'alternateNames',
    'latitude',
    'longitude',
    'coordinateSource',
    'sourceClassification',
    'reviewStatus',
    'approximateLocation',
    'description',
    'mapVisible',
    'publicDisplay',
    'isActive',
    'createdAt',
    'updatedAt',
  ];
  const escape = (v: unknown) => {
    const s = Array.isArray(v) ? v.join('|') : String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const rows = locations.map((l) =>
    headers.map((h) => escape((l as unknown as Record<string, unknown>)[h])).join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

/**
 * Export locations directory with verified coordinates as GeoJSON FeatureCollection.
 */
export function exportLocationsToGeoJson(locations: LocationNode[]): string {
  const features = locations
    .filter((l) => hasValidCoordinates(l.latitude, l.longitude))
    .map((l) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [l.longitude, l.latitude],
      },
      properties: {
        id: l.id,
        parentId: l.parentId,
        countyId: l.countyId,
        name: l.name,
        country: l.country,
        county: l.county,
        town: l.town,
        neighbourhood: l.neighbourhood,
        level: l.level,
        locationType: l.locationType || l.level,
        alternateNames: l.alternateNames,
        coordinateSource: l.coordinateSource,
        sourceClassification: l.sourceClassification || 'CURATED_SUPPLEMENTAL',
        reviewStatus: l.reviewStatus || 'approved',
        boundaryReview: l.boundaryReview || null,
        approximateLocation: l.approximateLocation,
        description: l.description || '',
        mapVisible: l.mapVisible,
        publicDisplay: l.publicDisplay,
        isActive: l.isActive,
        createdAt: l.createdAt,
        updatedAt: l.updatedAt,
      },
    }));
  return JSON.stringify({ type: 'FeatureCollection', features }, null, 2);
}

/**
 * Parse CSV text into normalized hierarchical LocationNode records.
 */
export function parseLocationsFromCsv(csvText: string): LocationNode[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current);
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => h.trim().toLowerCase());
  const now = new Date().toISOString();
  const parsed: LocationNode[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = splitLine(lines[i]);
    const get = (key: string) => {
      const idx = headers.indexOf(key.toLowerCase());
      return idx >= 0 ? (values[idx] || '').trim() : '';
    };
    const county = get('county');
    if (!county) continue;
    const town = get('town');
    const neighbourhood = get('neighbourhood') || get('neighborhood');
    const rawLevel = get('level') as LocationNode['level'];
    const level: LocationNode['level'] =
      rawLevel === 'county' || rawLevel === 'town' || rawLevel === 'neighbourhood'
        ? rawLevel
        : neighbourhood
        ? 'neighbourhood'
        : town
        ? 'town'
        : 'county';

    const latRaw = get('latitude');
    const lngRaw = get('longitude');
    const lat = latRaw !== '' && Number.isFinite(Number(latRaw)) ? Number(latRaw) : null;
    const lng = lngRaw !== '' && Number.isFinite(Number(lngRaw)) ? Number(lngRaw) : null;
    const validCoords = hasValidCoordinates(lat, lng);
    const altRaw = get('alternatenames') || get('aliases');
    const alternateNames = altRaw
      ? altRaw
          .split(/[|;]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    parsed.push(
      normalizeLocationNode({
        id: get('id') || undefined,
        parentId: get('parentid') || undefined,
        countyId: get('countyid') || undefined,
        name: get('name') || undefined,
        country: get('country') || 'Kenya',
        county,
        town,
        neighbourhood,
        level,
        locationType: (get('locationtype') || undefined) as LocationNode['locationType'],
        alternateNames,
        latitude: validCoords ? lat : null,
        longitude: validCoords ? lng : null,
        coordinateSource: validCoords ? 'imported' : 'unset',
        sourceClassification: (get('sourceclassification') || undefined) as LocationNode['sourceClassification'],
        reviewStatus: (get('reviewstatus') || undefined) as LocationNode['reviewStatus'],
        approximateLocation: true,
        description: get('description') || undefined,
        mapVisible: validCoords && get('mapvisible') !== 'false',
        publicDisplay: get('publicdisplay') !== 'false',
        isActive: get('isactive') !== 'false',
        createdAt: get('createdat') || now,
        updatedAt: now,
      })
    );
  }

  return parsed;
}

/**
 * Parse GeoJSON FeatureCollection into normalized hierarchical LocationNode records.
 */
export function parseLocationsFromGeoJson(jsonText: string): LocationNode[] {
  const data = JSON.parse(jsonText) as {
    type?: string;
    features?: Array<{
      geometry?: { type?: string; coordinates?: [number, number] };
      properties?: Record<string, unknown>;
    }>;
  };
  if (!Array.isArray(data?.features)) return [];
  const now = new Date().toISOString();

  return data.features
    .map((f) => {
      const p = f.properties || {};
      const county = String(p.county || '').trim();
      if (!county) return null;
      const town = String(p.town || '').trim();
      const neighbourhood = String(p.neighbourhood || p.neighborhood || '').trim();
      const rawLevel = String(p.level || '');
      const level: LocationNode['level'] =
        rawLevel === 'county' || rawLevel === 'town' || rawLevel === 'neighbourhood'
          ? rawLevel
          : neighbourhood
          ? 'neighbourhood'
          : town
          ? 'town'
          : 'county';
      const coords =
        f.geometry?.type === 'Point' && Array.isArray(f.geometry.coordinates)
          ? f.geometry.coordinates
          : null;
      const lng = coords ? Number(coords[0]) : null;
      const lat = coords ? Number(coords[1]) : null;
      const valid = hasValidCoordinates(lat, lng);
      const rawAlts = p.alternateNames;
      const alternateNames = Array.isArray(rawAlts)
        ? rawAlts.map((s) => String(s).trim()).filter(Boolean)
        : typeof rawAlts === 'string'
        ? rawAlts
            .split(/[|;,]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      return normalizeLocationNode({
        id: String(p.id || '').trim() || undefined,
        parentId: String(p.parentId || '').trim() || undefined,
        countyId: String(p.countyId || '').trim() || undefined,
        name: String(p.name || '').trim() || undefined,
        country: String(p.country || 'Kenya'),
        county,
        town,
        neighbourhood,
        level,
        locationType: (p.locationType ? String(p.locationType) : undefined) as LocationNode['locationType'],
        alternateNames,
        latitude: valid ? lat : null,
        longitude: valid ? lng : null,
        coordinateSource: valid ? 'imported' : 'unset',
        sourceClassification: (p.sourceClassification
          ? String(p.sourceClassification)
          : undefined) as LocationNode['sourceClassification'],
        reviewStatus: (p.reviewStatus ? String(p.reviewStatus) : undefined) as LocationNode['reviewStatus'],
        approximateLocation: true,
        description: p.description ? String(p.description) : undefined,
        mapVisible: valid && p.mapVisible !== false,
        publicDisplay: p.publicDisplay !== false,
        isActive: p.isActive !== false,
        createdAt: typeof p.createdAt === 'string' ? p.createdAt : now,
        updatedAt: now,
      });
    })
    .filter((n): n is LocationNode => n !== null);
}
