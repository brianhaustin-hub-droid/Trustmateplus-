// Local-only Phase 4 payment operations validation using the PGlite harness.
// Run: PGLITE_DIR=/tmp/pgtest node scripts/db-validation/payment-operations-validation.mjs
import { actAsOwner, actAs, actAsAnon, applyMigrations, createDb } from './harness.mjs';

const results = [];
let failed = 0;

function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  if (!pass) failed += 1;
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
}

function asObj(value) {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

async function count(db, sql, params = []) {
  const res = await db.query(sql, params);
  return Number(Object.values(res.rows[0] ?? {})[0] ?? 0);
}

async function rpc(db, sql, params = []) {
  const res = await db.query(sql, params);
  return asObj(res.rows[0]?.r);
}

async function expectError(db, name, sql, params = []) {
  try {
    await db.query(sql, params);
    record(name, false, 'expected an error but query succeeded');
  } catch (err) {
    record(name, true, String(err.message).slice(0, 120));
  }
}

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
  await applyMigrations(db);
  await actAsOwner(db);

  // ---- Fixtures ----
  const adminId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
     values ($1, 'brianhaustin360@gmail.com', '{"full_name":"Admin User"}'::jsonb, now()),
            ($2, 'customer@example.test', '{"full_name":"Customer User"}'::jsonb, now())`,
    [adminId, customerId]
  );
  await db.query("insert into public.user_roles (user_id, role) values ($1, 'admin')", [adminId]);

  const providerA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  await db.query(
    `insert into public.provider_profiles (id, owner_user_id, display_name, city, verification_status, listing_status, application_status, consent_status, profile_views)
     values ($1, null, 'Provider A', 'Nairobi', 'verified', 'published', 'approved', 'granted', 10)`,
    [providerA]
  );
  await db.query(
    `insert into public.provider_private_contacts (provider_id, phone_number, whatsapp_number, contact_visibility)
     values ($1, '+254711111111', '+254722222222', 'paid_unlock')`,
    [providerA]
  );

  const guestA = '99999999-9999-9999-9999-999999999999';
  const guestB = '88888888-8888-8888-8888-888888888888';
  const guestC = '77777777-7777-7777-7777-777777777777';
  await db.query(
    `insert into public.guest_sessions (id, token_hash, expires_at)
     values ($1, 'hash-guest-a', now() + interval '1 day'),
            ($2, 'hash-guest-b', now() + interval '1 day'),
            ($3, 'hash-guest-c', now() + interval '1 day')`,
    [guestA, guestB, guestC]
  );

  const insertPayment = async (reference, overrides = {}) => {
    const sessionId = overrides.guest_session_id ?? guestA;
    const res = await db.query(
      `insert into public.payments
        (reference, provider_id, payment_type, payer_type, user_id, guest_session_id, guest_email, guest_phone, amount_minor, currency, status, metadata, expires_at)
       values ($1, $2, 'contact_unlock', 'guest', null, $3, $4, $5, 10000, 'KES', 'pending', $6::jsonb, ${overrides.expires ?? "now() + interval '3 minutes'"})
       returning id`,
      [
        reference,
        providerA,
        sessionId,
        overrides.guest_email ?? 'buyer.secret@example.com',
        overrides.guest_phone ?? '+254712345678',
        JSON.stringify({ channel: 'whatsapp', phone: '+254712345678' }),
      ]
    );
    return res.rows[0].id;
  };

  const finalize = async (params) => {
    await actAs(db, 'service_role');
    return rpc(db, 'select public.finalize_payment($1,$2,$3,$4,$5,$6,$7,$8) as r', params);
  };

  // ---- Schema and default switch ----
  record(
    'migration 0022: live_checkout_enabled defaults to true',
    (await count(db, 'select count(*) from public.platform_settings where id = true and live_checkout_enabled = true')) === 1
  );
  record(
    'server fee helper remains KES 100 = 10000 minor',
    (await count(db, 'select public.current_contact_unlock_fee_minor()')) === 10000
  );
  const secCols = await db.query(
    `select column_name from information_schema.columns where table_schema='public' and table_name='paystack_webhook_security_events'`
  );
  const secColNames = secCols.rows.map((r) => r.column_name);
  record(
    'security event table stores no raw body, full signature, PIN or secret column',
    !secColNames.some((c) => ['raw_body', 'body', 'signature', 'signature_header', 'pin', 'secret', 'api_key'].includes(c)),
    secColNames.join(',')
  );
  record(
    'verified webhook table has Phase 4 diagnostic columns',
    (await count(
      db,
      `select count(*) from information_schema.columns
       where table_schema='public' and table_name='paystack_webhook_events'
         and column_name in ('signature_verified','verification_result','duplicate_count','last_duplicate_at')`
    )) === 4
  );

  // ---- New RPC privileges ----
  const fnPriv = await db.query(`
    select p.proname, pg_get_function_identity_arguments(p.oid) as args,
           has_function_privilege('anon', p.oid, 'execute') as anon_exec,
           has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
           has_function_privilege('service_role', p.oid, 'execute') as service_exec
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'admin_payment_summary',
      'admin_list_payment_transactions',
      'admin_list_webhook_events',
      'admin_list_contact_unlocks',
      'admin_list_payment_audit_logs',
      'log_webhook_security_event'
    )
    order by p.proname
  `);
  record('all six Phase 4 RPCs exist', fnPriv.rows.length === 6, fnPriv.rows.map((r) => r.proname).join(','));
  for (const row of fnPriv.rows) {
    record(
      `RPC ${row.proname} is service_role only`,
      row.anon_exec === false && row.auth_exec === false && row.service_exec === true
    );
  }

  // ---- Payment lifecycle fixtures through shared finalize_payment ----
  const successId = await insertPayment('TMP-OPS-SUCCESS');
  const successRes = await finalize(['TMP-OPS-SUCCESS', 10000, 'KES', 'TMP-OPS-SUCCESS', 'webhook', 'success', null, null]);
  record('shared finalize still finalizes a successful payment', successRes.result === 'finalized' && successRes.unlock_created === true);
  await actAs(db, 'service_role');
  const tokenIssue = await rpc(db, `select public.issue_guest_unlock_token($1, $2, false) as r`, [successId, 'a'.repeat(64)]);
  record('guest unlock token can still be issued (stored hashed)', tokenIssue.issued === true);

  await insertPayment('TMP-OPS-PENDING', { guest_session_id: guestC, guest_email: 'pending.buyer@example.com', guest_phone: '+254733333333' });
  const failedId = await insertPayment('TMP-OPS-FAILED');
  const failedRes = await finalize(['TMP-OPS-FAILED', 10000, 'KES', 'TMP-OPS-FAILED', 'verify', 'failed', 'Declined', null]);
  record('shared finalize still fails a failed payment', failedRes.result === 'failed');
  void failedId;

  await insertPayment('TMP-OPS-EXPIRED');
  const expiredRes = await finalize(['TMP-OPS-EXPIRED', 10000, 'KES', 'TMP-OPS-EXPIRED', 'verify', 'expired', 'Expired', null]);
  record('shared finalize still expires an expired payment', expiredRes.result === 'expired');

  const reversedId = await insertPayment('TMP-OPS-REVERSED', { guest_session_id: guestB });
  await finalize(['TMP-OPS-REVERSED', 10000, 'KES', 'TMP-OPS-REVERSED', 'webhook', 'success', null, null]);
  await actAs(db, 'service_role');
  await rpc(db, `select public.issue_guest_unlock_token($1, $2, false) as r`, [reversedId, 'b'.repeat(64)]);
  const reversedRes = await finalize(['TMP-OPS-REVERSED', 10000, 'KES', 'TMP-OPS-REVERSED', 'webhook', 'reversed', 'Reversed by provider', null]);
  record('shared finalize still reverses a successful payment', reversedRes.result === 'reversed' && reversedRes.status === 'reversed');

  // Verified webhook event fixture with duplicate count.
  await actAsOwner(db);
  await db.query(
    `insert into public.paystack_webhook_events
      (event_type, paystack_reference, payload_sha256, signature, status, signature_verified,
       verification_result, signature_scheme, signature_timestamp, duplicate_count, last_duplicate_at, processing_note, payment_id)
     values
      ('charge.success', 'TMP-OPS-SUCCESS', $1, null, 'processed', true,
       'verified', 'timestamped', now(), 2, now(), 'Finalized; unlock created: true.', $2)`,
    ['1'.repeat(64), successId]
  );

  // ---- Unverified webhook security-event logging ----
  await actAs(db, 'service_role');
  const logSql = `select public.log_webhook_security_event($1,$2,$3,$4,$5,$6) as r`;
  const logArgs = [
    'charge.success',
    '2'.repeat(64),
    'TMP-UNVERIFIED',
    'timestamped',
    'invalid_signature',
    'signature_mismatch',
  ];
  const firstLog = await rpc(db, logSql, logArgs);
  record(
    'unverified webhook failure is logged as a rejected security event',
    firstLog.logged === true && firstLog.attempt_count === 1 && firstLog.duplicate === false,
    JSON.stringify(firstLog)
  );
  const secondLog = await rpc(db, logSql, logArgs);
  record(
    'duplicate unverified delivery dedupes into attempt_count',
    secondLog.logged === true && secondLog.attempt_count === 2 && secondLog.duplicate === true,
    JSON.stringify(secondLog)
  );
  await actAsOwner(db);
  record(
    'security event row has safe fields and marked-unverified reference',
    (await count(
      db,
      `select count(*) from public.paystack_webhook_security_events
       where payload_sha256=$1 and candidate_reference='TMP-UNVERIFIED'
         and reference_unverified = true and status='rejected' and signature_scheme='timestamped'
         and verification_result='invalid_signature' and failure_reason='signature_mismatch' and attempt_count=2`,
      ['2'.repeat(64)]
    )) === 1
  );
  record(
    'identical unverified payloads produce exactly one row',
    (await count(db, "select count(*) from public.paystack_webhook_security_events where candidate_reference='TMP-UNVERIFIED'")) === 1
  );
  await actAs(db, 'service_role');
  await expectError(
    db,
    'security event logging rejects malformed payload hashes',
    `select public.log_webhook_security_event('charge.success','not-a-hash',null,'none','invalid_signature','signature_mismatch')`
  );
  await actAsOwner(db);

  // ---- RLS on the security-event table ----
  await actAsAnon(db);
  await expectBlockedSelect(db, 'anon cannot read webhook security events', 'select count(*) from public.paystack_webhook_security_events');
  await expectError(
    db,
    'anon cannot insert webhook security events',
    `insert into public.paystack_webhook_security_events (payload_sha256, verification_result) values ($1, 'invalid_signature')`,
    ['3'.repeat(64)]
  );
  await actAs(db, 'authenticated', customerId);
  await expectBlockedSelect(db, 'non-admin authenticated user cannot read webhook security events', 'select count(*) from public.paystack_webhook_security_events');
  await expectError(
    db,
    'non-admin authenticated user cannot insert webhook security events',
    `insert into public.paystack_webhook_security_events (payload_sha256, verification_result) values ($1, 'invalid_signature')`,
    ['4'.repeat(64)]
  );
  await actAs(db, 'authenticated', adminId);
  record(
    'admin can read webhook security events through RLS',
    (await count(db, 'select count(*) from public.paystack_webhook_security_events')) === 1
  );
  await expectError(
    db,
    'admin cannot insert webhook security events directly (service-role logging only)',
    `insert into public.paystack_webhook_security_events (payload_sha256, verification_result) values ($1, 'invalid_signature')`,
    ['5'.repeat(64)]
  );

  // Direct platform_settings switch change by admin is audited by trigger.
  await db.query('update public.platform_settings set live_checkout_enabled = false, live_checkout_note = $1 where id = true', ['Direct test pause']);
  record(
    'admin can toggle the server-side checkout switch',
    (await count(db, 'select count(*) from public.platform_settings where id = true and live_checkout_enabled = false')) === 1
  );
  record(
    'direct checkout switch update is recorded in admin_audit_logs',
    (await count(db, "select count(*) from public.admin_audit_logs where action='payment_settings.checkout_changed'")) === 1
  );
  await actAsOwner(db);
  await db.query("update public.platform_settings set live_checkout_enabled = true, live_checkout_note = null where id = true");
  record(
    'service-role restore of the switch does not duplicate the trigger audit row',
    (await count(db, "select count(*) from public.admin_audit_logs where action='payment_settings.checkout_changed'")) === 1
  );

  // ---- Admin payment audit fixtures ----
  await db.query(
    `insert into public.admin_audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, before_state, after_state, reason)
     values
      ($1, 'admin', 'payment.reconcile', 'payment', $2, '{"status":"pending"}'::jsonb, '{"outcome":"finalized_success"}'::jsonb, 'Test reconcile'),
      ($1, 'admin', 'payment_settings.checkout_changed', 'payment_settings', 'singleton', '{"live_checkout_enabled":true}'::jsonb, '{"live_checkout_enabled":false}'::jsonb, 'Test switch'),
      ($1, 'admin', 'provider_profile.publish', 'provider_profile', 'provider-x', null, '{"listing_status":"published"}'::jsonb, 'Unrelated')`,
    [adminId, successId]
  );

  // ---- Admin RPC results as service role ----
  await actAs(db, 'service_role');

  const summary = await rpc(db, 'select public.admin_payment_summary() as r');
  record(
    'summary counts successful, pending, failed, expired and reversed payments',
    summary.successful_count === 1 && summary.pending_count === 1 && summary.failed_count === 1 &&
      summary.expired_count === 1 && summary.reversed_count === 1,
    JSON.stringify(summary)
  );
  record(
    'summary totals only successful KES collected (reversed excluded)',
    Number(summary.total_collected_minor) === 10000 && Number(summary.total_collected_kes) === 100,
    `minor=${summary.total_collected_minor}`
  );
  record(
    'summary includes webhook counts, duplicate deliveries and unlock counts',
    summary.verified_webhook_count === 1 && summary.unverified_webhook_count === 1 &&
      summary.duplicate_webhook_deliveries === 2 && summary.active_unlock_count === 1 &&
      summary.revoked_unlock_count === 1 && summary.live_checkout_enabled === true &&
      summary.contact_unlock_fee_kes === 100,
    JSON.stringify(summary)
  );

  const list = await rpc(db, `select public.admin_list_payment_transactions('', 'all', null, null, 25, 0) as r`);
  record('payment listing returns all five transactions', list.total === 5 && list.items.length === 5, `total=${list.total}`);
  const successRow = list.items.find((r) => r.reference === 'TMP-OPS-SUCCESS');
  const listJson = JSON.stringify(list.items);
  record(
    'payment listing masks payer email and phone',
    successRow?.masked_email === 'b***@example.com' && successRow?.masked_phone === '***678',
    `${successRow?.masked_email}/${successRow?.masked_phone}`
  );
  record(
    'payment listing exposes verification, M-PESA status and unlock status',
    successRow?.verification_result === 'verified' && successRow?.mpesa_status === 'success' &&
      successRow?.unlock_status === 'active' && successRow?.unlock_token_issued === true,
    JSON.stringify({ v: successRow?.verification_result, m: successRow?.mpesa_status, u: successRow?.unlock_status })
  );
  record(
    'payment listing never returns session ids, token hashes, raw PII, metadata or signatures',
    !listJson.includes('guest_session_id') && !listJson.includes('unlock_token_hash') &&
      !listJson.includes('buyer.secret@example.com') && !listJson.includes('+254712345678') &&
      !listJson.includes('"metadata"') && !listJson.includes('"signature"') && !listJson.includes('hash-guest'),
    listJson.includes('buyer.secret') ? 'raw email leaked' : 'safe'
  );
  const reversedRow = list.items.find((r) => r.reference === 'TMP-OPS-REVERSED');
  record(
    'reversed payment shows reversed status and revoked unlock',
    reversedRow?.status === 'reversed' && reversedRow?.unlock_status === 'revoked' && reversedRow?.unlock_token_issued === false
  );

  const searchList = await rpc(db, `select public.admin_list_payment_transactions('TMP-OPS-SUCCESS', 'all', null, null, 25, 0) as r`);
  record('payment reference search works', searchList.total === 1 && searchList.items[0]?.reference === 'TMP-OPS-SUCCESS');
  const providerSearch = await rpc(db, `select public.admin_list_payment_transactions('Provider A', 'all', null, null, 25, 0) as r`);
  record('payment provider search works', providerSearch.total === 5);
  const statusFilter = await rpc(db, `select public.admin_list_payment_transactions('', 'reversed', null, null, 25, 0) as r`);
  record('payment status filter works', statusFilter.total === 1 && statusFilter.items[0]?.reference === 'TMP-OPS-REVERSED');
  const dateOut = await rpc(db, `select public.admin_list_payment_transactions('', 'all', '2020-01-01'::date, '2020-01-02'::date, 25, 0) as r`);
  record('payment date filter works', dateOut.total === 0);
  const paged = await rpc(db, `select public.admin_list_payment_transactions('', 'all', null, null, 2, 0) as r`);
  record('payment pagination limit keeps the full total', paged.total === 5 && paged.items.length === 2);
  const badStatus = await rpc(db, `select public.admin_list_payment_transactions('', 'bogus', null, null, 25, 0) as r`);
  record('invalid payment status returns an empty safe result', badStatus.total === 0 && badStatus.items.length === 0);

  const hooks = await rpc(db, `select public.admin_list_webhook_events('', 'all', 'all', 25, 0) as r`);
  record('webhook history combines verified and unverified events', hooks.total === 2 && hooks.items.length === 2);
  const verifiedHook = hooks.items.find((r) => r.source === 'verified');
  const unverifiedHook = hooks.items.find((r) => r.source === 'unverified');
  record(
    'verified webhook shows scheme, duplicate count and non-unverified reference',
    verifiedHook?.reference === 'TMP-OPS-SUCCESS' && verifiedHook?.reference_unverified === false &&
      verifiedHook?.duplicate_count === 2 && verifiedHook?.signature_verified === true &&
      verifiedHook?.verification_result === 'verified'
  );
  record(
    'unverified webhook shows failure reason, attempt count and clearly unverified claim',
    unverifiedHook?.reference === 'TMP-UNVERIFIED' && unverifiedHook?.reference_unverified === true &&
      unverifiedHook?.verification_result === 'invalid_signature' && unverifiedHook?.failure_reason === 'signature_mismatch' &&
      unverifiedHook?.attempt_count === 2 && unverifiedHook?.status === 'rejected' && unverifiedHook?.signature_verified === false,
    JSON.stringify(unverifiedHook)
  );
  record(
    'webhook history never returns raw signature fields',
    !('signature' in (verifiedHook ?? {})) && !('signature' in (unverifiedHook ?? {})) && !JSON.stringify(hooks.items).includes('whk_')
  );
  const rejectedOnly = await rpc(db, `select public.admin_list_webhook_events('', 'rejected', 'unverified', 25, 0) as r`);
  record('webhook status and verification filters work', rejectedOnly.total === 1 && rejectedOnly.items[0]?.source === 'unverified');

  const unlocks = await rpc(db, `select public.admin_list_contact_unlocks('', 25, 0) as r`);
  record('unlock history returns both unlocks', unlocks.total === 2 && unlocks.items.length === 2);
  const activeUnlock = unlocks.items.find((r) => r.payment_reference === 'TMP-OPS-SUCCESS');
  const revokedUnlock = unlocks.items.find((r) => r.payment_reference === 'TMP-OPS-REVERSED');
  record(
    'unlock history shows active authorization and masked payer identity',
    activeUnlock?.authorization_active === true && activeUnlock?.unlock_token_issued === true &&
      activeUnlock?.masked_email === 'b***@example.com' && activeUnlock?.masked_phone === '***678'
  );
  record(
    'reversed payment unlock history shows revoked authorization',
    revokedUnlock?.payment_status === 'reversed' && revokedUnlock?.authorization_active === false && revokedUnlock?.unlock_token_issued === false
  );
  record(
    'unlock history never returns unlock token hashes or guest sessions',
    !JSON.stringify(unlocks.items).includes('unlock_token_hash') && !JSON.stringify(unlocks.items).includes('a'.repeat(64)) &&
      !JSON.stringify(unlocks.items).includes('guest_session_id')
  );

  const audit = await rpc(db, `select public.admin_list_payment_audit_logs('', '', 25, 0) as r`);
  record(
    'payment audit history returns only payment-related actions',
    audit.total === 3 && audit.items.every((r) => r.action.startsWith('payment') || r.entity_type === 'payment' || r.entity_type === 'payment_settings' || r.entity_type === 'webhook_event'),
    `total=${audit.total}`
  );
  const reconcileAudit = await rpc(db, `select public.admin_list_payment_audit_logs('', 'payment.reconcile', 25, 0) as r`);
  record('payment audit action filter works', reconcileAudit.total === 1 && reconcileAudit.items[0]?.action === 'payment.reconcile');

  // Existing pending payment can still be finalized when new checkout is disabled.
  await actAsOwner(db);
  await db.query('update public.platform_settings set live_checkout_enabled = false where id = true');
  const stillVerify = await finalize(['TMP-OPS-PENDING', 10000, 'KES', 'TMP-OPS-PENDING', 'verify', 'success', null, null]);
  record(
    'disabling new checkout does not block finalizing an existing payment',
    stillVerify.result === 'finalized' && stillVerify.unlock_created === true,
    JSON.stringify(stillVerify)
  );
  await actAsOwner(db);
  await db.query('update public.platform_settings set live_checkout_enabled = true where id = true');
  record(
    'existing payment still yields exactly one unlock after finalization',
    (await count(db, "select count(*) from public.contact_unlocks cu join public.payments p on p.id = cu.payment_id where p.reference = 'TMP-OPS-PENDING'")) === 1
  );
} catch (err) {
  console.error('PAYMENT OPERATIONS VALIDATION ERROR:', err);
  failed += 1;
} finally {
  await db.close();
}

console.log(`\nSUMMARY: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
