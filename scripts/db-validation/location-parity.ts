// Verifies that the generated SQL seed matches the source location dataset
// exactly (IDs, hierarchy, alternate names, coordinates, review flags).
// Run: bun run scripts/db-validation/location-parity.ts
import fs from 'node:fs';
import path from 'node:path';
import { buildKenyaSeedLocations } from '../../src/data/kenyaLocations';

const source = buildKenyaSeedLocations();
const sqlPath = path.resolve(import.meta.dir, '../../supabase/migrations/0010_seed_locations.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

// Extract tuples in the generated VALUES block.
const tableRows: string[][] = [];
const start = sql.indexOf('values\n') + 'values\n'.length;
const end = sql.lastIndexOf('\non conflict');
for (const rawLine of sql.slice(start, end).split('\n')) {
  const line = rawLine.trim();
  if (line === '(') { tableRows.push([]); continue; }
  if (line === ')' || line === ',' || line === '') continue;
  const current = tableRows[tableRows.length - 1];
  if (current) current.push(line.replace(/,$/, ''));
}

const unquote = (v: string) => {
  if (v === 'null') return null;
  const m = v.match(/^'(.*)'$/s);
  return m ? m[1].replace(/''/g, "'") : v;
};
const parseArray = (v: string): string[] => {
  if (v === "'{}'::text[]") return [];
  const m = v.match(/^array\[(.*)\]::text\[\]$/s);
  if (!m) throw new Error(`Unexpected array literal: ${v}`);
  return m[1].split(', ').map((s) => unquote(s.trim()) as string);
};
const parseBoundary = (v: string) => {
  if (v === 'null') return null;
  const m = v.match(/^'(.*)'::jsonb$/s);
  return m ? JSON.parse(m[1].replace(/''/g, "'")) : v;
};

const rows = tableRows.map((f) => ({
  id: unquote(f[0]),
  parentId: unquote(f[1]),
  countyId: unquote(f[2]),
  name: unquote(f[3]),
  level: unquote(f[8]),
  alternateNames: parseArray(f[10]),
  latitude: f[11] === 'null' ? null : Number(f[11]),
  longitude: f[12] === 'null' ? null : Number(f[12]),
  coordinateSource: unquote(f[13]),
  reviewStatus: unquote(f[15]),
  boundaryReview: parseBoundary(f[16]),
  publicDisplay: f[20] === 'true',
  mapVisible: f[19] === 'true',
}));

const problems: string[] = [];
if (rows.length !== source.length) problems.push(`row count sql=${rows.length} source=${source.length}`);
if (rows.length !== 914) problems.push(`expected 914 rows, got ${rows.length}`);

const sqlById = new Map(rows.map((r) => [r.id!, r]));
if (sqlById.size !== rows.length) problems.push('duplicate IDs in SQL');
const sourceById = new Map(source.map((s) => [s.id, s]));

for (const s of source) {
  const r = sqlById.get(s.id);
  if (!r) { problems.push(`missing in SQL: ${s.id}`); continue; }
  if (r.parentId !== s.parentId) problems.push(`parent mismatch ${s.id}`);
  if (r.countyId !== s.countyId) problems.push(`county mismatch ${s.id}`);
  if (r.name !== s.name) problems.push(`name mismatch ${s.id}`);
  if (r.level !== s.level) problems.push(`level mismatch ${s.id}`);
  if (JSON.stringify(r.alternateNames) !== JSON.stringify(s.alternateNames)) problems.push(`aliases mismatch ${s.id}`);
  if (r.latitude !== s.latitude || r.longitude !== s.longitude) problems.push(`coords mismatch ${s.id}`);
  if (r.latitude === null && r.coordinateSource !== 'unset') problems.push(`null coord source mismatch ${s.id}`);
  if (r.reviewStatus !== (s.reviewStatus ?? 'approved')) problems.push(`review mismatch ${s.id}`);
  if (JSON.stringify(r.boundaryReview) !== JSON.stringify(s.boundaryReview ?? null)) problems.push(`boundary mismatch ${s.id}`);
  if (r.publicDisplay !== s.publicDisplay) problems.push(`publicDisplay mismatch ${s.id}`);
  if (r.mapVisible !== s.mapVisible) problems.push(`mapVisible mismatch ${s.id}`);
}
for (const r of rows) if (!sourceById.has(r.id!)) problems.push(`extra in SQL: ${r.id}`);

const levels = rows.reduce<Record<string, number>>((acc, r) => {
  acc[r.level!] = (acc[r.level!] || 0) + 1;
  return acc;
}, {});
const boundaryRows = rows.filter((r) => r.boundaryReview !== null).length;
const parentlessReview = rows.filter((r) => r.level !== 'county' && r.parentId === null).length;
const altRows = rows.filter((r) => r.alternateNames.length > 0).length;
const nullCoordRows = rows.filter((r) => r.latitude === null && r.longitude === null).length;

console.log(JSON.stringify({
  sqlRows: rows.length,
  levels,
  boundaryRows,
  parentlessReview,
  alternateNameRows: altRows,
  nullCoordinateRows: nullCoordRows,
  problems: problems.length,
}, null, 2));
if (problems.length > 0) {
  console.error(problems.slice(0, 20).join('\n'));
  process.exit(1);
}
