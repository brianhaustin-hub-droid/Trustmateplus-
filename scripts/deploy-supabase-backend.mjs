#!/usr/bin/env node
// Completes the hosted Supabase backend setup for TrustMatePlus:
// 1. Auth URL configuration and password policy (Management API).
// 2. Edge Function secrets needed by the ready functions (Management API).
// 3. Deploy the ready Edge Functions (Supabase CLI, server-side bundling).
// 4. Verify the hosted Auth config, secrets, function list and endpoints.
//
// Safe to rerun: the Auth PATCH is idempotent, the secrets POST overwrites
// secrets with the same name, and function deploy updates existing functions.
// The script never deletes functions or secrets and never prints secret values.
//
// Requires SUPABASE_ACCESS_TOKEN (Supabase personal access token) in the
// environment. Run from anywhere:
//   node scripts/deploy-supabase-backend.mjs
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SUPABASE_CLI = 'supabase@3.8.0';

const URL_BASE = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN || '';
const ref = (() => {
  try { return new URL(URL_BASE).hostname.split('.')[0]; } catch { return ''; }
})();

// Ready functions include the Phase 3 payment functions (Charge API M-PESA,
// verification and webhook). They return SERVICE_NOT_CONFIGURED (501) until
// PAYSTACK_SECRET_KEY and PAYSTACK_WEBHOOK_SECRET are added as server secrets.
// claim-guest-payments still needs a separate security review before deploy.
const READY_FUNCTIONS = [
  { slug: 'guest-session-create', verifyJwt: false },
  { slug: 'unlock-provider-contact', verifyJwt: false },
  { slug: 'bookings-create', verifyJwt: false },
  { slug: 'bookings-update', verifyJwt: true },
  { slug: 'provider-applications-submit', verifyJwt: false },
  { slug: 'provider-profile-manage', verifyJwt: true },
  { slug: 'provider-availability-manage', verifyJwt: true },
  { slug: 'safety-report-submit', verifyJwt: false },
  { slug: 'admin-manage', verifyJwt: true },
  { slug: 'admin-bootstrap-owner', verifyJwt: false },
  { slug: 'account-manage', verifyJwt: true },
  { slug: 'auth-username-login', verifyJwt: false },
  { slug: 'payments-create-guest-unlock', verifyJwt: false },
  { slug: 'payments-verify', verifyJwt: false },
  { slug: 'paystack-webhook', verifyJwt: false },
];
const UNFINISHED_FUNCTIONS = [
  'media-presign-upload',
  'media-complete-upload',
  'media-delete',
  'media-moderate',
  'claim-guest-payments',
];

const SITE_URL = 'https://www.trustmateplus.ke';
const REDIRECT_URLS = [
  'http://localhost:3000',
  'http://localhost:3000/?auth_callback=1',
  'https://www.trustmateplus.ke',
  'https://www.trustmateplus.ke/?auth_callback=1',
  'https://trustmateplus.ke',
  'https://trustmateplus.ke/?auth_callback=1',
];
const AUTH_SETTINGS = {
  site_url: SITE_URL,
  uri_allow_list: REDIRECT_URLS.join(','),
  disable_signup: true,
  external_email_enabled: true,
  external_phone_enabled: true,
  external_google_enabled: false,
  mailer_autoconfirm: false,
  sms_autoconfirm: false,
  password_min_length: 10,
  password_required_characters: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789',
};
const FUNCTION_SECRETS = [
  { name: 'APP_ORIGINS', value: 'https://www.trustmateplus.ke,https://trustmateplus.ke' },
  { name: 'APP_DEV_ORIGIN', value: 'http://localhost:3000' },
  { name: 'GUEST_SESSION_TTL_HOURS', value: '24' },
];

function fail(message, code = 1) {
  console.error(`ERROR: ${message}`);
  process.exit(code);
}

if (!URL_BASE || !ref) fail('SUPABASE_URL is missing or invalid.', 2);
if (!/^[a-z]{20}$/.test(ref)) fail(`Supabase project ref "${ref}" is not valid.`, 2);
if (!PUB) fail('SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY) is missing.', 2);
if (!TOKEN) {
  console.error('Missing SUPABASE_ACCESS_TOKEN.');
  console.error('Save a Supabase personal access token as SUPABASE_ACCESS_TOKEN in');
  console.error('Freebuff Settings -> Project settings -> Secrets. Do not paste it in chat.');
  console.error('The token needs auth_config_read, auth_config_write, project_admin_write,');
  console.error('edge_functions_read, edge_functions_write, edge_functions_secrets_read,');
  console.error('edge_functions_secrets_write and projects_read (a standard personal');
  console.error('access token includes these).');
  process.exit(2);
}

const mgmt = `https://api.supabase.com/v1/projects/${ref}`;
const PERMISSION_HINTS = [
  { method: 'GET', path: '/config/auth', permission: 'auth_config_read' },
  { method: 'PATCH', path: '/config/auth', permission: 'auth_config_write and project_admin_write' },
  { method: 'GET', path: '/secrets', permission: 'edge_functions_secrets_read' },
  { method: 'POST', path: '/secrets', permission: 'edge_functions_secrets_write' },
  { method: 'GET', path: '/functions', permission: 'edge_functions_read' },
];
async function api(method, path, body) {
  const response = await fetch(`${mgmt}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
  if (!response.ok) {
    const detail = parsed?.message || parsed?.error || parsed?.msg || text.slice(0, 200);
    const hint = PERMISSION_HINTS.find((h) => h.method === method && h.path === path)?.permission;
    const need = hint ? ` (token needs permission: ${hint})` : '';
    throw new Error(`Management API ${method} ${path} returned ${response.status}: ${String(detail).slice(0, 240)}${need}`);
  }
  return parsed;
}

function normalizeAuthValue(key, value) {
  if (typeof value !== 'string') return value;
  if (key === 'uri_allow_list') {
    return value.split(',').map((item) => item.trim()).filter(Boolean).sort().join(',');
  }
  if (key === 'password_required_characters') return value.split('').sort().join('');
  return value;
}

console.log(`Project: ${ref}`);

console.log('1/5 Applying and checking Auth settings...');
await api('PATCH', '/config/auth', AUTH_SETTINGS);
const authNow = await api('GET', '/config/auth');
const authProblems = [];
for (const [key, wanted] of Object.entries(AUTH_SETTINGS)) {
  const got = authNow?.[key];
  const ok = normalizeAuthValue(key, got) === normalizeAuthValue(key, wanted);
  if (!ok) authProblems.push(`${key}: expected ${JSON.stringify(wanted)}, got ${JSON.stringify(got)}`);
  console.log(`  ${ok ? 'PASS' : 'FAIL'} | ${key}${ok ? '' : ` = ${JSON.stringify(got)}`}`);
}
if (authProblems.length) fail(`Auth settings do not match after PATCH:\n  - ${authProblems.join('\n  - ')}`);

console.log('2/5 Setting Edge Function secrets...');
for (const secret of FUNCTION_SECRETS) {
  if (secret.name.startsWith('SUPABASE_')) fail(`Secret name ${secret.name} is reserved by Supabase.`);
}
await api('POST', '/secrets', FUNCTION_SECRETS);
const existingSecrets = await api('GET', '/secrets');
const secretList = Array.isArray(existingSecrets) ? existingSecrets : (existingSecrets?.secrets ?? []);
const secretNames = new Set(secretList.map((secret) => secret?.name).filter(Boolean));
const missingSecrets = FUNCTION_SECRETS.map((secret) => secret.name).filter((name) => !secretNames.has(name));
if (missingSecrets.length) fail(`Secrets missing after POST: ${missingSecrets.join(', ')}`);
console.log(`  PASS | secrets present: ${FUNCTION_SECRETS.map((secret) => secret.name).join(', ')}`);

console.log('3/5 Checking config and deploying ready Edge Functions...');
const configText = readFileSync(resolve(ROOT, 'supabase/config.toml'), 'utf8');
const configProblems = [];
for (const { slug, verifyJwt } of READY_FUNCTIONS) {
  const block = configText.match(new RegExp(`\\[functions\\.${slug}\\]\\s*([\\s\\S]*?)(?=\\n\\[|$)`))?.[1] ?? '';
  const match = block.match(/verify_jwt\s*=\s*(true|false)/);
  if (!match) configProblems.push(`${slug}: missing verify_jwt in supabase/config.toml`);
  else if ((match[1] === 'true') !== verifyJwt) {
    configProblems.push(`${slug}: expected verify_jwt = ${verifyJwt}, config has ${match[1]}`);
  }
}
if (configProblems.length) fail(`supabase/config.toml does not match the ready-function list:\n  - ${configProblems.join('\n  - ')}`);
console.log('  PASS | config verify_jwt matches the ready-function list');

const deploy = spawnSync(
  'npx',
  [
    '--yes', SUPABASE_CLI, 'functions', 'deploy', ...READY_FUNCTIONS.map((f) => f.slug),
    `--remote=${ref}`, '--use-api', '--jobs', '4', '--yes',
  ],
  { cwd: ROOT, env: { ...process.env, SUPABASE_ACCESS_TOKEN: TOKEN }, stdio: 'inherit' }
);
if (deploy.error) fail(`Could not start npx: ${deploy.error.message}`);
if (deploy.status !== 0) fail(`Function deployment failed with exit code ${deploy.status}.`, deploy.status || 1);
console.log(`  PASS | deployed ${READY_FUNCTIONS.length} ready functions`);

console.log('4/5 Verifying deployed function list...');
const functions = await api('GET', '/functions');
const deployed = new Map((Array.isArray(functions) ? functions : []).map((f) => [f.slug, f]));
const functionProblems = [];
for (const { slug, verifyJwt } of READY_FUNCTIONS) {
  const fn = deployed.get(slug);
  const problems = [];
  if (!fn) problems.push('not deployed');
  else {
    if (fn.verify_jwt !== verifyJwt) problems.push(`verify_jwt is ${fn.verify_jwt}, expected ${verifyJwt}`);
    if (fn.status === 'REMOVED') problems.push('status is REMOVED');
  }
  if (problems.length) functionProblems.push(`${slug}: ${problems.join('; ')}`);
  console.log(`  ${problems.length ? 'FAIL' : 'PASS'} | ${slug} | verify_jwt=${fn?.verify_jwt ?? 'missing'} | status=${fn?.status ?? 'missing'}`);
}
const readySlugs = new Set(READY_FUNCTIONS.map((f) => f.slug));
const extras = [...deployed.keys()].filter((slug) => !readySlugs.has(slug)).sort();
if (extras.length) console.log(`  NOTE | other functions exist and were left unchanged: ${extras.join(', ')}`);
const unfinishedDeployed = extras.filter((slug) => UNFINISHED_FUNCTIONS.includes(slug));
if (unfinishedDeployed.length) {
  console.log(`  WARNING | unfinished functions are deployed and were left unchanged: ${unfinishedDeployed.join(', ')}`);
}
if (functionProblems.length) fail(`Function list check failed:\n  - ${functionProblems.join('\n  - ')}`);

console.log('5/5 Checking public function endpoints...');
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
async function probe(path, options, expected) {
  let last = { ok: false, status: 0 };
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch(`${URL_BASE}${path}`, options);
      const ok = expected(response);
      last = { ok, status: response.status };
      if (ok) return last;
    } catch (error) {
      last = { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
    }
    if (attempt < 5) await sleep(3000);
  }
  return last;
}
const checks = [];
async function check(label, path, options, expected) {
  const result = await probe(path, options, expected);
  checks.push({ label, ...result });
  console.log(`  ${result.ok ? 'PASS' : 'FAIL'} | ${label} | ${result.status ? `HTTP ${result.status}` : 'request failed'}`);
}
await check('guest-session-create deployed (GET -> 405)', '/functions/v1/guest-session-create', {
  method: 'GET', headers: { apikey: PUB },
}, (r) => r.status === 405);
await check('account-manage protected (no JWT -> 401)', '/functions/v1/account-manage', {
  method: 'POST',
  headers: { apikey: PUB, 'Content-Type': 'application/json' },
  body: '{}',
}, (r) => r.status === 401);
await check('CORS preflight allows production origin', '/functions/v1/guest-session-create', {
  method: 'OPTIONS',
  headers: {
    apikey: PUB,
    Origin: 'https://www.trustmateplus.ke',
    'Access-Control-Request-Method': 'POST',
  },
}, (r) => r.status === 204 && r.headers.get('access-control-allow-origin') === 'https://www.trustmateplus.ke');
await check('CORS preflight allows local dev origin', '/functions/v1/guest-session-create', {
  method: 'OPTIONS',
  headers: {
    apikey: PUB,
    Origin: 'http://localhost:3000',
    'Access-Control-Request-Method': 'POST',
  },
}, (r) => r.status === 204 && r.headers.get('access-control-allow-origin') === 'http://localhost:3000');
await check('CORS preflight rejects unknown origin', '/functions/v1/guest-session-create', {
  method: 'OPTIONS',
  headers: {
    apikey: PUB,
    Origin: 'https://not-allowed.example',
    'Access-Control-Request-Method': 'POST',
  },
}, (r) => r.headers.get('access-control-allow-origin') === null);

const failed = checks.filter((c) => !c.ok);
if (failed.length) fail(`${failed.length} endpoint check(s) failed.`);
console.log('DONE: hosted Auth settings, function secrets and 11 ready functions are set and verified.');
