import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SEvent } from '@/data/espn';

import { diffMatches, reminders, SHARE_DELAY_MS, shareReminderAt, survivorReminderAt } from './alerts';

const team = (id: string, short: string) => ({ id: `football:${id}`, espnId: id, name: short, short, abbr: short.slice(0, 3).toUpperCase(), color: '#C8102E', logo: null });
const ev = (over: Partial<SEvent>): SEvent => ({
  id: 'uefa.champions~1',
  espnId: '1',
  league: 'uefa.champions',
  sport: 'football',
  start: '2026-11-04T19:45:00Z',
  status: 'scheduled',
  clock: null,
  home: team('436', 'Fenerbahce'),
  away: team('364', 'Liverpool'),
  homeScore: null,
  awayScore: null,
  venue: null,
  neutral: false,
  round: null,
  details: [],
  quarters: null,
  market: null,
  preseason: false,
  ...over,
});
const all = () => true;

test('first sighting is remembered silently, then kick-off, goals and full time alert once each', () => {
  const t0 = Date.parse('2026-11-04T19:00:00Z');
  let r = diffMatches({}, [ev({})], all, t0);
  assert.equal(r.alerts.length, 0);
  r = diffMatches(r.next, [ev({ status: 'live', clock: "1'", homeScore: 0, awayScore: 0 })], all, t0 + 60_000);
  assert.deepEqual(r.alerts.map((a) => a.kind), ['kickoff']);
  r = diffMatches(r.next, [ev({ status: 'live', homeScore: 0, awayScore: 1, details: [{ type: 'goal', minute: 23, clock: "23'", side: 'away', player: 'Mohamed Salah' }] })], all, t0 + 120_000);
  assert.equal(r.alerts.length, 1);
  assert.equal(r.alerts[0].title, '⚽ Goal! Fenerbahce 0-1 Liverpool');
  assert.ok(r.alerts[0].body.startsWith("Mohamed Salah 23'"));
  // nothing new: no alert
  r = diffMatches(r.next, [ev({ status: 'live', homeScore: 0, awayScore: 1 })], all, t0 + 180_000);
  assert.equal(r.alerts.length, 0);
  // a goal and the final whistle between two background checks
  r = diffMatches(r.next, [ev({ status: 'finished', homeScore: 1, awayScore: 1, details: [{ type: 'penalty_goal', minute: 88, clock: "88'", side: 'home', player: 'Dzeko' }] })], all, t0 + 3 * 3600_000);
  assert.deepEqual(r.alerts.map((a) => a.kind), ['goal', 'fulltime']);
  assert.ok(r.alerts[0].body.includes('(pen)'));
  assert.equal(r.alerts[1].body, 'Draw · Champions League');
  // unwatched matches never alert
  assert.equal(diffMatches(r.next, [ev({ status: 'finished', homeScore: 2, awayScore: 1 })], () => false).alerts.length, 0);
});

test('kick-off reminders: 30 minutes before, only for upcoming watched matches', () => {
  const now = Date.parse('2026-11-04T12:00:00Z');
  const list = reminders([ev({}), ev({ id: 'x~2', status: 'live' }), ev({ id: 'x~3', start: '2026-11-04T12:10:00Z' })], all, (id) => (id === 'uefa.champions~1' ? 'Liverpool 1-2' : null), 30, now);
  assert.equal(list.length, 1);
  assert.equal(list[0].at, Date.parse('2026-11-04T19:15:00Z'));
  assert.equal(list[0].title, 'Fenerbahce v Liverpool in 30 minutes');
  assert.ok(list[0].body.includes('Your pick: Liverpool 1-2'));
});


test('league share reminder: after the last pick of this week, never for past times or other weeks', () => {
  const now = Date.parse('2030-06-05T10:00:00Z'); // a Wednesday
  const picks = [
    { kickoff: '2030-06-05T12:00:00Z', status: 'pending' },
    { kickoff: '2030-06-08T15:00:00Z', status: 'pending' }, // Saturday: the last one this week
    { kickoff: '2030-06-12T15:00:00Z', status: 'pending' }, // next week
    { kickoff: '2030-06-09T18:00:00Z', status: 'void' }, // a void pick is ignored
  ];
  assert.equal(shareReminderAt(picks, now), Date.parse('2030-06-08T15:00:00Z') + SHARE_DELAY_MS);
  assert.equal(shareReminderAt([{ kickoff: '2030-06-12T15:00:00Z', status: 'pending' }], now), null);
  assert.equal(shareReminderAt([{ kickoff: '2030-06-05T06:00:00Z', status: 'won' }], now), null); // already passed
});

test('iOS: at most 60 scheduled alerts in all, the soonest of each kind kept', async () => {
  const { IOS_SCHEDULE_BUDGET, soonestWithin } = await import('./alerts');
  assert.ok(Object.values(IOS_SCHEDULE_BUDGET).reduce((a, b) => a + b, 0) <= 60);
  const want = Array.from({ length: 50 }, (_, i) => ({ id: `ko:${i}`, at: 1_000_000 - i * 1000 }));
  const kept = soonestWithin(want, IOS_SCHEDULE_BUDGET['ko:']);
  assert.equal(kept.length, 30);
  assert.ok(kept.every((k) => k.at <= Math.min(...want.filter((w) => !kept.includes(w)).map((w) => w.at))));
  assert.equal(soonestWithin(want.slice(0, 5), 30).length, 5);
});

test('Survivor reminder: Friday evening, then the weekend mornings; none once picked or out', () => {
  const at = (iso: string) => Date.parse(iso);
  assert.equal(survivorReminderAt(true, false, at('2026-12-01T10:00:00Z')), at('2026-12-04T16:00:00Z')); // Tuesday -> Friday 16:00 UTC
  assert.equal(survivorReminderAt(true, false, at('2026-12-04T17:00:00Z')), at('2026-12-05T09:00:00Z')); // Friday evening -> Saturday
  assert.equal(survivorReminderAt(true, false, at('2026-12-05T12:00:00Z')), at('2026-12-06T09:00:00Z')); // Saturday -> Sunday
  assert.equal(survivorReminderAt(true, false, at('2026-12-06T12:00:00Z')), null); // too late this week
  assert.equal(survivorReminderAt(true, true, at('2026-12-01T10:00:00Z')), null);
  assert.equal(survivorReminderAt(false, false, at('2026-12-01T10:00:00Z')), null);
});

test('kick-off wake-ups: two minutes before each watched kick-off, one per time, soonest first', async () => {
  const { wakeupTimes, WAKEUP_LEAD_MS, MAX_WAKEUPS } = await import('./alerts');
  const now = Date.parse('2026-12-20T12:00:00Z');
  const at = (iso: string) => Date.parse(iso);
  const events = [
    ev({ id: 'eng.1~1', start: '2026-12-20T15:00:00Z' }),
    ev({ id: 'eng.1~2', start: '2026-12-20T15:00:00Z' }), // same kick-off: one wake-up
    ev({ id: 'eng.1~3', start: '2026-12-20T13:30:00Z' }),
    ev({ id: 'eng.1~4', start: '2026-12-20T17:30:00Z', status: 'postponed' }), // not happening
    ev({ id: 'eng.1~5', start: '2026-12-20T11:00:00Z', status: 'live' }), // already on: the running check has it
    ev({ id: 'eng.1~6', start: '2026-12-30T15:00:00Z' }), // more than 8 days ahead
    ev({ id: 'eng.1~7', start: '2026-12-20T19:00:00Z' }), // not watched
    ev({ id: 'eng.1~8', start: '2026-12-20T12:01:00Z' }), // in a minute: as soon as possible, not in the past
  ];
  const watched = (e: SEvent) => e.id !== 'eng.1~7';
  assert.deepEqual(wakeupTimes(events, watched, now), [now + 60_000, at('2026-12-20T13:30:00Z') - WAKEUP_LEAD_MS, at('2026-12-20T15:00:00Z') - WAKEUP_LEAD_MS]);
  const many = Array.from({ length: 40 }, (_, i) => ev({ id: `eng.1~${100 + i}`, start: new Date(now + (i + 1) * 3600_000).toISOString() }));
  const times = wakeupTimes(many, () => true, now);
  assert.equal(times.length, MAX_WAKEUPS);
  assert.equal(times[0], now + 3600_000 - WAKEUP_LEAD_MS);
});
