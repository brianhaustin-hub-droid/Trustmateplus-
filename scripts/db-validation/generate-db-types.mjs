// Generates src/services/contracts/database.types.ts from the ACTUAL validated
// local schema (all migrations applied in PGlite). Not hand-written.
//
// Run: PGLITE_DIR=/tmp/pgtest node scripts/db-validation/generate-db-types.mjs
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT, applyMigrations, createDb } from './harness.mjs';

const SCALAR = {
  uuid: 'string',
  text: 'string',
  char: 'string',
  bpchar: 'string',
  varchar: 'string',
  date: 'string',
  time: 'string',
  timetz: 'string',
  timestamp: 'string',
  timestamptz: 'string',
  int2: 'number',
  int4: 'number',
  int8: 'number',
  numeric: 'number',
  float4: 'number',
  float8: 'number',
  bool: 'boolean',
  json: 'Json',
  jsonb: 'Json',
  inet: 'string',
  bytea: 'string',
};

function mapType(column, enumNames) {
  const udt = column.udt_name;
  if (udt.startsWith('_')) {
    const inner = udt.slice(1);
    const innerType = enumNames.has(inner)
      ? `Database["public"]["Enums"]["${inner}"]`
      : SCALAR[inner] ?? 'unknown';
    return `${innerType}[]`;
  }
  if (enumNames.has(udt)) return `Database["public"]["Enums"]["${udt}"]`;
  return SCALAR[udt] ?? 'unknown';
}

const db = await createDb();
try {
  await applyMigrations(db);

  const enumRows = (
    await db.query(`
      select t.typname as name,
             array_agg(e.enumlabel order by e.enumsortorder) as labels
      from pg_type t
      join pg_enum e on e.enumtypid = t.oid
      join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public'
      group by t.typname
      order by t.typname
    `)
  ).rows;
  const enumNames = new Set(enumRows.map((r) => r.name));

  const columns = (
    await db.query(`
      select table_name, column_name, udt_name, is_nullable, column_default, is_identity, is_generated
      from information_schema.columns
      where table_schema = 'public'
      order by table_name, ordinal_position
    `)
  ).rows;

  const byTable = new Map();
  for (const col of columns) {
    if (!byTable.has(col.table_name)) byTable.set(col.table_name, []);
    byTable.get(col.table_name).push(col);
  }

  const tableNames = [...byTable.keys()].sort();

  const lines = [];
  lines.push('// ============================================================================');
  lines.push('// TrustMatePlus — Generated database types');
  lines.push('// GENERATED from the validated local Supabase schema (migrations 0001-0011).');
  lines.push('// Regenerate with: node scripts/db-validation/generate-db-types.mjs');
  lines.push('// Do not edit by hand. Application-facing UI types stay in src/types/index.ts.');
  lines.push('// ============================================================================');
  lines.push('');
  lines.push('export type Json =');
  lines.push('  | string');
  lines.push('  | number');
  lines.push('  | boolean');
  lines.push('  | null');
  lines.push('  | { [key: string]: Json | undefined }');
  lines.push('  | Json[];');
  lines.push('');
  lines.push('export interface Database {');
  lines.push('  public: {');
  lines.push('    Tables: {');
  for (const table of tableNames) {
    const cols = byTable.get(table);
    lines.push(`      ${table}: {`);
    lines.push('        Row: {');
    for (const col of cols) {
      const base = mapType(col, enumNames);
      const nullable = col.is_nullable === 'YES';
      lines.push(`          ${col.column_name}: ${base}${nullable ? ' | null' : ''};`);
    }
    lines.push('        };');
    lines.push('        Insert: {');
    for (const col of cols) {
      const base = mapType(col, enumNames);
      const nullable = col.is_nullable === 'YES';
      const optional =
        nullable || col.column_default !== null || col.is_identity === 'YES' || col.is_generated === 'ALWAYS';
      const valueType = `${base}${nullable ? ' | null' : ''}`;
      lines.push(`          ${col.column_name}${optional ? '?' : ''}: ${valueType};`);
    }
    lines.push('        };');
    lines.push('        Update: {');
    for (const col of cols) {
      const base = mapType(col, enumNames);
      const nullable = col.is_nullable === 'YES';
      lines.push(`          ${col.column_name}?: ${base}${nullable ? ' | null' : ''};`);
    }
    lines.push('        };');
    lines.push('        Relationships: [];');
    lines.push('      };');
  }
  lines.push('    };');
  lines.push('    Views: {};');
  lines.push('    Functions: {};');
  lines.push('    Enums: {');
  for (const e of enumRows) {
    lines.push(`      ${e.name}: ${e.labels.map((l) => `'${l}'`).join(' | ')};`);
  }
  lines.push('    };');
  lines.push('    CompositeTypes: {};');
  lines.push('  };');
  lines.push('}');
  lines.push('');
  lines.push('export type PublicSchema = Database["public"];');
  lines.push('export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];');
  lines.push('export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];');
  lines.push('export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];');
  lines.push('export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];');
  lines.push('');

  const outPath = path.join(PROJECT_ROOT, 'src/services/contracts/database.types.ts');
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log(
    `Generated ${path.relative(PROJECT_ROOT, outPath)}: ${tableNames.length} tables, ${enumRows.length} enums`
  );
} finally {
  await db.close();
}
