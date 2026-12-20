import assert from 'node:assert/strict';
import { test } from 'node:test';

import { clampScore, dayLabel, flag, initials, matchProgress, ordinal, outcomeLabel, padToColumns, pct, relative, rulesText } from './format';

test('relative times', () => {
  const now = Date.UTC(2026, 10, 3, 12, 0, 0);
  assert.equal(relative(now + (2 * 60 + 14) * 60_000, now), 'in 2h 14m');
  assert.equal(relative(now + 45_000, now), 'in 45s');
  assert.equal(relative(now - 3 * 86_400_000, now), '3d ago');
  // a forecast made a moment ago (it read "updated 0s ago")
  assert.equal(relative(now - 400, now), 'just now');
  assert.equal(relative(now - 59_000, now), 'just now');
  assert.equal(relative(now - 61_000, now), '1m ago');
  assert.equal(relative(now + 60 * 60_000, now), 'in 1h');
});

test('day labels', () => {
  const now = new Date(2026, 10, 3, 12);
  assert.equal(dayLabel(new Date(2026, 10, 3, 20), now), 'Today');
  assert.equal(dayLabel(new Date(2026, 10, 4, 1), now), 'Tomorrow');
  assert.equal(dayLabel(new Date(2026, 10, 2, 1), now), 'Yesterday');
  assert.equal(dayLabel(new Date(2026, 10, 7, 15), now), 'Sat 7 Nov');
});

test('misc helpers', () => {
  assert.equal(pct(0.584), '58%');
  assert.equal(pct(null), '–');
  assert.equal(flag('zm'), '🇿🇲');
  assert.equal(flag(null), '');
  assert.equal(initials('Chanda Mwila'), 'CM');
  assert.equal(initials('You (Demo)'), 'YD');
  assert.equal(outcomeLabel('draw', 'A', 'B'), 'Draw');
  assert.equal(clampScore(-3, 15), 0);
  assert.equal(clampScore(99, 15), 15);
});

test('rules text', () => {
  assert.equal(rulesText({ result_points: 3, exact_score_bonus: 2, margin_bonus: 0, margin_tolerance: 0 }, true), '3 pts for the correct result, +2 for the exact score');
  assert.match(rulesText({ result_points: 3, exact_score_bonus: 5, margin_bonus: 1, margin_tolerance: 3 }, false), /winner.*within 3/);
});

test('a grid row is filled with empty cells so the last tiles keep their width', () => {
  assert.deepEqual(padToColumns([1, 2, 3, 4], 3), [1, 2, 3, 4, null, null]);
  assert.deepEqual(padToColumns([1, 2, 3, 4, 5], 3), [1, 2, 3, 4, 5, null]);
  assert.deepEqual(padToColumns([1, 2, 3], 3), [1, 2, 3]);
  assert.deepEqual(padToColumns([], 3), []);
});

test('a live football clock becomes the share of the match played', () => {
  assert.equal(matchProgress('football', "45'"), 0.5);
  assert.equal(matchProgress('football', "45'+2"), 0.5);
  assert.equal(matchProgress('football', 'HT'), 0.5);
  assert.equal(matchProgress('football', "90'+4"), 1);
  assert.equal(matchProgress('football', "105'"), 105 / 120);
  assert.ok(Math.abs((matchProgress('football', "34'") ?? 0) - 34 / 90) < 1e-9);
  assert.equal(matchProgress('football', null), null);
  assert.equal(matchProgress('basketball', 'Q3 5:12'), null);
  assert.equal(matchProgress('football', 'Postponed'), null);
});

test('ordinals for table places', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 20, 21, 22, 23, 101, 111, 112].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '20th', '21st', '22nd', '23rd', '101st', '111th', '112th']);
});
