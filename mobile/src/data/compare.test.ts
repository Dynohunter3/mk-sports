import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareFrom, seasonMatches, sideNumbers, sideXg } from './compare';
import type { Compact } from './history';
import type { MatchShots } from './xgtable';

const D = (s: string) => Date.parse(`${s}T15:00:00Z`);
const FROM = Date.UTC(2026, 6, 1);
const KICKOFF = D('2026-12-20');
// [id, kick-off, home, away, home goals, away goals, neutral]
const M: Compact[] = [
  ['1', D('2026-05-10'), 'A', 'B', 4, 0, 0], // last season: left out
  ['2', D('2026-08-22'), 'A', 'C', 2, 0, 0], // A won at home, clean sheet
  ['3', D('2026-09-05'), 'D', 'A', 1, 1, 0], // A drew away
  ['4', D('2026-09-19'), 'A', 'B', 0, 3, 0], // A lost at home
  ['5', D('2026-10-03'), 'B', 'C', 2, 2, 0],
  ['6', D('2026-10-17'), 'C', 'B', 0, 1, 0], // B won away, clean sheet
  ['7', D('2026-11-01'), 'B', 'D', 1, 0, 0],
  ['8', D('2026-11-15'), 'A', 'D', 3, 1, 1], // neutral ground: counts, but not as a home game
  ['9', KICKOFF, 'A', 'B', 5, 5, 0], // this match itself
  ['10', D('2027-01-02'), 'A', 'C', 1, 0, 0], // after kick-off
];

test('only this season’s league matches before kick-off count, never this match', () => {
  assert.deepEqual(
    seasonMatches(M, 'A', FROM, KICKOFF, '9').map((m) => m[0]),
    ['2', '3', '4', '8'],
  );
  assert.deepEqual(
    seasonMatches(M, 'A', FROM, KICKOFF + 1, '9').map((m) => m[0]),
    ['2', '3', '4', '8'],
  );
});

test('a side’s record, goals, clean sheets and home record', () => {
  const a = sideNumbers(seasonMatches(M, 'A', FROM, KICKOFF), 'A', 'home');
  assert.deepEqual(a.record, { w: 2, d: 1, l: 1 });
  assert.equal(a.points, 7);
  assert.equal(a.goalsFor, 6);
  assert.equal(a.goalsAgainst, 5);
  assert.equal(a.cleanSheets, 1);
  // home games: 2 (won) and 4 (lost); the neutral-ground win in 8 is not a home game
  assert.deepEqual(a.venue, { played: 2, w: 1, d: 0, l: 1, points: 3 });
});

test('the away side gets its away record', () => {
  const b = sideNumbers(seasonMatches(M, 'B', FROM, KICKOFF), 'B', 'away');
  assert.deepEqual(b.record, { w: 3, d: 1, l: 0 });
  assert.equal(b.cleanSheets, 3);
  assert.deepEqual(b.venue, { played: 2, w: 2, d: 0, l: 0, points: 6 });
});

test('no comparison until both sides have played three league matches', () => {
  const c = compareFrom(M, 'A', 'B', FROM, KICKOFF, '9');
  assert.ok(c);
  assert.equal(c.home.played, 4);
  assert.equal(c.away.played, 4);
  assert.ok(compareFrom(M, 'A', 'D', FROM, KICKOFF, '9')); // D has played 3: enough
  assert.equal(compareFrom(M, 'A', 'C', FROM, D('2026-10-10'), '9'), null); // C had played 2 by then
});

test('xG counts only matches with usable shots, from each side’s point of view', () => {
  const shots = new Map<string, MatchShots | null | undefined>([
    ['2', { v: 1, usable: true, h: [0.5, 0.25], a: [0.1] }],
    ['3', { v: 1, usable: true, h: [0.4], a: [0.3, 0.3] }],
    ['4', { v: 1, usable: false, h: [], a: [] }],
    ['8', null],
  ]);
  const x = sideXg(seasonMatches(M, 'A', FROM, KICKOFF), 'A', shots);
  assert.equal(x.matches, 2);
  assert.ok(Math.abs(x.xgFor - (0.75 + 0.6)) < 1e-9);
  assert.ok(Math.abs(x.xgAgainst - (0.1 + 0.4)) < 1e-9);
});
