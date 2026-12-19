#!/usr/bin/env node
// Sets up and updates MK Sports' Supabase project through the Management API, so no database password is needed.
// Run by .github/workflows/supabase-deploy.yml:
//   node supabase/deploy/deploy.mjs prepare   migrations, anonymous sign-ins, the alerts job's key, the Web Push
//                                             key pair (made once), function secrets
//   (the workflow deploys the alerts function with the Supabase CLI here)
//   node supabase/deploy/deploy.mjs finish    the 5-minute schedule, the pipeline timer, a check of every part, and the values the app
//                                             build needs (the project URL and the publishable key, both public)
// Needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF; FCM_SERVICE_ACCOUNT, FOOTBALL_DATA_ORG_KEY and
// PIPELINE_DISPATCH_TOKEN (the pipeline timer's GitHub token) are optional.
// Secret values are never printed (and are masked in the GitHub log).
import { generateKeyPairSync } from 'node:crypto';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const REF = process.env.SUPABASE_PROJECT_REF ?? '';
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN ?? '';
const API = (process.env.MK_SUPABASE_API ?? 'https://api.supabase.com').replace(/\/+$/, '');
const PROJECT_URL = (process.env.MK_PROJECT_URL ?? `https://${REF}.supabase.co`).replace(/\/+$/, '');
const CRON_KEY_NAME = 'mk_alerts_cron';
const GH_API = (process.env.MK_GITHUB_API ?? 'https://api.github.com').replace(/\/+$/, '');
const REPO = process.env.GITHUB_REPOSITORY || 'Dynohunter3/mk-sports';
// the pipeline timer starts these workflows on their own schedules (keep in step with their `cron:` lines)
const TIMER_JOBS = [
  ['mk-prekick-odds', '11,41 * * * *', 'prekick-odds.yml'],
  ['mk-data-pipeline', '17 */6 * * *', 'data-pipeline.yml'],
];
const log = (s) => console.log(s);
// ::add-mask:: takes one line: anything after a line break is printed into the (public) log as plain text. So a value
// with line breaks (FCM_SERVICE_ACCOUNT is a JSON file) is masked line by line; lines that are only JSON punctuation
// are left out, since masking "{" would hide every brace in the rest of the log.
const mask = (v) => {
  if (!v || !process.env.GITHUB_ACTIONS) return;
  for (const line of String(v).split(/\r?\n/)) {
    const t = line.trim();
    if (t && !/^[{}[\],]+$/.test(t)) console.log(`::add-mask::${t}`);
  }
};
const summary = (s) => (process.env.GITHUB_STEP_SUMMARY ? appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + '\n') : log(s));

async function api(method, path, body) {
  const r = await fetch(`${API}/v1/projects/${REF}${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) {
    const where = `${method} ${path.replace(/\?.*/, '')}: HTTP ${r.status} ${text.slice(0, 300)}`;
    if (/read-only transaction/i.test(text)) throw new Error(`${where}\n\n${READ_ONLY_HELP}`);
    if (r.status === 401 || r.status === 403) throw new Error(`${where}\n\n${TOKEN_HELP}`);
    throw new Error(where);
  }
  return text ? JSON.parse(text) : null;
}

// what a fine-grained access token needs (from the Management API's own spec); a full-access token has them all
const PERMISSIONS = 'database_write, auth_config_write, project_admin_read, project_admin_write, api_gateway_keys_read, api_gateway_keys_secret_read, api_gateway_keys_write, edge_functions_secrets_write, edge_functions_read, edge_functions_write';
const NEW_TOKEN = `Make a new access token at https://supabase.com/dashboard/account/tokens with full access, or, if you make a fine-grained token, with these permissions for the project: ${PERMISSIONS}. Then replace the SUPABASE_ACCESS_TOKEN secret and run again (docs/LIVE_SETUP.md, step 1).`;
const TOKEN_HELP = `Supabase refused the access token. ${NEW_TOKEN}`;
const READ_ONLY_HELP = `Supabase ran the change read-only (the diagnosis above says why). If the access token may only read (the usual cause): ${NEW_TOKEN}`;

/** Why did a change run read-only? Only reads: the database role and settings, and which settings the token may read. */
async function diagnoseReadOnly() {
  const facts = [];
  try {
    const [r] = await api('POST', '/database/query', { query: "select current_user as role, current_setting('transaction_read_only') as tx, current_setting('default_transaction_read_only') as dflt", read_only: false });
    facts.push(`database role: ${r?.role}; this query read-only: ${r?.tx}; project default read-only: ${r?.dflt}`);
    // seen on 4 Dec 2026 with a token that may only read: role supabase_read_only_user, read-only on, default on
    if (/read_only/i.test(String(r?.role))) facts.push('=> Supabase runs this token\'s queries as its read-only user: the token has read permission only');
    else if (r?.dflt === 'on') facts.push('=> the project itself is read-only (Supabase does this when the database disk is full), not the token');
    else if (r?.tx === 'on') facts.push('=> Supabase made the token\'s queries read-only: the token has read permission only');
  } catch (e) {
    facts.push(`database: ${String(e.message).split('\n')[0]}`);
  }
  for (const [path, what] of [['/readonly', 'read-only mode setting'], ['/config/auth', 'auth settings'], ['/api-keys', 'API keys'], ['/functions', 'Edge Functions'], ['/secrets', 'function secrets']]) {
    const r = await fetch(`${API}/v1/projects/${REF}${path}`, { headers: { Authorization: `Bearer ${TOKEN}` } }).catch(() => null);
    let extra = '';
    if (r?.ok && path === '/readonly') extra = ` (enabled: ${(await r.json().catch(() => ({}))).enabled})`;
    facts.push(`token may read ${what}: ${r ? (r.ok ? 'yes' : `no (HTTP ${r.status})`) : 'no answer'}${extra}`);
  }
  console.log(['Diagnosis:', ...facts.map((f) => `  ${f}`)].join('\n'));
}

/** Run SQL as the database owner (never read-only). `parameters` keep secret values out of the query text. */
const sql = (query, parameters) => api('POST', '/database/query', parameters ? { query, parameters, read_only: false } : { query, read_only: false });

async function migrate() {
  await sql(`create schema if not exists mk_deploy;
    create table if not exists mk_deploy.migrations (version text primary key, name text not null, applied_at timestamptz not null default now());
    revoke all on schema mk_deploy from public;`).catch(async (e) => {
    if (/read-only transaction/i.test(e.message)) await diagnoseReadOnly();
    throw e;
  });
  const done = new Set(((await sql('select version from mk_deploy.migrations')) ?? []).map((r) => r.version));
  const files = readdirSync(join(here, '..', 'migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    const m = /^(\d{14})_([a-z0-9_]+)\.sql$/.exec(f);
    if (!m) throw new Error(`Migration names look like 20261203000000_some_name.sql: ${f}`);
    if (done.has(m[1])) continue;
    // one request: the migration and its record succeed or fail together
    await sql(`${readFileSync(join(here, '..', 'migrations', f), 'utf8')}\n;insert into mk_deploy.migrations (version, name) values ('${m[1]}', '${m[2]}');`);
    log(`applied ${f}`);
  }
  log(`migrations: ${files.length} in the repository, ${files.length - done.size} newly applied`);
}

async function vaultPut(name, value) {
  await sql('select vault.update_secret(id, $1) from vault.secrets where name = $2', [value, name]);
  await sql('select vault.create_secret($1, $2) where not exists (select 1 from vault.secrets where name = $2)', [value, name]);
}

/** The secret key the 5-minute job calls the function with (its own key, so it can be rotated alone). */
async function cronKey() {
  const keys = (await api('GET', '/api-keys?reveal=true')) ?? [];
  let k = keys.find((x) => x.type === 'secret' && x.name === CRON_KEY_NAME);
  if (!k) k = await api('POST', '/api-keys?reveal=true', { type: 'secret', name: CRON_KEY_NAME, description: 'MK Sports: pg_cron calls the alerts function with this key' });
  if (!k?.api_key) throw new Error('Could not read the alerts job key');
  mask(k.api_key);
  return k.api_key;
}

function newVapid() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');
  return { publicKey: pub, privateKey: jwk.d };
}

async function prepare() {
  // Supabase puts a project in read-only mode when its database disk is full; say so plainly (best effort: a token
  // without permission to read this setting just skips the check)
  const ro = await api('GET', '/readonly').catch(() => null);
  if (ro?.enabled && !ro.override_enabled) throw new Error('The Supabase project is in read-only mode (Supabase does this when the database disk is full). See Database > Settings in the dashboard, then run again.');
  await migrate();
  await api('PATCH', '/config/auth', { external_anonymous_users_enabled: true });
  log('anonymous sign-ins: on');
  const key = await cronKey();
  await vaultPut('mk_alerts_cron_key', key);
  await vaultPut('mk_project_url', PROJECT_URL);
  log('alerts job key: stored in Vault');
  // the Web Push key pair is made once: browsers' subscriptions belong to its public key
  const have = (await sql("select value from public.app_config where key = 'vapid_public_key'")) ?? [];
  if (!have.length) {
    const v = newVapid();
    mask(v.privateKey);
    await vaultPut('vapid_private_key', v.privateKey);
    await sql("insert into public.app_config (key, value) values ('vapid_public_key', $1) on conflict (key) do nothing", [v.publicKey]);
    log('Web Push key pair: made (private half in Vault)');
  } else log('Web Push key pair: already there');
  const secrets = [];
  for (const name of ['FCM_SERVICE_ACCOUNT', 'FOOTBALL_DATA_ORG_KEY']) {
    const value = process.env[name];
    if (value) {
      mask(value);
      secrets.push({ name, value });
    }
  }
  if (secrets.length) await api('POST', '/secrets', secrets);
  log(`function secrets set: ${secrets.map((s) => s.name).join(', ') || 'none'} (Android alerts need FCM_SERVICE_ACCOUNT, results need FOOTBALL_DATA_ORG_KEY)`);
  // the pipeline timer (migration 20261205000000): a GitHub token that may start this repository's workflows
  const dispatch = (process.env.PIPELINE_DISPATCH_TOKEN ?? '').trim();
  if (dispatch) {
    mask(dispatch);
    await vaultPut('mk_github_dispatch_token', dispatch);
    await vaultPut('mk_github_repo', REPO);
    log(`pipeline timer: GitHub token stored in Vault (starts ${TIMER_JOBS.map((j) => j[2]).join(' and ')} on time)`);
  } else {
    // the secret was removed: turn the timer off (no Vault entry is made when there never was one)
    await sql("select vault.update_secret(id, 'off') from vault.secrets where name = 'mk_github_dispatch_token'");
    log('pipeline timer: off (no PIPELINE_DISPATCH_TOKEN secret; GitHub starts the workflows on its own schedule)');
  }
}

/** Can the timer's token see this repository's workflows? (Reading needs the same token and permission as starting.) */
async function timerCheck() {
  const t = (process.env.PIPELINE_DISPATCH_TOKEN ?? '').trim();
  if (!t) return 'off (no PIPELINE_DISPATCH_TOKEN secret)';
  const r = await fetch(`${GH_API}/repos/${REPO}/actions/workflows/prekick-odds.yml`, {
    headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'mk-sports-deploy' },
  }).catch(() => null);
  if (!r) return 'GitHub did not answer: check again later';
  if (r.ok) return 'ok';
  const why = { 401: 'GitHub rejected the token (expired or mistyped): make a new one', 403: 'the token lacks the Actions permission', 404: `the token cannot see ${REPO} (choose it under Repository access)` };
  return `${why[r.status] ?? `HTTP ${r.status}`} (docs/LIVE_SETUP.md, step 7)`;
}

async function check(key) {
  const r = await fetch(`${PROJECT_URL}/functions/v1/alerts?check=1`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: '{}' });
  return { status: r.status, body: await r.text() };
}

async function finish() {
  await sql('create extension if not exists pg_cron; create extension if not exists pg_net;');
  // every 5 minutes; scheduling again under the same name updates the job
  await sql(`select cron.schedule('mk-alerts', '*/5 * * * *', $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'mk_project_url') || '/functions/v1/alerts',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'mk_alerts_cron_key')),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000)
  $job$)`);
  log('schedule: every 5 minutes');
  // the pipeline timer: scheduled always; pipeline_dispatch does nothing until a token is stored
  for (const [name, when, workflow] of TIMER_JOBS) {
    await sql(`select cron.schedule('${name}', '${when}', $job$ select public.pipeline_dispatch('${workflow}') $job$)`);
  }
  const timer = await timerCheck();
  log(`pipeline timer: ${timer}`);
  if (!/^(ok|off)/.test(timer) && process.env.GITHUB_ACTIONS) console.log(`::warning::Pipeline timer: ${timer}`);

  let key = await cronKey();
  let c = await check(key);
  if (c.status === 401) {
    // the function only accepts keys it was started with; the project's default secret key always is
    const keys = (await api('GET', '/api-keys?reveal=true')) ?? [];
    const def = keys.find((x) => x.type === 'secret' && x.name === 'default') ?? keys.find((x) => x.type === 'secret' && x.name !== CRON_KEY_NAME);
    if (def?.api_key) {
      mask(def.api_key);
      const c2 = await check(def.api_key);
      if (c2.status === 200) {
        key = def.api_key;
        c = c2;
        await vaultPut('mk_alerts_cron_key', key);
        log('the alerts job now uses the default secret key (the function did not accept its own key)');
      }
    }
  }
  // the check in the log too (status words only, nothing secret), with a warning for any part that isn't working
  try {
    const parts = JSON.parse(c.body);
    for (const [k, v] of Object.entries(parts)) {
      log(`check ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
      if (typeof v === 'string' && v !== 'ok' && !/not set/.test(v) && process.env.GITHUB_ACTIONS) console.log(`::warning::Alerts check, ${k}: ${v.slice(0, 300)}`);
    }
  } catch {
    log(`check: HTTP ${c.status} ${c.body.slice(0, 300)}`);
  }
  const keys = (await api('GET', '/api-keys')) ?? [];
  const pub = keys.find((x) => x.type === 'publishable' && x.name === 'default') ?? keys.find((x) => x.type === 'publishable');
  summary('## MK Sports server');
  summary(`- Alerts function check: HTTP ${c.status}`);
  summary(`- Pipeline timer (on-time starts of ${TIMER_JOBS.map((j) => j[2]).join(' and ')}): ${timer}`);
  summary('```json\n' + c.body.slice(0, 2000) + '\n```');
  summary('### For the app builds (public values: add them as repository *variables*, not secrets)');
  summary(`- \`SUPABASE_URL\` = \`${PROJECT_URL}\``);
  summary(pub?.api_key ? `- \`SUPABASE_PUBLISHABLE_KEY\` = \`${pub.api_key}\`` : '- No publishable key found: create one under Project Settings > API Keys.');
  if (c.status !== 200) throw new Error(`The alerts function check failed (HTTP ${c.status}): ${c.body.slice(0, 300)}`);
}

const step = process.argv[2];
if (!REF || !TOKEN) {
  console.error('SUPABASE_PROJECT_REF and SUPABASE_ACCESS_TOKEN are needed');
  process.exit(1);
}
if (!/^[a-z]{20}$/.test(REF)) {
  console.error('SUPABASE_PROJECT_REF is the 20-letter id in the project URL (https://<ref>.supabase.co)');
  process.exit(1);
}
(step === 'prepare' ? prepare() : step === 'finish' ? finish() : Promise.reject(new Error('usage: deploy.mjs prepare|finish'))).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
