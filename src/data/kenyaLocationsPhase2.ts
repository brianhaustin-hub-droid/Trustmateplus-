import {
  BoundaryReviewInfo,
  LocationNode,
  LocationSourceClassification,
  LocationType,
} from '../types';

const PHASE2_SEED_TS = '2026-02-01T00:00:00.000Z';

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const REF_KNBS = 'https://www.knbs.or.ke/reports/kenya-census-2019/';
const REF_COG = 'https://maarifa.cog.go.ke/index.php/taxonomy/term/22';

export const LOCATION_REFERENCE_LINKS = [
  {
    label: 'KNBS 2019 Population and Housing Census (Vol. II, Tables 2.4 & 2.5)',
    url: REF_KNBS,
  },
  {
    label: 'Council of Governors — County Planning Resources (Maarifa)',
    url: REF_COG,
  },
] as const;

/**
 * Remaining 32 Kenyan counties populated in Phase 2.
 */
export const PHASE_2_COUNTIES: readonly string[] = [
  'Kwale',
  'Tana River',
  'Lamu',
  'Taita-Taveta',
  'Marsabit',
  'Isiolo',
  'Meru',
  'Tharaka-Nithi',
  'Embu',
  'Kitui',
  'Makueni',
  'Nyandarua',
  'Nyeri',
  'Kirinyaga',
  "Murang'a",
  'Turkana',
  'West Pokot',
  'Samburu',
  'Elgeyo-Marakwet',
  'Nandi',
  'Baringo',
  'Laikipia',
  'Narok',
  'Kericho',
  'Bomet',
  'Vihiga',
  'Busia',
  'Siaya',
  'Homa Bay',
  'Migori',
  'Kisii',
  'Nyamira',
];

function p2Town(
  county: string,
  town: string,
  options?: {
    id?: string;
    alt?: string[];
    desc?: string;
    type?: LocationType;
    source?: LocationSourceClassification;
  }
): LocationNode {
  const countyId = `loc-county-${slug(county)}`;
  const id = options?.id || `loc-town-${slug(county)}-${slug(town)}`;
  const source = options?.source || 'CURATED_SUPPLEMENTAL';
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
    locationType: options?.type || 'town',
    alternateNames: options?.alt || [],
    latitude: null,
    longitude: null,
    coordinateSource: 'unset',
    sourceClassification: source,
    reviewStatus: 'approved',
    approximateLocation: true,
    description:
      options?.desc ||
      `${town} (${county} County) — awaiting verified public coordinates.`,
    mapVisible: false,
    publicDisplay: true,
    isActive: true,
    createdAt: PHASE2_SEED_TS,
    updatedAt: PHASE2_SEED_TS,
  };
}

function p2Locality(
  county: string,
  parentTown: string,
  locality: string,
  options?: {
    parentTownId?: string;
    alt?: string[];
    desc?: string;
    type?: LocationType;
    source?: LocationSourceClassification;
  }
): LocationNode {
  const countyId = `loc-county-${slug(county)}`;
  const parentTownId =
    options?.parentTownId || `loc-town-${slug(county)}-${slug(parentTown)}`;
  const parentSlug = parentTownId.replace(`loc-town-${slug(county)}-`, '');
  return {
    id: `loc-nbh-${slug(county)}-${parentSlug}-${slug(locality)}`,
    parentId: parentTownId,
    countyId,
    name: locality,
    country: 'Kenya',
    county,
    town: parentTown,
    neighbourhood: locality,
    level: 'neighbourhood',
    locationType: options?.type || 'ward_locality',
    alternateNames: options?.alt || [],
    latitude: null,
    longitude: null,
    coordinateSource: 'unset',
    sourceClassification: options?.source || 'CURATED_SUPPLEMENTAL',
    reviewStatus: 'approved',
    approximateLocation: true,
    description:
      options?.desc ||
      `${locality} locality near ${parentTown} (${county} County) — awaiting verified public coordinates.`,
    mapVisible: false,
    publicDisplay: true,
    isActive: true,
    createdAt: PHASE2_SEED_TS,
    updatedAt: PHASE2_SEED_TS,
  };
}

function p2BoundaryReviewRecord(
  name: string,
  candidateCounties: string[],
  reason: string,
  options?: {
    alt?: string[];
    id?: string;
    referenceSource?: string;
  }
): LocationNode {
  return {
    id: options?.id || `loc-review-${slug(name)}`,
    parentId: null,
    countyId: 'loc-boundary-review',
    name,
    country: 'Kenya',
    county: 'Boundary Review',
    town: name,
    neighbourhood: '',
    level: 'town',
    locationType: 'cross_county_centre',
    alternateNames: options?.alt || [],
    latitude: null,
    longitude: null,
    coordinateSource: 'unset',
    sourceClassification: 'ADMIN_REVIEW_REQUIRED',
    reviewStatus: 'boundary_review',
    boundaryReview: {
      candidateCounties,
      reason,
      referenceSource: options?.referenceSource || REF_KNBS,
      isReferenceNoteOnly: false,
    },
    approximateLocation: true,
    description: `Boundary review (${candidateCounties.join(' / ')}): ${reason}`,
    mapVisible: false,
    publicDisplay: false, // Prevent appearing incorrectly in county-specific public filters
    isActive: true,
    createdAt: PHASE2_SEED_TS,
    updatedAt: PHASE2_SEED_TS,
  };
}

/**
 * Cross-county reference annotations for EXISTING Phase 1 / retained records.
 * Applied non-destructively inside merge without duplicating or deleting them.
 */
export const EXISTING_CROSS_COUNTY_REVIEW_NOTES: Record<string, BoundaryReviewInfo> = {
  'loc-town-garissa-modogashe': {
    candidateCounties: ['Garissa', 'Isiolo'],
    reason:
      'Modogashe is identified as a cross-county centre in KNBS census reporting across Garissa and Isiolo. Existing Phase 1 record is retained in Garissa for administrator review.',
    referenceSource: REF_KNBS,
    isReferenceNoteOnly: true,
  },
  'loc-town-kisumu-sondu': {
    candidateCounties: ['Kisumu', 'Kericho'],
    reason:
      'Sondu spans Kisumu and Kericho reporting areas in KNBS census records. Existing Phase 1 record is retained in Kisumu pending administrative confirmation.',
    referenceSource: REF_KNBS,
    isReferenceNoteOnly: true,
  },
  'loc-town-laikipia-nanyuki': {
    candidateCounties: ['Laikipia', 'Nyeri'],
    reason:
      'Nanyuki sits in Laikipia with urban spillover across the Nyeri boundary in KNBS reporting. Retained under Laikipia with no duplicate Nyeri record.',
    referenceSource: REF_KNBS,
    isReferenceNoteOnly: true,
  },
};

/**
 * Phase 2 Seed Dataset — Remaining 32 Counties of Kenya + Unresolved Boundary Review Queue.
 *
 * Strict data integrity rules:
 * - Zero fabricated GPS coordinates (all new records start null / unset / mapVisible: false).
 * - Preserves all Phase 1 (first 15 counties) and existing 19 town records without duplication.
 * - Cross-county urban centres without a single resolved parent stay in boundary review
 *   with publicDisplay: false so they never appear in the wrong county filter.
 */
export function buildKenyaPhase2Locations(): LocationNode[] {
  return [
    // =========================================================================
    // 01. KWALE COUNTY (Existing kept: Diani, Ukunda, Kwale Town)
    // =========================================================================
    p2Town('Kwale', 'Kinango', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kwale', 'Msambweni', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kwale', 'Lunga Lunga', { alt: ['Lungalunga'], source: 'KNBS_CENSUS_2019', type: 'border_locality' }),
    p2Town('Kwale', 'Vanga', { type: 'trading_centre' }),
    p2Town('Kwale', 'Shimoni', { type: 'trading_centre' }),
    p2Town('Kwale', 'Tiwi', { type: 'ward_locality' }),
    p2Locality('Kwale', 'Ukunda', 'Waa', { type: 'ward_locality', desc: 'Coastal locality between Tiwi and Ukunda (Kwale County).' }),
    p2Town('Kwale', 'Kikoneni', { type: 'ward_locality' }),
    p2Town('Kwale', 'Mwereni', { type: 'ward_locality' }),
    p2Town('Kwale', 'Dzombo', { type: 'ward_locality' }),
    p2Town('Kwale', 'Mwaluphamba', { type: 'ward_locality' }),
    p2Town('Kwale', 'Samburu', { alt: ['Samburu Kwale'], desc: 'Trading centre along Mombasa–Nairobi highway in Kwale County (distinct from Samburu County).' }),
    p2Town('Kwale', 'Maji ya Chumvi', { type: 'trading_centre' }),

    // =========================================================================
    // 02. TANA RIVER COUNTY
    // =========================================================================
    p2Town('Tana River', 'Hola', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Tana River County.' }),
    p2Town('Tana River', 'Bura', { alt: ['Bura Tana'], source: 'KNBS_CENSUS_2019', type: 'urban_centre', desc: 'Bura urban centre in Tana River County (distinct from Garissa Bura).' }),
    p2Town('Tana River', 'Garsen', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Tana River', 'Kipini', { type: 'trading_centre' }),
    p2Town('Tana River', 'Ngao', { type: 'trading_centre' }),
    p2Town('Tana River', 'Madogo', { source: 'KNBS_CENSUS_2019', type: 'urban_centre', desc: 'Madogo urban centre in Tana River County across Tana River from Garissa Town.' }),
    p2Locality('Tana River', 'Bura', 'Bura East', { type: 'ward_locality' }),
    p2Locality('Tana River', 'Hola', 'Galole', { type: 'ward_locality' }),
    p2Locality('Tana River', 'Garsen', 'Idsowe', { type: 'ward_locality' }),
    p2Locality('Tana River', 'Garsen', 'Gamba', { type: 'ward_locality' }),
    p2Town('Tana River', 'Wenje', { type: 'trading_centre' }),
    p2Town('Tana River', 'Bangale', { type: 'trading_centre' }),
    p2Locality('Tana River', 'Hola', 'Mikinduni', { type: 'ward_locality', desc: 'Mikinduni locality in Tana River County.' }),

    // =========================================================================
    // 03. LAMU COUNTY (Existing kept: Lamu Town)
    // =========================================================================
    p2Town('Lamu', 'Mpeketoni', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Lamu', 'Mokowe', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Lamu', 'Witu', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Lamu', 'Hindi', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Lamu', 'Faza', { source: 'COUNTY_DOCUMENT', type: 'island_settlement' }),
    p2Town('Lamu', 'Kiunga', { source: 'COUNTY_DOCUMENT', type: 'border_locality' }),
    p2Town('Lamu', 'Kizingitini', { source: 'COUNTY_DOCUMENT', type: 'island_settlement' }),
    p2Locality('Lamu', 'Lamu Town', 'Manda', { type: 'island_settlement', desc: 'Manda Island settlement area across the channel from Lamu Town.' }),
    p2Locality('Lamu', 'Lamu Town', 'Amu', { type: 'island_settlement', desc: 'Amu Island settlement surrounding historic Lamu Town.' }),
    p2Town('Lamu', 'Pate', { type: 'island_settlement' }),
    p2Locality('Lamu', 'Faza', 'Siyu', { type: 'island_settlement', desc: 'Historic settlement on Pate Island (Lamu County).' }),
    p2Locality('Lamu', 'Mpeketoni', 'Kwasasi', { type: 'ward_locality' }),
    p2Locality('Lamu', 'Mpeketoni', 'Bahari', { type: 'ward_locality' }),
    p2Locality('Lamu', 'Mpeketoni', 'Majembeni', { type: 'ward_locality' }),

    // =========================================================================
    // 04. TAITA-TAVETA COUNTY (Existing kept: Voi)
    // =========================================================================
    p2Town('Taita-Taveta', 'Taveta', { source: 'KNBS_CENSUS_2019', type: 'border_locality' }),
    p2Town('Taita-Taveta', 'Mwatate', { source: 'KNBS_CENSUS_2019', type: 'urban_centre', desc: 'County headquarters of Taita-Taveta County.' }),
    p2Town('Taita-Taveta', 'Wundanyi', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Locality('Taita-Taveta', 'Voi', 'Maungu', { type: 'trading_centre' }),
    p2Locality('Taita-Taveta', 'Mwatate', 'Maktau', { type: 'trading_centre' }),
    p2Locality('Taita-Taveta', 'Taveta', 'Chala', { type: 'ward_locality' }),
    p2Locality('Taita-Taveta', 'Voi', 'Kasigau', { type: 'ward_locality' }),
    p2Town('Taita-Taveta', 'Bura', { alt: ['Bura Taita'], desc: 'Bura locality in Taita-Taveta County (distinct from Tana River and Garissa Bura).' }),
    p2Locality('Taita-Taveta', 'Voi', 'Mbololo', { type: 'ward_locality' }),
    p2Locality('Taita-Taveta', 'Wundanyi', 'Werugha', { type: 'ward_locality' }),
    p2Locality('Taita-Taveta', 'Wundanyi', 'Ngerenyi', { type: 'ward_locality' }),
    p2Locality('Taita-Taveta', 'Wundanyi', 'Mghange', { type: 'ward_locality' }),
    p2Locality('Taita-Taveta', 'Wundanyi', 'Mwanda', { type: 'ward_locality' }),
    p2Locality('Taita-Taveta', 'Wundanyi', 'Kishushe', { type: 'ward_locality' }),
    p2Locality('Taita-Taveta', 'Voi', 'Sagalla', { type: 'ward_locality' }),

    // =========================================================================
    // 05. MARSABIT COUNTY
    // =========================================================================
    p2Town('Marsabit', 'Marsabit Town', { alt: ['Marsabit'], source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Marsabit County.' }),
    p2Town('Marsabit', 'Moyale', { source: 'KNBS_CENSUS_2019', type: 'border_locality' }),
    p2Town('Marsabit', 'Sololo', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Marsabit', 'Laisamis', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Marsabit', 'North Horr', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Marsabit', 'Loiyangalani', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Marsabit', 'Kargi', { type: 'trading_centre' }),
    p2Town('Marsabit', 'Maikona', { type: 'trading_centre' }),
    p2Town('Marsabit', 'Turbi', { type: 'trading_centre' }),
    p2Town('Marsabit', 'Dukana', { type: 'trading_centre' }),
    p2Town('Marsabit', 'Kalacha', { type: 'trading_centre' }),
    p2Town('Marsabit', 'Illeret', { type: 'border_locality' }),
    p2Town('Marsabit', 'Bubisa', { type: 'trading_centre' }),
    p2Town('Marsabit', 'Logologo', { type: 'trading_centre' }),
    p2Locality('Marsabit', 'Marsabit Town', 'Manyatta', { alt: ['Manyatta Marsabit'], type: 'neighbourhood', desc: 'Manyatta locality in Marsabit Town (distinct from Kisumu and Embu Manyatta).' }),

    // =========================================================================
    // 06. ISIOLO COUNTY (Existing kept: Isiolo; Modogashe in boundary review)
    // =========================================================================
    p2Town('Isiolo', 'Garbatula', { alt: ['Garbatulla'], source: 'COUNTY_DOCUMENT', type: 'urban_centre' }),
    p2Town('Isiolo', 'Kinna', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Isiolo', 'Merti', { source: 'COUNTY_DOCUMENT', type: 'urban_centre' }),
    p2Town('Isiolo', 'Sericho', { type: 'trading_centre' }),
    p2Town('Isiolo', 'Oldonyiro', { type: 'ward_locality' }),
    p2Town('Isiolo', 'Ngaremara', { type: 'ward_locality' }),
    p2Locality('Isiolo', 'Isiolo', 'Bulapesa', { type: 'ward_locality' }),
    p2Town('Isiolo', 'Kulamawe', { type: 'trading_centre' }),
    p2Locality('Isiolo', 'Garbatula', 'Boji', { type: 'ward_locality' }),
    p2Locality('Isiolo', 'Kinna', 'Rapsu', { type: 'ward_locality' }),

    // =========================================================================
    // 07. MERU COUNTY (Existing kept: Meru; Chogoria stays in Tharaka-Nithi, Kinna stays in Isiolo)
    // =========================================================================
    p2Town('Meru', 'Maua', { source: 'KNBS_CENSUS_2019', type: 'municipality' }),
    p2Town('Meru', 'Nkubu', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Meru', 'Timau', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Meru', 'Laare', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Meru', 'Kianjai', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Meru', 'Mikinduri', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Meru', 'Nchiru', { type: 'trading_centre' }),
    p2Town('Meru', 'Kibirichia', { type: 'ward_locality' }),
    p2Town('Meru', 'Mutuati', { type: 'trading_centre' }),
    p2Town('Meru', 'Muthara', { type: 'ward_locality' }),
    p2Town('Meru', 'Tigania', { type: 'ward_locality' }),
    p2Town('Meru', 'Igembe', { type: 'ward_locality' }),
    p2Town('Meru', 'Kiirua', { type: 'ward_locality' }),
    p2Town('Meru', 'Githongo', { type: 'trading_centre' }),
    p2Town('Meru', 'Kanyakine', { type: 'trading_centre' }),
    p2Town('Meru', 'Kathera', { type: 'trading_centre' }),
    p2Town('Meru', 'Mitunguu', { type: 'trading_centre' }),

    // =========================================================================
    // 08. THARAKA-NITHI COUNTY
    // =========================================================================
    p2Town('Tharaka-Nithi', 'Chuka', { source: 'KNBS_CENSUS_2019', type: 'municipality' }),
    p2Town('Tharaka-Nithi', 'Chogoria', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Tharaka-Nithi', 'Kathwana', { source: 'COUNTY_DOCUMENT', type: 'urban_centre', desc: 'County headquarters of Tharaka-Nithi County.' }),
    p2Town('Tharaka-Nithi', 'Marimanti', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Tharaka-Nithi', 'Chiakariga', { type: 'trading_centre' }),
    p2Town('Tharaka-Nithi', 'Magutuni', { type: 'trading_centre' }),
    p2Town('Tharaka-Nithi', 'Mukothima', { type: 'ward_locality' }),
    p2Town('Tharaka-Nithi', 'Gatunga', { type: 'ward_locality' }),
    p2Town('Tharaka-Nithi', 'Nkondi', { type: 'ward_locality' }),
    p2Town('Tharaka-Nithi', 'Kajiunduthi', { type: 'ward_locality' }),
    p2Town('Tharaka-Nithi', 'Tunyai', { type: 'trading_centre' }),
    p2Town('Tharaka-Nithi', 'Ganga', { type: 'ward_locality' }),
    p2Town('Tharaka-Nithi', 'Kithino', { type: 'ward_locality' }),
    p2Town('Tharaka-Nithi', 'Mitheru', { type: 'ward_locality' }),
    p2Town('Tharaka-Nithi', "Igambang'ombe", { alt: ['Igambangombe'], type: 'ward_locality' }),

    // =========================================================================
    // 09. EMBU COUNTY (Existing kept: Embu)
    // =========================================================================
    p2Town('Embu', 'Runyenjes', { source: 'KNBS_CENSUS_2019', type: 'municipality' }),
    p2Town('Embu', 'Siakago', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Embu', 'Ishiara', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Embu', 'Kiritiri', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Embu', 'Manyatta', { alt: ['Manyatta Embu'], desc: 'Manyatta centre in Embu County (distinct from Kisumu and Marsabit Manyatta).' }),
    p2Town('Embu', 'Kianjokoma', { type: 'trading_centre' }),
    p2Town('Embu', 'Gachoka', { type: 'ward_locality' }),
    p2Town('Embu', 'Karurumo', { type: 'trading_centre' }),
    p2Town('Embu', 'Kanja', { type: 'ward_locality' }),
    p2Town('Embu', 'Mwea', { alt: ['Mwea Embu'], type: 'ward_locality', desc: 'Mwea ward locality in Embu County (distinct from Mwea in Kirinyaga County).' }),
    p2Town('Embu', 'Kyeni', { type: 'ward_locality' }),
    p2Town('Embu', 'Nembure', { type: 'ward_locality' }),
    p2Town('Embu', 'Nguviu', { type: 'ward_locality' }),
    p2Town('Embu', 'Makima', { type: 'ward_locality' }),

    // =========================================================================
    // 10. KITUI COUNTY (Existing kept: Kitui)
    // =========================================================================
    p2Town('Kitui', 'Mwingi', { source: 'KNBS_CENSUS_2019', type: 'municipality' }),
    p2Town('Kitui', 'Mutomo', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kitui', 'Kyuso', { source: 'COUNTY_DOCUMENT', type: 'urban_centre' }),
    p2Town('Kitui', 'Kabati', { alt: ['Kabati Kitui'], source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Kitui', 'Kwa Vonza', { type: 'trading_centre' }),
    p2Town('Kitui', 'Zombe', { type: 'trading_centre' }),
    p2Town('Kitui', 'Tseikuru', { type: 'trading_centre' }),
    p2Town('Kitui', 'Migwani', { type: 'trading_centre' }),
    p2Town('Kitui', 'Ikutha', { type: 'trading_centre' }),
    p2Town('Kitui', 'Mbitini', { type: 'ward_locality' }),
    p2Town('Kitui', 'Kanyangi', { type: 'ward_locality' }),
    p2Town('Kitui', 'Kanziko', { type: 'ward_locality' }),
    p2Town('Kitui', 'Endau', { type: 'ward_locality' }),
    p2Town('Kitui', 'Nuu', { type: 'ward_locality' }),
    p2Town('Kitui', 'Mutito', { type: 'ward_locality' }),
    p2Town('Kitui', 'Kavisuni', { type: 'trading_centre' }),
    p2Town('Kitui', 'Mutha', { type: 'ward_locality' }),
    p2Town('Kitui', 'Chuluni', { type: 'ward_locality' }),

    // =========================================================================
    // 11. MAKUENI COUNTY (Existing kept: Wote; Emali & Sultan Hamud in boundary review)
    // =========================================================================
    p2Town('Makueni', 'Makindu', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Makueni', 'Kibwezi', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Makueni', 'Mtito Andei', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Makueni', 'Kikima', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Makueni', 'Nunguni', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Makueni', 'Kathonzweni', { type: 'trading_centre' }),
    p2Town('Makueni', 'Tawa', { type: 'trading_centre' }),
    p2Town('Makueni', 'Kalamba', { type: 'ward_locality' }),
    p2Town('Makueni', 'Kasikeu', { type: 'ward_locality' }),
    p2Town('Makueni', 'Kilungu', { type: 'ward_locality' }),
    p2Town('Makueni', 'Mbooni', { type: 'ward_locality' }),
    p2Town('Makueni', 'Kilome', { type: 'ward_locality' }),
    p2Town('Makueni', 'Makueni', { alt: ['Makueni Town'], desc: 'Administrative locality label for Makueni area (county headquarters is Wote).' }),

    // =========================================================================
    // 12. NYANDARUA COUNTY
    // =========================================================================
    p2Town('Nyandarua', 'Ol Kalou', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Nyandarua County.' }),
    p2Town('Nyandarua', 'Mairo Inya', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Nyandarua', 'Engineer', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Nyandarua', 'Ndunyu Njeru', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Nyandarua', 'Njabini', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Nyandarua', 'Ndaragwa', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Nyandarua', 'Ol Joro Orok', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Nyandarua', 'Magumu', { type: 'trading_centre' }),
    p2Town('Nyandarua', 'Kasuku', { type: 'trading_centre' }),
    p2Town('Nyandarua', 'Geta', { type: 'ward_locality' }),
    p2Town('Nyandarua', 'Wanjohi', { type: 'ward_locality' }),
    p2Town('Nyandarua', 'Gwa Kiongo', { type: 'trading_centre' }),
    p2Town('Nyandarua', 'Kipipiri', { type: 'ward_locality' }),
    p2Town('Nyandarua', 'Karau', { type: 'ward_locality' }),
    p2Town('Nyandarua', 'Rurii', { type: 'ward_locality' }),
    p2Town('Nyandarua', 'Gatimu', { type: 'ward_locality' }),
    p2Town('Nyandarua', 'Shamata', { type: 'ward_locality' }),

    // =========================================================================
    // 13. NYERI COUNTY (Existing kept: Nyeri; Nanyuki & Naro Moru in boundary review)
    // =========================================================================
    p2Town('Nyeri', 'Karatina', { source: 'KNBS_CENSUS_2019', type: 'municipality' }),
    p2Town('Nyeri', 'Othaya', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Nyeri', 'Mukurweini', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Nyeri', 'Chaka', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Nyeri', 'Kiganjo', { alt: ['Kiganjo Nyeri'], source: 'COUNTY_DOCUMENT', type: 'trading_centre', desc: 'Kiganjo town in Nyeri County (distinct from Kiganjo locality in Gatundu, Kiambu).' }),
    p2Town('Nyeri', 'Mweiga', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Locality('Nyeri', 'Nyeri', 'Mathari', { type: 'neighbourhood' }),
    p2Locality('Nyeri', 'Nyeri', "Ruring'u", { alt: ['Ruringu'], type: 'neighbourhood' }),
    p2Town('Nyeri', 'Endarasha', { type: 'ward_locality' }),
    p2Town('Nyeri', 'Kieni', { type: 'ward_locality' }),
    p2Town('Nyeri', 'Tetu', { type: 'ward_locality' }),
    p2Locality('Nyeri', 'Nyeri', 'Gakere', { type: 'neighbourhood' }),
    p2Town('Nyeri', 'Aguthi', { type: 'ward_locality' }),
    p2Town('Nyeri', 'Gachatha', { type: 'ward_locality' }),

    // =========================================================================
    // 14. KIRINYAGA COUNTY
    // =========================================================================
    p2Town('Kirinyaga', 'Kerugoya', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Kirinyaga County.' }),
    p2Town('Kirinyaga', 'Wanguru', { alt: ["Wang'uru"], source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kirinyaga', 'Kagio', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kirinyaga', 'Kutus', { source: 'KNBS_CENSUS_2019', type: 'municipality' }),
    p2Town('Kirinyaga', 'Kimbimbi', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Kirinyaga', 'Kianyaga', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Kirinyaga', 'Sagana', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kirinyaga', 'Baricho', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Kirinyaga', 'Kabare', { type: 'ward_locality' }),
    p2Town('Kirinyaga', 'Mwea', { alt: ['Mwea Kirinyaga'], type: 'ward_locality' }),
    p2Town('Kirinyaga', 'Kibirigwi', { type: 'trading_centre' }),
    p2Town('Kirinyaga', 'Karumandi', { type: 'ward_locality' }),
    p2Town('Kirinyaga', 'Mutithi', { type: 'ward_locality' }),
    p2Town('Kirinyaga', 'Tebere', { type: 'ward_locality' }),
    p2Town('Kirinyaga', 'Inoi', { type: 'ward_locality' }),
    p2Town('Kirinyaga', 'Kiangai', { type: 'trading_centre' }),
    p2Town('Kirinyaga', 'Ndia', { type: 'ward_locality' }),
    p2Town('Kirinyaga', 'Gichugu', { type: 'ward_locality' }),

    // =========================================================================
    // 15. MURANG'A COUNTY
    // =========================================================================
    p2Town("Murang'a", "Murang'a Town", { alt: ["Murang'a", 'Muranga'], source: 'KNBS_CENSUS_2019', type: 'municipality', desc: "County headquarters of Murang'a County." }),
    p2Town("Murang'a", 'Kenol', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town("Murang'a", 'Maragua', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town("Murang'a", 'Kangema', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town("Murang'a", 'Kangari', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town("Murang'a", 'Makuyu', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town("Murang'a", 'Kandara', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town("Murang'a", 'Kigumo', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town("Murang'a", 'Kiriaini', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town("Murang'a", 'Sabasaba', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town("Murang'a", 'Kahuro', { type: 'ward_locality' }),
    p2Town("Murang'a", 'Githumu', { type: 'trading_centre' }),
    p2Town("Murang'a", 'Ithanga', { type: 'ward_locality' }),
    p2Town("Murang'a", 'Nginda', { type: 'ward_locality' }),
    p2Town("Murang'a", 'Gatura', { type: 'ward_locality' }),
    p2Town("Murang'a", 'Kirwara', { type: 'trading_centre' }),
    p2Town("Murang'a", 'Kiharu', { type: 'ward_locality' }),
    p2Town("Murang'a", 'Kamahuha', { type: 'ward_locality' }),
    p2Town("Murang'a", 'Mugoiri', { type: 'ward_locality' }),
    p2Town("Murang'a", 'Kambirwa', { type: 'ward_locality' }),

    // =========================================================================
    // 16. TURKANA COUNTY (Existing kept: Lodwar)
    // =========================================================================
    p2Town('Turkana', 'Kakuma', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Turkana', 'Lokichoggio', { alt: ['Lokichogio'], source: 'KNBS_CENSUS_2019', type: 'border_locality' }),
    p2Town('Turkana', 'Lokichar', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Turkana', 'Kainuk', { type: 'trading_centre' }),
    p2Town('Turkana', 'Kalokol', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Turkana', 'Lorugum', { type: 'trading_centre' }),
    p2Town('Turkana', 'Lokitaung', { type: 'trading_centre' }),
    p2Town('Turkana', 'Katilu', { type: 'trading_centre' }),
    p2Town('Turkana', 'Turkwel', { type: 'ward_locality' }),
    p2Locality('Turkana', 'Lodwar', 'Nakwamekwi', { type: 'neighbourhood' }),
    p2Town('Turkana', 'Lokori', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Turkana', 'Nakwamoru', { type: 'ward_locality' }),
    p2Town('Turkana', 'Kaeris', { type: 'ward_locality' }),
    p2Town('Turkana', 'Kaaleng', { type: 'ward_locality' }),
    p2Locality('Turkana', 'Lodwar', 'Napeikar', { type: 'neighbourhood' }),
    p2Town('Turkana', 'Letea', { type: 'ward_locality' }),

    // =========================================================================
    // 17. WEST POKOT COUNTY
    // =========================================================================
    p2Town('West Pokot', 'Makutano', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('West Pokot', 'Kapenguria', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of West Pokot County.' }),
    p2Town('West Pokot', 'Ortum', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('West Pokot', 'Chepareria', { source: 'COUNTY_DOCUMENT', type: 'urban_centre' }),
    p2Town('West Pokot', 'Sigor', { alt: ['Sigor West Pokot'], source: 'COUNTY_DOCUMENT', type: 'trading_centre', desc: 'Sigor centre in West Pokot County (distinct from Sigor in Bomet County).' }),
    p2Town('West Pokot', 'Alale', { type: 'ward_locality' }),
    p2Town('West Pokot', 'Kacheliba', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('West Pokot', 'Suam', { type: 'border_locality' }),
    p2Town('West Pokot', 'Lomut', { type: 'ward_locality' }),
    p2Town('West Pokot', 'Kiwawa', { type: 'ward_locality' }),
    p2Town('West Pokot', 'Konyao', { type: 'border_locality' }),
    p2Town('West Pokot', 'Masol', { type: 'ward_locality' }),
    p2Town('West Pokot', 'Weiwei', { type: 'ward_locality' }),
    p2Town('West Pokot', 'Lelan', { type: 'ward_locality' }),
    p2Town('West Pokot', 'Sekerr', { type: 'ward_locality' }),

    // =========================================================================
    // 18. SAMBURU COUNTY
    // =========================================================================
    p2Town('Samburu', 'Maralal', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Samburu County.' }),
    p2Town('Samburu', "Archer's Post", { alt: ['Archers Post'], source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Samburu', 'Wamba', { source: 'COUNTY_DOCUMENT', type: 'urban_centre' }),
    p2Town('Samburu', 'Baragoi', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Samburu', 'South Horr', { type: 'trading_centre' }),
    p2Town('Samburu', 'Kisima', { type: 'trading_centre' }),
    p2Town('Samburu', 'Suguta Marmar', { type: 'trading_centre' }),
    p2Town('Samburu', 'Lodokejek', { type: 'ward_locality' }),
    p2Town('Samburu', 'Lorroki', { type: 'ward_locality' }),
    p2Town('Samburu', 'Sereolipi', { type: 'trading_centre' }),
    p2Town('Samburu', 'Waso', { type: 'ward_locality' }),
    p2Town('Samburu', 'Tuum', { type: 'trading_centre' }),
    p2Town('Samburu', 'Loosuk', { type: 'ward_locality' }),
    p2Town('Samburu', 'Marti', { type: 'trading_centre' }),
    p2Town('Samburu', 'Poro', { type: 'ward_locality' }),

    // =========================================================================
    // 19. ELGEYO-MARAKWET COUNTY
    // =========================================================================
    p2Town('Elgeyo-Marakwet', 'Iten', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Elgeyo-Marakwet County.' }),
    p2Town('Elgeyo-Marakwet', 'Kapsowar', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Elgeyo-Marakwet', 'Tambach', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Elgeyo-Marakwet', 'Chepkorio', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Elgeyo-Marakwet', 'Chesoi', { type: 'trading_centre' }),
    p2Town('Elgeyo-Marakwet', 'Tot', { type: 'trading_centre' }),
    p2Town('Elgeyo-Marakwet', 'Chebiemit', { type: 'trading_centre' }),
    p2Town('Elgeyo-Marakwet', 'Kapcherop', { type: 'trading_centre' }),
    p2Town('Elgeyo-Marakwet', 'Flax', { type: 'trading_centre' }),
    p2Town('Elgeyo-Marakwet', 'Metkei', { type: 'ward_locality' }),
    p2Town('Elgeyo-Marakwet', 'Arror', { type: 'ward_locality' }),
    p2Town('Elgeyo-Marakwet', 'Kaptarakwa', { type: 'ward_locality' }),
    p2Town('Elgeyo-Marakwet', 'Kamwosor', { type: 'trading_centre' }),
    p2Town('Elgeyo-Marakwet', 'Kendur', { type: 'ward_locality' }),
    p2Town('Elgeyo-Marakwet', 'Soy North', { type: 'ward_locality' }),

    // =========================================================================
    // 20. NANDI COUNTY
    // =========================================================================
    p2Town('Nandi', 'Kapsabet', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Nandi County.' }),
    p2Town('Nandi', 'Nandi Hills', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Nandi', 'Mosoriot', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Nandi', 'Lessos', { type: 'trading_centre' }),
    p2Town('Nandi', 'Kabiyet', { type: 'trading_centre' }),
    p2Town('Nandi', 'Tinderet', { type: 'ward_locality' }),
    p2Town('Nandi', 'Chepterwai', { type: 'ward_locality' }),
    p2Locality('Nandi', 'Kapsabet', 'Baraton', { type: 'ward_locality' }),
    p2Town('Nandi', 'Kilibwoni', { type: 'ward_locality' }),
    p2Town('Nandi', 'Kaptumo', { type: 'ward_locality' }),
    p2Town('Nandi', 'Kobujoi', { type: 'trading_centre' }),
    p2Town('Nandi', 'Ndalat', { type: 'ward_locality' }),
    p2Town('Nandi', 'Sarora', { type: 'ward_locality' }),
    p2Town('Nandi', 'Kipkaren', { alt: ['Kipkaren Nandi'], desc: 'Kipkaren locality in Nandi County (distinct from Kipkaren estate in Eldoret).' }),
    p2Town('Nandi', 'Aldai', { type: 'ward_locality' }),

    // =========================================================================
    // 21. BARINGO COUNTY (Mogotio placed in boundary review)
    // =========================================================================
    p2Town('Baringo', 'Kabarnet', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Baringo County.' }),
    p2Town('Baringo', 'Eldama Ravine', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Baringo', 'Marigat', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Baringo', 'Kabartonjo', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Baringo', 'Tenges', { type: 'trading_centre' }),
    p2Town('Baringo', 'Kipsaraman', { type: 'trading_centre' }),
    p2Town('Baringo', 'Chemolingot', { type: 'trading_centre' }),
    p2Town('Baringo', 'Loruk', { type: 'trading_centre' }),
    p2Town('Baringo', 'Barwessa', { type: 'ward_locality' }),
    p2Town('Baringo', 'Nginyang', { type: 'trading_centre' }),
    p2Town('Baringo', 'Maji Mazuri', { type: 'trading_centre' }),
    p2Town('Baringo', 'Timboroa', { type: 'trading_centre' }),
    p2Town('Baringo', 'Kimalel', { type: 'ward_locality' }),
    p2Town('Baringo', 'Sandai', { type: 'ward_locality' }),

    // =========================================================================
    // 22. LAIKIPIA COUNTY (Existing kept: Nanyuki; Naro Moru in boundary review)
    // =========================================================================
    p2Town('Laikipia', 'Nyahururu', { source: 'KNBS_CENSUS_2019', type: 'municipality' }),
    p2Town('Laikipia', 'Rumuruti', { source: 'KNBS_CENSUS_2019', type: 'urban_centre', desc: 'County headquarters of Laikipia County.' }),
    p2Town('Laikipia', 'Doldol', { alt: ['Dol Dol'], source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Laikipia', 'Kinamba', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Laikipia', 'Naibor', { type: 'trading_centre' }),
    p2Town('Laikipia', 'Matanya', { type: 'trading_centre' }),
    p2Town('Laikipia', 'Ol Moran', { type: 'trading_centre' }),
    p2Town('Laikipia', 'Lamuria', { type: 'trading_centre' }),
    p2Town('Laikipia', 'Sipili', { type: 'trading_centre' }),
    p2Town('Laikipia', 'Marmanet', { type: 'ward_locality' }),
    p2Town('Laikipia', 'Ngobit', { type: 'ward_locality' }),
    p2Town('Laikipia', 'Ngarua', { type: 'ward_locality' }),
    p2Town('Laikipia', 'Segera', { type: 'ward_locality' }),
    p2Town('Laikipia', 'Umande', { type: 'ward_locality' }),

    // =========================================================================
    // 23. NAROK COUNTY (Existing kept: Narok)
    // =========================================================================
    p2Town('Narok', 'Kilgoris', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Narok', 'Lolgorian', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Narok', 'Ololulunga', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Narok', 'Nairagie Ngare', { type: 'trading_centre' }),
    p2Town('Narok', 'Suswa', { type: 'trading_centre' }),
    p2Town('Narok', 'Mulot', { alt: ['Mulot Narok'], type: 'border_locality', desc: 'Mulot trade corridor locality on Narok side (also listed in Bomet corridor).' }),
    p2Town('Narok', 'Ntulele', { type: 'trading_centre' }),
    p2Town('Narok', 'Ewaso Ngiro', { type: 'trading_centre' }),
    p2Town('Narok', 'Sekenani', { type: 'trading_centre' }),
    p2Town('Narok', 'Emurua Dikirr', { type: 'ward_locality' }),
    p2Town('Narok', 'Oloolaimutia', { type: 'trading_centre' }),
    p2Town('Narok', 'Angata Barikoi', { type: 'ward_locality' }),
    p2Town('Narok', 'Rotian', { type: 'ward_locality' }),
    p2Town('Narok', 'Mara Rianta', { type: 'trading_centre' }),

    // =========================================================================
    // 24. KERICHO COUNTY (Existing kept: Kericho; Sondu retained in Kisumu + boundary review)
    // =========================================================================
    p2Town('Kericho', 'Litein', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Locality('Kericho', 'Kericho', 'Brooke Bond', { type: 'neighbourhood', desc: 'Brooke / tea estate locality near Kericho Town.' }),
    p2Town('Kericho', 'Londiani', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kericho', 'Kipkelion', { source: 'COUNTY_DOCUMENT', type: 'urban_centre' }),
    p2Town('Kericho', 'Fort Ternan', { type: 'trading_centre' }),
    p2Town('Kericho', 'Kapsoit', { type: 'trading_centre' }),
    p2Town('Kericho', 'Ainamoi', { type: 'ward_locality' }),
    p2Town('Kericho', 'Sosiot', { type: 'trading_centre' }),
    p2Town('Kericho', 'Chepseon', { type: 'trading_centre' }),
    p2Town('Kericho', 'Sigowet', { type: 'ward_locality' }),
    p2Town('Kericho', 'Kabianga', { type: 'ward_locality' }),
    p2Town('Kericho', 'Chilchila', { type: 'ward_locality' }),
    p2Town('Kericho', 'Kunyak', { type: 'ward_locality' }),
    p2Town('Kericho', 'Kipsitet', { type: 'trading_centre' }),

    // =========================================================================
    // 25. BOMET COUNTY (Chebilat placed in boundary review)
    // =========================================================================
    p2Town('Bomet', 'Bomet Town', { alt: ['Bomet'], source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Bomet County.' }),
    p2Town('Bomet', 'Sotik', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Bomet', 'Longisa', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Bomet', 'Mulot', { alt: ['Mulot Bomet'], type: 'border_locality', desc: 'Mulot trade corridor locality on Bomet side (also listed in Narok corridor).' }),
    p2Town('Bomet', 'Kaplong', { type: 'trading_centre' }),
    p2Town('Bomet', 'Silibwet', { type: 'ward_locality' }),
    p2Town('Bomet', 'Mogogosiek', { type: 'trading_centre' }),
    p2Town('Bomet', 'Sigor', { alt: ['Sigor Bomet'], type: 'ward_locality', desc: 'Sigor centre in Bomet County (distinct from Sigor in West Pokot County).' }),
    p2Town('Bomet', 'Konoin', { type: 'ward_locality' }),
    p2Town('Bomet', 'Ndanai', { type: 'trading_centre' }),
    p2Town('Bomet', 'Chebunyo', { type: 'trading_centre' }),
    p2Town('Bomet', 'Chepalungu', { type: 'ward_locality' }),
    p2Town('Bomet', 'Kembu', { type: 'ward_locality' }),
    p2Town('Bomet', 'Boito', { type: 'ward_locality' }),
    p2Town('Bomet', 'Siongiroi', { type: 'ward_locality' }),

    // =========================================================================
    // 26. VIHIGA COUNTY
    // =========================================================================
    p2Town('Vihiga', 'Mbale', { source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Vihiga County.' }),
    p2Town('Vihiga', 'Luanda', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Vihiga', 'Chavakali', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Vihiga', 'Majengo', { alt: ['Majengo Vihiga'], source: 'COUNTY_DOCUMENT', type: 'trading_centre', desc: 'Majengo town in Vihiga County (distinct from Nairobi and Mombasa Majengo).' }),
    p2Town('Vihiga', 'Hamisi', { type: 'ward_locality' }),
    p2Town('Vihiga', 'Serem', { type: 'trading_centre' }),
    p2Town('Vihiga', 'Kilingili', { type: 'trading_centre' }),
    p2Town('Vihiga', 'Ebusiratsi', { type: 'trading_centre' }),
    p2Town('Vihiga', 'Mudete', { type: 'trading_centre' }),
    p2Town('Vihiga', 'Gisambai', { type: 'ward_locality' }),
    p2Town('Vihiga', 'Shamakhokho', { type: 'trading_centre' }),
    p2Town('Vihiga', 'Maragoli', { type: 'ward_locality' }),
    p2Town('Vihiga', 'Emuhaya', { type: 'ward_locality' }),
    p2Town('Vihiga', 'Vokoli', { type: 'ward_locality' }),
    p2Town('Vihiga', 'Jepkoyai', { type: 'ward_locality' }),

    // =========================================================================
    // 27. BUSIA COUNTY (Existing kept: Busia)
    // =========================================================================
    p2Town('Busia', 'Malaba', { source: 'KNBS_CENSUS_2019', type: 'border_locality' }),
    p2Town('Busia', 'Port Victoria', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Busia', 'Nambale', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Busia', 'Funyula', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Busia', 'Butula', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Busia', 'Bumala', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Busia', 'Amukura', { type: 'trading_centre' }),
    p2Town('Busia', 'Sio Port', { type: 'trading_centre' }),
    p2Town('Busia', 'Matayos', { type: 'ward_locality' }),
    p2Town('Busia', 'Budalangi', { type: 'ward_locality' }),
    p2Town('Busia', 'Angurai', { type: 'ward_locality' }),
    p2Town('Busia', 'Teso', { type: 'ward_locality' }),
    p2Town('Busia', 'Mayenje', { type: 'ward_locality' }),
    p2Town('Busia', 'Nangina', { type: 'ward_locality' }),
    p2Town('Busia', 'Ruambwa', { type: 'ward_locality' }),

    // =========================================================================
    // 28. SIAYA COUNTY
    // =========================================================================
    p2Town('Siaya', 'Siaya Town', { alt: ['Siaya'], source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Siaya County.' }),
    p2Town('Siaya', 'Bondo', { source: 'KNBS_CENSUS_2019', type: 'municipality' }),
    p2Town('Siaya', 'Usenge', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Siaya', 'Ugunja', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Siaya', 'Sega', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Siaya', 'Yala', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Siaya', 'Ukwala', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Siaya', 'Aram', { type: 'trading_centre' }),
    p2Town('Siaya', 'Madiany', { type: 'trading_centre' }),
    p2Town('Siaya', 'Wagai', { type: 'trading_centre' }),
    p2Town('Siaya', 'Ndori', { type: 'trading_centre' }),
    p2Town('Siaya', 'Asembo', { type: 'ward_locality' }),
    p2Town('Siaya', 'Nyamonye', { type: 'trading_centre' }),
    p2Town('Siaya', 'Bar Olengo', { type: 'trading_centre' }),
    p2Town('Siaya', 'Rarieda', { type: 'ward_locality' }),

    // =========================================================================
    // 29. HOMA BAY COUNTY (Existing kept: Homa Bay; "Kendu" merged as alias of Kendu Bay)
    // =========================================================================
    p2Town('Homa Bay', 'Oyugis', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Homa Bay', 'Mbita', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Homa Bay', 'Sindo', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Homa Bay', 'Kendu Bay', { alt: ['Kendu'], source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Homa Bay', 'Rodi Kopany', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Homa Bay', 'Ndhiwa', { source: 'COUNTY_DOCUMENT', type: 'urban_centre' }),
    p2Town('Homa Bay', 'Magunga', { type: 'trading_centre' }),
    p2Town('Homa Bay', 'Kosele', { type: 'trading_centre' }),
    p2Town('Homa Bay', 'Kabondo', { type: 'ward_locality' }),
    p2Town('Homa Bay', 'Rangwe', { type: 'trading_centre' }),
    p2Town('Homa Bay', 'Suba', { type: 'ward_locality' }),
    p2Locality('Homa Bay', 'Sindo', 'Nyandiwa Beach', { alt: ['Nyandiwa'], type: 'trading_centre' }),
    p2Town('Homa Bay', 'Kanyada', { type: 'ward_locality' }),
    p2Town('Homa Bay', 'Lwanda', { alt: ['Lwanda Homa Bay'], type: 'ward_locality', desc: 'Lwanda locality in Homa Bay County (distinct from Lwanda in Migori and Luanda in Vihiga).' }),

    // =========================================================================
    // 30. MIGORI COUNTY (Existing kept: Migori)
    // =========================================================================
    p2Town('Migori', 'Isebania', { source: 'KNBS_CENSUS_2019', type: 'border_locality' }),
    p2Town('Migori', 'Kehancha', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Migori', 'Rongo', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Migori', 'Awendo', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Migori', 'Sori', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Migori', 'Uriri', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Migori', 'Macalder', { type: 'trading_centre' }),
    p2Town('Migori', 'Muhuru Bay', { type: 'border_locality' }),
    p2Town('Migori', 'Nyatike', { type: 'ward_locality' }),
    p2Town('Migori', 'Mikei', { type: 'trading_centre' }),
    p2Town('Migori', 'Lwanda', { alt: ['Lwanda Migori'], type: 'ward_locality' }),
    p2Town('Migori', 'Rapogi', { type: 'trading_centre' }),
    p2Town('Migori', 'Mabera', { type: 'ward_locality' }),
    p2Town('Migori', 'Kegonga', { type: 'trading_centre' }),
    p2Town('Migori', 'Got Kachola', { type: 'ward_locality' }),

    // =========================================================================
    // 31. KISII COUNTY (Existing kept: Kisii; Keroka in boundary review)
    // =========================================================================
    p2Town('Kisii', 'Suneka', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kisii', 'Ogembo', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Kisii', 'Nyamache', { source: 'COUNTY_DOCUMENT', type: 'urban_centre' }),
    p2Town('Kisii', 'Marani', { type: 'trading_centre' }),
    p2Town('Kisii', 'Etago', { type: 'ward_locality' }),
    p2Town('Kisii', 'Gucha', { type: 'ward_locality' }),
    p2Town('Kisii', 'Gucha South', { type: 'ward_locality' }),
    p2Town('Kisii', 'Kenyenya', { type: 'trading_centre' }),
    p2Town('Kisii', 'Tabaka', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Kisii', 'Mosocho', { type: 'trading_centre' }),
    p2Town('Kisii', 'Nyamarambe', { type: 'trading_centre' }),
    p2Town('Kisii', 'Kegogi', { type: 'ward_locality' }),
    p2Town('Kisii', 'Magena', { type: 'trading_centre' }),
    p2Town('Kisii', 'Ikonge', { type: 'trading_centre' }),

    // =========================================================================
    // 32. NYAMIRA COUNTY (Keroka in boundary review)
    // =========================================================================
    p2Town('Nyamira', 'Nyamira Town', { alt: ['Nyamira'], source: 'KNBS_CENSUS_2019', type: 'municipality', desc: 'County headquarters of Nyamira County.' }),
    p2Town('Nyamira', 'Nyansiongo', { source: 'KNBS_CENSUS_2019', type: 'urban_centre' }),
    p2Town('Nyamira', 'Manga', { source: 'COUNTY_DOCUMENT', type: 'trading_centre' }),
    p2Town('Nyamira', 'Kijauri', { type: 'trading_centre' }),
    p2Town('Nyamira', 'Kebirigo', { type: 'trading_centre' }),
    p2Town('Nyamira', 'Borabu', { type: 'ward_locality' }),
    p2Town('Nyamira', 'Ekerenyo', { type: 'trading_centre' }),
    p2Town('Nyamira', 'Magombo', { type: 'ward_locality' }),
    p2Town('Nyamira', 'Nyamaiya', { type: 'ward_locality' }),
    p2Town('Nyamira', 'Nyamusi', { type: 'ward_locality' }),
    p2Town('Nyamira', 'Miruka', { type: 'trading_centre' }),
    p2Town('Nyamira', 'Bonyunyu', { type: 'ward_locality' }),
    p2Town('Nyamira', 'Gesima', { type: 'ward_locality' }),
    p2Town('Nyamira', 'Rigoma', { type: 'ward_locality' }),
    p2Town('Nyamira', 'Bosamaro', { type: 'ward_locality' }),

    // =========================================================================
    // UNRESOLVED CROSS-COUNTY BOUNDARY-REVIEW QUEUE (publicDisplay: false)
    // Prevents incorrect appearance in county-specific public dropdowns/filters
    // until an administrator confirms the county parent using evidence.
    // =========================================================================
    p2BoundaryReviewRecord(
      'Naro Moru',
      ['Nyeri', 'Laikipia'],
      'Naro Moru urban area spans considerations across Nyeri and Laikipia in KNBS urban-centre reporting. Confirm administrative parent county before publishing to public county filters.'
    ),
    p2BoundaryReviewRecord(
      'Keroka',
      ['Nyamira', 'Kisii'],
      'Keroka is associated with both Kisii and Nyamira counties in KNBS 2019 urban-centre records. Kept out of county-specific public filters until confirmed.'
    ),
    p2BoundaryReviewRecord(
      'Chebilat',
      ['Bomet', 'Nyamira'],
      'Chebilat carries a Bomet / Nyamira cross-county designation in KNBS urban-centre reporting. Awaiting administrator confirmation of county parent.'
    ),
    p2BoundaryReviewRecord(
      'Mogotio',
      ['Baringo', 'Nakuru'],
      'Mogotio is identified as a Baringo / Nakuru cross-county centre in KNBS census data. Kept in boundary review until parent county is verified.'
    ),
    p2BoundaryReviewRecord(
      'Emali',
      ['Makueni', 'Kajiado'],
      'Emali spans the Makueni / Kajiado corridor in KNBS reporting. Confirm primary administrative county before exposing publicly.'
    ),
    p2BoundaryReviewRecord(
      'Sultan Hamud',
      ['Makueni', 'Kajiado'],
      'Sultan Hamud sits across Makueni / Kajiado boundary considerations in KNBS reporting. Confirm parent county before publishing.'
    ),
  ];
}
