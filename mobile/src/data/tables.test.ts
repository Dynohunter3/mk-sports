import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Compact } from './history';
import { agrees, leagueForm, movement, nbaZone, seasonLabel, tableFromResults, zoneOf } from './tables';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 3, 12);
// [espnId, kickoff, home, away, homeGoals, awayGoals, neutral]
const m = (id: string, daysAgo: number, h: string, a: string, hg: number, ag: number): Compact => [id, NOW - daysAgo * DAY, h, a, hg, ag, 0];
const FROM = NOW - 30 * DAY;
const SEASON: Compact[] = [
  m('1', 20, 'A', 'B', 2, 0),
  m('2', 20, 'C', 'D', 1, 1),
  m('3', 13, 'B', 'C', 0, 3),
  m('4', 13, 'D', 'A', 2, 2),
  m('5', 3, 'A', 'C', 0, 1),
  m('6', 3, 'B', 'D', 4, 0),
  m('7', 60, 'A', 'D', 5, 0), // last season: ignored
];

test('zones: each competition keeps its own wording, with one colour per kind of place', () => {
  assert.deepEqual(zoneOf('Champions League', '#81D6AC'), { key: 'ucl', label: 'Champions League', color: '#2563EB' });
  assert.equal(zoneOf('Champions League qualifying')!.key, 'ucl-q');
  assert.equal(zoneOf('Europa League', '##B5E7CE')!.key, 'uel');
  assert.equal(zoneOf('Conference League qualifying')!.key, 'uecl');
  assert.equal(zoneOf('Promotion Playoffs')!.key, 'promo-po');
  assert.equal(zoneOf('Promotion')!.key, 'promo');
  assert.equal(zoneOf('Relegation playoff')!.key, 'releg-po');
  assert.equal(zoneOf('Relegated')!.key, 'releg');
  // an unknown note keeps ESPN's colour (its "##" typo repaired)
  assert.deepEqual(zoneOf('Cup winners', '##ABCDEF'), { key: 'cup winners', label: 'Cup winners', color: '#ABCDEF' });
  assert.equal(zoneOf(null), null);
  assert.equal(nbaZone(6)!.label, 'Play-offs');
  assert.equal(nbaZone(10)!.label, 'Play-in');
  assert.equal(nbaZone(11), null);
});

test('a table from results: points, then goal difference, then goals scored; last season left out', () => {
  const t = tableFromResults(SEASON, { from: FROM });
  assert.deepEqual(t.map((r) => [r.id, r.played, r.points, r.gf - r.ga]), [
    ['C', 3, 7, 4],
    ['A', 3, 4, 1],
    ['B', 3, 3, -1],
    ['D', 3, 2, -4],
  ]);
});

test('home and away tables count only those games; a deduction applies to the full table', () => {
  const home = tableFromResults(SEASON, { from: FROM, venue: 'home' });
  assert.deepEqual(home.find((r) => r.id === 'A'), { id: 'A', played: 2, won: 1, drawn: 0, lost: 1, gf: 2, ga: 1, points: 3 });
  assert.equal(home.find((r) => r.id === 'D')!.played, 1);
  const away = tableFromResults(SEASON, { from: FROM, venue: 'away' });
  assert.equal(away.find((r) => r.id === 'A')!.points, 1);
  const docked = tableFromResults(SEASON, { from: FROM, deductions: { C: 4 } });
  assert.equal(docked[0].id, 'A');
  assert.equal(docked.find((r) => r.id === 'C')!.points, 3);
  // C's only home game was a draw: 1 point, untouched by the deduction
  assert.equal(tableFromResults(SEASON, { from: FROM, venue: 'home', deductions: { C: 4 } }).find((r) => r.id === 'C')!.points, 1);
});

test('movement over the last week, only when the results agree with the official table', () => {
  const official = tableFromResults(SEASON, { from: FROM }).map((r) => ({ id: r.id, played: r.played, points: r.points }));
  const mv = movement(official, SEASON, { from: FROM, now: NOW })!;
  // a week ago: C 4 pts (GD +3), A 4 (+2), D 2, B 0; now C, A, B, D
  assert.equal(mv.get('C'), 0);
  assert.equal(mv.get('A'), 0);
  assert.equal(mv.get('B'), 1); // 4th -> 3rd
  assert.equal(mv.get('D'), -1); // 3rd -> 4th
  // the official table differs (a missing result on the phone): no arrows rather than wrong ones
  assert.equal(movement(official.map((o) => (o.id === 'A' ? { ...o, points: 5 } : o)), SEASON, { from: FROM, now: NOW }), null);
  assert.ok(!agrees([], []));
});

test('league form, oldest first, and season labels', () => {
  assert.deepEqual(leagueForm(SEASON, 'A', FROM), ['W', 'D', 'L']);
  assert.deepEqual(leagueForm(SEASON, 'B', FROM, 2), ['L', 'W']);
  assert.equal(seasonLabel(Date.UTC(2026, 6, 1), true), '2026/27');
  assert.equal(seasonLabel(Date.UTC(2026, 0, 1), false), '2026');
  assert.equal(seasonLabel(Date.UTC(2099, 6, 1), true), '2099/00');
});
