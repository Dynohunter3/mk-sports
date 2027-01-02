import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DOCK_H, DOCK_START, DOCK_TOP, DOCK_TRAVEL, dockAfterScroll, dockBottom, type DockScroll, dockSpaceFor } from './dock';

const scroll = (ys: number[], from: DockScroll = DOCK_START) => ys.reduce(dockAfterScroll, from);

test('the dock starts full size and stays so near the top', () => {
  assert.equal(DOCK_START.compact, false);
  assert.equal(scroll([0, 10, 30, DOCK_TOP]).compact, false);
});

test('scrolling down to read shrinks it', () => {
  assert.equal(scroll([0, 60, 70, 90]).compact, true);
});

test('scrolling back up brings it back', () => {
  const down = scroll([0, 100, 200, 300]);
  assert.equal(down.compact, true);
  assert.equal(scroll([290, 280, 270], down).compact, false);
});

test('small jitter changes nothing', () => {
  const down = scroll([0, 100, 200]);
  assert.equal(scroll([195, 199, 194, 198], down).compact, true);
  const up = scroll([150, 100], down);
  assert.equal(up.compact, false);
  assert.equal(scroll([103, 99, 105], up).compact, false);
});

test('back at the top it is full size whatever the direction', () => {
  const down = scroll([0, 100, 200, 300]);
  assert.equal(scroll([DOCK_TOP - 1], down).compact, false);
});

test('a steady run is needed: a run just short of the travel does not change it', () => {
  const s = scroll([100, 100 + DOCK_TRAVEL - 1], { last: null, run: 0, compact: false });
  assert.equal(s.compact, false);
  assert.equal(dockAfterScroll(s, 100 + DOCK_TRAVEL).compact, true);
});

test('after a tab switch the first position of the new list moves nothing', () => {
  const down = scroll([0, 100, 400]);
  const reset: DockScroll = { ...DOCK_START };
  assert.equal(dockAfterScroll(reset, 900).compact, false);
  assert.equal(dockAfterScroll({ ...down, last: null }, 50).compact, true);
});

test('bad positions are ignored', () => {
  const s = scroll([0, 100, 200]);
  assert.deepEqual(dockAfterScroll(s, Number.NaN), s);
});

test('the dock rests on a gesture handle and keeps clear of the three-button bar', () => {
  assert.equal(dockBottom(0), 10); // no bar (the web app in a browser)
  assert.equal(dockBottom(24), 24); // Android's gesture handle
  assert.equal(dockBottom(34), 34); // iPhone's home bar
  assert.equal(dockBottom(48), 56); // Android's three buttons
});

test('a list can scroll its last line clear of the dock with every kind of bar', () => {
  for (const bar of [0, 24, 34, 48]) assert.ok(dockSpaceFor(bar) - dockBottom(bar) - DOCK_H >= 20, `bar of ${bar}`);
});
