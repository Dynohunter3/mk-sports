// MK Sports alerts: run every 5 minutes by pg_cron (see supabase/setup/cron.sql), called with a secret key.
//   POST /functions/v1/alerts          one run: work out due alerts, claim them, send them
//   POST /functions/v1/alerts?check=1  set-up check for the deploy workflow: sends nothing, changes nothing
// Secrets (Supabase function secrets): FCM_SERVICE_ACCOUNT (Android), FOOTBALL_DATA_ORG_KEY (results).
// The Web Push key pair lives in the database (public half) and Vault (private half).
import { accessToken, parseServiceAccount, sendFcm } from '../_shared/fcm.ts';
import { runAlerts } from '../_shared/job.ts';
import { sendWebPush, type Vapid } from '../_shared/webpush.ts';

const SITE = Deno.env.get('MK_SITE') ?? 'https://dynohunter3.github.io/mk-sports/';

function secretKeys(): string[] {
  try {
    const all = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, unknown>;
    return Object.values(all).filter((k): k is string => typeof k === 'string' && k.length > 20);
  } catch {
    return [];
  }
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const given = req.headers.get('apikey') ?? '';
  const keys = secretKeys();
  if (req.method !== 'POST' || !given || !keys.some((k) => sameText(k, given))) return json({ error: 'not allowed' }, 401);

  const base = Deno.env.get('SUPABASE_URL')!;
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: given, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!r.ok) throw new Error(`${fn}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
  const sa = parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT'));
  const fdKey = Deno.env.get('FOOTBALL_DATA_ORG_KEY') ?? '';
  const keyPair = (await rpc('alert_vapid', {}).catch(() => null)) as { public: string | null; private: string | null } | null;
  const vapid: Vapid | null = keyPair?.public && keyPair.private ? { publicKey: keyPair.public, privateKey: keyPair.private, subject: SITE } : null;
  const fetchFd = fdKey
    ? async (url: string) => {
        const r = await fetch(url, { headers: { 'X-Auth-Token': fdKey } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.json();
      }
    : null;

  if (new URL(req.url).searchParams.get('check')) {
    // which parts are set up and working, without sending anything
    const out: Record<string, unknown> = { database: 'ok', web_push: vapid ? 'ok' : 'no key pair yet', android: sa ? 'ok' : 'FCM_SERVICE_ACCOUNT not set', results: fdKey ? 'ok' : 'FOOTBALL_DATA_ORG_KEY not set' };
    try {
      out.result_lag = await rpc('alert_result_lag', {});
    } catch (e) {
      out.database = String(e);
    }
    if (sa) out.android = await accessToken(sa).then(() => 'ok').catch((e) => `token failed: ${e}`);
    if (fetchFd) out.results = await fetchFd('https://api.football-data.org/v4/competitions/PL').then(() => 'ok').catch((e) => `football-data.org: ${e}`);
    return json(out);
  }

  const summary = await runAlerts({
    rpc,
    fetchFd,
    now: () => Date.now(),
    log: (s) => console.log(s),
    sendAndroid: sa ? (token, a, ttl) => sendFcm(sa, token, { title: a.title, body: a.body, url: a.url, tag: a.key, channel: a.channel, ttl }) : null,
    sendWeb: vapid ? (sub, m, ttl, urgent) => sendWebPush(sub, m, vapid, { ttl, urgency: urgent ? 'high' : 'normal', topic: m.tag }) : null,
  });
  console.log(JSON.stringify(summary));
  return json(summary);
});
