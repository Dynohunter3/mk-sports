/** A whole alerts run with fake database, football-data.org and push services; and the awards copy matches the app's. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { weeklyAwards as appAwards } from '../../../mobile/src/data/pleagues.ts';
import { type Card, weeklyAwards } from '../_shared/awards.ts';
import type { Alert } from '../_shared/compose.ts';
import type { FdMatch } from '../_shared/fd.ts';
import { type Device, runAlerts, type Work } from '../_shared/job.ts';

test('the server awards are the same as the app awards (2,000 random leagues)', () => {
  let seed = 7;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
  const weeks = ['2026-W46', '2026-W47', '2026-W48', '2026-W49'];
  for (let i = 0; i < 2000; i++) {
    const members: Card[] = Array.from({ length: 1 + rnd(8) }, (_, j) => {
      const wi = rnd(4);
      return { id: `member${j}xx`, name: `M${j}`, avatar: '⚽', points: rnd(60), week: rnd(15), wk: weeks[wi], correct: rnd(20), settled: 20, streak: rnd(6), at: rnd(1000), ...(rnd(3) ? { pw: rnd(15), pwk: weeks[Math.max(0, wi - 1)] } : {}) };
    });
    const wk = weeks[rnd(4)];
    assert.deepEqual(weeklyAwards(members, wk, true), appAwards(members, wk, true));
  }
});

const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b1';
const now = Date.parse('2026-12-06T17:10:00Z');
const web = (user_id: string, kinds: Device['kinds']): Device => ({ id: `d-${user_id}`, user_id, platform: 'web', token: `https://push.example/${user_id}`, subscription: { endpoint: `https://push.example/${user_id}`, keys: { p256dh: 'K', auth: 'A' } }, kinds });
const android = (user_id: string, kinds: Device['kinds']): Device => ({ id: `a-${user_id}`, user_id, platform: 'android', token: `fcm-${user_id}`, subscription: null, kinds });

function work(p: Partial<Work> = {}): Work {
  return {
    now: new Date(now).toISOString(),
    kickoffs: [{ user_id: A, match_id: '740009', league: 'eng.1', kickoff: '2026-12-06T17:30:00Z', home: 'Leeds United', away: 'Burnley', pick: 'away' }],
    results: [
      { user_id: A, match_id: '740001', league: 'eng.1', kickoff: '2026-12-06T15:00:00Z', home: 'Arsenal', away: 'Chelsea', pick: 'home' },
      { user_id: A, match_id: '740002', league: 'eng.1', kickoff: '2026-12-06T15:00:00Z', home: 'Everton', away: 'Fulham', pick: null },
    ],
    overtakes: [{ code: 'ABC123', league: 'Office League', victim: B, rank: 2, size: 3, by: { name: 'Ann', avatar: '🦁', points: 31 } }],
    awards: [],
    reminders: [],
    devices: [web(A, { kickoff: true, results: true, league: true }), android(B, { league: true })],
    ...p,
  };
}
const fdDoc: { matches: FdMatch[] } = {
  matches: [
    { id: 1, utcDate: '2026-12-06T15:00:00Z', status: 'FINISHED', competition: { code: 'PL' }, homeTeam: { name: 'Arsenal FC' }, awayTeam: { name: 'Chelsea FC' }, score: { duration: 'REGULAR', fullTime: { home: 2, away: 1 } } },
    { id: 2, utcDate: '2026-12-06T15:00:00Z', status: 'IN_PLAY', competition: { code: 'PL' }, homeTeam: { name: 'Everton FC' }, awayTeam: { name: 'Fulham FC' } },
  ],
};

function harness(w: Work, opts: { claimNothing?: boolean; webStatus?: number; tests?: { tests: { user_id: string; key: string }[]; devices: Device[] } | 'error' } = {}) {
  const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
  const web: { title: string; tag: string; ttl: number; urgent: boolean }[] = [];
  const fcm: (Alert & { ttl: number })[] = [];
  const urls: string[] = [];
  return {
    rpcs, web, fcm, urls,
    deps: {
      now: () => now,
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcs.push({ fn, args });
        if (fn === 'alert_work') return w;
        if (fn === 'alert_tests') {
          if (opts.tests === 'error') throw new Error('alert_tests: 404 function not found');
          return opts.tests ?? { tests: [], devices: [] };
        }
        if (fn === 'alert_claim') return opts.claimNothing ? [] : args.p_items;
        return null;
      },
      fetchFd: async (url: string) => {
        urls.push(url);
        return fdDoc;
      },
      sendWeb: async (_sub: unknown, m: { title: string; tag: string }, ttl: number, urgent: boolean) => {
        web.push({ title: m.title, tag: m.tag, ttl, urgent });
        return { ok: (opts.webStatus ?? 201) < 300, gone: opts.webStatus === 410, status: opts.webStatus ?? 201 };
      },
      sendAndroid: async (_token: string, a: Alert, ttl: number) => {
        fcm.push({ ...a, ttl });
        return { ok: true, gone: false, status: 200 };
      },
    },
  };
}

test('a run: kick-off reminder and result on the web, overtake on Android; unfinished matches wait', async () => {
  const h = harness(work());
  const s = await runAlerts(h.deps);
  assert.deepEqual(s, { kickoffs: 1, results: 1, overtakes: 1, awards: 0, reminders: 0, tests: 0, claimed: 3, sent: 3, failed: 0, gone: 0, no_device: 0, fd: 'ok' });
  assert.deepEqual(h.web.map((x) => x.title).sort(), ['Full time: Arsenal 2–1 Chelsea', 'Kick-off in 20 min ⏱️']);
  assert.deepEqual(h.web.find((x) => x.tag === 'ko:740009'), { title: 'Kick-off in 20 min ⏱️', tag: 'ko:740009', ttl: 1800, urgent: true });
  assert.equal(h.fcm[0].title, 'Ann 🦁 overtook you');
  assert.equal(h.fcm[0].ttl, 12 * 3600, 'league alerts wait 12 hours for an Android phone that is off, as on the web');
  assert.equal(h.urls.length, 1);
  // results timing is noted for the README's delay figure
  const done = h.rpcs.find((r) => r.fn === 'alert_done')!;
  assert.deepEqual(done.args, { p_dead_tokens: [], p_results: [{ key: 'PL:1', competition: 'PL', kickoff: '2026-12-06T15:00:00Z', seen: '2026-12-06T17:10:00.000Z' }] });
});

test('claimed elsewhere: nothing is sent twice', async () => {
  const h = harness(work(), { claimNothing: true });
  const s = await runAlerts(h.deps);
  assert.equal(s.sent, 0);
  assert.equal(h.web.length + h.fcm.length, 0);
});

test('no device that wants it, or no channel set up: no claim, nothing sent', async () => {
  const h = harness(work({ devices: [web(A, { kickoff: false, results: false, league: true }), android(B, { league: false })] }));
  const s = await runAlerts(h.deps);
  assert.equal(s.no_device, 3);
  assert.deepEqual(h.rpcs.find((r) => r.fn === 'alert_claim')!.args.p_items, []);
  const h2 = harness(work());
  const s2 = await runAlerts({ ...h2.deps, sendAndroid: null, fetchFd: null });
  assert.equal(s2.fd, 'no key');
  assert.equal(s2.overtakes, 1);
  assert.equal(s2.no_device, 1, 'Android is not set up, so B gets nothing');
  assert.equal(s2.sent, 1, 'the web kick-off reminder still goes');
});

test('gone subscriptions are forgotten; a broken football-data.org response does not stop the rest', async () => {
  const h = harness(work(), { webStatus: 410 });
  const s = await runAlerts({ ...h.deps, fetchFd: async () => { throw new Error('HTTP 429'); } });
  assert.equal(s.fd, 'error');
  assert.equal(s.gone, 1);
  assert.equal(s.failed, 1, 'the kick-off reminder to the dead subscription');
  assert.equal(s.sent, 1, 'the overtake on Android');
  assert.deepEqual(h.rpcs.find((r) => r.fn === 'alert_done')!.args.p_dead_tokens, [`https://push.example/${A}`]);
});

test('weekly awards: the league job is marked done even when there is nothing to award', async () => {
  const card = (user_id: string, pw: number) => ({ user_id, id: `card${user_id.slice(-2)}xxx`, name: user_id.slice(-2), avatar: '⚽', points: 10, week: 0, wk: '2026-W49', correct: 0, settled: 0, streak: 0, at: 1, pw, pwk: '2026-W48' });
  const h = harness(work({ kickoffs: [], results: [], overtakes: [], awards: [{ code: 'Q', league: 'Quiet', week: '2026-W48', job: 'aw:Q:2026-W48', members: [card(A, 0), card(B, 0)] }] }));
  const s = await runAlerts(h.deps);
  assert.equal(s.awards, 0);
  assert.deepEqual(h.rpcs.find((r) => r.fn === 'alert_claim')!.args.p_jobs, ['aw:Q:2026-W48']);
  assert.equal(h.urls.length, 0, 'no football-data.org call when nothing needs a result');
});

test('a test alert reaches every device the player turned alerts on for, whatever the kinds, once', async () => {
  const C = '00000000-0000-0000-0000-0000000000c1';
  // C only gets league alerts on the web and on Android; nothing else is due for C this run
  const devices = [web(C, { league: true }), android(C, { league: true })];
  const h = harness(work({ kickoffs: [], results: [], overtakes: [] }), { tests: { tests: [{ user_id: C, key: 'test:1796382989000' }], devices } });
  const s = await runAlerts(h.deps);
  assert.equal(s.tests, 1);
  assert.deepEqual(h.web.map((m) => [m.title, m.tag, m.ttl]), [['MK Sports test alert ✅', 'test:1796382989000', 1800]]);
  assert.deepEqual(h.fcm.map((a) => [a.title, a.channel, a.url]), [['MK Sports test alert ✅', 'league', '/settings']]);
  const claim = h.rpcs.find((r) => r.fn === 'alert_claim')!;
  assert.deepEqual(claim.args.p_items, [{ user_id: C, key: 'test:1796382989000' }], 'claimed like every other alert, so it is sent once');

  // claimed already by an earlier run: nothing is sent
  const again = harness(work({ kickoffs: [], results: [], overtakes: [] }), { claimNothing: true, tests: { tests: [{ user_id: C, key: 'test:1796382989000' }], devices } });
  await runAlerts(again.deps);
  assert.equal(again.web.length + again.fcm.length, 0);
});

test('a problem with test alerts never stops the real ones', async () => {
  const h = harness(work(), { tests: 'error' });
  const s = await runAlerts(h.deps);
  assert.equal(s.tests, 0);
  assert.ok(h.web.length > 0 && h.fcm.length > 0, 'kick-off, result and overtake alerts still go out');
});
