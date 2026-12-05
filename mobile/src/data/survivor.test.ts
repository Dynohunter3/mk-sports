/** Survivor: one team a week, no team twice, a draw or defeat (or a week without a pick) ends the run; the AI plays too. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SEvent } from './espn';
import { loadGame, PickError, resetGame, updateProfile } from './game';
import { memoryKV, setKV } from './kv';
import {
  aiChoice, applyPick, cardFields, closeMissedWeeks, emptySurvivor, nextWeek, removePick, settleRuns, summary, survivorBadges, survivorPick, survivorSettle, verdict,
  weekOf, weekStart, type ChanceFn,
} from './survivor';

const team = (n: string) => ({ id: `football:${n}`, espnId: n, name: n, short: n, abbr: n.slice(0, 3).toUpperCase(), color: '#123456', logo: null });
function ev(id: string, home: string, away: string, start: string, over: Partial<SEvent> = {}): SEvent {
  return { id, espnId: id, league: 'eng.1', sport: 'football', start, status: 'scheduled', clock: null, home: team(home), away: team(away), homeScore: null, awayScore: null, venue: null, neutral: false, round: null, details: [], quarters: null, market: null, preseason: false, ...over } as SEvent;
}
const done = (e: SEvent, h: number, a: number): SEvent => ({ ...e, status: 'finished', homeScore: h, awayScore: a });
/** win chances by match id */
const chances = (m: Record<string, [number, number]>): ChanceFn => (e) => (m[e.id] ? { home: m[e.id][0], away: m[e.id][1] } : null);
const at = (iso: string) => Date.parse(iso);

// week 49 of 2026: Monday 30 November to Sunday 6 December; week 50 starts on Monday 7 December
const W49 = { mon: '2026-11-30T09:00:00Z', sat: '2026-12-05T15:00:00Z', sun: '2026-12-06T14:00:00Z' };
const W50 = { mon: '2026-12-07T09:00:00Z', sat: '2026-12-12T15:00:00Z', sun: '2026-12-13T14:00:00Z' };
const W51 = { mon: '2026-12-14T09:00:00Z', sat: '2026-12-19T15:00:00Z' };

test('weeks run Monday to Sunday (UTC), across the turn of the year too', () => {
  assert.equal(new Date(weekStart('2026-W49')).toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(weekOf('2026-12-06T23:59:59Z'), '2026-W49');
  assert.equal(weekOf('2026-12-07T00:00:00Z'), '2026-W50');
  assert.equal(nextWeek('2026-W49'), '2026-W50');
  assert.equal(nextWeek('2026-W53'), '2027-W01'); // 2026 has 53 ISO weeks
  assert.equal(nextWeek('2027-W52'), '2028-W01');
});

test('the first pick starts a run, and the AI takes the best chance among the same week\'s matches', () => {
  const s = emptySurvivor();
  const a = ev('m1', 'Arsenal', 'Burnley', W49.sat);
  const b = ev('m2', 'Chelsea', 'Derby', W49.sun);
  const c = ev('m3', 'Everton', 'Fulham', W50.sat); // next week: not in this week's pool
  const ch = chances({ m1: [0.71, 0.1], m2: [0.55, 0.2], m3: [0.9, 0.05] });
  const r = applyPick(s, b, 'home', [a, b, c], ch, at(W49.mon));
  assert.equal(r.started, true);
  assert.equal(r.pick.team.name, 'Chelsea');
  assert.equal(r.pick.prob, 0.55);
  assert.equal(r.ai?.team.name, 'Arsenal');
  assert.equal(r.ai?.prob, 0.71);
  assert.equal(s.runs.length, 1);
});

test('a win survives; the same team can\'t be used twice in a run; the AI never repeats a team either', () => {
  const s = emptySurvivor();
  const a1 = ev('a1', 'Arsenal', 'Burnley', W49.sat);
  const ch = chances({ a1: [0.7, 0.1], a2: [0.6, 0.2], b2: [0.5, 0.3] });
  applyPick(s, a1, 'home', [a1], ch, at(W49.mon));
  settleRuns(s, [done(a1, 2, 0)]);
  assert.equal(summary(s, at(W50.mon)).run?.weeks, 1);
  const a2 = ev('a2', 'Arsenal', 'Chelsea', W50.sat);
  const b2 = ev('b2', 'Everton', 'Fulham', W50.sun);
  assert.throws(() => applyPick(s, a2, 'home', [a2, b2], ch, at(W50.mon)), (e: unknown) => e instanceof PickError && e.code === 'team_used');
  const r = applyPick(s, a2, 'away', [a2, b2], ch, at(W50.mon)); // Chelsea is fine
  assert.equal(r.pick.team.name, 'Chelsea');
  assert.equal(r.ai?.team.name, 'Everton', 'Arsenal (0.6) is used, so the AI takes Everton (0.5)');
  assert.deepEqual(summary(s, at(W50.mon)).used, ['football:Arsenal']);
});

test('a draw ends your run; the AI, still in, wins it once you are out', () => {
  const s = emptySurvivor();
  const m1 = ev('m1', 'Arsenal', 'Burnley', W49.sat);
  const m2 = ev('m2', 'Chelsea', 'Derby', W49.sun);
  applyPick(s, m2, 'home', [m1, m2], chances({ m1: [0.7, 0.1], m2: [0.5, 0.2] }), at(W49.mon));
  settleRuns(s, [done(m1, 1, 0), done(m2, 1, 1)]);
  const run = s.runs[0];
  assert.deepEqual(run.ended, { week: '2026-W49', reason: 'draw' });
  assert.equal(run.ai_ended, null);
  assert.equal(verdict(run), 'ai');
  const sum = summary(s, at(W49.sun) + 10 * 3600e3);
  assert.equal(sum.alive, false);
  assert.equal(sum.lost_to_ai, 1);
  // the next pick starts a new run
  const m3 = ev('m3', 'Chelsea', 'Everton', W50.sat);
  const r = applyPick(s, m3, 'home', [m3], chances({ m3: [0.6, 0.2] }), at(W50.mon));
  assert.equal(r.started, true, 'a new run: Chelsea can be picked again');
  assert.equal(s.runs.length, 2);
});

test('outlasting the AI: it loses while you win, and you go on', () => {
  const s = emptySurvivor();
  const m1 = ev('m1', 'Arsenal', 'Burnley', W49.sat);
  const m2 = ev('m2', 'Chelsea', 'Derby', W49.sun);
  applyPick(s, m2, 'home', [m1, m2], chances({ m1: [0.7, 0.1], m2: [0.5, 0.2] }), at(W49.mon));
  settleRuns(s, [done(m1, 0, 1), done(m2, 3, 0)]);
  assert.deepEqual(s.runs[0].ai_ended, { week: '2026-W49', reason: 'lost' });
  assert.equal(verdict(s.runs[0]), 'you');
  assert.deepEqual(survivorBadges(s, {}), ['survivor-ai']);
  // the AI no longer picks
  const m3 = ev('m3', 'Everton', 'Fulham', W50.sat);
  const r = applyPick(s, m3, 'home', [m3], chances({ m3: [0.6, 0.2] }), at(W50.mon));
  assert.equal(r.ai, null);
});

test('a week without a pick ends the run once that week is over', () => {
  const s = emptySurvivor();
  const m1 = ev('m1', 'Arsenal', 'Burnley', W49.sat);
  applyPick(s, m1, 'home', [m1], chances({ m1: [0.7, 0.1] }), at(W49.mon));
  settleRuns(s, [done(m1, 2, 1)]);
  assert.equal(closeMissedWeeks(s, at(W50.sun)), false, 'week 50 is still open');
  assert.equal(closeMissedWeeks(s, at(W51.mon)), true);
  assert.deepEqual(s.runs[0].ended, { week: '2026-W50', reason: 'missed' });
  assert.equal(summary(s, at(W51.mon)).run?.weeks, 1);
});

test('a pending result keeps the run open past the week (late results)', () => {
  const s = emptySurvivor();
  const m1 = ev('m1', 'Arsenal', 'Burnley', W49.sun);
  applyPick(s, m1, 'home', [m1], chances({ m1: [0.7, 0.1] }), at(W49.mon));
  assert.equal(closeMissedWeeks(s, at(W51.mon)), false);
});

test('a match called off: pick again that week, or survive it if there is no time', () => {
  const s = emptySurvivor();
  const m1 = ev('m1', 'Arsenal', 'Burnley', W49.sat);
  const m2 = ev('m2', 'Chelsea', 'Derby', W49.sun);
  const ch = chances({ m1: [0.7, 0.1], m2: [0.5, 0.2] });
  applyPick(s, m1, 'home', [m1, m2], ch, at(W49.mon));
  settleRuns(s, [{ ...m1, status: 'postponed' }]);
  assert.equal(s.runs[0].picks[0].status, 'void');
  // Arsenal didn't play: still free, and the week can be picked again
  const r = applyPick(s, m2, 'home', [m2], ch, at('2026-12-05T18:00:00Z'));
  assert.equal(r.pick.team.name, 'Chelsea');
  settleRuns(s, [done(m2, 2, 0)]);
  assert.equal(summary(s, at(W50.mon)).run?.weeks, 1);

  // called off with no time left to pick again: the week still counts as survived
  const t = emptySurvivor();
  const late = ev('late', 'Everton', 'Fulham', W49.sun);
  applyPick(t, late, 'home', [late], chances({ late: [0.6, 0.2] }), at(W49.mon));
  settleRuns(t, [{ ...late, status: 'cancelled' }]);
  assert.equal(summary(t, at(W50.mon)).run?.weeks, 1);
  assert.equal(closeMissedWeeks(t, at(W50.sun)), false, 'week 50 is the next one due');

  // moved into another week counts as called off for the week it was picked in
  const u = emptySurvivor();
  const moved = ev('moved', 'Leeds', 'Hull', W49.sat);
  applyPick(u, moved, 'home', [moved], chances({ moved: [0.6, 0.2] }), at(W49.mon));
  settleRuns(u, [{ ...moved, start: W50.sat }]);
  assert.equal(u.runs[0].picks[0].status, 'void');
});

test('only this week\'s matches, never after kick-off; the pick can change until it kicks off', () => {
  const s = emptySurvivor();
  const m1 = ev('m1', 'Arsenal', 'Burnley', W49.sat);
  const m2 = ev('m2', 'Chelsea', 'Derby', W49.sun);
  const next = ev('n', 'Everton', 'Fulham', W50.sat);
  const ch = chances({ m1: [0.7, 0.1], m2: [0.5, 0.2], n: [0.6, 0.2] });
  assert.throws(() => applyPick(s, next, 'home', [next], ch, at(W49.mon)), (e: unknown) => e instanceof PickError && e.code === 'wrong_week');
  assert.throws(() => applyPick(s, m1, 'home', [m1], ch, at(W49.sat) + 60_000), (e: unknown) => e instanceof PickError && e.code === 'locked');
  assert.throws(() => applyPick(s, { ...m1, sport: 'basketball' } as SEvent, 'home', [m1], ch, at(W49.mon)), (e: unknown) => e instanceof PickError && e.code === 'not_supported');
  applyPick(s, m1, 'home', [m1, m2], ch, at(W49.mon));
  const ai = s.runs[0].ai[0];
  applyPick(s, m2, 'home', [m1, m2], ch, at('2026-12-01T10:00:00Z')); // changed
  assert.equal(s.runs[0].picks.length, 1);
  assert.equal(s.runs[0].picks[0].team.name, 'Chelsea');
  assert.equal(s.runs[0].ai.length, 1, 'the AI keeps the pick it made');
  assert.equal(s.runs[0].ai[0], ai);
  // after this week's pick has kicked off, it can't be swapped
  assert.throws(() => applyPick(s, m1, 'home', [m1], ch, at(W49.sun) + 60_000), (e: unknown) => e instanceof PickError && (e.code === 'locked' || e.code === 'week_locked'));
  const s2 = emptySurvivor();
  applyPick(s2, m1, 'home', [m1, m2], ch, at(W49.mon));
  assert.throws(() => applyPick(s2, m2, 'home', [m2], ch, at(W49.sat) + 60_000), (e: unknown) => e instanceof PickError && e.code === 'week_locked');
});

test('removing the only pick removes the run; the AI with no predictions skips the week', () => {
  const s = emptySurvivor();
  const m1 = ev('m1', 'Arsenal', 'Burnley', W49.sat);
  const r = applyPick(s, m1, 'home', [m1], () => null, at(W49.mon));
  assert.equal(r.ai, null);
  assert.equal(r.pick.prob, null);
  removePick(s, at(W49.mon));
  assert.equal(s.runs.length, 0);
  assert.throws(() => removePick(s, at(W49.mon)), (e: unknown) => e instanceof PickError && e.code === 'not_found');
});

test('AI ties go to the earlier kick-off, so its choice never depends on list order', () => {
  const run = { id: 'r', started: '2026-W49', picks: [], ai: [], ended: null, ai_ended: null };
  const x = ev('x', 'Arsenal', 'Burnley', W49.sun);
  const y = ev('y', 'Chelsea', 'Derby', W49.sat);
  const ch = chances({ x: [0.6, 0.2], y: [0.6, 0.2] });
  assert.equal(aiChoice(run, '2026-W49', [x, y], ch, at(W49.mon))?.team.name, 'Chelsea');
  assert.equal(aiChoice(run, '2026-W49', [y, x], ch, at(W49.mon))?.team.name, 'Chelsea');
});

test('badges and score-card fields', () => {
  const s = emptySurvivor();
  const weeks = [W49.sat, W50.sat, W51.sat];
  weeks.forEach((d, i) => {
    const m = ev(`w${i}`, `Team${i}`, `Opp${i}`, d);
    applyPick(s, m, 'home', [m], chances({ [`w${i}`]: [0.6, 0.2] }), at(d) - 86_400_000 * 2);
    settleRuns(s, [done(m, 1, 0)]);
  });
  assert.deepEqual(cardFields(s), { sv: 3, svb: 3 });
  assert.deepEqual(survivorBadges(s, {}), ['survivor-3']);
  assert.deepEqual(survivorBadges(s, { 'survivor-3': 'x' }), []);
  assert.deepEqual(cardFields(undefined), { sv: 0, svb: 0 });
});

test('stored: needs the terms accepted, settles, closes missed weeks and awards badges', async () => {
  setKV(memoryKV());
  await resetGame();
  await loadGame();
  const m1 = ev('m1', 'Arsenal', 'Burnley', '2030-06-08T15:00:00Z');
  const now = at('2030-06-04T10:00:00Z');
  await assert.rejects(survivorPick(m1, 'home', [m1], () => null, now), (e: unknown) => e instanceof PickError && e.code === 'consent_required');
  await updateProfile({ consented_at: new Date().toISOString() });
  await survivorPick(m1, 'home', [m1], chances({ m1: [0.7, 0.1] }), now);
  const r = await survivorSettle([done(m1, 1, 0)], at('2030-06-09T10:00:00Z'));
  assert.equal(r.changed, true);
  const st = await loadGame();
  assert.equal(st.survivor?.runs[0].picks[0].status, 'won');
  const later = await survivorSettle([], at('2030-06-18T10:00:00Z')); // the following week passed with no pick
  assert.equal(later.changed, true);
  assert.equal(st.survivor?.runs[0].ended?.reason, 'missed');
});
