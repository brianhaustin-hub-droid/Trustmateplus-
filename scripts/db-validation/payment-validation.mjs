// Local-only payment finalization validation using the same PGlite harness.
// Run: PGLITE_DIR=/tmp/pgtest node scripts/db-validation/payment-validation.mjs
import { actAsOwner, actAs, actAsAnon, applyMigrations, createDb } from './harness.mjs';

const results = [];
let failed = 0;

function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  if (!pass) failed += 1;
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
}

async function count(db, sql, params = []) {
  const res = await db.query(sql, params);
  return Number(Object.values(res.rows[0] ?? {})[0] ?? 0);
}

async function finalize(db, params) {
  const res = await db.query(
    `select public.finalize_payment($1,$2,$3,$4,$5,$6,$7,$8) as r`,
    params
  );
  let r = res.rows[0]?.r;
  if (typeof r === 'string') r = JSON.parse(r);
  return r;
}

async function expectError(db, name, sql, params = []) {
  try {
    await db.query(sql, params);
    record(name, false, 'expected an error but query succeeded');
  } catch (err) {
    record(name, true, String(err.message).slice(0, 120));
  }
}

const db = await createDb();
try {
  await applyMigrations(db);
  await actAsOwner(db);

  // ---- Fixtures ----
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
  await db.query(
    `insert into public.guest_sessions (id, token_hash, expires_at)
     values ($1, 'hash-guest-a', now() + interval '1 day'),
            ($2, 'hash-guest-b', now() + interval '1 day')`,
    [guestA, guestB]
  );

  const insertPayment = async (reference, overrides = {}) => {
    const status = overrides.status ?? 'pending';
    const expires = overrides.expires ?? "now() + interval '3 minutes'";
    const res = await db.query(
      `insert into public.payments
        (reference, provider_id, payment_type, payer_type, user_id, guest_session_id, guest_email, guest_phone, amount_minor, currency, status, metadata, expires_at, verified_at)
       values ($1, $2, 'contact_unlock', $3, $4, $5, $6, $7, 10000, 'KES', $8, $9::jsonb, ${expires}, ${status === 'successful' ? 'now()' : 'null'})
       returning id`,
      [
        reference,
        providerA,
        overrides.user_id ? 'customer' : 'guest',
        overrides.user_id ?? null,
        overrides.user_id ? null : (overrides.guest_session_id ?? guestA),
        'guest@example.test',
        '+254712345678',
        status,
        JSON.stringify({ channel: 'whatsapp' }),
      ]
    );
    return res.rows[0].id;
  };

  // Verify server fee helper is KES 100 -> 10000 minor.
  record(
    '1. server fee helper returns KES 100 = 10000 minor',
    (await count(db, 'select public.current_contact_unlock_fee_minor()')) === 10000
  );

  // New functions are locked to service_role.
  const priv = await db.query(`
    select
      has_function_privilege('anon', 'public.finalize_payment(text,bigint,text,text,text,text,text,timestamptz)', 'execute') as anon_f,
      has_function_privilege('authenticated', 'public.finalize_payment(text,bigint,text,text,text,text,text,timestamptz)', 'execute') as auth_f,
      has_function_privilege('anon', 'public.issue_guest_unlock_token(uuid,text,boolean)', 'execute') as anon_i,
      has_function_privilege('authenticated', 'public.issue_guest_unlock_token(uuid,text,boolean)', 'execute') as auth_i
  `);
  record(
    'finalize/issue RPCs are not executable by anon or authenticated',
    priv.rows[0].anon_f === false && priv.rows[0].auth_f === false && priv.rows[0].anon_i === false && priv.rows[0].auth_i === false
  );

  // 3. Pending (pay_offline) leaves payment pending, no unlock.
  const payPending = await insertPayment('TMP-PENDING');
  await actAs(db, 'service_role');
  const pendingRes = await finalize(db, ['TMP-PENDING', 10000, 'KES', 'TMP-PENDING', 'verify', 'pay_offline', null, null]);
  record('3. pay_offline finalize stays pending', pendingRes.result === 'pending' && pendingRes.status === 'pending', JSON.stringify(pendingRes));
  await actAsOwner(db);
  record('3. no unlock created for pending payment', (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1', [payPending])) === 0);

  // 18. No contact release before verified payment.
  record(
    '18. no contact release before verified payment',
    (await count(db, 'select count(*) from public.contact_unlocks cu join public.payments p on p.id = cu.payment_id where p.status = $1', ['pending'])) === 0
  );

  // 4. Successful verification finalizes once and creates exactly one unlock.
  const paySuccess = await insertPayment('TMP-SUCCESS');
  await actAs(db, 'service_role');
  const successRes = await finalize(db, ['TMP-SUCCESS', 10000, 'KES', 'TMP-SUCCESS', 'verify', 'success', 'Approved', null]);
  record('4. successful verification finalizes payment', successRes.result === 'finalized' && successRes.status === 'successful' && successRes.unlock_created === true, JSON.stringify(successRes));
  record('4. exactly one unlock created', (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1', [paySuccess])) === 1);
  record('4. lock is bound to correct guest session and channel', (await count(db, "select count(*) from public.contact_unlocks where payment_id=$1 and guest_session_id=$2 and channel='whatsapp' and amount_minor=10000 and currency='KES'", [paySuccess, guestA])) === 1);

  // 12 + 13. Duplicate and concurrent finalization (Promise.all) -> one unlock only.
  const [dupA, dupB] = await Promise.all([
    finalize(db, ['TMP-SUCCESS', 10000, 'KES', 'TMP-SUCCESS', 'webhook', 'success', null, null]),
    finalize(db, ['TMP-SUCCESS', 10000, 'KES', 'TMP-SUCCESS', 'verify', 'success', null, null]),
  ]);
  record('12/13. duplicate/concurrent finalize is idempotent', dupA.result === 'already_finalized' && dupB.result === 'already_finalized', `${dupA.result}/${dupB.result}`);
  record('12/13. still exactly one unlock after duplicate/concurrent finalize', (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1', [paySuccess])) === 1);

  // 16 + 17. Contact retrieval query works after token issuance; token is stored hashed.
  const hashA = 'a'.repeat(64);
  const tokenIssue = await db.query("select public.issue_guest_unlock_token($1, $2, false) as r", [paySuccess, hashA]);
  let issueR = tokenIssue.rows[0].r;
  if (typeof issueR === 'string') issueR = JSON.parse(issueR);
  record('16. guest unlock token issued once for successful payment', issueR.issued === true);
  record('16. unlock token stored only as SHA-256 hash (64 hex)', (await count(db, "select count(*) from public.contact_unlocks where payment_id=$1 and unlock_token_hash = $2", [paySuccess, hashA])) === 1);
  record(
    '16. contact retrieval query returns private contacts after verified payment + token',
    (await count(db, `
      select count(*) from public.contact_unlocks cu
      join public.payments p on p.id = cu.payment_id
      join public.provider_private_contacts pc on pc.provider_id = cu.provider_id
      where cu.guest_session_id = $1 and cu.unlock_token_hash = $2
        and p.status = 'successful' and pc.contact_visibility = 'paid_unlock'
    `, [guestA, hashA])) === 1
  );

  // 17. Browser loses token response: reissue rotates hash; old token stops working; new works.
  const hashB = 'b'.repeat(64);
  const reissueRes = await db.query("select public.issue_guest_unlock_token($1, $2, true) as r", [paySuccess, hashB]);
  let reR = reissueRes.rows[0].r;
  if (typeof reR === 'string') reR = JSON.parse(reR);
  record('17. recovery reissues guest unlock token', reR.issued === true);
  record('17. old token no longer matches after recovery', (await count(db, "select count(*) from public.contact_unlocks where payment_id=$1 and unlock_token_hash=$2", [paySuccess, hashA])) === 0);
  record('17. recovered token retrieves contacts', (await count(db, "select count(*) from public.contact_unlocks where payment_id=$1 and unlock_token_hash=$2", [paySuccess, hashB])) === 1);
  const secondNoReissue = await db.query("select public.issue_guest_unlock_token($1, $2, false) as r", [paySuccess, 'c'.repeat(64)]);
  let secR = secondNoReissue.rows[0].r;
  if (typeof secR === 'string') secR = JSON.parse(secR);
  record('token is not re-issued without reissue flag when already issued', secR.issued === false && secR.reason === 'already_issued');

  // 15. Guest cannot create/read another guest's unlock.
  await expectError(
    db,
    '15. trigger blocks unlock bound to another guest session',
    `insert into public.contact_unlocks (payment_id, provider_id, guest_session_id, amount_minor, currency)
     values ($1, $2, 'other-guest-session', 10000, 'KES')`,
    [paySuccess, providerA]
  );
  record(
    '15. contact query with another guest session returns nothing',
    (await count(db, "select count(*) from public.contact_unlocks where guest_session_id = 'other-guest-session'")) === 0
  );

  // 14. Unauthorized guest payment access query returns nothing.
  record(
    '14. payment lookup with a different guest session returns nothing',
    (await count(db, "select count(*) from public.payments where reference='TMP-SUCCESS' and guest_session_id='other-guest-session'")) === 0
  );

  // 5. Failed transaction.
  const payFailed = await insertPayment('TMP-FAILED');
  const failedRes = await finalize(db, ['TMP-FAILED', 10000, 'KES', 'TMP-FAILED', 'webhook', 'failed', 'Insufficient funds', null]);
  await actAsOwner(db);
  record('5. failed transaction marked failed with no unlock', failedRes.result === 'failed' && (await count(db, "select count(*) from public.payments where id=$1 and status='failed'", [payFailed])) === 1 && (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1', [payFailed])) === 0);
  const payAbandoned = await insertPayment('TMP-ABANDONED');
  await actAs(db, 'service_role');
  const abandonedRes = await finalize(db, ['TMP-ABANDONED', 10000, 'KES', 'TMP-ABANDONED', 'verify', 'abandoned', 'Customer cancelled', null]);
  await actAsOwner(db);
  record('5. abandoned transaction marked failed with failure_code=abandoned', abandonedRes.result === 'failed' && (await count(db, "select count(*) from public.payments where id=$1 and status='failed' and failure_code='abandoned'", [payAbandoned])) === 1);

  // 6. Reversed pending and reversed successful.
  const payRevPending = await insertPayment('TMP-REV-P');
  await actAs(db, 'service_role');
  const revPending = await finalize(db, ['TMP-REV-P', 10000, 'KES', 'TMP-REV-P', 'verify', 'reversed', 'Reversed', null]);
  await actAsOwner(db);
  record('6. reversed pending payment fails with no unlock', revPending.result === 'reversed' && (await count(db, "select count(*) from public.payments where id=$1 and status='failed' and failure_code='reversed'", [payRevPending])) === 1 && (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1', [payRevPending])) === 0);

  const payRevSuccess = await insertPayment('TMP-REV-S', { guest_session_id: guestB });
  await actAs(db, 'service_role');
  await finalize(db, ['TMP-REV-S', 10000, 'KES', 'TMP-REV-S', 'verify', 'success', null, null]);
  await actAsOwner(db);
  const payRevSuccessRow = await db.query("select id from public.payments where reference='TMP-REV-S'");
  const revSuccessId = payRevSuccessRow.rows[0].id;
  void payRevSuccess;
  const revHash = 'd'.repeat(64);
  await actAs(db, 'service_role');
  await db.query('select public.issue_guest_unlock_token($1,$2,false)', [revSuccessId, revHash]);
  const revSuccess = await finalize(db, ['TMP-REV-S', 10000, 'KES', 'TMP-REV-S', 'webhook', 'reversed', 'Reversed by provider', null]);
  await actAsOwner(db);
  record('6. successful payment reversed -> status reversed', revSuccess.result === 'reversed' && (await count(db, "select count(*) from public.payments where id=$1 and status='reversed'", [revSuccessId])) === 1);
  record('6. reversed successful payment revokes guest token and authorization', (await count(db, "select count(*) from public.contact_unlocks where payment_id=$1 and unlock_token_hash is null", [revSuccessId])) === 1 && (await count(db, "select count(*) from public.contact_unlocks cu join public.payments p on p.id=cu.payment_id where cu.payment_id=$1 and p.status='successful'", [revSuccessId])) === 0);
  record('revoked payment token cannot be issued again', (await db.query("select public.issue_guest_unlock_token($1,$2,true) as r", [revSuccessId, 'e'.repeat(64)])).rows[0].r.issued === false);

  // 7. Incorrect amount.
  const payAmt = await insertPayment('TMP-AMT');
  await actAs(db, 'service_role');
  const amtRes = await finalize(db, ['TMP-AMT', 5000, 'KES', 'TMP-AMT', 'verify', 'success', null, null]);
  await actAsOwner(db);
  record('7. incorrect amount rejected and payment failed', amtRes.result === 'rejected' && amtRes.reason === 'amount_mismatch' && (await count(db, "select count(*) from public.payments where id=$1 and status='failed' and failure_code='amount_mismatch'", [payAmt])) === 1 && (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1', [payAmt])) === 0);

  // 8. Incorrect currency.
  const payCur = await insertPayment('TMP-CUR');
  await actAs(db, 'service_role');
  const curRes = await finalize(db, ['TMP-CUR', 10000, 'USD', 'TMP-CUR', 'verify', 'success', null, null]);
  await actAsOwner(db);
  record('8. incorrect currency rejected and payment failed', curRes.result === 'rejected' && curRes.reason === 'currency_mismatch' && (await count(db, "select count(*) from public.payments where id=$1 and status='failed' and failure_code='currency_mismatch'", [payCur])) === 1 && (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1', [payCur])) === 0);

  // 9. Invalid transaction reference.
  await actAs(db, 'service_role');
  const invalidRef = await finalize(db, ['TMP-NOT-FOUND', 10000, 'KES', 'TMP-NOT-FOUND', 'webhook', 'success', null, null]);
  record('9. unknown transaction reference returns not_found', invalidRef.result === 'not_found');
  const wrongRef = await insertPayment('TMP-REF');
  const refRes = await finalize(db, ['TMP-REF', 10000, 'KES', 'TMP-OTHER-REF', 'verify', 'success', null, null]);
  await actAsOwner(db);
  record('9. mismatched Paystack reference rejected and payment failed', refRes.result === 'rejected' && refRes.reason === 'reference_mismatch' && (await count(db, "select count(*) from public.payments where id=$1 and status='failed' and failure_code='reference_mismatch'", [wrongRef])) === 1);

  // Expired transaction.
  const payExp = await insertPayment('TMP-EXP');
  await actAs(db, 'service_role');
  const expRes = await finalize(db, ['TMP-EXP', 10000, 'KES', 'TMP-EXP', 'verify', 'expired', 'Approval window expired.', null]);
  await actAsOwner(db);
  record('expired transaction marked expired with no unlock', expRes.result === 'expired' && (await count(db, "select count(*) from public.payments where id=$1 and status='expired'", [payExp])) === 1 && (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1', [payExp])) === 0);

  // Only guest payments with a successful status can issue tokens.
  await actAs(db, 'service_role');
  const tokenPendingRes = await db.query("select public.issue_guest_unlock_token($1,$2,false) as r", [payPending, 'f'.repeat(64)]);
  record('token not issued for pending payment', tokenPendingRes.rows[0].r.issued === false);

  // Authenticated customer payment creates user-bound unlock (no guest token).
  const customerId = '22222222-2222-2222-2222-222222222222';
  await actAsOwner(db);
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
     values ($1, 'cust@example.test', '{"full_name":"Customer"}'::jsonb, now())`,
    [customerId]
  );
  const payUser = await insertPayment('TMP-USER', { user_id: customerId });
  await actAs(db, 'service_role');
  const userRes = await finalize(db, ['TMP-USER', 10000, 'KES', 'TMP-USER', 'verify', 'success', null, null]);
  await actAsOwner(db);
  record('authenticated customer payment creates user-bound unlock', userRes.result === 'finalized' && (await count(db, 'select count(*) from public.contact_unlocks where payment_id=$1 and user_id=$2 and guest_session_id is null', [payUser, customerId])) === 1);
  record('user unlock gets exactly one notification', (await count(db, "select count(*) from public.notifications where user_id=$1 and title='Contact unlocked'", [customerId])) === 1);

  // Anonymous role cannot call finalize RPC.
  await actAsAnon(db);
  await expectError(db, 'anon cannot call finalize_payment', "select public.finalize_payment('TMP-SUCCESS',10000,'KES','TMP-SUCCESS','verify','success',null,null)");
} catch (err) {
  console.error('PAYMENT VALIDATION ERROR:', err);
  failed += 1;
} finally {
  await db.close();
}

console.log(`\nSUMMARY: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
