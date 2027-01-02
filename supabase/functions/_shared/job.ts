// One run of the alerts job (every 5 minutes, started by pg_cron). Everything that talks to the outside world
// comes in through `Deps`, so the whole run can be tested with fakes.
import { type Alert, type AlertKind, type AwardsJob, awardAlerts, type Kind, kickoffAlert, type Overtake, overtakeAlerts, type Reminder, reminderAlerts, resultAlert, testAlert } from './compose.ts';
import { FD_CODES, fdRequest, type FdMatch, finalScore, findMatch, type Watched } from './fd.ts';
import type { Subscription } from './webpush.ts';

export type Device = { id: string; user_id: string; platform: 'android' | 'web'; token: string; subscription: Subscription | null; kinds: Partial<Record<Kind, boolean>> };
export type Work = {
  now: string;
  kickoffs: Watched[];
  results: Watched[];
  overtakes: Overtake[];
  awards: AwardsJob[];
  reminders: Reminder[];
  devices: Device[];
};
export type Sent = { ok: boolean; gone: boolean; status: number; detail?: string };
export type WebMessage = { title: string; body: string; url: string; tag: string };
export type Deps = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
  /** null when there is no football-data.org key */
  fetchFd: ((url: string) => Promise<{ matches: FdMatch[] }>) | null;
  /** null when Web Push isn't set up */
  sendWeb: ((sub: Subscription, m: WebMessage, ttl: number, urgent: boolean) => Promise<Sent>) | null;
  /** null when FCM isn't set up */
  sendAndroid: ((token: string, a: Alert, ttl: number) => Promise<Sent>) | null;
  now: () => number;
  log?: (s: string) => void;
};
export type Summary = {
  kickoffs: number; results: number; overtakes: number; awards: number; reminders: number; tests: number;
  claimed: number; sent: number; failed: number; gone: number; no_device: number; fd: 'not needed' | 'no key' | 'ok' | 'error';
};

// how long a push service keeps trying a phone that is off or offline, in seconds
const TTL: Record<AlertKind, number> = { kickoff: 1800, results: 6 * 3600, league: 12 * 3600, test: 1800 };

async function inChunks<T>(items: T[], size: number, fn: (x: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

export async function runAlerts(d: Deps): Promise<Summary> {
  const now = d.now();
  const log = d.log ?? (() => undefined);
  const w = (await d.rpc('alert_work', { p_now: new Date(now).toISOString() })) as Work;
  const s: Summary = { kickoffs: 0, results: 0, overtakes: 0, awards: 0, reminders: 0, tests: 0, claimed: 0, sent: 0, failed: 0, gone: 0, no_device: 0, fd: 'not needed' };

  const alerts: Alert[] = [];
  const add = (list: Alert[], k: keyof Summary) => {
    alerts.push(...list);
    (s[k] as number) += list.length;
  };
  add(w.kickoffs.map((x) => kickoffAlert(x, now)), 'kickoffs');
  add(overtakeAlerts(w.overtakes, now), 'overtakes');
  add(w.awards.flatMap(awardAlerts), 'awards');
  add(reminderAlerts(w.reminders), 'reminders');

  // test alerts asked for in Settings (a separate call, so a problem with them never stops the real alerts)
  try {
    const t = (await d.rpc('alert_tests', { p_now: new Date(now).toISOString() })) as { tests: { user_id: string; key: string }[]; devices: Device[] };
    add((t?.tests ?? []).map(testAlert), 'tests');
    for (const dev of t?.devices ?? []) if (!w.devices.some((x) => x.id === dev.id)) w.devices.push(dev);
  } catch (e) {
    log(`test alerts: ${e instanceof Error ? e.message : String(e)}`);
  }

  // full time: one football-data.org request covers every candidate
  const lag: { key: string; competition: string; kickoff: string; seen: string }[] = [];
  const url = fdRequest(w.results);
  if (url && !d.fetchFd) s.fd = 'no key';
  if (url && d.fetchFd) {
    try {
      const doc = await d.fetchFd(url);
      s.fd = 'ok';
      const found: Alert[] = [];
      for (const x of w.results) {
        const m = findMatch(x, doc.matches ?? []);
        const f = m ? finalScore(m) : null;
        if (!m || !f) continue;
        found.push(resultAlert(x, f));
        const key = `${FD_CODES[x.league]}:${m.id}`;
        if (!lag.some((l) => l.key === key)) lag.push({ key, competition: FD_CODES[x.league], kickoff: m.utcDate, seen: new Date(now).toISOString() });
      }
      add(found, 'results');
    } catch (e) {
      s.fd = 'error';
      log(`football-data.org: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // who gets what: only devices that asked for this kind, on a channel that's set up
  const canSend = (dev: Device) => (dev.platform === 'web' ? !!d.sendWeb && !!dev.subscription : !!d.sendAndroid);
  const targets = (a: Alert) => w.devices.filter((dev) => dev.user_id === a.user_id && (a.kind === 'test' || dev.kinds[a.kind]) && canSend(dev));
  const unique = new Map<string, Alert>();
  for (const a of alerts) {
    if (!targets(a).length) s.no_device += 1;
    else if (!unique.has(`${a.user_id}|${a.key}`)) unique.set(`${a.user_id}|${a.key}`, a);
  }
  const todo = [...unique.values()];

  // claim first, so a slow run and the next one never both send the same alert
  const claimed = (await d.rpc('alert_claim', { p_items: todo.map((a) => ({ user_id: a.user_id, key: a.key })), p_jobs: w.awards.map((j) => j.job) })) as { user_id: string; key: string }[];
  const ok = new Set((claimed ?? []).map((c) => `${c.user_id}|${c.key}`));
  const mine = todo.filter((a) => ok.has(`${a.user_id}|${a.key}`));
  s.claimed = mine.length;

  const dead = new Set<string>();
  const jobs = mine.flatMap((a) => targets(a).map((dev) => ({ a, dev })));
  await inChunks(jobs, 10, async ({ a, dev }) => {
    let r: Sent;
    try {
      if (dev.platform === 'web') {
        // a kick-off reminder is worthless after kick-off (about 30 minutes away), so it expires then
        r = await d.sendWeb!(dev.subscription!, { title: a.title, body: a.body, url: a.url, tag: a.key }, TTL[a.kind], a.kind === 'kickoff');
      } else {
        r = await d.sendAndroid!(dev.token, a, TTL[a.kind]);
      }
    } catch (e) {
      r = { ok: false, gone: false, status: 0, detail: e instanceof Error ? e.message : String(e) };
    }
    if (r.ok) s.sent += 1;
    else {
      s.failed += 1;
      log(`${dev.platform} push failed (${r.status}): ${r.detail ?? ''}`);
    }
    if (r.gone) dead.add(dev.token);
  });
  s.gone = dead.size;
  if (dead.size || lag.length) await d.rpc('alert_done', { p_dead_tokens: [...dead], p_results: lag });
  return s;
}
