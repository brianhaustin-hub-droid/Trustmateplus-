/**
 * Generates supabase/migrations/0010_seed_locations.sql from the existing
 * TrustMatePlus location dataset (src/data/kenyaLocations.ts).
 *
 * Run: bun run scripts/export-locations-sql.ts
 * The generated SQL is idempotent (ON CONFLICT (id) DO NOTHING) and preserves
 * the existing location identifiers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildKenyaSeedLocations } from '../src/data/kenyaLocations';

const sqlString = (value: string | null | undefined): string => {
  if (value === null || value === undefined) return 'null';
  return `'${String(value).replace(/'/g, "''")}'`;
};

const sqlTextArray = (values: string[]): string => {
  if (!values || values.length === 0) return `'{}'::text[]`;
  return `array[${values.map((v) => sqlString(v)).join(', ')}]::text[]`;
};

const sqlBool = (value: boolean | undefined, fallback = false): string =>
  value === undefined ? (fallback ? 'true' : 'false') : value ? 'true' : 'false';

const sqlNum = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? 'null' : String(value);

const nodes = buildKenyaSeedLocations();
const byId = new Map(nodes.map((n) => [n.id, n]));
if (byId.size !== nodes.length) {
  const seen = new Set<string>();
  const dupes = nodes.filter((n) => (seen.has(n.id) ? true : (seen.add(n.id), false)));
  throw new Error(`Duplicate location IDs found: ${dupes.map((d) => d.id).join(', ')}`);
}

const missingParents = nodes.filter((n) => n.parentId && !byId.has(n.parentId));
if (missingParents.length > 0) {
  throw new Error(
    `Locations with missing parent IDs: ${missingParents.map((n) => `${n.id}->${n.parentId}`).join(', ')}`
  );
}

const order: Record<string, number> = { county: 0, town: 1, neighbourhood: 2 };
const sorted = [...nodes].sort((a, b) => order[a.level] - order[b.level]);

const columns = [
  'id',
  'parent_id',
  'county_id',
  'name',
  'country',
  'county',
  'town',
  'neighbourhood',
  'level',
  'location_type',
  'alternate_names',
  'latitude',
  'longitude',
  'coordinate_source',
  'source_classification',
  'review_status',
  'boundary_review',
  'approximate_location',
  'description',
  'map_visible',
  'public_display',
  'is_active',
  'created_at',
  'updated_at',
];

const valueRows = sorted.map((n) => {
  return `(
  ${sqlString(n.id)},
  ${sqlString(n.parentId)},
  ${sqlString(n.countyId)},
  ${sqlString(n.name)},
  ${sqlString(n.country)},
  ${sqlString(n.county)},
  ${sqlString(n.town)},
  ${sqlString(n.neighbourhood)},
  ${sqlString(n.level)},
  ${sqlString(n.locationType ?? null)},
  ${sqlTextArray(n.alternateNames)},
  ${sqlNum(n.latitude)},
  ${sqlNum(n.longitude)},
  ${sqlString(n.coordinateSource)},
  ${sqlString(n.sourceClassification ?? null)},
  ${sqlString(n.reviewStatus ?? 'approved')},
  ${n.boundaryReview ? `${sqlString(JSON.stringify(n.boundaryReview))}::jsonb` : 'null'},
  ${sqlBool(n.approximateLocation, true)},
  ${sqlString(n.description ?? null)},
  ${sqlBool(n.mapVisible, false)},
  ${sqlBool(n.publicDisplay, true)},
  ${sqlBool(n.isActive, true)},
  ${sqlString(n.createdAt)}::timestamptz,
  ${sqlString(n.updatedAt)}::timestamptz
)`;
});

const header = `-- ============================================================================
-- TrustMatePlus — 0010 Seed Kenyan locations (${sorted.length} records)
-- GENERATED FILE. Source: src/data/kenyaLocations.ts (buildKenyaSeedLocations)
-- Regenerate: bun run scripts/export-locations-sql.ts
-- Idempotent: existing identifiers and admin edits are preserved.
-- Hierarchy: Country -> County -> Town/City -> Neighbourhood.
-- ============================================================================

insert into public.locations (${columns.join(', ')})
values
${valueRows.join(',\n')}
on conflict (id) do nothing;
`;

const outPath = path.resolve(import.meta.dir ?? process.cwd(), '../supabase/migrations/0010_seed_locations.sql');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, header, 'utf8');

const levelCounts = sorted.reduce<Record<string, number>>((acc, n) => {
  acc[n.level] = (acc[n.level] || 0) + 1;
  return acc;
}, {});
console.log(
  `Wrote ${sorted.length} locations to ${path.relative(process.cwd(), outPath)} ` +
    `(counties: ${levelCounts.county || 0}, towns: ${levelCounts.town || 0}, neighbourhoods: ${levelCounts.neighbourhood || 0})`
);
