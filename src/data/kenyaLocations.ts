import { LocationNode, MapTileConfig } from '../types';
import {
  buildKenyaPhase2Locations,
  EXISTING_CROSS_COUNTY_REVIEW_NOTES,
} from './kenyaLocationsPhase2';

export const KENYA_CENTER: [number, number] = [0.0236, 37.9062];
export const KENYA_DEFAULT_ZOOM = 6;
export const KENYA_BOUNDS: [[number, number], [number, number]] = [
  [-5.2, 33.4],
  [5.6, 42.3],
];

export const DEFAULT_MAP_TILE_CONFIG: MapTileConfig = {
  providerName: 'OpenStreetMap Standard',
  tileUrlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  maxZoom: 18,
};

/**
 * Phase 1 priority counties selected as initial urban-market coverage priorities
 * using KNBS urban-population data (not measured TrustMatePlus customer demand).
 */
export const PHASE_1_PRIORITY_COUNTIES: readonly string[] = [
  'Nairobi',
  'Kiambu',
  'Mombasa',
  'Nakuru',
  'Kajiado',
  'Uasin Gishu',
  'Kisumu',
  'Machakos',
  'Kilifi',
  'Mandera',
  'Garissa',
  'Bungoma',
  'Kakamega',
  'Trans Nzoia',
  'Wajir',
];

export const slugifyLoc = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function isPriorityCounty(countyName: string): boolean {
  const norm = countyName.trim().toLowerCase();
  return PHASE_1_PRIORITY_COUNTIES.some((c) => c.toLowerCase() === norm);
}

/**
 * Explicit legacy ID aliases so older localStorage records deduplicate cleanly
 * while preserving every existing provider assignment.
 */
export const LEGACY_LOCATION_ID_ALIASES: Record<string, string> = {
  'loc-nbh-nairobi-nairobi-umoja': 'loc-nbh-nairobi-nairobi-umoja-i',
  'loc-nbh-kisumu-kisumu-manyatta': 'loc-nbh-kisumu-kisumu-manyatta-a',
  'loc-nbh-kiambu-ruiru-ruiru-town': 'loc-town-kiambu-ruiru',
  'loc-nbh-kiambu-ruaka-ruaka-town': 'loc-town-kiambu-ruaka',
  'loc-nbh-kajiado-ongata-rongai-ongata-rongai-central': 'loc-town-kajiado-ongata-rongai',
  'loc-nbh-kajiado-ngong-ngong-town': 'loc-town-kajiado-ngong',
  'loc-nbh-kajiado-kitengela-kitengela-town': 'loc-town-kajiado-kitengela',
  'loc-nbh-kwale-diani-diani-beach': 'loc-town-kwale-diani',
  'loc-nbh-kwale-ukunda-ukunda-town': 'loc-town-kwale-ukunda',
  'loc-nbh-kilifi-malindi-malindi-town': 'loc-town-kilifi-malindi',
  'loc-nbh-kilifi-kilifi-kilifi-town': 'loc-town-kilifi-kilifi',
  'loc-nbh-nakuru-naivasha-naivasha-town': 'loc-town-nakuru-naivasha',
  'loc-nbh-nakuru-gilgil-gilgil-town': 'loc-town-nakuru-gilgil',
};

const SEED_TS = '2026-01-01T00:00:00.000Z';

function makeCounty(
  county: string,
  lat: number | null,
  lng: number | null,
  description?: string,
  alternateNames: string[] = []
): LocationNode {
  const id = `loc-county-${slugifyLoc(county)}`;
  const hasCoords = lat !== null && lng !== null;
  return {
    id,
    parentId: null,
    countyId: id,
    name: county,
    country: 'Kenya',
    county,
    town: '',
    neighbourhood: '',
    level: 'county',
    alternateNames,
    latitude: lat,
    longitude: lng,
    coordinateSource: hasCoords ? 'verified_public' : 'unset',
    approximateLocation: true,
    description: description || `${county} County, Kenya`,
    mapVisible: hasCoords,
    publicDisplay: true,
    isActive: true,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  };
}

function makeTown(
  county: string,
  town: string,
  lat: number | null,
  lng: number | null,
  options?: {
    id?: string;
    description?: string;
    alternateNames?: string[];
  }
): LocationNode {
  const countyId = `loc-county-${slugifyLoc(county)}`;
  const id = options?.id || `loc-town-${slugifyLoc(county)}-${slugifyLoc(town)}`;
  const hasCoords = lat !== null && lng !== null;
  return {
    id,
    parentId: countyId,
    countyId,
    name: town,
    country: 'Kenya',
    county,
    town,
    neighbourhood: '',
    level: 'town',
    alternateNames: options?.alternateNames || [],
    latitude: lat,
    longitude: lng,
    coordinateSource: hasCoords ? 'verified_public' : 'unset',
    approximateLocation: true,
    description: options?.description || `${town} urban centre in ${county} County`,
    mapVisible: hasCoords,
    publicDisplay: true,
    isActive: true,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  };
}

function makeNeighbourhood(
  county: string,
  town: string,
  neighbourhood: string,
  lat: number | null,
  lng: number | null,
  options?: {
    townId?: string;
    description?: string;
    alternateNames?: string[];
  }
): LocationNode {
  const countyId = `loc-county-${slugifyLoc(county)}`;
  const parentTownSlug = options?.townId
    ? options.townId.replace(`loc-town-${slugifyLoc(county)}-`, '')
    : slugifyLoc(town);
  const parentId = options?.townId || `loc-town-${slugifyLoc(county)}-${parentTownSlug}`;
  const id = `loc-nbh-${slugifyLoc(county)}-${parentTownSlug}-${slugifyLoc(neighbourhood)}`;
  const hasCoords = lat !== null && lng !== null;
  return {
    id,
    parentId,
    countyId,
    name: neighbourhood,
    country: 'Kenya',
    county,
    town,
    neighbourhood,
    level: 'neighbourhood',
    alternateNames: options?.alternateNames || [],
    latitude: lat,
    longitude: lng,
    coordinateSource: hasCoords ? 'verified_public' : 'unset',
    approximateLocation: true,
    description:
      options?.description ||
      (hasCoords
        ? `Approximate public area: ${neighbourhood}, ${town}`
        : `${neighbourhood} (${town}, ${county} County) — awaiting verified public coordinates.`),
    mapVisible: hasCoords,
    publicDisplay: true,
    isActive: true,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  };
}

/**
 * Curated Kenya Location Directory — Phase 1 Expansion (47 counties retained, 15 priority counties populated).
 *
 * Hierarchy: COUNTRY -> COUNTY -> TOWN / CITY / URBAN CENTRE -> NEIGHBOURHOOD / ESTATE / LOCALITY.
 * Coordinate integrity rule:
 * - Only previously verified approximate public centroids are populated.
 * - Newly added estates, phases, and smaller localities stay null (coordinateSource: 'unset', mapVisible: false)
 *   so they remain searchable and selectable without fabricating GPS positions.
 */
export function buildKenyaSeedLocations(): LocationNode[] {
  const nodes: LocationNode[] = [
    // =========================================================================
    // ALL 47 KENYAN COUNTIES
    // =========================================================================
    makeCounty('Mombasa', -4.0435, 39.6682, 'Coastal metropolitan county and port city (Phase 1 priority).'),
    makeCounty('Kwale', -4.1816, 39.4606, 'South Coast county including Diani and Ukunda.'),
    makeCounty('Kilifi', -3.6305, 39.8499, 'North Coast county spanning Mtwapa, Kilifi, and Malindi (Phase 1 priority).'),
    makeCounty('Tana River', -1.5008, 40.0309, 'Lower Tana Basin county headquartered at Hola.'),
    makeCounty('Lamu', -2.2717, 40.9020, 'Historic coastal archipelago county.'),
    makeCounty('Taita-Taveta', -3.3961, 38.5561, 'County along the Nairobi–Mombasa corridor including Voi.', ['Taita Taveta']),
    makeCounty('Garissa', -0.4532, 39.6460, 'Northeastern regional hub county (Phase 1 priority).'),
    makeCounty('Wajir', 1.7471, 40.0573, 'Northeastern county headquartered in Wajir Town (Phase 1 priority).'),
    makeCounty('Mandera', 3.9366, 41.8670, 'Far northeastern border county (Phase 1 priority).'),
    makeCounty('Marsabit', 2.3347, 37.9909, 'Northern county including Marsabit and Moyale.'),
    makeCounty('Isiolo', 0.3546, 37.5822, 'Gateway county to northern Kenya.'),
    makeCounty('Meru', 0.0470, 37.6498, 'Upper Eastern agricultural and commercial county.'),
    makeCounty('Tharaka-Nithi', -0.3333, 37.6500, 'Eastern county including Chuka.', ['Tharaka Nithi']),
    makeCounty('Embu', -0.5388, 37.4596, 'Lower Mount Kenya regional centre.'),
    makeCounty('Kitui', -1.3670, 38.0106, 'Eastern county headquartered in Kitui town.'),
    makeCounty('Machakos', -1.5177, 37.2634, 'Greater Nairobi eastern neighbour county (Phase 1 priority).'),
    makeCounty('Makueni', -1.8041, 37.6203, 'County headquartered in Wote.'),
    makeCounty('Nyandarua', -0.2967, 36.4106, 'Central highlands county including Ol Kalou.'),
    makeCounty('Nyeri', -0.4246, 36.9510, 'Central highlands regional hub.'),
    makeCounty('Kirinyaga', -0.4989, 37.2803, 'County including Kerugoya and Sagana.'),
    makeCounty("Murang'a", -0.7210, 37.1526, "Central county headquartered in Murang'a town.", ['Muranga']),
    makeCounty('Kiambu', -1.1714, 36.8356, 'Major Nairobi metro county (Phase 1 priority).'),
    makeCounty('Turkana', 3.1166, 35.5966, 'Northwestern county headquartered in Lodwar.'),
    makeCounty('West Pokot', 1.2389, 35.1119, 'North Rift county headquartered in Kapenguria.'),
    makeCounty('Samburu', 1.0970, 36.6980, 'Northern Rift county including Maralal.'),
    makeCounty('Trans Nzoia', 1.0157, 35.0062, 'North Rift county headquartered in Kitale (Phase 1 priority).', ['Trans-Nzoia']),
    makeCounty('Uasin Gishu', 0.5143, 35.2698, 'North Rift hub county headquartered in Eldoret (Phase 1 priority).'),
    makeCounty('Elgeyo-Marakwet', 0.6710, 35.5082, 'Highland county headquartered in Iten.', ['Elgeyo Marakwet']),
    makeCounty('Nandi', 0.1997, 35.0987, 'County headquartered in Kapsabet.'),
    makeCounty('Baringo', 0.4919, 35.7430, 'Rift Valley county including Kabarnet.'),
    makeCounty('Laikipia', 0.0167, 37.0728, 'Highland county including Nanyuki.'),
    makeCounty('Nakuru', -0.3031, 36.0800, 'Major Rift Valley city county (Phase 1 priority).'),
    makeCounty('Narok', -1.0783, 35.8601, 'South Rift county gateway to the Mara.'),
    makeCounty('Kajiado', -1.8524, 36.7768, 'Southern metro county (Phase 1 priority).'),
    makeCounty('Kericho', -0.3677, 35.2831, 'Western Rift tea-region county.'),
    makeCounty('Bomet', -0.7813, 35.3416, 'South Rift county headquartered in Bomet town.'),
    makeCounty('Kakamega', 0.2827, 34.7519, 'Western region commercial hub county (Phase 1 priority).'),
    makeCounty('Vihiga', 0.0768, 34.7280, 'Western county including Mbale.'),
    makeCounty('Bungoma', 0.5635, 34.5606, 'Western county bordering Uganda (Phase 1 priority).'),
    makeCounty('Busia', 0.4608, 34.1115, 'Border county headquartered in Busia town.'),
    makeCounty('Siaya', 0.0607, 34.2881, 'Lake region county headquartered in Siaya town.'),
    makeCounty('Kisumu', -0.0917, 34.7680, 'Major Lake Victoria metropolitan city county (Phase 1 priority).'),
    makeCounty('Homa Bay', -0.5273, 34.4571, 'Lakeside county in Nyanza.'),
    makeCounty('Migori', -1.0634, 34.4731, 'South Nyanza border county.'),
    makeCounty('Kisii', -0.6817, 34.7667, 'Highland commercial hub in Nyanza.'),
    makeCounty('Nyamira', -0.5633, 34.9358, 'Highland county in Nyanza.'),
    makeCounty('Nairobi', -1.2921, 36.8219, 'Capital city county of Kenya (Phase 1 priority).', ['Nairobi County', 'NBO']),

    // =========================================================================
    // 1. NAIROBI COUNTY (Priority)
    // Main urban centre preserves legacy id: loc-town-nairobi-nairobi
    // =========================================================================
    makeTown('Nairobi', 'Nairobi City', -1.2921, 36.8219, {
      id: 'loc-town-nairobi-nairobi',
      description: 'Main urban centre of Nairobi County.',
      alternateNames: ['Nairobi', 'Nairobi Metro Core', 'NBO'],
    }),
    // Existing verified public Nairobi neighbourhoods + full curated Phase 1 list
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Nairobi CBD', -1.2864, 36.8172, { townId: 'loc-town-nairobi-nairobi', description: 'Central business district.', alternateNames: ['CBD', 'Town', 'City Centre'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Westlands', -1.2673, 36.8111, { townId: 'loc-town-nairobi-nairobi', description: 'Dining, nightlife, and corporate district.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Parklands', -1.2623, 36.8197, { townId: 'loc-town-nairobi-nairobi', description: 'Vibrant neighbourhood adjacent to Westlands.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Highridge', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Spring Valley', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Loresho', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kitisuru', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Gigiri', -1.2323, 36.8054, { townId: 'loc-town-nairobi-nairobi', description: 'Diplomatic district near Village Market.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Muthaiga', -1.2535, 36.8350, { townId: 'loc-town-nairobi-nairobi', description: 'Diplomatic and leafy residential suburb.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Runda', -1.2111, 36.8154, { townId: 'loc-town-nairobi-nairobi', description: 'Gated northern residential neighbourhood.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Rosslyn', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Nyari', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Ridgeways', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Garden Estate', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Thome', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kileleshwa', -1.2816, 36.7798, { townId: 'loc-town-nairobi-nairobi', description: 'Residential suburb bordering Westlands and Kilimani.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kilimani', -1.2896, 36.7831, { townId: 'loc-town-nairobi-nairobi', description: 'Modern urban neighbourhood with cafes and social venues.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Lavington', -1.2797, 36.7689, { townId: 'loc-town-nairobi-nairobi', description: 'Quiet upscale residential neighbourhood.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Hurlingham', -1.2923, 36.7949, { townId: 'loc-town-nairobi-nairobi', description: 'Central dining and hospitality area.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Riverside', -1.2712, 36.8016, { townId: 'loc-town-nairobi-nairobi', description: 'Upscale business and dining enclave.', alternateNames: ['Riverside Drive'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Yaya', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Yaya Centre'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Adams Arcade', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Adams'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Jamhuri', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Jamhuri Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Woodley', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Woodley Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Ngumo', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Ngumo Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Upper Hill', -1.2974, 36.8130, { townId: 'loc-town-nairobi-nairobi', description: 'Financial and hotel district.', alternateNames: ['Upperhill'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Madaraka', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Madaraka Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Nairobi West', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', "Lang'ata", -1.3471, 36.7429, { townId: 'loc-town-nairobi-nairobi', description: 'Residential area near Nairobi National Park.', alternateNames: ['Langata'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Karen', -1.3197, 36.7073, { townId: 'loc-town-nairobi-nairobi', description: 'Leafy residential and dining suburb in southwest Nairobi.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Hardy', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Karen Hardy'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'South C', -1.3208, 36.8266, { townId: 'loc-town-nairobi-nairobi', description: 'Residential neighbourhood south of CBD.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'South B', -1.3106, 36.8355, { townId: 'loc-town-nairobi-nairobi', description: 'Accessible residential area near Mombasa Road.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Southlands', null, null, { townId: 'loc-town-nairobi-nairobi', description: "Estate in Lang'ata corridor (awaiting verified public coordinates)." }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Hazina', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Hazina Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Akiba', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Akiba Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Imara Daima', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Imara'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Donholm', -1.2943, 36.8850, { townId: 'loc-town-nairobi-nairobi', description: 'Established Eastlands estate.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Umoja I', -1.2830, 36.8894, { townId: 'loc-town-nairobi-nairobi', description: 'Major Eastlands neighbourhood (Phase I).', alternateNames: ['Umoja', 'Umoja 1', 'Umoja One'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Umoja II', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Umoja 2', 'Umoja Two'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Buruburu', -1.2856, 36.8794, { townId: 'loc-town-nairobi-nairobi', description: 'Well-known Eastlands residential estate.', alternateNames: ['Buru Buru'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Tena', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Tena Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Komarock', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Komarock Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kayole', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Dandora', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Dandora Phase 1', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Dandora I'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Dandora Phase 2', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Dandora II'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Dandora Phase 3', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Dandora III'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Dandora Phase 4', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Dandora IV'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Dandora Phase 5', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Dandora V'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Njiru', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Ruai', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kamulu', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Mwiki', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kariobangi', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Kariobangi North', 'Kariobangi South'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Mathare', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Huruma', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Pangani', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Eastleigh', -1.2752, 36.8504, { townId: 'loc-town-nairobi-nairobi', description: 'Major commercial district east of CBD.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Shauri Moyo', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Pumwani', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Majengo', null, null, { townId: 'loc-town-nairobi-nairobi', description: 'Majengo (Nairobi County).' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Gikomba', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Makongeni', -1.2981, 36.8548, { townId: 'loc-town-nairobi-nairobi', description: 'Eastlands residential estate in Nairobi.', alternateNames: ['Makongeni Nairobi'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Maringo', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Ofafa', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Ofafa Jericho', 'Ofafa Maringo'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Hamza', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kaloleni', null, null, { townId: 'loc-town-nairobi-nairobi', description: 'Historic Eastlands estate in Nairobi.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Bahati', null, null, { townId: 'loc-town-nairobi-nairobi', description: 'Bahati Estate (Nairobi County).' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Jericho', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Jericho Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Ziwani', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kariokor', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Ngara', -1.2752, 36.8240, { townId: 'loc-town-nairobi-nairobi', description: 'Historic mixed-use neighbourhood north of CBD.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Ruaraka', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Baba Dogo', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Babadogo'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Lucky Summer', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kasarani', -1.2216, 36.8969, { townId: 'loc-town-nairobi-nairobi', description: 'Northern residential suburb along Thika Road.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Roysambu', -1.2189, 36.8856, { townId: 'loc-town-nairobi-nairobi', description: 'Thika Road residential and shopping area.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Zimmerman', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Mirema', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Mirema Drive'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Kahawa West', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Embakasi', -1.3193, 36.8998, { townId: 'loc-town-nairobi-nairobi', description: 'Eastern urban area near the airport corridor.' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Pipeline', null, null, { townId: 'loc-town-nairobi-nairobi', description: 'Pipeline residential area (Embakasi, Nairobi).' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Tassia', null, null, { townId: 'loc-town-nairobi-nairobi' }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Fedha', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Fedha Estate'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Nyayo Estate', null, null, { townId: 'loc-town-nairobi-nairobi', alternateNames: ['Nyayo Embakasi'] }),
    makeNeighbourhood('Nairobi', 'Nairobi City', 'Utawala', null, null, { townId: 'loc-town-nairobi-nairobi' }),

    // =========================================================================
    // 2. KIAMBU COUNTY (Priority)
    // =========================================================================
    makeTown('Kiambu', 'Kiambu Town', -1.1714, 36.8356, {
      id: 'loc-town-kiambu-kiambu',
      description: 'County headquarters north of Nairobi.',
      alternateNames: ['Kiambu'],
    }),
    makeNeighbourhood('Kiambu', 'Kiambu Town', 'Ndumberi', null, null, { townId: 'loc-town-kiambu-kiambu' }),
    makeNeighbourhood('Kiambu', 'Kiambu Town', 'Riabai', null, null, { townId: 'loc-town-kiambu-kiambu' }),

    makeTown('Kiambu', 'Ruiru', -1.1482, 36.9606, {
      description: 'Fast-growing Nairobi metro town in Kiambu County.',
      alternateNames: ['Ruiru Town'],
    }),
    makeNeighbourhood('Kiambu', 'Ruiru', 'Membley', null, null, { alternateNames: ['Membley Estate'] }),
    makeNeighbourhood('Kiambu', 'Ruiru', 'Kimbo', null, null),
    makeNeighbourhood('Kiambu', 'Ruiru', 'Kihunguro', null, null),
    makeNeighbourhood('Kiambu', 'Ruiru', 'Kamakis', null, null, { alternateNames: ['Kamakis Corner'] }),
    makeNeighbourhood('Kiambu', 'Ruiru', 'Mugutha', null, null),
    makeNeighbourhood('Kiambu', 'Ruiru', 'Tatu City', null, null),

    makeTown('Kiambu', 'Thika', -1.0334, 37.0693, {
      description: 'Major industrial and commercial town in Kiambu County.',
      alternateNames: ['Thika Town'],
    }),
    makeNeighbourhood('Kiambu', 'Thika', 'Thika CBD', -1.0334, 37.0693),
    makeNeighbourhood('Kiambu', 'Thika', 'Makongeni (Thika)', -1.0339, 37.1014, { description: 'Major residential estate in Thika, Kiambu County.', alternateNames: ['Makongeni Thika'] }),
    makeNeighbourhood('Kiambu', 'Thika', 'Ngoingwa', null, null, { alternateNames: ['Ngoingwa Estate'] }),

    makeTown('Kiambu', 'Juja', -1.1026, 37.0144, {
      description: 'University town along Thika Road in Kiambu County.',
      alternateNames: ['Juja Town'],
    }),
    makeNeighbourhood('Kiambu', 'Juja', 'Juja Farm', null, null),
    makeNeighbourhood('Kiambu', 'Juja', 'Kalimoni', null, null),
    makeNeighbourhood('Kiambu', 'Juja', 'Witeithie', null, null, { description: 'Thika Road corridor between Juja and Thika.' }),
    makeNeighbourhood('Kiambu', 'Juja', 'Theta', null, null),

    makeTown('Kiambu', 'Kikuyu', -1.2462, 36.6629, {
      description: 'Western Nairobi metro town in Kiambu County.',
      alternateNames: ['Kikuyu Town'],
    }),
    makeNeighbourhood('Kiambu', 'Kikuyu', 'Kinoo', null, null),
    makeNeighbourhood('Kiambu', 'Kikuyu', 'Uthiru', null, null, { description: 'Kiambu/Kabete side of Uthiru corridor.' }),
    makeNeighbourhood('Kiambu', 'Kikuyu', 'Gitaru', null, null),
    makeNeighbourhood('Kiambu', 'Kikuyu', 'Muguga', null, null),
    makeNeighbourhood('Kiambu', 'Kikuyu', 'Kabete', null, null, { description: 'Kabete urban locality in Kiambu County.' }),
    makeNeighbourhood('Kiambu', 'Kikuyu', 'Wangige', null, null),

    makeTown('Kiambu', 'Limuru', null, null, {
      alternateNames: ['Limuru Town'],
    }),
    makeNeighbourhood('Kiambu', 'Limuru', 'Tigoni', null, null),
    makeNeighbourhood('Kiambu', 'Limuru', 'Ngecha', null, null),
    makeNeighbourhood('Kiambu', 'Limuru', 'Rironi', null, null),

    makeTown('Kiambu', 'Karuri', null, null, {
      description: 'Urban centre in Kiambaa, Kiambu County.',
    }),
    makeNeighbourhood('Kiambu', 'Karuri', 'Banana Hill', null, null, { alternateNames: ['Banana'] }),
    makeNeighbourhood('Kiambu', 'Karuri', 'Ndenderu', null, null),
    makeNeighbourhood('Kiambu', 'Karuri', 'Gachie', null, null),

    makeTown('Kiambu', 'Ruaka', -1.2107, 36.7745, {
      description: 'Kiambu County urban centre bordering Gigiri and Runda.',
      alternateNames: ['Ruaka Town'],
    }),

    makeTown('Kiambu', 'Githunguri', null, null),
    makeNeighbourhood('Kiambu', 'Githunguri', 'Githiga', null, null),
    makeNeighbourhood('Kiambu', 'Githunguri', 'Ikinu', null, null),

    makeTown('Kiambu', 'Gatundu', null, null, { alternateNames: ['Gatundu Town'] }),
    makeNeighbourhood('Kiambu', 'Gatundu', 'Kamwangi', null, null),
    makeNeighbourhood('Kiambu', 'Gatundu', 'Kiganjo', null, null, { description: 'Kiganjo locality (Gatundu South, Kiambu County).' }),

    makeTown('Kiambu', 'Lari', null, null),
    makeNeighbourhood('Kiambu', 'Lari', 'Kijabe', null, null),
    makeNeighbourhood('Kiambu', 'Lari', 'Kimende', null, null),

    // =========================================================================
    // 3. MOMBASA COUNTY (Priority)
    // =========================================================================
    makeTown('Mombasa', 'Mombasa', -4.0435, 39.6682, {
      description: 'Coastal island and mainland urban hub.',
      alternateNames: ['Mombasa City'],
    }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Mombasa CBD', -4.0435, 39.6682, { description: 'Central Mombasa Island district.' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Nyali', -4.0273, 39.7089, { description: 'Beachfront residential and hospitality hub.' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Bamburi', -3.9977, 39.7267, { description: 'Coastal beach and entertainment corridor.' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Kisauni', -4.0170, 39.6870, { description: 'Mainland residential area north of the island.' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Kongowea', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Mkomani', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Tudor', -4.0352, 39.6615, { description: 'Scenic waterfront estate on Mombasa Island.' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Tononoka', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Ganjoni', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Makupa', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Majengo', null, null, { description: 'Majengo (Mombasa Island).' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Likoni', -4.0846, 39.6626, { description: 'South mainland ferry crossing area.' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Shelly Beach', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Mtongwe', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Changamwe', -4.0294, 39.6226, { description: 'Western mainland corridor.' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Jomvu', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Port Reitz', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Mikindani', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Kizingo', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Frere Town', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Shimanzi', null, null),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Shanzu', -3.9721, 39.7495, { description: 'Beachfront hospitality suburb.' }),
    makeNeighbourhood('Mombasa', 'Mombasa', 'Old Town', -4.0573, 39.6758, { description: 'Historic Swahili heritage quarter.' }),

    // =========================================================================
    // 4. NAKURU COUNTY (Priority)
    // =========================================================================
    makeTown('Nakuru', 'Nakuru', -0.3031, 36.0800, {
      description: 'Rift Valley city centre.',
      alternateNames: ['Nakuru City', 'Nakuru Town'],
    }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Nakuru CBD', -0.3031, 36.0800, { description: 'Nakuru city commercial centre.' }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Milimani', -0.2795, 36.0680, { description: 'Hillside residential district in Nakuru.' }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Naka', -0.2951, 36.1031, { description: 'Modern residential neighbourhood.' }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Section 58', -0.2943, 36.0916, { description: 'Popular residential estate near Lake Nakuru.' }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Lanet', -0.3016, 36.1422, { description: 'Eastern Nakuru suburb.' }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Free Area', -0.3029, 36.1128, { description: 'Accessible eastern residential zone.' }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Pipeline', -0.3282, 36.1356, { description: 'Residential zone along Nairobi–Nakuru highway.' }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Kiamunyi', null, null),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Shabab', null, null),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Rhonda', null, null),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Kaptembwa', null, null),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Flamingo', null, null),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Whitehouse', null, null),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Racecourse', null, null, { description: 'Racecourse estate (Nakuru).' }),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Barnabas', null, null),
    makeNeighbourhood('Nakuru', 'Nakuru', 'Ngata', null, null),

    makeTown('Nakuru', 'Naivasha', -0.7172, 36.4310, {
      description: 'Lakeside resort and hospitality town.',
      alternateNames: ['Naivasha Town'],
    }),
    makeNeighbourhood('Nakuru', 'Naivasha', 'Mai Mahiu', null, null, { alternateNames: ['Maai Mahiu'] }),

    makeTown('Nakuru', 'Gilgil', -0.4959, 36.3193, {
      description: 'Highway town between Naivasha and Nakuru.',
      alternateNames: ['Gilgil Town'],
    }),
    makeTown('Nakuru', 'Molo', null, null),
    makeTown('Nakuru', 'Njoro', null, null),
    makeNeighbourhood('Nakuru', 'Njoro', 'Mau Narok', null, null),
    makeTown('Nakuru', 'Elburgon', null, null),
    makeTown('Nakuru', 'Subukia', null, null),
    makeTown('Nakuru', 'Bahati', null, null, { description: 'Bahati urban centre (Nakuru County).' }),
    makeNeighbourhood('Nakuru', 'Bahati', 'Dundori', null, null),
    makeTown('Nakuru', 'Rongai', null, null, { description: 'Rongai town (Nakuru County — distinct from Ongata Rongai in Kajiado).' }),
    makeNeighbourhood('Nakuru', 'Rongai', 'Salgaa', null, null),
    makeTown('Nakuru', 'Kuresoi', null, null),
    makeNeighbourhood('Nakuru', 'Kuresoi', 'Keringet', null, null),

    // =========================================================================
    // 5. KAJIADO COUNTY (Priority)
    // =========================================================================
    makeTown('Kajiado', 'Ongata Rongai', -1.3964, 36.7595, {
      description: "Southern Nairobi metro town in Kajiado County (near Lang'ata).",
      alternateNames: ['Rongai (Kajiado)', 'Ongata Rongai Central'],
    }),
    makeTown('Kajiado', 'Kitengela', -1.4718, 36.9565, {
      description: 'Southern Nairobi metro growth centre in Kajiado County.',
      alternateNames: ['Kitengela Town'],
    }),
    makeTown('Kajiado', 'Ngong', -1.3618, 36.6566, {
      description: 'Hillside town southwest of Nairobi in Kajiado County.',
      alternateNames: ['Ngong Town'],
    }),
    makeTown('Kajiado', 'Kiserian', null, null),
    makeTown('Kajiado', 'Isinya', null, null),
    makeNeighbourhood('Kajiado', 'Isinya', 'Olooloitikosh', null, null),
    makeTown('Kajiado', 'Kajiado Town', -1.8524, 36.7768, { alternateNames: ['Kajiado'] }),
    makeTown('Kajiado', 'Namanga', null, null),
    makeTown('Kajiado', 'Loitokitok', null, null, { alternateNames: ['Oloitokitok'] }),
    makeNeighbourhood('Kajiado', 'Loitokitok', 'Kimana', null, null),
    makeNeighbourhood('Kajiado', 'Loitokitok', 'Rombo', null, null),
    makeTown('Kajiado', 'Mashuru', null, null),
    makeTown('Kajiado', 'Magadi', null, null),
    makeTown('Kajiado', 'Bissil', null, null),

    // =========================================================================
    // 6. UASIN GISHU COUNTY (Priority)
    // =========================================================================
    makeTown('Uasin Gishu', 'Eldoret', 0.5143, 35.2698, {
      description: 'Major North Rift city.',
      alternateNames: ['Eldoret City', 'Eldoret Town'],
    }),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Eldoret CBD', 0.5143, 35.2698, { description: 'Eldoret city commercial centre.' }),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Elgon View', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'West Indies', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Pioneer', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Langas', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Kapsoya', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Annex', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Kimumu', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Huruma', null, null, { description: 'Huruma estate (Eldoret, Uasin Gishu).' }),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Maili Nne', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Racecourse', null, null, { description: 'Racecourse estate (Eldoret, Uasin Gishu).' }),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Kiplombe', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Mwanzo', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Kipkaren', null, null),
    makeNeighbourhood('Uasin Gishu', 'Eldoret', 'Shauri', null, null),

    makeTown('Uasin Gishu', 'Turbo', null, null),
    makeTown('Uasin Gishu', 'Burnt Forest', null, null),
    makeTown('Uasin Gishu', 'Moiben', null, null),
    makeTown('Uasin Gishu', 'Matunda', null, null),
    makeTown('Uasin Gishu', 'Kesses', null, null),
    makeTown('Uasin Gishu', 'Ziwa', null, null),
    makeTown('Uasin Gishu', 'Soy', null, null),
    makeTown('Uasin Gishu', 'Leseru', null, null),
    makeTown('Uasin Gishu', 'Kapseret', null, null),

    // =========================================================================
    // 7. KISUMU COUNTY (Priority)
    // =========================================================================
    makeTown('Kisumu', 'Kisumu', -0.0917, 34.7680, {
      description: 'Lakeside city and Western Kenya hub.',
      alternateNames: ['Kisumu City'],
    }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Kisumu CBD', -0.0917, 34.7680, { description: 'Downtown Kisumu city centre.' }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Milimani', -0.1045, 34.7568, { description: 'Leafy residential and hospitality district.' }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Mamboleo', -0.0628, 34.7878, { description: 'Growing residential suburb.' }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Kondele', -0.0825, 34.7775, { description: 'Busy commercial and residential hub.' }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Nyalenda', null, null),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Manyatta A', -0.0928, 34.7867, { description: 'Established residential neighbourhood (Manyatta A).', alternateNames: ['Manyatta'] }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Manyatta B', null, null),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Nyamasaria', -0.1157, 34.8124, { description: 'Eastern urban corridor.' }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Lolwe', null, null, { alternateNames: ['Lolwe Estate'] }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Migosi', null, null),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Tom Mboya Estate', null, null, { alternateNames: ['Tom Mboya'] }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Dunga', null, null, { alternateNames: ['Dunga Beach'] }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Obunga', null, null),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Riat Hills', null, null, { alternateNames: ['Riat'] }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Kogony', null, null),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Airport area', null, null, { alternateNames: ['Kisumu Airport Area'] }),
    makeNeighbourhood('Kisumu', 'Kisumu', 'Kibos', null, null),

    makeTown('Kisumu', 'Ahero', null, null),
    makeTown('Kisumu', 'Maseno', null, null),
    makeTown('Kisumu', 'Muhoroni', null, null),
    makeTown('Kisumu', 'Kombewa', null, null),
    makeTown('Kisumu', 'Katito', null, null),
    makeTown('Kisumu', 'Sondu', null, null),
    makeTown('Kisumu', 'Chemelil', null, null),
    makeTown('Kisumu', 'Awasi', null, null),

    // =========================================================================
    // 8. MACHAKOS COUNTY (Priority)
    // =========================================================================
    makeTown('Machakos', 'Machakos Town', -1.5177, 37.2634, {
      id: 'loc-town-machakos-machakos',
      description: 'Eastern regional urban centre.',
      alternateNames: ['Machakos', 'Masaku'],
    }),
    makeNeighbourhood('Machakos', 'Machakos Town', 'Kyumbi', null, null, { townId: 'loc-town-machakos-machakos' }),
    makeNeighbourhood('Machakos', 'Machakos Town', 'Mutituni', null, null, { townId: 'loc-town-machakos-machakos' }),

    makeTown('Machakos', 'Athi River', -1.4563, 36.9783, {
      alternateNames: ['Mavoko'],
    }),
    makeNeighbourhood('Machakos', 'Athi River', 'Lukenya', null, null),
    makeNeighbourhood('Machakos', 'Athi River', 'Greatwall Estate', null, null, { alternateNames: ['Greatwall Gardens'] }),
    makeNeighbourhood('Machakos', 'Athi River', 'Greenpark Estate', null, null, { alternateNames: ['Greenpark'] }),
    makeNeighbourhood('Machakos', 'Athi River', 'Daystar area', null, null, { alternateNames: ['Daystar'] }),

    makeTown('Machakos', 'Syokimau', -1.3574, 36.9423, {
      description: 'Commuter suburb near JKIA and SGR terminus (Machakos County).',
    }),
    makeNeighbourhood('Machakos', 'Syokimau', 'Katani', null, null),

    makeTown('Machakos', 'Mlolongo', null, null),
    makeNeighbourhood('Machakos', 'Mlolongo', 'Sabaki', null, null),

    makeTown('Machakos', 'Kangundo', null, null),
    makeNeighbourhood('Machakos', 'Kangundo', 'Joska', null, null, { description: 'Joska locality along Kangundo Road corridor.' }),
    makeTown('Machakos', 'Tala', null, null),
    makeTown('Machakos', 'Matuu', null, null),
    makeTown('Machakos', 'Masii', null, null),
    makeTown('Machakos', 'Kathiani', null, null),
    makeTown('Machakos', 'Mitaboni', null, null),
    makeTown('Machakos', 'Yatta', null, null),

    // =========================================================================
    // 9. KILIFI COUNTY (Priority)
    // =========================================================================
    makeTown('Kilifi', 'Kilifi Town', -3.6305, 39.8499, {
      id: 'loc-town-kilifi-kilifi',
      description: 'Kilifi Creek coastal town.',
      alternateNames: ['Kilifi'],
    }),
    makeNeighbourhood('Kilifi', 'Kilifi Town', 'Tezo', null, null, { townId: 'loc-town-kilifi-kilifi' }),
    makeNeighbourhood('Kilifi', 'Kilifi Town', 'Matsangoni', null, null, { townId: 'loc-town-kilifi-kilifi' }),
    makeNeighbourhood('Kilifi', 'Kilifi Town', 'Mnarani', null, null, { townId: 'loc-town-kilifi-kilifi' }),
    makeNeighbourhood('Kilifi', 'Kilifi Town', 'Takaungu', null, null, { townId: 'loc-town-kilifi-kilifi' }),

    makeTown('Kilifi', 'Malindi', -3.2192, 40.1169, {
      description: 'Coastal tourism and heritage town.',
      alternateNames: ['Malindi Town'],
    }),
    makeNeighbourhood('Kilifi', 'Malindi', 'Mambrui', null, null),
    makeNeighbourhood('Kilifi', 'Malindi', 'Gongoni', null, null),

    makeTown('Kilifi', 'Mtwapa', -3.9478, 39.7445, {
      description: 'Bustling coastal town north of Mombasa in Kilifi County.',
    }),
    makeNeighbourhood('Kilifi', 'Mtwapa', 'Mtwapa Creek', -3.9478, 39.7445),
    makeNeighbourhood('Kilifi', 'Mtwapa', 'Kikambala', null, null),
    makeNeighbourhood('Kilifi', 'Mtwapa', 'Vipingo', null, null),

    makeTown('Kilifi', 'Watamu', -3.3547, 40.0235),
    makeNeighbourhood('Kilifi', 'Watamu', 'Dabaso', null, null),

    makeTown('Kilifi', 'Mariakani', null, null),
    makeTown('Kilifi', 'Kaloleni', null, null, { description: 'Kaloleni town (Kilifi County).' }),
    makeTown('Kilifi', 'Rabai', null, null),
    makeTown('Kilifi', 'Ganze', null, null),
    makeTown('Kilifi', 'Bamba', null, null),

    // =========================================================================
    // 10. MANDERA COUNTY (Priority)
    // =========================================================================
    makeTown('Mandera', 'Mandera Town', 3.9366, 41.8670, {
      id: 'loc-town-mandera-mandera',
      alternateNames: ['Mandera'],
    }),
    makeNeighbourhood('Mandera', 'Mandera Town', 'Khalalio', null, null, { townId: 'loc-town-mandera-mandera' }),
    makeTown('Mandera', 'El Wak', null, null, { alternateNames: ['Elwak'] }),
    makeTown('Mandera', 'Rhamu', null, null),
    makeTown('Mandera', 'Takaba', null, null),
    makeNeighbourhood('Mandera', 'Takaba', 'Dandu', null, null),
    makeTown('Mandera', 'Banissa', null, null, { alternateNames: ['Banisa'] }),
    makeTown('Mandera', 'Lafey', null, null),
    makeNeighbourhood('Mandera', 'Lafey', 'Fino', null, null),
    makeTown('Mandera', 'Arabia', null, null),
    makeTown('Mandera', 'Kutulo', null, null, { description: 'Kutulo locality (Mandera County).' }),

    // =========================================================================
    // 11. GARISSA COUNTY (Priority)
    // =========================================================================
    makeTown('Garissa', 'Garissa Town', -0.4532, 39.6460, {
      id: 'loc-town-garissa-garissa',
      alternateNames: ['Garissa'],
    }),
    makeNeighbourhood('Garissa', 'Garissa Town', 'Madogo', null, null, {
      townId: 'loc-town-garissa-garissa',
      description: 'Garissa urban corridor locality across Tana bridge (admin can reassign parent county if needed).',
    }),
    makeNeighbourhood('Garissa', 'Garissa Town', 'Sankuri', null, null, { townId: 'loc-town-garissa-garissa' }),
    makeTown('Garissa', 'Dadaab', null, null),
    makeTown('Garissa', 'Modogashe', null, null),
    makeTown('Garissa', 'Masalani', null, null),
    makeTown('Garissa', 'Hulugho', null, null),
    makeTown('Garissa', 'Balambala', null, null),
    makeTown('Garissa', 'Ijara', null, null),
    makeTown('Garissa', 'Bura', null, null, { description: 'Bura locality (Garissa County).' }),

    // =========================================================================
    // 12. BUNGOMA COUNTY (Priority)
    // =========================================================================
    makeTown('Bungoma', 'Bungoma Town', 0.5635, 34.5606, {
      id: 'loc-town-bungoma-bungoma',
      alternateNames: ['Bungoma'],
    }),
    makeNeighbourhood('Bungoma', 'Bungoma Town', 'Kanduyi', null, null, { townId: 'loc-town-bungoma-bungoma' }),
    makeNeighbourhood('Bungoma', 'Bungoma Town', 'Musikoma', null, null, { townId: 'loc-town-bungoma-bungoma' }),
    makeNeighbourhood('Bungoma', 'Bungoma Town', 'Mayanja', null, null, { townId: 'loc-town-bungoma-bungoma' }),
    makeTown('Bungoma', 'Webuye', null, null),
    makeNeighbourhood('Bungoma', 'Webuye', 'Misikhu', null, null),
    makeTown('Bungoma', 'Kimilili', null, null),
    makeTown('Bungoma', 'Chwele', null, null),
    makeTown('Bungoma', 'Sirisia', null, null),
    makeTown('Bungoma', 'Malakisi', null, null),
    makeTown('Bungoma', 'Naitiri', null, null),
    makeTown('Bungoma', 'Tongaren', null, null),
    makeTown('Bungoma', 'Bumula', null, null),
    makeTown('Bungoma', 'Kamukuywa', null, null),

    // =========================================================================
    // 13. KAKAMEGA COUNTY (Priority)
    // =========================================================================
    makeTown('Kakamega', 'Kakamega Town', 0.2827, 34.7519, {
      id: 'loc-town-kakamega-kakamega',
      alternateNames: ['Kakamega'],
    }),
    makeNeighbourhood('Kakamega', 'Kakamega Town', 'Lurambi', null, null, { townId: 'loc-town-kakamega-kakamega' }),
    makeNeighbourhood('Kakamega', 'Kakamega Town', 'Rosterman', null, null, { townId: 'loc-town-kakamega-kakamega' }),
    makeTown('Kakamega', 'Mumias', null, null),
    makeTown('Kakamega', 'Butere', null, null),
    makeTown('Kakamega', 'Malava', null, null),
    makeTown('Kakamega', 'Khayega', null, null),
    makeTown('Kakamega', 'Ikolomani', null, null),
    makeTown('Kakamega', 'Lumakanda', null, null),
    makeTown('Kakamega', 'Likuyani', null, null),
    makeTown('Kakamega', 'Shianda', null, null),
    makeTown('Kakamega', 'Shinyalu', null, null),
    makeTown('Kakamega', 'Matungu', null, null),
    makeTown('Kakamega', 'Navakholo', null, null),

    // =========================================================================
    // 14. TRANS NZOIA COUNTY (Priority)
    // =========================================================================
    makeTown('Trans Nzoia', 'Kitale', 1.0157, 35.0062, {
      description: 'Agricultural hub in Trans Nzoia.',
      alternateNames: ['Kitale Town'],
    }),
    makeNeighbourhood('Trans Nzoia', 'Kitale', 'Maili Saba', null, null),
    makeNeighbourhood('Trans Nzoia', 'Kitale', 'Kaplamai', null, null),
    makeNeighbourhood('Trans Nzoia', 'Kitale', 'Mitume', null, null),
    makeNeighbourhood('Trans Nzoia', 'Kitale', 'Milimani', null, null, { description: 'Milimani estate (Kitale, Trans Nzoia).' }),
    makeNeighbourhood('Trans Nzoia', 'Kitale', 'Matisi', null, null),
    makeNeighbourhood('Trans Nzoia', 'Kitale', 'Bidii', null, null),
    makeTown('Trans Nzoia', 'Kiminini', null, null),
    makeNeighbourhood('Trans Nzoia', 'Kiminini', 'Sikhendu', null, null),
    makeNeighbourhood('Trans Nzoia', 'Kiminini', 'Waitaluk', null, null),
    makeTown('Trans Nzoia', 'Endebess', null, null),
    makeTown('Trans Nzoia', 'Saboti', null, null),
    makeTown('Trans Nzoia', 'Kachibora', null, null),
    makeTown('Trans Nzoia', 'Cherangany', null, null),

    // =========================================================================
    // 15. WAJIR COUNTY (Priority)
    // =========================================================================
    makeTown('Wajir', 'Wajir Town', 1.7471, 40.0573, {
      id: 'loc-town-wajir-wajir',
      alternateNames: ['Wajir'],
    }),
    makeNeighbourhood('Wajir', 'Wajir Town', 'Leheley', null, null, { townId: 'loc-town-wajir-wajir' }),
    makeNeighbourhood('Wajir', 'Wajir Town', 'Dadajabula', null, null, { townId: 'loc-town-wajir-wajir' }),
    makeNeighbourhood('Wajir', 'Wajir Town', 'Khorof Harar', null, null, { townId: 'loc-town-wajir-wajir' }),
    makeTown('Wajir', 'Habaswein', null, null),
    makeTown('Wajir', 'Griftu', null, null),
    makeTown('Wajir', 'Bute', null, null),
    makeTown('Wajir', 'Eldas', null, null),
    makeTown('Wajir', 'Tarbaj', null, null),
    makeTown('Wajir', 'Buna', null, null),
    makeTown('Wajir', 'Diff', null, null),
    makeTown('Wajir', 'Kutulo', null, null, { description: 'Kutulo locality (Wajir County).' }),

    // =========================================================================
    // EXISTING RECORDS RETAINED FROM OTHER 32 COUNTIES (Expandable by Admin)
    // =========================================================================
    makeTown('Kwale', 'Diani', -4.2798, 39.5947, {
      description: 'Popular South Coast resort town.',
      alternateNames: ['Diani Beach'],
    }),
    makeTown('Kwale', 'Ukunda', -4.2875, 39.5661, {
      description: 'Commercial centre serving Diani Beach.',
      alternateNames: ['Ukunda Town'],
    }),
    makeTown('Kwale', 'Kwale Town', -4.1816, 39.4606, { alternateNames: ['Kwale'] }),
    makeTown('Meru', 'Meru', 0.0470, 37.6498, { alternateNames: ['Meru Town'] }),
    makeTown('Nyeri', 'Nyeri', -0.4246, 36.9510, { alternateNames: ['Nyeri Town'] }),
    makeTown('Laikipia', 'Nanyuki', 0.0167, 37.0728, { description: 'Mount Kenya gateway town.' }),
    makeTown('Embu', 'Embu', -0.5388, 37.4596, { alternateNames: ['Embu Town'] }),
    makeTown('Kisii', 'Kisii', -0.6817, 34.7667, { alternateNames: ['Kisii Town'] }),
    makeTown('Busia', 'Busia', 0.4608, 34.1115, { alternateNames: ['Busia Town'] }),
    makeTown('Kericho', 'Kericho', -0.3677, 35.2831, { alternateNames: ['Kericho Town'] }),
    makeTown('Migori', 'Migori', -1.0634, 34.4731, { alternateNames: ['Migori Town'] }),
    makeTown('Homa Bay', 'Homa Bay', -0.5273, 34.4571, { alternateNames: ['Homa Bay Town'] }),
    makeTown('Narok', 'Narok', -1.0783, 35.8601, { alternateNames: ['Narok Town'] }),
    makeTown('Taita-Taveta', 'Voi', -3.3961, 38.5561, { description: 'Town along the Mombasa–Nairobi highway.' }),
    makeTown('Turkana', 'Lodwar', 3.1166, 35.5966),
    makeTown('Isiolo', 'Isiolo', 0.3546, 37.5822, { alternateNames: ['Isiolo Town'] }),
    makeTown('Lamu', 'Lamu Town', -2.2717, 40.9020, { alternateNames: ['Lamu'] }),
    makeTown('Kitui', 'Kitui', -1.3670, 38.0106, { alternateNames: ['Kitui Town'] }),
    makeTown('Makueni', 'Wote', -1.8041, 37.6203),

    // =========================================================================
    // PHASE 2 EXPANSION: Remaining 32 counties + boundary review queue
    // (All new records start with null coordinates / unset / mapVisible: false)
    // =========================================================================
    ...buildKenyaPhase2Locations(),
  ];

  // Non-destructively attach cross-county reference metadata to existing records
  return nodes.map((node) => {
    const note = EXISTING_CROSS_COUNTY_REVIEW_NOTES[node.id];
    if (!note) return node;
    return {
      ...node,
      boundaryReview: node.boundaryReview || note,
      reviewStatus: node.reviewStatus || 'needs_verification',
    };
  });
}
