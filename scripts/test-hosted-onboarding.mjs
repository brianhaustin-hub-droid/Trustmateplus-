// Hosted end-to-end test for public provider onboarding and admin workflow.
// Uses .env.local (never prints secrets). Creates a disposable admin account and
// test application, then removes all test records.
// Run: node scripts/test-hosted-onboarding.mjs
import { readFileSync } from 'node:fs';

const env = {};
for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
}
const BASE = (env.SUPABASE_URL || '').replace(/\/$/, '');
const ANON = env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY;
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
if (!BASE || !ANON || !SERVICE) { console.error('Missing Supabase env values in .env.local'); process.exit(2); }

const results = [];
const rec = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
};

async function parse(res) {
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}
async function svc(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  return parse(res);
}
async function anon(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  return parse(res);
}
async function fn(name, body, opts = {}) {
  const res = await fetch(`${BASE}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json', Origin: 'https://www.trustmateplus.ke', ...(opts.headers || {}) },
    body: JSON.stringify(body),
  });
  return parse(res);
}

const testEmail = 'onboarding.test@example.invalid';
const adminEmail = 'onboarding.admin.test@example.invalid';
const adminPassword = 'TestAdminPass12345';

const authBefore = await svc('/auth/v1/admin/users?per_page=200');

// Clean any stale test records from an interrupted earlier run.
const stale = await svc('/rest/v1/provider_applications?phone_private=eq.%2B254799887766&select=id,linked_provider_id');
for (const row of stale.data || []) {
  if (row.linked_provider_id) await svc(`/rest/v1/provider_profiles?id=eq.${row.linked_provider_id}`, { method: 'DELETE' });
  await svc(`/rest/v1/provider_applications?id=eq.${row.id}`, { method: 'DELETE' });
}
const staleAdmin = (authBefore.data?.users || []).find((u) => u.email === adminEmail);
if (staleAdmin) await svc(`/auth/v1/admin/users/${staleAdmin.id}`, { method: 'DELETE' });
await svc('/rest/v1/provider_application_rate_limits?id=not.is.null', { method: 'DELETE' });
const authClean = await svc('/auth/v1/admin/users?per_page=200');
const usersBefore = (authClean.data?.users || []).length;

// Pick a real public neighbourhood with coordinates and an active category.
const locRes = await svc('/rest/v1/locations?level=eq.neighbourhood&latitude=not.is.null&longitude=not.is.null&is_active=eq.true&public_display=eq.true&review_status=eq.approved&boundary_review=is.null&select=id,parent_id,county_id,name&limit=1');
const nbh = locRes.data?.[0];
const townRes = nbh ? await svc(`/rest/v1/locations?id=eq.${nbh.parent_id}&select=id,parent_id,county_id,name`) : { data: [] };
const town = townRes.data?.[0];
const countyId = town?.parent_id || town?.county_id || nbh?.county_id;
const catRes = await svc('/rest/v1/categories?is_active=eq.true&select=id,slug,name&limit=1');
const category = catRes.data?.[0];
rec('Hosted reference data ready (location with map coordinates + category)', Boolean(nbh && town && countyId && category), `${nbh?.name || 'none'} / ${category?.slug || 'none'}`);
if (!nbh || !town || !category) process.exit(1);

const baseApp = {
  fullName: 'Test Applicant Name',
  displayName: 'Test Applicant Public',
  phonePrivate: '0799887766',
  whatsappPrivate: '0799887766',
  countyId,
  townId: town.id,
  neighbourhoodId: nbh.id,
  categorySlugs: [category.slug],
  shortBio: 'Short professional biography for a hosted onboarding test.',
  description: 'Detailed description for the hosted onboarding test application. This text is long enough to pass validation checks.',
  interests: ['Dining', 'Events'],
  languages: ['English', 'Kiswahili'],
  hourlyRateKes: 3500,
  minimumBookingDuration: '1 hour',
  dailyRateKes: 25000,
  eventRateKes: 12000,
  additionalRates: [{ label: 'Airport pickup', amountKes: 2000 }],
  availableDays: ['friday', 'saturday'],
  availableHours: '10:00 - 22:00',
  preferredBookingArrangements: '24 hours notice, public venues only',
  adultConfirmed: true,
  consentConfirmed: true,
  publicationConsent: true,
  platformRulesConfirmed: true,
  mediaRightsConfirmed: true,
  website: '',
};

// 1. Public submission without login or email.
const pre = await fetch(`${BASE}/functions/v1/provider-applications-submit`, {
  method: 'OPTIONS',
  headers: { apikey: ANON, Origin: 'https://www.trustmateplus.ke', 'Access-Control-Request-Method': 'POST' },
});
rec('Public CORS preflight allows production origin', pre.status === 204 && pre.headers.get('access-control-allow-origin') === 'https://www.trustmateplus.ke', `HTTP ${pre.status}`);
const preBad = await fetch(`${BASE}/functions/v1/provider-applications-submit`, {
  method: 'OPTIONS',
  headers: { apikey: ANON, Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
});
rec('Public CORS preflight rejects unknown origin', preBad.headers.get('access-control-allow-origin') === null, `HTTP ${preBad.status}`);

const noConsent = await fn('provider-applications-submit', { ...baseApp, publicationConsent: false });
rec('Submission rejects missing consent', noConsent.status === 400 && noConsent.data?.ok === false, `HTTP ${noConsent.status}`);
const honeypot = await fn('provider-applications-submit', { ...baseApp, website: 'https://spam.example' });
rec('Submission rejects honeypot field', honeypot.status === 400, `HTTP ${honeypot.status}`);
const badPhone = await fn('provider-applications-submit', { ...baseApp, phonePrivate: '12345' });
rec('Submission rejects invalid phone format', badPhone.status === 400 && badPhone.data?.error?.code === 'INVALID_PHONE', `HTTP ${badPhone.status}`);

const submit = await fn('provider-applications-submit', baseApp);
const ref = submit.data?.data?.reference;
rec('Visitor submits valid application without login or email', submit.status === 200 && submit.data?.ok === true && Boolean(ref), `HTTP ${submit.status} ref=${ref || ''}`);
rec('Public response hides legal name and phone', !JSON.stringify(submit.data).includes('Test Applicant') && !JSON.stringify(submit.data).includes('799887766'), '');
rec('Public submission gets production CORS header', submit.headers.get('access-control-allow-origin') === 'https://www.trustmateplus.ke', '');
const dup = await fn('provider-applications-submit', baseApp);
rec('Duplicate application is blocked', dup.status === 409 && dup.data?.error?.code === 'DUPLICATE_APPLICATION', `HTTP ${dup.status}`);

const authAfterSubmit = await svc('/auth/v1/admin/users?per_page=200');
rec('Public submission creates zero Auth accounts', (authAfterSubmit.data?.users || []).length === usersBefore, `before=${usersBefore} after=${(authAfterSubmit.data?.users || []).length}`);

const anonInsert = await anon('/rest/v1/provider_applications', {
  method: 'POST',
  headers: { Prefer: 'return=representation' },
  body: JSON.stringify({ full_name: 'Anon', display_name: 'Anon', phone_private: '+254700000000' }),
});
rec('Anon direct insert into provider_applications is denied', [400, 401, 403].includes(anonInsert.status), `HTTP ${anonInsert.status}`);
const anonReadApps = await anon('/rest/v1/provider_applications?select=id');
rec('Anon cannot read provider_applications', [401, 403].includes(anonReadApps.status) || (Array.isArray(anonReadApps.data) && anonReadApps.data.length === 0), `HTTP ${anonReadApps.status}`);
const anonUpdateApps = await anon(`/rest/v1/provider_applications?reference=eq.${encodeURIComponent(ref || 'x')}`, {
  method: 'PATCH',
  body: JSON.stringify({ status: 'approved' }),
});
rec('Anon cannot change application status', [401, 403, 404].includes(anonUpdateApps.status), `HTTP ${anonUpdateApps.status}`);

// 2. Admin-only application access: create disposable admin.
const createdAdmin = await svc('/auth/v1/admin/users', {
  method: 'POST',
  body: JSON.stringify({
    email: adminEmail,
    password: adminPassword,
    email_confirm: true,
    user_metadata: { full_name: 'Onboarding Test Admin', display_name: 'Test Admin' },
  }),
});
const adminId = createdAdmin.data?.id || createdAdmin.data?.user?.id;
if (!adminId) { console.error('Could not create temp admin', createdAdmin.data); process.exit(1); }
await svc('/rest/v1/user_roles', {
  method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates' },
  body: JSON.stringify({ user_id: adminId, role: 'admin' }),
});
const tokenRes = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: ANON, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: adminEmail, password: adminPassword }),
});
const tokenJson = await tokenRes.json();
const adminToken = tokenJson.access_token;
rec('Disposable test administrator can sign in', Boolean(adminToken), `HTTP ${tokenRes.status}`);
const adminCall = (action, payload = {}) => fn('admin-manage', { action, payload }, { headers: { Authorization: `Bearer ${adminToken}` } });

const anonAdmin = await fn('admin-manage', { action: 'list_applications', payload: {} });
rec('Visitor cannot call application management function', [401, 403].includes(anonAdmin.status), `HTTP ${anonAdmin.status}`);
const nonAdminApps = await anon('/rest/v1/provider_applications?select=id');
rec('Ordinary visitors cannot read application rows through the Data API', [401, 403].includes(nonAdminApps.status) || (Array.isArray(nonAdminApps.data) && nonAdminApps.data.length === 0), `HTTP ${nonAdminApps.status}`);

const adminApps = await adminCall('list_applications', { status: 'all' });
const appRow = (adminApps.data?.data?.applications || []).find((a) => a.reference === ref);
rec('Application appears in administrator dashboard list', adminApps.status === 200 && Boolean(appRow), `status=${appRow?.status || 'missing'}`);
rec('Application private phone visible only to administrator', appRow?.phone_private === '+254799887766' && appRow?.full_name === 'Test Applicant Name', '');
rec('New application starts pending review', appRow?.status === 'pending_review', '');
const detail = await adminCall('get_application', { applicationId: appRow.id });
rec('Administrator can open complete application', detail.status === 200 && detail.data?.data?.application?.short_bio?.includes('hosted onboarding test') && detail.data.data.application.category_names.length === 1, '');

// Admin actions: request info, reject, edit info, internal notes.
const infoRes = await adminCall('review_application', { applicationId: appRow.id, status: 'more_info_required', adminNotes: 'Please confirm availability.', internalNotes: 'Internal check 1' });
rec('Admin can request additional information', infoRes.status === 200 && infoRes.data?.data?.status === 'more_info_required', `HTTP ${infoRes.status}`);
const rejRes = await adminCall('review_application', { applicationId: appRow.id, status: 'rejected', adminNotes: 'Test reject', internalNotes: 'Test internal' });
rec('Admin can reject application', rejRes.status === 200 && rejRes.data?.data?.status === 'rejected', `HTTP ${rejRes.status}`);
const editRes = await adminCall('update_application', {
  applicationId: appRow.id,
  updates: { display_name: 'Test Public Edited', hourly_rate_kes: 4200, description: 'Administrator edited description for the hosted onboarding test application. This is long enough.' },
});
rec('Admin can edit application information', editRes.status === 200 && editRes.data?.data?.display_name === 'Test Public Edited' && Number(editRes.data?.data?.hourly_rate_kes) === 4200, `HTTP ${editRes.status}`);
const notesRes = await adminCall('update_application', { applicationId: appRow.id, updates: { admin_notes: 'Review note', internal_notes: 'Internal note updated' } });
rec('Admin can add internal review notes', notesRes.status === 200 && notesRes.data?.data?.internal_notes === 'Internal note updated', `HTTP ${notesRes.status}`);

// 3. Approve application and create provider profile without a login.
const convert = await adminCall('approve_application_create_provider', { applicationId: appRow.id });
const provider = convert.data?.data?.provider;
const providerId = provider?.id;
rec('Admin approves application and creates provider profile', convert.status === 200 && Boolean(providerId), `HTTP ${convert.status}`);
rec('New profile defaults: unpublished, unverified, admin-managed, no login account', provider?.listing_status === 'unpublished' && provider?.verification_status === 'unverified' && provider?.managed_by_admin === true && provider?.ownership_type === 'administrator_managed' && provider?.owner_user_id === null, `status=${provider?.listing_status} verify=${provider?.verification_status}`);
const appsAfterConvert = await adminCall('list_applications', { status: 'approved' });
const linkedApp = (appsAfterConvert.data?.data?.applications || []).find((a) => a.reference === ref);
rec('Application status approved and linked to provider profile', linkedApp?.status === 'approved' && linkedApp?.linked_provider_id === providerId, '');
const authAfterConvert = await svc('/auth/v1/admin/users?per_page=200');
const providerAuthUsers = (authAfterConvert.data?.users || []).filter((u) => u.id !== adminId && u.email !== adminEmail);
rec('Provider profile creation creates zero additional Auth accounts', providerAuthUsers.length === 0, `providersAuth=${providerAuthUsers.length}`);
const privContacts = await svc(`/rest/v1/provider_private_contacts?provider_id=eq.${providerId}&select=*`);
rec('Private contact details moved to provider_private_contacts', privContacts.data?.[0]?.phone_number === '+254799887766' && privContacts.data?.[0]?.legal_name_private === 'Test Applicant Name', '');
const profCats = await svc(`/rest/v1/provider_profile_categories?provider_id=eq.${providerId}&select=category_id`);
rec('Approved categories copied to provider profile', (profCats.data || []).length === 1 && profCats.data[0].category_id === category.id, '');

const publicBefore = await anon(`/rest/v1/provider_profiles?id=eq.${providerId}&select=id,display_name,listing_status`);
rec('Unpublished profile is not publicly readable', !(Array.isArray(publicBefore.data) && publicBefore.data.length > 0), `HTTP ${publicBefore.status}`);

// 4. Admin edits profile, then publishes.
const upd = await adminCall('update_provider', {
  providerId,
  updates: { description: 'Administrator updated description for published marketplace test listing.', hourly_rate_kes: 4500, available_hours: '09:00 - 21:00' },
  contacts: { whatsapp_number: '0799887766' },
});
rec('Admin can edit provider profile and contacts', upd.status === 200 && Number(upd.data?.data?.hourly_rate_kes) === 4500, `HTTP ${upd.status}`);
const pub = await adminCall('set_provider_listing_status', { providerId, status: 'published' });
rec('Admin can publish provider profile', pub.status === 200 && pub.data?.data?.listing_status === 'published', `HTTP ${pub.status}`);
const publicAfter = await anon(`/rest/v1/provider_profiles?id=eq.${providerId}&select=id,display_name,listing_status,verification_status,county_id,town_id,neighbourhood_id,public_map_enabled,hourly_rate_kes`);
const publicRow = publicAfter.data?.[0];
rec('Published profile appears in public marketplace query', publicAfter.status === 200 && publicRow?.display_name === 'Test Public Edited' && publicRow?.verification_status === 'unverified', `HTTP ${publicAfter.status}`);
rec('Published profile is enabled for the public map', publicRow?.public_map_enabled === true, `public_map_enabled=${publicRow?.public_map_enabled}`);
const publicCats = await anon(`/rest/v1/provider_profile_categories?provider_id=eq.${providerId}&select=category_id`);
rec('Published profile categories are publicly readable', Array.isArray(publicCats.data) && publicCats.data.length === 1, '');
const anonContacts = await anon(`/rest/v1/provider_private_contacts?provider_id=eq.${providerId}&select=*`);
rec('Public cannot read private contact records', [401, 403].includes(anonContacts.status) || (Array.isArray(anonContacts.data) && anonContacts.data.length === 0), `HTTP ${anonContacts.status}`);
const mapLoc = await anon(`/rest/v1/locations?id=eq.${publicRow?.neighbourhood_id}&select=id,name,latitude,longitude,level,is_active,public_display,review_status`);
const mapLocRow = mapLoc.data?.[0];
rec('Published profile maps to a public location with coordinates', Boolean(mapLocRow && mapLocRow.latitude !== null && mapLocRow.longitude !== null && mapLocRow.level === 'neighbourhood'), `${mapLocRow?.name || 'none'}`);
const anonPubUpdate = await anon(`/rest/v1/provider_profiles?id=eq.${providerId}`, {
  method: 'PATCH',
  body: JSON.stringify({ listing_status: 'suspended' }),
});
rec('Public cannot publish or change provider profile', [400, 401, 403].includes(anonPubUpdate.status), `HTTP ${anonPubUpdate.status}`);

// 5. Suspend -> hidden; archive; restore; request deletion; permanent delete.
const susp = await adminCall('set_provider_listing_status', { providerId, status: 'suspended' });
const publicSusp = await anon(`/rest/v1/provider_profiles?id=eq.${providerId}&select=id`);
rec('Admin can suspend profile and it disappears publicly', susp.status === 200 && !(Array.isArray(publicSusp.data) && publicSusp.data.length > 0), `HTTP ${susp.status}`);
const arch = await adminCall('archive_provider', { providerId });
rec('Admin can archive provider profile', arch.status === 200 && Boolean(arch.data?.data?.archived_at), `HTTP ${arch.status}`);
const restRes = await adminCall('restore_archived_provider', { providerId });
rec('Admin can restore archived profile (still unpublished)', restRes.status === 200 && restRes.data?.data?.archived_at === null && restRes.data?.data?.listing_status === 'unpublished', `HTTP ${restRes.status}`);
const delReq = await adminCall('request_provider_deletion', { providerId, reason: 'Test deletion request' });
rec('Admin can record a provider deletion request', delReq.status === 200 && Boolean(delReq.data?.data?.deletion_requested_at), `HTTP ${delReq.status}`);
const badDel = await adminCall('permanently_delete_provider', { providerId, confirmation: 'yes' });
rec('Permanent delete requires typed DELETE confirmation', badDel.status === 400 && badDel.data?.error?.code === 'CONFIRMATION_REQUIRED', `HTTP ${badDel.status}`);
const del = await adminCall('permanently_delete_provider', { providerId, confirmation: 'DELETE' });
rec('Admin can permanently delete provider profile with confirmation', del.status === 200 && del.data?.data?.deleted === true, `HTTP ${del.status}`);
const goneProfile = await svc(`/rest/v1/provider_profiles?id=eq.${providerId}&select=id`);
const goneContacts = await svc(`/rest/v1/provider_private_contacts?provider_id=eq.${providerId}&select=provider_id`);
const goneCats = await svc(`/rest/v1/provider_profile_categories?provider_id=eq.${providerId}&select=provider_id`);
rec('Permanent delete removes profile, private contacts and profile categories', (goneProfile.data || []).length === 0 && (goneContacts.data || []).length === 0 && (goneCats.data || []).length === 0, '');
const deleteAudit = await svc(`/rest/v1/admin_audit_logs?entity_type=eq.provider_profile&entity_id=eq.${providerId}&select=action,actor_user_id&order=id.desc&limit=20`);
const delLog = (deleteAudit.data || []).find((l) => l.action === 'provider_profile.permanently_deleted');
rec('Permanent delete is audited with the performing administrator', delLog?.actor_user_id === adminId, '');

// 6. Archive application, confirm filters, location preservation, audit logs.
const appArchive = await adminCall('archive_application', { applicationId: appRow.id, reason: 'Test cleanup archive' });
rec('Admin can archive an application', appArchive.status === 200 && appArchive.data?.data?.status === 'archived', `HTTP ${appArchive.status}`);
const appFilterArchived = await adminCall('list_applications', { status: 'archived' });
rec('Archived filter returns the archived application', (appFilterArchived.data?.data?.applications || []).some((a) => a.reference === ref), '');

const locCount = await svc('/rest/v1/locations?select=id&limit=1', { headers: { Prefer: 'count=exact' } });
const locRange = locCount.headers.get('content-range') || '';
rec('All 914 Kenyan location records preserved', locRange.includes('/914'), locRange);
const finalAuditCount = await svc(`/rest/v1/admin_audit_logs?entity_type=eq.provider_application&entity_id=eq.${appRow.id}`);
rec('Administrative actions recorded in audit logs', (finalAuditCount.data || []).length >= 6, `entries=${(finalAuditCount.data || []).length}`);

// Cleanup test-only records (keeps the hosted project clean).
await svc(`/rest/v1/provider_applications?id=eq.${appRow.id}`, { method: 'DELETE' });
await svc('/rest/v1/provider_application_rate_limits?id=not.is.null', { method: 'DELETE' });
await svc(`/rest/v1/admin_audit_logs?entity_type=eq.provider_application&entity_id=eq.${appRow.id}`, { method: 'DELETE' });
await svc(`/rest/v1/admin_audit_logs?entity_type=eq.provider_profile&entity_id=eq.${providerId}`, { method: 'DELETE' });
await svc(`/auth/v1/admin/users/${adminId}`, { method: 'DELETE' });
const finalApps = await svc('/rest/v1/provider_applications?select=id');
const finalProfiles = await svc('/rest/v1/provider_profiles?select=id');
const finalAuth = await svc('/auth/v1/admin/users?per_page=200');
rec('Test cleanup: applications/profiles empty, no test Auth user left', (finalApps.data || []).length === 0 && (finalProfiles.data || []).length === 0 && (finalAuth.data?.users || []).length === usersBefore, `apps=${(finalApps.data || []).length} profiles=${(finalProfiles.data || []).length} users=${(finalAuth.data?.users || []).length}`);

const failed = results.filter((r) => !r.ok);
console.log(`SUMMARY: ${results.length - failed.length} passed, ${failed.length} failed`);
if (failed.length) process.exit(1);
