# Local database validation harness

This folder contains local-only validation scripts for the TrustMatePlus
Supabase migrations. They use PGlite (PostgreSQL compiled to WebAssembly) so
the SQL can run without Docker or a hosted Supabase project. They never
connect to a remote database.

PGlite is NOT a project dependency. Install it outside the project:

```bash
mkdir -p /tmp/pgtest && npm install --prefix /tmp/pgtest @electric-sql/pglite
PGLITE_DIR=/tmp/pgtest node scripts/db-validation/run-validation.mjs
```

The harness mocks only the Supabase pieces used by the migrations:

- `auth.users` table
- `auth.uid()` and `auth.role()` reading `request.jwt.claim.*`
- `anon`, `authenticated`, and `service_role` roles
- Supabase-style table/sequence/function grants

It does not replace a real `supabase db lint` or hosted RLS check. Run the same
checks against a staging Supabase project before production.
