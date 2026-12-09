import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BALL_R, BOX, introTimeline, lagged, LIFT, REST, T_IMPACT, T_ROLL, toBox, track, valueAt, type Track } from './introTimeline';

const phones = [320, 360, 390, 412, 768];

function allTracks(tl: ReturnType<typeof introTimeline>): [string, Track][] {
  const out: [string, Track][] = [];
  for (const [k, v] of Object.entries(tl)) {
    if (v && typeof v === 'object' && 'inputRange' in v) out.push([k, v as Track]);
  }
  tl.letters.forEach((l, i) => out.push([`letter${i}.opacity`, l.opacity], [`letter${i}.y`, l.y]));
  return out;
}

test('every track has strictly increasing times and matching lengths (native interpolation needs both)', () => {
  for (const w of phones) {
    for (const [name, tr] of allTracks(introTimeline(w))) {
      assert.equal(tr.inputRange.length, tr.outputRange.length, name);
      assert.ok(tr.inputRange.length >= 2, `${name} has at least two keyframes`);
      for (let i = 1; i < tr.inputRange.length; i++) assert.ok(tr.inputRange[i] > tr.inputRange[i - 1], `${name} at ${i}`);
      for (const v of tr.outputRange) assert.ok(Number.isFinite(v), `${name} is finite`);
    }
  }
});

test('the first frame is the system splash: no ball on screen, nothing lit, no name', () => {
  for (const w of phones) {
    const tl = introTimeline(w);
    // the ball (and its trail) start fully off the left edge of the screen
    const left = -(w - BOX) / 2;
    assert.ok(valueAt(tl.ballX, 0) + BALL_R < left, `off-screen on a ${w} dp phone`);
    for (const k of ['ballWhite', 'ring', 'ringFade', 'flash', 'glow', 'beamL', 'beamR', 'sparkFade', 'tagline'] as const)
      assert.equal(valueAt(tl[k], 0), 0, k);
    assert.equal(valueAt(tl.pop, 0), 1);
    assert.equal(valueAt(tl.lift, 0), 0);
    for (const l of tl.letters) assert.equal(valueAt(l.opacity, 0), 0);
  }
});

test('the ball ends exactly where the logo has it, plain white and unsquashed', () => {
  for (const w of phones) {
    const tl = introTimeline(w);
    assert.ok(Math.abs(valueAt(tl.ballX, tl.end) - REST.x) < 0.01);
    assert.ok(Math.abs(valueAt(tl.ballY, tl.end) - REST.y) < 0.01);
    assert.equal(valueAt(tl.ballSX, tl.end), 1);
    assert.equal(valueAt(tl.ballSY, tl.end), 1);
    assert.equal(valueAt(tl.ballWhite, tl.end), 1);
    assert.equal(valueAt(tl.ghost, tl.end), 0);
  }
  // the logo's ball: circle cx 104 cy 16 r 7.5 in mark.svg's inner drawing
  assert.deepEqual(REST, toBox(104, 16));
});

test('the ball rolls along the swoosh, lands on the K at the impact time and bounces lower each time', () => {
  const tl = introTimeline(390);
  // at the end of the roll it is at the swoosh's tip, low and right
  const tipY = valueAt(tl.ballY, T_ROLL);
  assert.ok(tipY > REST.y + 40, 'the tip is well below the resting place');
  // it flies above its resting place, but stays near the box (on screen)
  let highest = Infinity;
  for (let t = T_ROLL; t <= T_IMPACT; t += 4) highest = Math.min(highest, valueAt(tl.ballY, t));
  assert.ok(highest < REST.y - 30 && highest > -40, `apex ${highest}`);
  // first landing at T_IMPACT, then smaller hops back to rest
  assert.equal(tl.bounces[0], T_IMPACT);
  assert.ok(Math.abs(valueAt(tl.ballX, T_IMPACT) - REST.x) < 0.01);
  assert.ok(tl.bounces.length >= 2);
  let prevHeight = Infinity;
  for (let i = 0; i < tl.bounces.length - 1; i++) {
    let top = 0;
    for (let t = tl.bounces[i]; t <= tl.bounces[i + 1]; t += 2) top = Math.max(top, REST.y - valueAt(tl.ballY, t));
    assert.ok(top > 0 && top < prevHeight, `hop ${i} is ${top} dp`);
    prevHeight = top;
  }
  // squashed on landing, never stretched the wrong way
  assert.ok(valueAt(tl.ballSY, T_IMPACT) < 0.85);
  assert.ok(valueAt(tl.ballSX, T_IMPACT) > 1.1);
  // it rolls clockwise (moving right) the whole way
  for (let i = 1; i < tl.ballRot.outputRange.length; i++) assert.ok(tl.ballRot.outputRange[i] >= tl.ballRot.outputRange[i - 1]);
});

test('the lights, flash and name come after the landing, and the whole thing is short', () => {
  const tl = introTimeline(390);
  for (const k of ['ring', 'ringFade', 'flash', 'glow', 'beamL', 'beamR', 'sparkFade'] as const) {
    assert.equal(valueAt(tl[k], T_IMPACT - 1), 0, `${k} is dark before the landing`);
    assert.ok(Math.max(...tl[k].outputRange) > 0.5, `${k} lights up`);
  }
  assert.equal(valueAt(tl.lift, tl.end), LIFT);
  for (const l of tl.letters) {
    assert.equal(valueAt(l.opacity, T_IMPACT), 0);
    assert.equal(valueAt(l.opacity, tl.end), 1);
    assert.equal(valueAt(l.y, tl.end), 0);
  }
  // letters come in left to right
  const firstSeen = tl.letters.map((l) => l.opacity.inputRange[0]);
  for (let i = 1; i < firstSeen.length; i++) assert.ok(firstSeen[i] > firstSeen[i - 1]);
  assert.equal(valueAt(tl.tagline, tl.end), 1);
  // floodlights stay on, dimmed, behind the name
  assert.ok(valueAt(tl.beamL, tl.end) > 0.3 && valueAt(tl.beamL, tl.end) < 0.6);
  assert.ok(tl.end >= 1100 && tl.end <= 1600, `ends at ${tl.end} ms`);
});

test('track helpers: eased segments, held ends, repeated times and lag', () => {
  const tr = track([0, 0], [100, 200, 0, 10, (u) => u], [300, 4]);
  assert.equal(valueAt(tr, -5), 0);
  assert.equal(valueAt(tr, 50), 0);
  assert.equal(valueAt(tr, 150), 5);
  assert.equal(valueAt(tr, 250), 7);
  assert.equal(valueAt(tr, 999), 4);
  // a repeated time keeps the later value
  const dup = track([0, 1], [10, 2], [10, 3]);
  assert.deepEqual(dup.inputRange, [0, 10]);
  assert.deepEqual(dup.outputRange, [1, 3]);
  const late = lagged(tr, 40);
  assert.equal(valueAt(late, 190), 5);
});
