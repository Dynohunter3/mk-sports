// The deploy script against a fake Management API whose SQL endpoint runs on a real PostgreSQL (with the test
// stand-ins for Supabase auth, Vault and pg_cron). Needs PGHOST/PGPORT/PGUSER like run.sh; skipped without them.
//   PGHOST=/var/run/postgresql PGUSER=postgres node --test supabase/tests/deploy.test.mjs
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const DB = 'mk_deploy_test';
const REF = 'abcdefghijklmnopqrst';
const run = promisify(execFile);
const psql = (args) => execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qAt', ...args], { encoding: 'utf8' });
const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;

const STANDINS = `
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
create function vault.create_secret(new_secret text, new_name text) returns uuid language sql as $$ insert into vault.secrets (name, secret) values (new_name, new_secret) returning id $$;
create function vault.update_secret(secret_id uuid, new_secret text) returns void language sql as $$ update vault.secrets set secret = new_secret where id = secret_id $$;
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning 1::bigint $$;
`;

// like Supabase, a query not marked read_only: false (or any query, for a token that may only read) runs read-only
const WRITES = /\b(create|insert|update|delete|alter|revoke|grant|drop)\b|vault\.(create|update)_secret|cron\.schedule/i;

function fakeSupabase({ acceptOnly, readOnlyToken = false, readOnlyProject = false } = {}) {
  const calls = [];
  const githubCalls = [];
  const queries = [];
  const keys = [
    { type: 'publishable', name: 'default', api_key: 'sb_publishable_fake' },
    { type: 'secret', name: 'default', api_key: 'sb_secret_default_fake' },
  ];
  const secrets = new Map();
  let auth = {};
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const url = new URL(req.url, 'http://x');
    const send = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(obj === undefined ? '' : JSON.stringify(obj));
    };
    if (url.pathname.startsWith('/repos/')) { // GitHub, for the pipeline timer's token check
      githubCalls.push(`${req.method} ${url.pathname}`);
      if (url.pathname !== '/repos/owner/repo/actions/workflows/prekick-odds.yml') return send(404, { message: 'Not Found' });
      return req.headers.authorization === 'Bearer github_pat_fake' ? send(200, { name: 'prekick-odds', state: 'active' }) : send(401, { message: 'Bad credentials' });
    }
    if (url.pathname === '/functions/v1/alerts') {
      const k = req.headers.apikey;
      const ok = acceptOnly ? k === acceptOnly : keys.some((x) => x.type === 'secret' && x.api_key === k);
      return ok ? send(200, { database: 'ok', web_push: 'ok' }) : send(401, { error: 'not allowed' });
    }
    assert.equal(req.headers.authorization, 'Bearer sbp_token');
    const path = url.pathname.replace(`/v1/projects/${REF}`, '');
    calls.push(`${req.method} ${path}`);
    const b = body ? JSON.parse(body) : null;
    if (path === '/readonly' && req.method === 'GET') return send(200, { enabled: readOnlyProject, override_enabled: false, override_active_until: '' });
    if (path === '/database/query') {
      queries.push(b);
      // what the real API answered for a read-only token (4 Dec 2026)
      if (/transaction_read_only/.test(b.query)) return send(201, [readOnlyToken ? { role: 'supabase_read_only_user', tx: 'on', dflt: 'on' } : { role: 'postgres', tx: 'off', dflt: 'off' }]);
      if ((readOnlyToken || b.read_only !== false) && WRITES.test(b.query)) {
        return send(400, { message: 'Failed to run sql query: ERROR:  25006: cannot execute CREATE SCHEMA in a read-only transaction\n' });
      }
      let q = b.query;
      if (b.parameters) q = q.replace(/\$(\d+)/g, (_, i) => lit(b.parameters[Number(i) - 1]));
      q = q.replace('create extension if not exists pg_cron; create extension if not exists pg_net;', 'select 1;');
      try {
        const single = /^\s*select\b/i.test(q) && !q.includes(';');
        const out = psql(['-d', DB, '-c', single ? `select coalesce(json_agg(t), '[]') from (${q}) t` : q]);
        return send(201, single ? JSON.parse(out.slice(out.indexOf('['))) : []); // json_agg puts each row on its own line
      } catch (e) {
        return send(400, { message: String(e.stderr ?? e).slice(0, 300) });
      }
    }
    if (path === '/config/auth' && req.method === 'PATCH') {
      auth = { ...auth, ...b };
      return send(200, auth);
    }
    if (path === '/api-keys' && req.method === 'GET') return send(200, keys.map((k) => (url.searchParams.get('reveal') ? k : { ...k, api_key: k.type === 'secret' ? null : k.api_key })));
    if (path === '/api-keys' && req.method === 'POST') {
      const k = { ...b, api_key: `sb_secret_${b.name}_fake` };
      keys.push(k);
      return send(201, k);
    }
    if (path === '/secrets' && req.method === 'POST') {
      for (const s of b) secrets.set(s.name, s.value);
      return send(201, undefined);
    }
    send(404, { message: `no route ${req.method} ${path}` });
  });
  return { server, calls, githubCalls, queries, keys, secrets, auth: () => auth };
}

async function deploy(port, step, extra = {}) {
  return run('node', [join(here, '..', 'deploy', 'deploy.mjs'), step], {
    env: { ...process.env, SUPABASE_PROJECT_REF: REF, SUPABASE_ACCESS_TOKEN: 'sbp_token', MK_SUPABASE_API: `http://127.0.0.1:${port}`, MK_PROJECT_URL: `http://127.0.0.1:${port}`,
      MK_GITHUB_API: `http://127.0.0.1:${port}`, GITHUB_REPOSITORY: 'owner/repo', PIPELINE_DISPATCH_TOKEN: '', GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '', ...extra },
  });
}

test('deploy: migrations once, keys and secrets, the schedule, and the values the app needs', { skip: !process.env.PGHOST && 'PGHOST not set' }, async () => {
  psql(['-d', 'postgres', '-c', `drop database if exists ${DB}`, '-c', `create database ${DB}`]);
  psql(['-d', DB, '-f', join(here, 'shim.sql')]);
  psql(['-d', DB, '-c', STANDINS]);
  const fake = fakeSupabase();
  await new Promise((r) => fake.server.listen(0, '127.0.0.1', r));
  const port = fake.server.address().port;
  try {
    const p1 = await deploy(port, 'prepare', { FOOTBALL_DATA_ORG_KEY: 'fd-key', FCM_SERVICE_ACCOUNT: '' });
    assert.match(p1.stdout, /applied 20261203000000_live_leagues_and_alerts\.sql/);
    assert.match(p1.stdout, /applied 20261204000000_test_alerts\.sql/);
    assert.match(p1.stdout, /Web Push key pair: made/);
    assert.equal(fake.auth().external_anonymous_users_enabled, true);
    assert.deepEqual([...fake.secrets.keys()], ['FOOTBALL_DATA_ORG_KEY'], 'only the secrets that were given');
    assert.ok(fake.keys.some((k) => k.name === 'mk_alerts_cron'), 'the job gets its own secret key');
    const vault = psql(['-d', DB, '-c', 'select name from vault.secrets order by name']).trim().split('\n');
    assert.deepEqual(vault, ['mk_alerts_cron_key', 'mk_project_url', 'vapid_private_key']);
    const vapid = psql(['-d', DB, '-c', "select (public.alert_vapid() ->> 'public') || ' ' || (public.alert_vapid() ->> 'private')"]).trim().split(' ');
    assert.equal(Buffer.from(vapid[0], 'base64url').length, 65);
    assert.equal(Buffer.from(vapid[1], 'base64url').length, 32);
    assert.ok(!p1.stdout.includes(vapid[1]) && !p1.stdout.includes('sb_secret_'), 'no secret in the log');
    assert.ok(fake.queries.length > 5 && fake.queries.every((b) => b.read_only === false), 'every query is sent as a write');

    // a second run applies nothing and keeps the same Web Push keys
    const p2 = await deploy(port, 'prepare');
    assert.match(p2.stdout, /0 newly applied/);
    assert.match(p2.stdout, /Web Push key pair: already there/);
    const again = psql(['-d', DB, '-c', "select public.alert_vapid() ->> 'public'"]).trim();
    assert.equal(again, vapid[0]);
    assert.equal(fake.keys.filter((k) => k.name === 'mk_alerts_cron').length, 1);

    const f = await deploy(port, 'finish');
    assert.match(f.stdout, /SUPABASE_PUBLISHABLE_KEY` = `sb_publishable_fake`/);
    assert.match(f.stdout, /SUPABASE_URL` = `http:\/\/127\.0\.0\.1/);
    assert.match(f.stdout, /check: HTTP 200/);
    assert.match(f.stdout, /check database: ok\n/);
    assert.match(f.stdout, /check web_push: ok\n/);
    const job = psql(['-d', DB, '-c', "select schedule || ' | ' || command from cron.job where jobname = 'mk-alerts'"]);
    assert.match(job, /^\*\/5 \* \* \* \* \|/);
    assert.match(job, /\/functions\/v1\/alerts/);
    assert.match(job, /mk_alerts_cron_key/);
    assert.match(p1.stdout, /pipeline timer: off/);
    assert.match(f.stdout, /pipeline timer: off/);
    assert.equal(fake.githubCalls.length, 0, 'no GitHub call without a token');
  } finally {
    fake.server.close();
    psql(['-d', 'postgres', '-c', `drop database if exists ${DB} with (force)`]);
  }
});

test('deploy: if the function does not accept the job\'s own key, the default secret key is used', { skip: !process.env.PGHOST && 'PGHOST not set' }, async () => {
  psql(['-d', 'postgres', '-c', `drop database if exists ${DB}`, '-c', `create database ${DB}`]);
  psql(['-d', DB, '-f', join(here, 'shim.sql')]);
  psql(['-d', DB, '-c', STANDINS]);
  const fake = fakeSupabase({ acceptOnly: 'sb_secret_default_fake' });
  await new Promise((r) => fake.server.listen(0, '127.0.0.1', r));
  const port = fake.server.address().port;
  try {
    await deploy(port, 'prepare');
    const f = await deploy(port, 'finish');
    assert.match(f.stdout, /now uses the default secret key/);
    assert.equal(psql(['-d', DB, '-c', "select decrypted_secret from vault.decrypted_secrets where name = 'mk_alerts_cron_key'"]).trim(), 'sb_secret_default_fake');
  } finally {
    fake.server.close();
    psql(['-d', 'postgres', '-c', `drop database if exists ${DB} with (force)`]);
  }
});

test('deploy: a token that may only read, or a read-only project, stops with what to do', { skip: !process.env.PGHOST && 'PGHOST not set' }, async () => {
  for (const [opts, expect] of [
    [{ readOnlyToken: true }, /ran the change read-only[\s\S]*database_write[\s\S]*SUPABASE_ACCESS_TOKEN/],
    [{ readOnlyProject: true }, /read-only mode/],
  ]) {
    const fake = fakeSupabase(opts);
    await new Promise((r) => fake.server.listen(0, '127.0.0.1', r));
    try {
      await assert.rejects(deploy(fake.server.address().port, 'prepare'), (e) => {
        assert.equal(e.code, 1);
        assert.match(e.stderr, expect);
        if (opts.readOnlyToken) assert.match(e.stdout, /Diagnosis:[\s\S]*supabase_read_only_user[\s\S]*read permission only[\s\S]*token may read API keys/);
        return true;
      });
    } finally {
      fake.server.close();
    }
  }
});

test('deploy: a secret with line breaks is masked line by line, so none of it reaches the GitHub log', { skip: !process.env.PGHOST && 'PGHOST not set' }, async () => {
  psql(['-d', 'postgres', '-c', `drop database if exists ${DB}`, '-c', `create database ${DB}`]);
  psql(['-d', DB, '-f', join(here, 'shim.sql')]);
  psql(['-d', DB, '-c', STANDINS]);
  const fake = fakeSupabase();
  await new Promise((r) => fake.server.listen(0, '127.0.0.1', r));
  const port = fake.server.address().port;
  // shaped like a Firebase service account file: pretty-printed JSON, one field per line
  const fields = { type: 'service_account', project_id: 'mk-fake', private_key: '-----BEGIN PRIVATE KEY-----\\nFAKEKEY\\n-----END PRIVATE KEY-----\\n', client_email: 'fake@mk-fake.iam.gserviceaccount.com' };
  const fcm = JSON.stringify(fields, null, 2);
  try {
    const p = await deploy(port, 'prepare', { GITHUB_ACTIONS: 'true', FCM_SERVICE_ACCOUNT: fcm, FOOTBALL_DATA_ORG_KEY: 'fd-key', PIPELINE_DISPATCH_TOKEN: 'github_pat_fake' });
    assert.equal(fake.secrets.get('FCM_SERVICE_ACCOUNT'), fcm, 'the function still gets the whole file');
    // what the GitHub runner does: a ::add-mask:: line is a command (not shown); every other line is shown
    const lines = p.stdout.split('\n');
    const masks = lines.filter((l) => l.startsWith('::add-mask::')).map((l) => l.slice('::add-mask::'.length));
    const shown = lines.filter((l) => !l.startsWith('::'));
    for (const part of fcm.split('\n').map((l) => l.trim()).filter((t) => !/^[{}[\],]*$/.test(t))) {
      assert.ok(masks.includes(part), `masked: ${part}`);
      assert.ok(!shown.some((l) => l.includes(part)), `not shown: ${part}`);
    }
    for (const v of ['FAKEKEY', 'fake@mk-fake', 'fd-key', 'github_pat_fake']) assert.ok(!shown.some((l) => l.includes(v)), `${v} is not shown`);
    assert.ok(!masks.includes('{') && !masks.includes('}'), 'braces are not masked (that would hide every brace in the log)');
  } finally {
    fake.server.close();
    psql(['-d', 'postgres', '-c', `drop database if exists ${DB} with (force)`]);
  }
});

test('deploy: the pipeline timer stores its GitHub token, starts both workflows on their own schedules, and turns off', { skip: !process.env.PGHOST && 'PGHOST not set' }, async () => {
  const { readFileSync } = await import('node:fs');
  psql(['-d', 'postgres', '-c', `drop database if exists ${DB}`, '-c', `create database ${DB}`]);
  psql(['-d', DB, '-f', join(here, 'shim.sql')]);
  psql(['-d', DB, '-c', STANDINS]);
  const fake = fakeSupabase();
  await new Promise((r) => fake.server.listen(0, '127.0.0.1', r));
  const port = fake.server.address().port;
  try {
    const p = await deploy(port, 'prepare', { PIPELINE_DISPATCH_TOKEN: ' github_pat_fake\n' });
    assert.match(p.stdout, /pipeline timer: GitHub token stored in Vault/);
    const v = (name) => psql(['-d', DB, '-c', `select decrypted_secret from vault.decrypted_secrets where name = '${name}'`]).trim();
    assert.equal(v('mk_github_dispatch_token'), 'github_pat_fake');
    assert.equal(v('mk_github_repo'), 'owner/repo');
    const f = await deploy(port, 'finish', { PIPELINE_DISPATCH_TOKEN: 'github_pat_fake' });
    assert.match(f.stdout, /pipeline timer: ok/);
    assert.match(f.stdout, /Pipeline timer \(on-time starts of prekick-odds\.yml and data-pipeline\.yml\): ok/);
    assert.ok(!p.stdout.includes('github_pat_fake') && !f.stdout.includes('github_pat_fake'), 'the token is never printed');
    // the timer's schedules are the workflows' own
    const jobs = Object.fromEntries(psql(['-d', DB, '-c', "select jobname || '|' || schedule || '|' || command from cron.job where jobname like 'mk-%pipeline%' or jobname = 'mk-prekick-odds'"])
      .trim().split('\n').map((l) => l.split('|')).map(([n, s, c]) => [n, { s, c }]));
    const cron = (wf) => /cron: "([^"]+)"/.exec(readFileSync(join(here, '..', '..', '.github', 'workflows', wf), 'utf8'))[1];
    assert.equal(jobs['mk-prekick-odds'].s, cron('prekick-odds.yml'));
    assert.equal(jobs['mk-data-pipeline'].s, cron('data-pipeline.yml'));
    assert.match(jobs['mk-prekick-odds'].c, /public\.pipeline_dispatch\('prekick-odds\.yml'\)/);
    assert.match(jobs['mk-data-pipeline'].c, /public\.pipeline_dispatch\('data-pipeline\.yml'\)/);
    // a wrong or expired token: the deploy still succeeds and says what to do
    const bad = await deploy(port, 'finish', { PIPELINE_DISPATCH_TOKEN: 'github_pat_expired' });
    assert.match(bad.stdout, /pipeline timer: GitHub rejected the token/);
    // the secret removed: off
    const p2 = await deploy(port, 'prepare');
    assert.match(p2.stdout, /pipeline timer: off/);
    assert.equal(v('mk_github_dispatch_token'), 'off');
  } finally {
    fake.server.close();
    psql(['-d', 'postgres', '-c', `drop database if exists ${DB} with (force)`]);
  }
});
