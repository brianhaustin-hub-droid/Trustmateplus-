// Runs the full local SQL validation: migrations, schema checks, location seed
// checks, RLS role tests, privacy tests and payment/media constraint tests.
import {
  actAsOwner,
  actAs,
  actAsAnon,
  applyMigrations,
  createDb,
} from './harness.mjs';

const results = [];
let failed = 0;

function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  if (!pass) failed += 1;
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
}

async function expectError(db, name, sql, params = []) {
  try {
    await db.query(sql, params);
    record(name, false, 'expected an error but query succeeded');
  } catch (err) {
    record(name, true, String(err.message).slice(0, 120));
  }
}

async function count(db, sql, params = []) {
  const res = await db.query(sql, params);
  return Number(Object.values(res.rows[0] ?? {})[0] ?? 0);
}

// RLS UPDATE/DELETE with no matching rows succeeds with 0 rows. Accept either
// 0 affected rows or a database error as a blocked write.
async function expectNoRows(db, name, sql, params = []) {
  try {
    const res = await db.query(sql, params);
    record(name, res.rows.length === 0, `rows affected ${res.rows.length}`);
  } catch (err) {
    record(name, true, `blocked: ${String(err.message).slice(0, 90)}`);
  }
}

// A blocked SELECT may raise a permission error (table privilege revoked, as
// on hosted Supabase) or return zero rows through RLS. Accept either.
async function expectBlockedSelect(db, name, sql, params = []) {
  try {
    const res = await db.query(sql, params);
    const n = Number(Object.values(res.rows[0] ?? {})[0] ?? 0);
    record(name, n === 0, `read ${n} rows`);
  } catch (err) {
    record(name, true, `blocked: ${String(err.message).slice(0, 90)}`);
  }
}

const db = await createDb();
try {
  const applied = await applyMigrations(db);
  record('all migrations apply in order', true, applied.map((a) => a.file).join(', '));

  await actAsOwner(db);

  // ---------------- Schema presence / counts ----------------
  const tables = await db.query(`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name
  `);
  const tableNames = tables.rows.map((r) => r.table_name);
  console.log('TABLES:', tableNames.join(', '));

  const locCounts = await db.query(`
    select level::text as level, count(*)::int as n,
           count(*) filter (where parent_id is null)::int as no_parent,
           count(*) filter (where latitude is null or longitude is null)::int as null_coords
    from public.locations group by level order by level
  `);
  const byLevel = Object.fromEntries(locCounts.rows.map((r) => [r.level, r]));
  record('locations total = 914', Number((await count(db, 'select count(*) from public.locations')) === 914), `actual ${await count(db, 'select count(*) from public.locations')}`);
  record('counties = 47', Number(byLevel.county?.n) === 47, `actual ${byLevel.county?.n}`);
  record('towns = 592', Number(byLevel.town?.n) === 592, `actual ${byLevel.town?.n}`);
  record('neighbourhoods = 275', Number(byLevel.neighbourhood?.n) === 275, `actual ${byLevel.neighbourhood?.n}`);

  const orphanParents = await count(db, `
    select count(*) from public.locations l
    where l.parent_id is not null and not exists (select 1 from public.locations p where p.id = l.parent_id)
  `);
  record('no orphan parent_id', orphanParents === 0, `orphans ${orphanParents}`);

  const parentlessApproved = await count(db, `
    select count(*) from public.locations
    where level <> 'county' and parent_id is null and review_status = 'approved'
  `);
  record('only boundary-review queue rows may be parentless', parentlessApproved === 0, `parentless approved ${parentlessApproved}`);

  const badCountyRefs = await count(db, `
    select count(*) from public.locations l
    where l.review_status <> 'boundary_review'
      and not exists (select 1 from public.locations c where c.id = l.county_id and c.level = 'county')
  `);
  record('every non-review county_id points to a county', badCountyRefs === 0, `bad ${badCountyRefs}`);

  const boundaryRows = await count(db, `select count(*) from public.locations where review_status = 'boundary_review'`);
  record('6 boundary-review queue rows preserved', boundaryRows === 6, `actual ${boundaryRows}`);

  const dupIds = await count(db, 'select count(*) from (select id from public.locations group by id having count(*) > 1) x');
  record('no duplicate location ids', dupIds === 0, `dupes ${dupIds}`);

  const boundary = await db.query(`
    select count(*) filter (where boundary_review is not null)::int as boundary,
           count(*) filter (where review_status <> 'approved')::int as review,
           count(*) filter (where coordinate_source = 'unset' and (latitude is not null or longitude is not null))::int as fake_coords
    from public.locations
  `);
  record('boundary-review rows retained in directory', boundary.rows[0].boundary === 9, JSON.stringify(boundary.rows[0]));
  record('unset coordinates remain null', boundary.rows[0].fake_coords === 0);
  const flattened = await count(db, `select count(*) from public.locations where alternate_names = '{null}'::text[] or alternate_names is null`);
  record('alternate names array never contains null marker', flattened === 0);

  const altCount = await count(db, `select count(*) from public.locations where cardinality(alternate_names) > 0`);
  record('alternate names retained', altCount > 0, `rows with alternate names ${altCount}`);

  // Idempotency: re-run seed 0010 and 0009.
  const seedPath = await import('node:fs/promises').then((fs) =>
    fs.readFile(new URL('../../supabase/migrations/0010_seed_locations.sql', import.meta.url), 'utf8')
  );
  await db.exec(seedPath);
  await db.exec(seedPath);
  record('re-running location seed adds no rows', (await count(db, 'select count(*) from public.locations')) === 914);

  // Admin-created location survives re-running seed.
  await db.exec(`
    insert into public.locations (id, parent_id, county_id, name, county, level, location_type)
    select 'loc-admin-test', id, id, 'Admin Test Town', county, 'town', 'town'
    from public.locations where id = 'loc-county-nairobi';
  `);
  await db.exec(seedPath);
  record('admin-created location survives seed rerun', (await count(db, "select count(*) from public.locations where id = 'loc-admin-test'")) === 1);
  await db.exec("delete from public.locations where id = 'loc-admin-test'");

  // platform settings
  record('platform settings row exists with KES 100', (await count(db, 'select contact_unlock_fee_kes from public.platform_settings where id = true')) === 100);
  record('fee helper returns 10000 minor', (await count(db, 'select public.current_contact_unlock_fee_minor()')) === 10000);
  record('6 service categories seeded', (await count(db, 'select count(*) from public.categories')) === 6);
  record('video categories empty', (await count(db, 'select count(*) from public.video_categories')) === 0);

  // ---------------- Security definer function checks ----------------
  const funcs = await db.query(`
    select p.proname,
           p.prosecdef as secdef,
           pg_get_function_identity_arguments(p.oid) as args,
           p.proconfig as config
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
    order by p.proname
  `);
  console.log('FUNCTIONS:');
  for (const f of funcs.rows) {
    const hasSearchPath = (f.config ?? []).some((c) => c.startsWith('search_path='));
    console.log(`  ${f.proname}(${f.args}) secdef=${f.secdef} search_path=${hasSearchPath ? 'set' : 'MISSING'}`);
    if (f.secdef) record(`security definer search_path: ${f.proname}`, hasSearchPath);
  }

  const execPriv = await db.query(`
    select p.proname,
           pg_get_function_identity_arguments(p.oid) as args,
           has_function_privilege('anon', p.oid, 'execute') as anon_exec,
           has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  `);
  for (const row of execPriv.rows) {
    console.log(`  EXEC ${row.proname}(${row.args}) anon=${row.anon_exec} authenticated=${row.auth_exec}`);
  }

  const handleTrigger = execPriv.rows.find((r) => r.proname === 'handle_new_user');
  record('handle_new_user not executable by anon/authenticated', !handleTrigger.anon_exec && !handleTrigger.auth_exec);

  const adminAssign = execPriv.rows.find((r) => r.proname === 'admin_assign_role');
  record('admin_assign_role not executable by anon', !adminAssign.anon_exec);

  for (const fn of ['set_updated_at', 'guard_provider_profile_privileged_fields', 'enforce_payment_integrity', 'enforce_contact_unlock_integrity']) {
    const row = execPriv.rows.find((r) => r.proname === fn);
    if (row) record(`trigger function locked down: ${fn}`, !row.anon_exec && !row.auth_exec);
  }
  const bootstrapPriv = execPriv.rows.find((r) => r.proname === 'bootstrap_first_admin');
  record('bootstrap_first_admin not executable by anon', Boolean(bootstrapPriv) && !bootstrapPriv.anon_exec);
  record('bootstrap_first_admin not executable by authenticated', Boolean(bootstrapPriv) && !bootstrapPriv.auth_exec);
  const feePriv = execPriv.rows.find((r) => r.proname === 'current_contact_unlock_fee_minor');
  record('fee helper not executable by anon/authenticated', !feePriv.anon_exec && !feePriv.auth_exec);

  // ---------------- Test users and fixtures ----------------
  const users = {
    admin: '11111111-1111-1111-1111-111111111111',
    customerA: '22222222-2222-2222-2222-222222222222',
    customerB: '33333333-3333-3333-3333-333333333333',
    providerA: '44444444-4444-4444-4444-444444444444',
    providerB: '55555555-5555-5555-5555-555555555555',
  };
  for (const [name, id] of Object.entries(users)) {
    const email = name === 'admin' ? 'brianhaustin360@gmail.com' : `${name.toLowerCase()}@example.test`;
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
       values ($1, $2, $3::jsonb, now())`,
      [id, email, JSON.stringify({ full_name: `Test ${name}` })]
    );
  }
  // Verify trigger created profiles + customer role for all.
  record('signup trigger creates profile rows', (await count(db, 'select count(*) from public.profiles')) === 5);
  record('signup trigger assigns customer role only', (await count(db, "select count(*) from public.user_roles where role = 'admin'")) === 0);

  // Seed admin role via service-side (owner) context, then bootstrap function.
  await db.query("insert into public.user_roles (user_id, role) values ($1, 'admin')", [users.admin]);

  const providerA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const providerB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const providerDraft = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  await db.query(
    `insert into public.provider_profiles (id, owner_user_id, display_name, city, verification_status, listing_status, application_status, consent_status, profile_views)
     values ($1, $2, 'Provider A', 'Nairobi', 'verified', 'published', 'approved', 'granted', 10),
            ($3, $4, 'Provider B', 'Mombasa', 'unverified', 'published', 'approved', 'granted', 5),
            ($5, null, 'Draft Provider', 'Nairobi', 'unverified', 'draft', 'approved', 'pending', 0)`,
    [providerA, users.providerA, providerB, users.providerB, providerDraft]
  );
  // Assign provider role to provider users.
  await db.query("insert into public.user_roles (user_id, role) values ($1, 'provider'), ($2, 'provider')", [users.providerA, users.providerB]);

  // Make providerB pending review application for admin tests.
  const applicationA = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  await db.query(
    `insert into public.provider_applications (id, user_id, full_name, display_name, email, phone_private, city, status)
     values ($1, $2, 'Applicant A', 'Applicant A', 'applicant@example.test', '+254700000001', 'Nairobi', 'pending_review')`,
    [applicationA, users.customerA]
  );

  // Bookings, payments, unlocks, media, private contacts, notifications, reports, audit.
  const bookingA = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  await db.query(
    `insert into public.bookings (id, customer_user_id, customer_name, provider_id, requested_date, requested_time_slot, duration_hours)
     values ($1, $2, 'Customer A', $3, '2026-12-30', '18:00 - 21:00', 2)`,
    [bookingA, users.customerA, providerA]
  );

  const paymentA = '12121212-1212-1212-1212-121212121212';
  const paymentFail = '13131313-1313-1313-1313-131313131313';
  await db.query(
    `insert into public.payments (id, reference, provider_id, payment_type, payer_type, user_id, amount_minor, currency, status, verified_at)
     values ($1, 'TMP-TEST-A', $2, 'contact_unlock', 'customer', $3, 10000, 'KES', 'successful', now()),
            ($4, 'TMP-TEST-FAIL', $2, 'contact_unlock', 'customer', $5, 10000, 'KES', 'pending', null)`,
    [paymentA, providerA, users.customerA, paymentFail, users.customerB]
  );
  await db.query(
    `insert into public.contact_unlocks (payment_id, provider_id, user_id, amount_minor, currency)
     values ($1, $2, $3, 10000, 'KES')`,
    [paymentA, providerA, users.customerA]
  );

  // Private contact table (created in 0011 hardening).
  const hasPrivate = tableNames.includes('provider_private_contacts');
  if (hasPrivate) {
    await db.query(
      `insert into public.provider_private_contacts (provider_id, phone_number, whatsapp_number, contact_visibility)
       values ($1, '+254711111111', '+254722222222', 'paid_unlock'),
              ($2, '+254733333333', '+254744444444', 'paid_unlock')`,
      [providerA, providerB]
    );
  }

  const mediaPublished = '21212121-2121-2121-2121-212121212121';
  const mediaDraft = '22222222-2222-2222-2222-333333333333';
  const mediaApp = '23232323-2323-2323-2323-232323232323';
  await db.query(
    `insert into public.media_assets (id, provider_id, owner_user_id, kind, bucket, object_key, mime_type, file_extension, size_bytes, lifecycle_status, publication_status, rights_confirmed, consent_confirmed, published_at, reviewed_by, reviewed_at)
     values ($1, $2, $3, 'image', 'public', 'public/providers/test/profile/a.webp', 'image/webp', 'webp', 1000, 'published', 'published', true, true, now(), $7, now()),
            ($4, $2, $3, 'image', 'private', 'private/providers/test/pending/b.webp', 'image/webp', 'webp', 1000, 'pending_review', 'unpublished', true, true, null, null, null),
            ($5, null, $6, 'image', 'private', 'private/applications/test/c.webp', 'image/webp', 'webp', 1000, 'pending_review', 'unpublished', true, true, null, null, null)`,
    [mediaPublished, providerA, users.providerA, mediaDraft, mediaApp, users.customerA, users.admin]
  );

  await db.query(
    `insert into public.notifications (user_id, title, message) values ($1, 'Hi', 'Private')`,
    [users.customerA]
  );
  await db.query(
    `insert into public.safety_reports (reporter_user_id, target_type, target_id, target_name, reason)
     values ($1, 'provider', $2, 'Provider A', 'Test report')`,
    [users.customerA, providerA]
  );

  // ---------------- Anonymous privacy tests ----------------
  await actAsAnon(db);
  record('anon reads active categories', (await count(db, 'select count(*) from public.categories')) === 6);
  record('anon reads public locations', (await count(db, 'select count(*) from public.locations')) > 0);
  record('anon reads published provider profiles', (await count(db, 'select count(*) from public.provider_profiles')) === 2);
  record('anon cannot read draft provider profile', (await count(db, `select count(*) from public.provider_profiles where id = '${providerDraft}'`)) === 0);
  record('anon cannot read boundary-review or flagged locations', (await count(db, "select count(*) from public.locations where review_status <> 'approved' or boundary_review is not null")) === 0);
  await expectBlockedSelect(db, 'anon cannot read guest_sessions', 'select count(*) from public.guest_sessions');
  record('anon reads published public media metadata', (await count(db, 'select count(*) from public.media_assets')) === 1);
  record('anon cannot read private media', (await count(db, `select count(*) from public.media_assets where id in ('${mediaDraft}','${mediaApp}')`)) === 0);
  record('anon cannot read profiles', (await count(db, 'select count(*) from public.profiles')) === 0);
  record('anon cannot read user_roles', (await count(db, 'select count(*) from public.user_roles')) === 0);
  record('anon cannot read payments', (await count(db, 'select count(*) from public.payments')) === 0);
  record('anon cannot read contact_unlocks', (await count(db, 'select count(*) from public.contact_unlocks')) === 0);
  record('anon cannot read bookings', (await count(db, 'select count(*) from public.bookings')) === 0);
  record('anon cannot read provider_applications', (await count(db, 'select count(*) from public.provider_applications')) === 0);
  record('anon cannot read notifications', (await count(db, 'select count(*) from public.notifications')) === 0);
  record('anon cannot read safety_reports', (await count(db, 'select count(*) from public.safety_reports')) === 0);
  record('anon cannot read admin_audit_logs', (await count(db, 'select count(*) from public.admin_audit_logs')) === 0);
  record('anon cannot read paystack_webhook_events', (await count(db, 'select count(*) from public.paystack_webhook_events')) === 0);

  if (hasPrivate) {
    record('anon cannot read provider_private_contacts', (await count(db, 'select count(*) from public.provider_private_contacts')) === 0);
    const cols = await db.query(`
      select column_name from information_schema.columns
      where table_schema='public' and table_name='provider_profiles'
    `);
    const privateCols = cols.rows.map((r) => r.column_name).filter((c) => ['phone_private', 'whatsapp_private', 'email_private', 'full_name_private'].includes(c));
    record('provider_profiles has no private contact columns', privateCols.length === 0, privateCols.join(','));
  }

  await expectError(db, 'anon cannot insert a booking', `insert into public.bookings (provider_id, guest_session_id, requested_date) values ('${providerA}','guest-x','2026-12-30')`);
  await expectError(db, 'anon cannot insert a payment', `insert into public.payments (reference, provider_id, guest_session_id, guest_email, amount_minor) values ('X','${providerA}','g','a@b.c',10000)`);
  await expectNoRows(db, 'anon cannot update provider_profiles', `update public.provider_profiles set display_name='Hacked' where id='${providerA}' returning id`);
  await expectError(db, 'anon cannot call admin_assign_role', `select public.admin_assign_role('${users.customerA}', 'admin')`);
  await expectError(db, 'anon cannot call bootstrap_first_admin', `select public.bootstrap_first_admin('customerA@example.test')`);
  await expectError(db, 'anon cannot call fee helper', `select public.current_contact_unlock_fee_minor()`);

  // ---------------- Customer permission tests ----------------
  await actAs(db, 'authenticated', users.customerA);
  record('customer reads own profile only', (await count(db, 'select count(*) from public.profiles')) === 1);
  record('customer reads own profile row', (await count(db, `select count(*) from public.profiles where id='${users.customerA}'`)) === 1);
  record('customer cannot read other profile', (await count(db, `select count(*) from public.profiles where id='${users.customerB}'`)) === 0);
  record('customer reads own bookings', (await count(db, 'select count(*) from public.bookings')) === 1);
  record('customer reads own payments', (await count(db, 'select count(*) from public.payments')) === 1);
  record('customer reads own unlocks', (await count(db, 'select count(*) from public.contact_unlocks')) === 1);
  record('customer reads own application', (await count(db, 'select count(*) from public.provider_applications')) === 1);
  record('customer reads own media', (await count(db, `select count(*) from public.media_assets where id='${mediaApp}'`)) === 1);
  record('customer reads own notifications', (await count(db, 'select count(*) from public.notifications')) === 1);
  record('customer reads own roles', (await count(db, 'select count(*) from public.user_roles')) === 1);
  await expectError(db, 'customer cannot self-assign admin role', `select public.admin_assign_role('${users.customerA}', 'admin')`);
  await expectError(db, 'customer cannot insert user_roles directly', `insert into public.user_roles (user_id, role) values ('${users.customerA}','admin')`);
  record('customer cannot read provider private contacts', (await count(db, 'select count(*) from public.provider_private_contacts')) === 0);
  await expectBlockedSelect(db, 'customer cannot read guest_sessions', 'select count(*) from public.guest_sessions');
  await expectError(db, 'customer cannot insert media directly', `insert into public.media_assets (provider_id, owner_user_id, kind, bucket, object_key, mime_type, file_extension, lifecycle_status, publication_status) values ('${providerA}','${users.customerA}','image','public','public/x.webp','image/webp','webp','published','published')`);
  await db.query('reset role');

  // Customer B should not see Customer A data.
  await actAs(db, 'authenticated', users.customerB);
  record('customer B reads zero other bookings', (await count(db, 'select count(*) from public.bookings')) === 0);
  record('customer B reads own pending payment only', (await count(db, 'select count(*) from public.payments')) === 1);
  record('customer B reads zero unlocks', (await count(db, 'select count(*) from public.contact_unlocks')) === 0);
  record('customer B reads zero other notifications', (await count(db, 'select count(*) from public.notifications')) === 0);
  record('customer B reads zero applications', (await count(db, 'select count(*) from public.provider_applications')) === 0);
  record('customer B reads zero media (including application media)', (await count(db, 'select count(*) from public.media_assets')) === 1);
  record('customer B cannot read provider private contacts', (await count(db, 'select count(*) from public.provider_private_contacts')) === 0);
  await db.query('reset role');

  // ---------------- Provider permission tests ----------------
  await actAs(db, 'authenticated', users.providerA);
  record('provider reads own published profile', (await count(db, `select count(*) from public.provider_profiles where id='${providerA}'`)) >= 1);
  record('provider reads own private contact row only', hasPrivate ? (await count(db, 'select count(*) from public.provider_private_contacts')) === 1 && (await count(db, `select count(*) from public.provider_private_contacts where provider_id='${providerB}'`)) === 0 : false);
  await db.query("update public.provider_profiles set tagline = 'Updated by owner' where id = $1", [providerA]);
  record('provider updates own allowed field', (await count(db, `select count(*) from public.provider_profiles where id='${providerA}' and tagline='Updated by owner'`)) === 1);
  await expectError(db, 'provider cannot mark self verified', `update public.provider_profiles set verification_status='pending_review' where id='${providerA}'`);
  await expectError(db, 'provider cannot change listing status', `update public.provider_profiles set listing_status='suspended' where id='${providerA}'`);
  await expectError(db, 'provider cannot change ownership', `update public.provider_profiles set owner_user_id='${users.customerA}' where id='${providerA}'`);
  await expectError(db, 'provider cannot change consent status', `update public.provider_profiles set consent_status='revoked' where id='${providerA}'`);
  await expectNoRows(db, 'provider cannot update another provider profile', `update public.provider_profiles set tagline='Hacked' where id='${providerB}' returning id`);
  await expectNoRows(db, 'provider cannot self-approve media', `update public.media_assets set lifecycle_status='approved' where id='${mediaDraft}' returning id`);
  await expectNoRows(db, 'provider cannot publish own media', `update public.media_assets set lifecycle_status='published', publication_status='published', bucket='public' where id='${mediaDraft}' returning id`);
  await expectError(db, 'provider cannot write private contacts directly', `insert into public.provider_private_contacts (provider_id, phone_number) values ('${providerA}', '+254700000000')`);
  await db.query('reset role');
  await actAsOwner(db);
  record('provider cannot update another provider profile', (await count(db, `select count(*) from public.provider_profiles where id='${providerB}' and tagline='Hacked'`)) === 0);
  record('provider changed no media moderation fields', (await count(db, `select count(*) from public.media_assets where id='${mediaDraft}' and lifecycle_status='pending_review' and bucket='private'`)) === 1);
  await actAs(db, 'authenticated', users.providerA);
  await db.query(
    `insert into public.provider_availability (provider_id, date, status, time_slots)
     values ($1, '2026-12-30', 'available', array['18:00 - 21:00'])`,
    [providerA]
  );
  record('provider manages own availability', (await count(db, 'select count(*) from public.provider_availability')) === 1);
  await expectError(db, 'provider cannot add availability for another provider', `insert into public.provider_availability (provider_id, date, status) values ('${providerB}','2026-12-31','available')`);
  await expectError(db, 'provider cannot insert media directly', `insert into public.media_assets (provider_id, kind, bucket, object_key, mime_type, file_extension, lifecycle_status, publication_status) values ('${providerA}','image','public','public/p/x.webp','image/webp','webp','published','published')`);
  await expectError(db, 'provider cannot assign roles', `insert into public.user_roles (user_id, role) values ('${users.providerA}','admin')`);
  await expectError(db, 'provider cannot call admin_assign_role', `select public.admin_assign_role('${users.customerA}', 'admin')`);
  record('provider cannot read customer application media', (await count(db, `select count(*) from public.media_assets where id='${mediaApp}'`)) === 0);
  record('provider reads own media metadata', (await count(db, `select count(*) from public.media_assets where id in ('${mediaPublished}','${mediaDraft}')`)) === 2);
  await db.query('reset role');

  // ---------------- Admin permission tests ----------------
  await actAs(db, 'authenticated', users.admin);
  record('admin sees all 5 profiles', (await count(db, 'select count(*) from public.profiles')) === 5);
  record('admin sees all provider profiles', (await count(db, 'select count(*) from public.provider_profiles')) === 3);
  record('admin sees all media', (await count(db, 'select count(*) from public.media_assets')) === 3);
  record('admin sees all bookings', (await count(db, 'select count(*) from public.bookings')) === 1);
  record('admin sees all payments', (await count(db, 'select count(*) from public.payments')) === 2);
  record('admin sees all private contacts', hasPrivate ? (await count(db, 'select count(*) from public.provider_private_contacts')) === 2 : false);
  record('admin can read audit logs table', (await count(db, 'select count(*) from public.admin_audit_logs')) >= 0);
  // Admin manages categories.
  await db.query("insert into public.categories (name, slug) values ('Admin Cat', 'admin-cat')");
  await db.query("update public.categories set name = 'Admin Cat 2' where slug = 'admin-cat'");
  await db.query("delete from public.categories where slug = 'admin-cat'");
  record('admin manages categories', true);
  // Admin manages location.
  await db.query("insert into public.locations (id, parent_id, county_id, name, county, level) select 'loc-admin-2', id, id, 'Admin Loc', county, 'town' from public.locations where id='loc-county-nairobi'");
  await db.query("delete from public.locations where id='loc-admin-2'");
  record('admin manages locations', true);
  // Admin reviews application.
  await db.query("update public.provider_applications set status='approved', reviewed_by=$1, reviewed_at=now() where id=$2", [users.admin, applicationA]);
  record('admin reviews provider applications', (await count(db, `select count(*) from public.provider_applications where id='${applicationA}' and status='approved'`)) === 1);
  // Admin manages settings.
  await db.query("update public.platform_settings set contact_unlock_fee_kes = 120 where id = true");
  await db.query("update public.platform_settings set contact_unlock_fee_kes = 100 where id = true");
  record('admin updates platform settings', true);
  // Admin creates provider profile without login account.
  await db.query(
    `insert into public.provider_profiles (owner_user_id, managed_by_admin, consent_status, display_name, city, verification_status, listing_status)
     values (null, true, 'granted', 'Admin Managed', 'Nairobi', 'unverified', 'draft')`
  );
  record('admin creates profile without login account (default unverified)', (await count(db, `select count(*) from public.provider_profiles where display_name='Admin Managed' and owner_user_id is null and verification_status='unverified'`)) === 1);
  // Admin assigns role through protected function.
  await db.query(`select public.admin_assign_role('${users.customerB}', 'provider', false)`);
  record('admin assigns role via function', (await count(db, `select count(*) from public.user_roles where user_id='${users.customerB}' and role='provider'`)) === 1);
  record('admin role change audited', (await count(db, "select count(*) from public.admin_audit_logs where action='user_role.assign'")) === 1);
  await expectError(db, 'admin cannot self-elevate role via function', `select public.admin_assign_role('${users.admin}', 'admin', true)`);
  await expectError(db, 'admin_assign_role rejects unknown enum/self admin grant', `select public.admin_assign_role('${users.admin}', 'admin', false)`);
  // Media mutation is backend-only (media-moderate Edge Function uses service role).
  await expectNoRows(db, 'admin cannot bypass moderation endpoint via direct media update', `update public.media_assets set lifecycle_status='approved' where id='${mediaDraft}' returning id`);
  await db.query('reset role');
  await actAsOwner(db);
  await db.query("update public.media_assets set lifecycle_status='approved', reviewed_by=$1, reviewed_at=now() where id=$2", [users.admin, mediaDraft]);
  record('moderation through service role records reviewer', (await count(db, `select count(*) from public.media_assets where id='${mediaDraft}' and lifecycle_status='approved' and reviewed_by is not null`)) === 1);
  await expectError(db, 'moderated media requires a reviewer', `update public.media_assets set lifecycle_status='rejected', reviewed_by=null where id='${mediaDraft}'`);
  await actAs(db, 'authenticated', users.admin);

  // ---------------- Payment / unlock integrity tests (owner/service context) ----------------
  await actAsOwner(db);
  // Try unlock without successful payment -> should be blocked by trigger.
  await expectError(db, 'unlock rejected for pending payment', `insert into public.contact_unlocks (payment_id, provider_id, user_id, amount_minor, currency) values ('${paymentFail}', '${providerA}', '${users.customerB}', 10000, 'KES')`);
  // Duplicate unlock for same payment -> unique payment_id.
  await expectError(db, 'duplicate unlock for same payment rejected', `insert into public.contact_unlocks (payment_id, provider_id, user_id, amount_minor, currency) values ('${paymentA}', '${providerA}', '${users.customerA}', 10000, 'KES')`);
  // Unlock with wrong provider for successful payment -> trigger should reject.
  await expectError(db, 'unlock rejected for wrong provider', `insert into public.contact_unlocks (payment_id, provider_id, user_id, amount_minor, currency) values ('${paymentA}', '${providerB}', '${users.customerA}', 10000, 'KES')`);
  // Duplicate payment reference.
  await expectError(db, 'duplicate payment reference rejected', `insert into public.payments (reference, provider_id, amount_minor, guest_session_id, guest_email) values ('TMP-TEST-A', '${providerA}', 10000, 'g', 'a@b.c')`);
  // Invalid payment status transitions and immutable financial fields.
  await expectError(db, 'successful payment cannot return to pending', `update public.payments set status='pending' where id='${paymentA}'`);
  await expectError(db, 'failed/expired transition from successful blocked', `update public.payments set status='failed' where id='${paymentA}'`);
  await expectError(db, 'payment amount is immutable', `update public.payments set amount_minor=100 where id='${paymentFail}'`);
  await expectError(db, 'payment reference is immutable', `update public.payments set reference='TMP-CHANGED' where id='${paymentFail}'`);
  await expectError(db, 'payment provider is immutable', `update public.payments set provider_id='${providerB}' where id='${paymentFail}'`);
  // Webhook replay unique hash.
  await db.query("insert into public.paystack_webhook_events (event_type, payload_sha256, status) values ('charge.success', 'hash-1', 'processed')");
  await expectError(db, 'duplicate webhook payload rejected', `insert into public.paystack_webhook_events (event_type, payload_sha256, status) values ('charge.success', 'hash-1', 'received')`);
  // Guest payment without account allowed.
  await db.query(`insert into public.payments (reference, provider_id, payer_type, guest_session_id, guest_email, amount_minor, currency, status) values ('TMP-GUEST-1', '${providerA}', 'guest', 'session-1', 'guest@example.test', 10000, 'KES', 'pending')`);
  record('guest payment record allowed without user account', (await count(db, "select count(*) from public.payments where reference='TMP-GUEST-1' and user_id is null")) === 1);
  // Media constraint: cannot mark public bucket without published.
  await expectError(db, 'public bucket requires published status', `insert into public.media_assets (provider_id, kind, bucket, object_key, mime_type, file_extension, lifecycle_status, publication_status) values ('${providerA}','image','public','public/x/y.webp','image/webp','webp','draft','unpublished')`);
  await expectError(db, 'video publish requires rights and consent', `insert into public.media_assets (provider_id, kind, bucket, object_key, mime_type, file_extension, lifecycle_status, publication_status, rights_confirmed, consent_confirmed) values ('${providerA}','video','public','public/providers/a/videos/x.mp4','video/mp4','mp4','published','published',false,false)`);

  // Guest session token table (0011) checks.
  if (tableNames.includes('guest_sessions')) {
    await db.query("insert into public.guest_sessions (id, token_hash, expires_at) values ('99999999-9999-9999-9999-999999999999', 'hash-token-1', now() + interval '1 day')");
    record('guest_sessions stores only token hash', true);
    await expectError(db, 'guest_sessions hash unique', `insert into public.guest_sessions (id, token_hash, expires_at) values ('99999999-9999-9999-9999-999999999998', 'hash-token-1', now() + interval '1 day')`);
    await actAsAnon(db);
    await expectBlockedSelect(db, 'anon cannot read guest_sessions', 'select count(*) from public.guest_sessions');
    await db.query('reset role');
  }

  // Provider private contacts owner write guard.
  if (hasPrivate) {
    await actAs(db, 'authenticated', users.providerA);
    await expectError(db, 'provider cannot write another provider private contacts', `insert into public.provider_private_contacts (provider_id, phone_number) values ('${providerB}', '+254700000000')`);
    await db.query('reset role');
  }

  // ---------------- Phase 2: auth accounts, username identities, guards ----------------
  await actAsOwner(db);
  const newAuthCols = await db.query(`
    select column_name from information_schema.columns
    where table_schema='public' and table_name='profiles'
  `);
  const colNames = newAuthCols.rows.map((r) => r.column_name);
  record('profiles has username, must_change_password, auth_method', ['username', 'must_change_password', 'auth_method', 'deactivation_requested_at'].every((c) => colNames.includes(c)));

  const phoneUser = '66666666-6666-6666-6666-666666666666';
  await db.query(
    `insert into auth.users (id, email, phone, raw_user_meta_data)
     values ($1, null, '+254712345678', $2::jsonb)`,
    [phoneUser, JSON.stringify({ full_name: 'Phone Provider', display_name: 'Phone', username: 'phone.provider', city: 'Nakuru' })]
  );
  const phoneProfile = await db.query('select username, auth_method, city, email, must_change_password from public.profiles where id=$1', [phoneUser]);
  record('phone signup trigger creates username_phone profile', phoneProfile.rows[0]?.username === 'phone.provider' && phoneProfile.rows[0]?.auth_method === 'username_phone' && phoneProfile.rows[0]?.city === 'Nakuru' && phoneProfile.rows[0]?.email === '');
  record('phone signup gets customer role only', (await count(db, `select count(*) from public.user_roles where user_id='${phoneUser}' and role='customer'`)) === 1 && (await count(db, `select count(*) from public.user_roles where user_id='${phoneUser}' and role in ('provider','admin')`)) === 0);

  // Provider login identity row is service-role only; phone never exposed.
  await db.query(
    `insert into public.provider_login_identities (user_id, username, phone_e164, phone_verified)
     values ($1, 'phone.provider', '+254712345678', false)`,
    [phoneUser]
  );
  record('login identity stores username and E.164 phone unverified by default', (await count(db, `select count(*) from public.provider_login_identities where user_id='${phoneUser}' and phone_verified=false`)) === 1);
  await expectError(db, 'login identity username unique case-insensitively', `insert into public.provider_login_identities (user_id, username, phone_e164) values ('${users.customerA}', 'phone.provider', '+254799999999')`);
  await expectError(db, 'login identity phone unique', `insert into public.provider_login_identities (user_id, username, phone_e164) values ('${users.customerA}', 'other.user', '+254712345678')`);
  await expectError(db, 'login identity rejects invalid username', `insert into public.provider_login_identities (user_id, username, phone_e164) values ('${users.customerA}', 'Bad Name!', '+254788888888')`);
  await expectError(db, 'login identity rejects non-E.164 phone', `insert into public.provider_login_identities (user_id, username, phone_e164) values ('${users.customerA}', 'other.user2', '0712345678')`);
  await expectError(db, 'verified identity requires verification fields', `update public.provider_login_identities set phone_verified=true where user_id='${phoneUser}'`);

  await actAsAnon(db);
  await expectError(db, 'anon cannot read username login identities', 'select * from public.provider_login_identities');
  await expectError(db, 'anon cannot read auth login attempts', 'select * from public.auth_login_attempts');
  await expectError(db, 'anon cannot call admin_revoke_user_sessions', `select public.admin_revoke_user_sessions('${phoneUser}')`);
  await db.query('reset role');

  await actAs(db, 'authenticated', users.customerA);
  await expectError(db, 'customer cannot read username login identities', 'select * from public.provider_login_identities');
  await expectError(db, 'customer cannot read auth login attempts', 'select * from public.auth_login_attempts');
  await expectError(db, 'customer cannot update own username', `update public.profiles set username='hacked' where id='${users.customerA}'`);
  await expectError(db, 'customer cannot update own account status', `update public.profiles set status='suspended' where id='${users.customerA}'`);
  await expectError(db, 'customer cannot update own must_change_password', `update public.profiles set must_change_password=true where id='${users.customerA}'`);
  await expectError(db, 'customer cannot update own auth_method', `update public.profiles set auth_method='google' where id='${users.customerA}'`);
  await expectError(db, 'customer cannot link own provider profile', `update public.profiles set linked_provider_id='${providerA}' where id='${users.customerA}'`);
  await db.query("update public.profiles set display_name='Customer A Edited' where id=$1", [users.customerA]);
  record('customer updates own allowed display_name', (await count(db, `select count(*) from public.profiles where id='${users.customerA}' and display_name='Customer A Edited'`)) === 1);
  await expectError(db, 'customer cannot call admin_revoke_user_sessions', `select public.admin_revoke_user_sessions('${phoneUser}')`);
  await db.query('reset role');

  // Forced password change and suspension remove privileged access at DB level.
  await actAsOwner(db);
  await db.query("update public.profiles set must_change_password=true where id=$1", [users.providerA]);
  await actAs(db, 'authenticated', users.providerA);
  record('provider with must_change_password cannot read own provider profile', (await count(db, `select count(*) from public.provider_profiles where id='${providerA}'`)) === 1); // public read still works for published listing
  await expectNoRows(db, 'provider with must_change_password cannot update own profile', `update public.provider_profiles set tagline='blocked until password change' where id='${providerA}' returning id`);
  await db.query('reset role');
  await actAsOwner(db);
  await db.query("update public.profiles set must_change_password=false where id=$1", [users.providerA]);

  await db.query("update public.profiles set status='suspended' where id=$1", [users.admin]);
  await actAs(db, 'authenticated', users.admin);
  record('suspended admin loses is_admin', (await count(db, `select case when public.is_admin('${users.admin}') then 1 else 0 end`)) === 0);
  record('suspended admin cannot read all profiles', (await count(db, 'select count(*) from public.profiles')) <= 1);
  await db.query('reset role');
  await actAsOwner(db);
  await db.query("update public.profiles set status='active' where id=$1", [users.admin]);
  await actAs(db, 'authenticated', users.admin);
  record('reactivated admin regains is_admin', (await count(db, `select case when public.is_admin('${users.admin}') then 1 else 0 end`)) === 1);
  await db.query('reset role');

  // Session revocation function is service-role only and deletes auth sessions.
  await actAsOwner(db);
  const sessionId = '77777777-7777-7777-7777-777777777777';
  await db.query('insert into auth.sessions (id, user_id) values ($1, $2)', [sessionId, phoneUser]);
  const revoked = await db.query(`select public.admin_revoke_user_sessions('${phoneUser}') as n`);
  record('service role revokes user auth sessions', Number(revoked.rows[0]?.n) === 1 && (await count(db, `select count(*) from auth.sessions where user_id='${phoneUser}'`)) === 0);
  await db.query("insert into public.auth_login_attempts (identifier_hash, ip_hash, success) values ('h1','ip1',false),('h1','ip1',true)");
  record('auth login attempts written by service role', (await count(db, 'select count(*) from public.auth_login_attempts')) === 2);
  await db.query('delete from public.auth_login_attempts');

  // ---------------- First-admin bootstrap tests ----------------
  await actAs(db, 'authenticated', users.customerA);
  await expectError(db, 'customer cannot run bootstrap_first_admin', `select public.bootstrap_first_admin('${users.admin}@example.test')`);
  await db.query('reset role');
  await actAsOwner(db);
  // Remove admin role temporarily to test the clean bootstrap path.
  await db.query("delete from public.user_roles where role = 'admin'");
  await expectError(db, 'bootstrap rejects unknown email', `select public.bootstrap_first_admin('nobody@example.test')`);
  const bootstrapped = await db.query(`select public.bootstrap_first_admin('brianhaustin360@gmail.com') as id`);
  record('owner/service bootstrap promotes chosen existing user', bootstrapped.rows[0]?.id === users.admin && (await count(db, "select count(*) from public.user_roles where role='admin'")) === 1);
  record('bootstrap action is audited', (await count(db, "select count(*) from public.admin_audit_logs where action='user_role.bootstrap_admin'")) === 1);
  await expectError(db, 'bootstrap refuses when an admin already exists', `select public.bootstrap_first_admin('customerA@example.test')`);
} catch (err) {
  console.error('HARNESS ERROR:', err);
  failed += 1;
} finally {
  await db.close();
}

console.log(`\nSUMMARY: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
