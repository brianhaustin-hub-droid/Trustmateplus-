// Local-only SQL validation harness using PGlite (PostgreSQL in WASM).
// Mocks the small part of the Supabase auth schema and roles that our
// migrations depend on. It NEVER connects to any remote database.
//
// PGlite is an optional local tool (not a project dependency). Install it
// outside the project, for example:  npm install --prefix /tmp/pgtest @electric-sql/pglite
// Then run:  PGLITE_DIR=/tmp/pgtest node scripts/db-validation/run-validation.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(here, '../..');
export const MIGRATIONS_DIR = path.join(PROJECT_ROOT, 'supabase/migrations');

const pgliteDir = process.env.PGLITE_DIR || '/tmp/pgtest';
const requirePglite = createRequire(path.join(pgliteDir, 'package.json'));
const { PGlite } = requirePglite('@electric-sql/pglite');

export async function createDb() {
  const db = new PGlite();
  await db.exec(`
    create schema if not exists auth;
    create table auth.users (
      id uuid primary key,
      email text,
      phone text,
      raw_user_meta_data jsonb default '{}'::jsonb,
      raw_app_meta_data jsonb default '{}'::jsonb,
      email_confirmed_at timestamptz,
      created_at timestamptz default now()
    );
    create table auth.sessions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      created_at timestamptz default now()
    );
    create or replace function auth.uid() returns uuid
      language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
    create or replace function auth.role() returns text
      language sql stable as $$
        select nullif(current_setting('request.jwt.claim.role', true), '')
      $$;
    do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
    grant usage on schema public to anon, authenticated, service_role;
    grant usage on schema auth to anon, authenticated, service_role;
    grant select on auth.users to service_role;
    -- Mimic Supabase default privileges: new objects created in public get
    -- grants for anon/authenticated/service_role. Explicit REVOKE statements in
    -- migrations must then remove the ones we do not want.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `);
  return db;
}

export function migrationFiles() {
  return fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
}

export async function applyMigrations(db) {
  const applied = [];
  for (const file of migrationFiles()) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const started = Date.now();
    try {
      await db.exec(sql);
      applied.push({ file, ms: Date.now() - started });
    } catch (err) {
      console.error(`FAILED MIGRATION: ${file}`);
      console.error(err.message);
      throw err;
    }
  }
  // Default privileges above already apply to objects created by migrations.
  // Do NOT re-grant functions here: explicit REVOKE statements must hold.
  return applied;
}

/** Switches the session to a role and sets JWT-like claims. */
export async function actAs(db, role, userId = null) {
  await db.query('reset role');
  await db.query(`select set_config('request.jwt.claim.role', $1, false)`, [role]);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  await db.exec(`set role ${role}`);
}

export async function actAsOwner(db) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.role', 'service_role', false)`);
  await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
}

export async function actAsAnon(db) {
  await actAs(db, 'anon', null);
}
