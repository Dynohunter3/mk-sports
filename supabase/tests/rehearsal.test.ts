/**
 * Dress rehearsal of the friends' league alerts and full-time results: made-up leagues and members in a real
 * PostgreSQL with the real migrations, the real alerts job, and pretend push services that only write down what they
 * were given. Members act through the same functions the app calls. Nothing leaves this computer.
 *
 * Needs a PostgreSQL server, like run.sh (PGHOST/PGPORT/PGUSER):  npm run rehearse
 *
 * The clock: each run is given its time. The times are the coming Friday and Monday, so that the database's own
 * clock (when a card or a device was saved) is never more than a few days away from them.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';

import type { FdMatch } from '../functions/_shared/fd.ts';
import { runAlerts } from '../functions/_shared/job.ts';

const HERE = import.meta.dirname;
const DB = process.env.MK_REHEARSAL_DB ?? 'mk_rehearsal';
const HOUR = 3600_000;
const DAY = 24 * HOUR;

// ------------------------------------------------------------------ the database
const psql = (db: string, args: string[], input?: string) => execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qAt', '-d', db, ...args], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const sql = (q: string) => psql(DB, ['-f', '-'], q);
const lit = (v: unknown): string => (v === null || v === undefined ? 'null' : `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`);

before(() => {
  psql('postgres', ['-c', `drop database if exists ${DB}`, '-c', `create database ${DB}`]);
  const files = readdirSync(`${HERE}/../migrations`).filter((f) => f.endsWith('.sql')).sort();
  psql(DB, [`${HERE}/shim.sql`, ...files.map((f) => `${HERE}/../migrations/${f}`)].flatMap((f) => ['-f', f]));
});
after(() => void psql('postgres', ['-c', `drop database if exists ${DB}`]));
beforeEach(() => {
  sql('truncate auth.users, public.leagues, public.league_jobs, public.result_lag cascade');
  sent = [];
  fd = [];
  pushAnswer = () => ({ ok: true, gone: false, status: 201 });
});

// ------------------------------------------------------------------ the players
const NAMES = ['Ann', 'Bob', 'Cleo', 'Dan'] as const;
type Name = (typeof NAMES)[number];
const uid = (n: string) => `00000000-0000-0000-0000-0000000000${(NAMES as readonly string[]).indexOf(n)}1`;
const who = (id: string) => NAMES.find((n) => uid(n) === id)!;
/** One signed-in call from a player's phone. */
const as = (n: Name, call: string) => sql(`set role authenticated; select set_config('request.jwt.claims', ${lit({ sub: uid(n) })}, false) \\g /dev/null\nselect ${call};`);

/** A player with a phone; everyone asks for league alerts and results unless told otherwise. */
function player(n: Name, kinds: object | null = { league: true, results: true }) {
  sql(`insert into auth.users (id) values (${lit(uid(n))})`);
  if (kinds) as(n, `public.register_device('android', ${lit(`phone-of-${n}-0000`)}, null, ${lit(kinds)})`);
}
const score = (n: Name, points: number, more: object = {}) => as(n, `public.put_card(${lit({ id: `card${n}0000`, name: n, avatar: '⚽', points, correct: Math.floor(points / 5), at: 1, ...more })})`);
const league = (code: string, name: string, [first, ...rest]: Name[]) => {
  as(first, `public.create_league(${lit(code)}, ${lit(name)})`);
  for (const n of rest) as(n, `public.join_league(${lit(code)})`);
};
const picks = (n: Name, list: object[]) => as(n, `public.set_watch(${lit(list)})`);
const game = (id: string, kickoff: number, pick: string | null = 'home') => ({ id, league: 'eng.1', kickoff: new Date(kickoff).toISOString(), home: 'Arsenal', away: 'Chelsea', pick });

// ------------------------------------------------------------------ the alerts job
type Push = { to: Name; key: string; title: string; body: string };
let sent: Push[] = [];
let fd: FdMatch[] = [];
let pushAnswer: () => { ok: boolean; gone: boolean; status: number };

/** One 5-minute run at this time. Returns what reached phones in this run. */
async function run(at: number): Promise<Push[]> {
  const from = sent.length;
  await runAlerts({
    now: () => at,
    rpc: async (fn, args) => {
      const named = Object.entries(args).map(([k, v]) => `${k} => ${fn === 'alert_claim' && k === 'p_jobs' || k === 'p_dead_tokens' ? `array(select jsonb_array_elements_text(${lit(v)}))` : lit(v)}`);
      const out = sql(`set role service_role; select public.${fn}(${named.join(', ')});`);
      // claims are stamped with the database's clock: move them to this run's time
      if (fn === 'alert_claim') sql(`update public.alerts_sent set at = ${lit(new Date(at).toISOString())} where at > now() - interval '1 minute' and at <= now()`);
      return out ? JSON.parse(out) : null;
    },
    fetchFd: async () => ({ matches: fd }),
    sendWeb: null,
    sendAndroid: async (token, a) => {
      const r = pushAnswer();
      if (r.ok) sent.push({ to: token.split('-')[2] as Name, key: a.key, title: a.title, body: a.body });
      assert.equal(token.split('-')[2], who(a.user_id), 'the phone belongs to the person the alert is for');
      return r;
    },
  });
  return sent.slice(from);
}
const to = (list: Push[]) => list.map((p) => p.to).sort();

const MIDNIGHT = Math.floor(Date.now() / DAY) * DAY;
/** The next such day that is at least a day away (1 = Monday ... 7 = Sunday), at an hour UTC. */
const next = (isodow: number, hour: number) => {
  let d = MIDNIGHT + 2 * DAY;
  while ((new Date(d).getUTCDay() || 7) !== isodow) d += DAY;
  return d + hour * HOUR;
};
const MON = next(1, 0);
const FRI = next(5, 0);
const NOON = MIDNIGHT + 36 * HOUR; // tomorrow: any day will do for overtakes
const iso = (t: number) => {
  const d = new Date(t);
  const thu = new Date(t + (4 - (d.getUTCDay() || 7)) * DAY);
  return `${thu.getUTCFullYear()}-W${String(Math.ceil(((thu.getTime() - Date.UTC(thu.getUTCFullYear(), 0, 1)) / DAY + 1) / 7)).padStart(2, '0')}`;
};
const LAST_WEEK = iso(MON - DAY);

// ------------------------------------------------------------------ overtakes
function trio() {
  for (const n of ['Ann', 'Bob', 'Cleo'] as const) player(n);
  score('Ann', 30);
  score('Bob', 20);
  score('Cleo', 10);
  league('OFFICE', 'Office League', ['Ann', 'Bob', 'Cleo']);
}

test('overtake: only the person passed is told, once, with their new place', async () => {
  trio();
  assert.deepEqual(await run(NOON), [], 'the first run only notes the places');
  score('Bob', 35);
  const got = await run(NOON + 5 * 60_000);
  assert.deepEqual(got.map((p) => [p.to, p.title, p.body]), [['Ann', 'Bob ⚽ overtook you', "Office League: you're now 2nd of 3."]]);
  for (let i = 2; i < 6; i++) assert.deepEqual(await run(NOON + i * 5 * 60_000), [], 'later runs stay quiet');
});

test('overtake: two people passing in one run make one alert; the one who was passed twice is told once', async () => {
  trio();
  await run(NOON);
  score('Bob', 50);
  score('Cleo', 40);
  const got = await run(NOON + 300_000);
  assert.deepEqual(to(got), ['Ann']);
  assert.match(got[0].title, /(Bob|Cleo) ⚽ and (Bob|Cleo) ⚽ overtook you/);
  assert.match(got[0].body, /3rd of 3/);
});

test('overtake: alerts off means no alert, and none is saved up for when they come back on', async () => {
  trio();
  as('Ann', `public.register_device('android', 'phone-of-Ann-0000', null, '{"league":false,"results":true}')`);
  await run(NOON);
  score('Bob', 35);
  assert.deepEqual(await run(NOON + 300_000), []);
  as('Ann', `public.register_device('android', 'phone-of-Ann-0000', null, '{"league":true}')`);
  assert.deepEqual(await run(NOON + 600_000), []);
});

test('overtake: at most one per league in any 6 hours, wherever the clock is', async () => {
  trio();
  const edge = Math.ceil(NOON / (6 * HOUR)) * 6 * HOUR; // 00:00, 06:00, 12:00 or 18:00 UTC
  await run(edge - 900_000);
  score('Bob', 35);
  assert.deepEqual(to(await run(edge - 300_000)), ['Ann']);
  score('Cleo', 32);
  assert.deepEqual(to(await run(edge + 300_000)).filter((n) => n === 'Ann'), [], 'ten minutes after the last one');
  score('Ann', 60);
  await run(edge + HOUR);
  score('Bob', 70);
  assert.deepEqual(to(await run(edge + 7 * HOUR)), ['Ann'], 'seven hours later is fine');
});

test('overtake: level on points and correct picks is not an overtake, going ahead afterwards is', async () => {
  trio();
  await run(NOON);
  score('Bob', 30);
  assert.deepEqual(await run(NOON + 300_000), [], 'level');
  score('Bob', 35);
  assert.deepEqual(to(await run(NOON + 600_000)), ['Ann']);
});

test('overtake: level on points but ahead on correct picks, as the table shows it', async () => {
  trio();
  await run(NOON);
  score('Bob', 30, { correct: 9 });
  const a = await run(NOON + 300_000);
  score('Bob', 35, { correct: 10 });
  const b = await run(NOON + 600_000);
  assert.deepEqual(to([...a, ...b]), ['Ann'], 'told once, not never');
});

test('overtake: members who were always level, and someone pulling away again, are not overtakes', async () => {
  for (const n of ['Ann', 'Bob'] as const) player(n), score(n, 0);
  league('OFFICE', 'Office League', ['Ann', 'Bob']);
  await run(NOON);
  score('Bob', 5);
  assert.deepEqual(await run(NOON + 300_000), [], 'both started on 0: Ann was never ahead');
  score('Ann', 5);
  assert.deepEqual(await run(NOON + 600_000), []);
  score('Bob', 10);
  assert.deepEqual(await run(NOON + 900_000), [], 'Bob led, was caught, and leads again');
});

test('overtake: someone whose own points were reset is not told that everyone overtook them', async () => {
  trio();
  await run(NOON);
  score('Ann', 0);
  assert.deepEqual(await run(NOON + 300_000), []);
});

test('overtake: a member who left neither gets an alert nor is named in one; nor does a newcomer', async () => {
  trio();
  player('Dan');
  score('Dan', 90);
  await run(NOON);
  as('Ann', `public.leave_league('OFFICE')`);
  as('Dan', `public.join_league('OFFICE')`);
  score('Bob', 35);
  assert.deepEqual(await run(NOON + 300_000), [], 'Ann has gone; Dan arrived ahead of the others');
  as('Ann', `public.join_league('OFFICE')`);
  score('Ann', 100);
  assert.deepEqual(await run(NOON + 600_000), [], 'coming back starts afresh');
  as('Bob', 'public.delete_my_data()');
  score('Cleo', 95);
  assert.deepEqual(to(await run(NOON + 900_000)), ['Dan']);
});

// ------------------------------------------------------------------ Monday awards
const week = (points: number) => ({ wk: LAST_WEEK, week: points });
function awardsTrio() {
  trio();
  score('Ann', 30, week(3));
  score('Bob', 29, week(12));
  score('Cleo', 10, week(1));
}

test('Monday awards: every member, once, from 07:00 UTC on Monday', async () => {
  awardsTrio();
  for (const t of [MON - HOUR, MON + 6 * HOUR + 55 * 60_000]) assert.deepEqual(await run(t), [], 'not yet');
  const got = await run(MON + 7 * HOUR);
  assert.deepEqual(to(got), ['Ann', 'Bob', 'Cleo']);
  assert.equal(new Set(got.map((p) => p.body)).size, 1);
  assert.equal(got[0].title, "Office League: last week's awards 🏆");
  assert.match(got[0].body, /^🎯 Sharpshooter: Bob ⚽ \(12 points\)/);
  for (const h of [7.1, 8, 12, 23.9, 25, 49]) assert.deepEqual(await run(MON + h * HOUR), [], `quiet ${h} hours into the week`);
});

test('Monday awards: ties share the award, in this week\'s cards too', async () => {
  awardsTrio();
  score('Ann', 41, { wk: iso(MON), week: 2, pw: 12, pwk: LAST_WEEK }); // has scored this morning already
  const got = await run(MON + 9 * HOUR);
  assert.match(got[0].body, /Sharpshooter: (Ann|Bob) ⚽ and (Ann|Bob) ⚽ \(12 points\)/);
});

test('Monday awards: alerts off, and a member who left', async () => {
  awardsTrio();
  as('Ann', `public.register_device('android', 'phone-of-Ann-0000', null, '{"league":false,"results":true}')`);
  as('Bob', `public.leave_league('OFFICE')`);
  const got = await run(MON + 8 * HOUR);
  assert.deepEqual(to(got), ['Cleo'], 'Ann turned them off, Bob left');
  assert.match(got[0].body, /Sharpshooter: Ann/);
});

test('Monday awards: nothing when nobody scored; nothing for a league that started this week', async () => {
  trio();
  for (const [n, p] of [['Ann', 30], ['Bob', 20], ['Cleo', 10]] as const) score(n, p, week(0));
  assert.deepEqual(await run(MON + 8 * HOUR), []);

  // another league, made on Monday morning by people who scored last week
  score('Ann', 30, week(9));
  league('NEWONE', 'New League', ['Ann', 'Bob']);
  sql(`update public.league_members set joined_at = ${lit(new Date(MON + 9 * HOUR).toISOString())} where code = 'NEWONE'`);
  assert.deepEqual(await run(MON + 9.5 * HOUR), [], "it didn't exist last week");
  assert.deepEqual(to(await run(MON + 7 * DAY + 8 * HOUR)), [], 'and next Monday nobody has scored');
});

// ------------------------------------------------------------------ Friday nudge
test('Friday nudge: only members without picks, once, between 15:00 and 21:00 UTC', async () => {
  trio();
  const sat = FRI + 39 * HOUR;
  picks('Ann', [game('m1', sat)]);
  picks('Bob', [game('m1', sat, null)]); // only follows the match
  for (const t of [FRI - 9 * HOUR, FRI + 14.9 * HOUR, FRI + 21 * HOUR, FRI + 40 * HOUR]) assert.deepEqual(await run(t), [], 'outside the hours');
  const got = await run(FRI + 15 * HOUR);
  assert.deepEqual(to(got), ['Bob', 'Cleo']);
  assert.equal(got[0].body, 'Ann in Office League has made picks for the next few days. Yours?');
  for (const h of [15.1, 17, 20.9]) assert.deepEqual(await run(FRI + h * HOUR), []);
});

test('Friday nudge: one per person even in two leagues, naming the one with most pickers', async () => {
  trio();
  player('Dan');
  score('Dan', 5);
  league('FAMILY', 'Family', ['Cleo', 'Ann', 'Dan']);
  for (const n of ['Ann', 'Dan'] as const) picks(n, [game('m1', FRI + 39 * HOUR)]);
  const got = (await run(FRI + 16 * HOUR)).filter((p) => p.to === 'Cleo');
  assert.equal(got.length, 1);
  assert.match(got[0].body, /^(Ann and Dan|Dan and Ann) in Family have made picks/);
});

test('Friday nudge: nobody has picked; alerts off; the only picker left', async () => {
  trio();
  assert.deepEqual(await run(FRI + 15 * HOUR), [], 'nobody has picked');
  picks('Ann', [game('m1', FRI + 39 * HOUR)]);
  as('Bob', `public.unregister_device('phone-of-Bob-0000')`);
  as('Cleo', `public.register_device('android', 'phone-of-Cleo-0000', null, '{"league":false,"results":true}')`);
  assert.deepEqual(await run(FRI + 16 * HOUR), [], 'both turned alerts off');
  as('Cleo', `public.register_device('android', 'phone-of-Cleo-0000', null, '{"league":true}')`);
  as('Ann', `public.leave_league('OFFICE')`);
  assert.deepEqual(await run(FRI + 17 * HOUR), [], 'the picker is no longer a league-mate');
});

// ------------------------------------------------------------------ results
const KO = NOON;
const final = (p: Partial<FdMatch> = {}): FdMatch => ({
  id: 1, utcDate: new Date(KO).toISOString(), status: 'FINISHED', competition: { code: 'PL' }, homeTeam: { name: 'Arsenal FC' }, awayTeam: { name: 'Chelsea FC' },
  score: { duration: 'REGULAR', fullTime: { home: 1, away: 1 } }, ...p,
});

test('results: each person with the match gets it once, when the match is over, with their own verdict', async () => {
  trio();
  picks('Ann', [game('m1', KO, 'draw')]);
  picks('Bob', [game('m1', KO, 'home')]);
  picks('Cleo', [game('m2', KO + DAY, 'home')]);
  fd = [final({ status: 'IN_PLAY' })];
  assert.deepEqual(await run(KO + 90 * 60_000), []);
  assert.deepEqual(await run(KO + 110 * 60_000), [], 'still playing');
  fd = [final()];
  const got = await run(KO + 125 * 60_000);
  assert.deepEqual(got.map((p) => [p.to, p.title, p.body]).sort(), [
    ['Ann', 'Full time: Arsenal 1–1 Chelsea', 'Your pick: Draw ✅'],
    ['Bob', 'Full time: Arsenal 1–1 Chelsea', 'Your pick: Arsenal ❌'],
  ]);
  for (const m of [130, 200, 470]) assert.deepEqual(await run(KO + m * 60_000), []);
});

test('results: alerts off gets nothing; leaving a league changes nothing (results are not league alerts)', async () => {
  trio();
  for (const n of ['Ann', 'Bob'] as const) picks(n, [game('m1', KO)]);
  as('Ann', `public.register_device('android', 'phone-of-Ann-0000', null, '{"league":true,"results":false}')`);
  as('Bob', `public.leave_league('OFFICE')`);
  fd = [final()];
  assert.deepEqual(to(await run(KO + 2 * HOUR)), ['Bob']);
});

test('results: a final score more than 8 hours after kick-off is too late to send', async () => {
  trio();
  picks('Ann', [game('m1', KO)]);
  fd = [final()];
  assert.deepEqual(await run(KO + 8.1 * HOUR), []);
});

// ------------------------------------------------------------------ all of them
test('a phone that is gone is forgotten, and a refused send is not tried again', async () => {
  trio();
  await run(NOON);
  score('Bob', 35);
  pushAnswer = () => ({ ok: false, gone: true, status: 404 });
  await run(NOON + 300_000);
  assert.equal(sql(`select count(*) from public.devices where user_id = ${lit(uid('Ann'))}`), '0');
  pushAnswer = () => ({ ok: true, gone: false, status: 200 });
  assert.deepEqual(await run(NOON + 600_000), []);
});
