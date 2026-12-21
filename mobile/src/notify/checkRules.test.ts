import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluateTest, fmtDelay, type LogLine, makerOf, mergeWakeups, parseLog, TEST_DELAY_MS } from './checkRules';

const T0 = 1_766_300_000_000;
const due = T0 + TEST_DELAY_MS;
const line = (at: number, kind: string, detail = ''): LogLine => ({ at, kind, detail });
const started = [line(T0 - 50_000, 'set', '2 next=1766400000000 alarm-clock'), line(T0, 'test'), line(T0, 'test-set', `${due} alarm-clock`)];

test('mergeWakeups keeps the ones already set only when asked, drops past ones, sorts and caps at 24', () => {
  const now = 1000;
  assert.deepEqual(mergeWakeups([5000, 3000], [4000, 500], false, now), [3000, 5000]);
  assert.deepEqual(mergeWakeups([5000, 3000], [4000, 500, 3000], true, now), [3000, 4000, 5000]);
  const many = Array.from({ length: 30 }, (_, i) => now + (i + 1) * 1000);
  assert.equal(mergeWakeups(many, [], false, now).length, 24);
  assert.equal(mergeWakeups(many, [], false, now)[0], now + 1000);
});

test('parseLog reads the native lines and skips broken ones', () => {
  assert.deepEqual(parseLog(['1700|fired|test', 'junk', '|x|y', '1800|live-refused|test ForegroundServiceStartNotAllowedException', '1900|note|a|b']), [
    { at: 1700, kind: 'fired', detail: 'test' },
    { at: 1800, kind: 'live-refused', detail: 'test ForegroundServiceStartNotAllowedException' },
    { at: 1900, kind: 'note', detail: 'a|b' },
  ]);
});

test('evaluateTest: no test, then waiting until a minute and a half past due', () => {
  assert.deepEqual(evaluateTest([line(T0, 'check', 'background')], T0), { state: 'none' });
  assert.equal(evaluateTest(started, due + 30_000).state, 'waiting');
  assert.equal(evaluateTest(started, due + 89_000).state, 'waiting');
  assert.deepEqual(evaluateTest(started, due + 91_000), { state: 'not-fired', at: due });
});

test('evaluateTest: passed with the app closed or open', () => {
  const ok = [...started, line(due + 400, 'fired', 'test'), line(due + 450, 'live-start', 'test'), line(due + 3000, 'test-pass', 'app closed')];
  assert.deepEqual(evaluateTest(ok, due + 5000), { state: 'passed', at: due, closed: true, lateMs: 400 });
  const open = [...started, line(due + 400, 'fired', 'test'), line(due + 3000, 'test-pass', 'app open')];
  assert.equal((evaluateTest(open, due + 5000) as { closed: boolean }).closed, false);
});

test('evaluateTest: an alarm held back until the app was opened is late, even if it then passed', () => {
  const held = [...started, line(due + 9 * 60_000, 'fired', 'test'), line(due + 9 * 60_000 + 500, 'live-start', 'test'), line(due + 9 * 60_000 + 2000, 'test-pass', 'app open')];
  assert.deepEqual(evaluateTest(held, due + 10 * 60_000), { state: 'late', at: due, lateMs: 9 * 60_000 });
  // fired late and still running
  assert.equal(evaluateTest(held.slice(0, 4), due + 9 * 60_000 + 1000).state, 'late');
});

test('evaluateTest: refused start and code that never reported back', () => {
  const refused = [...started, line(due + 200, 'fired', 'test'), line(due + 210, 'live-refused', 'test ForegroundServiceStartNotAllowedException')];
  assert.deepEqual(evaluateTest(refused, due + 60_000), { state: 'refused', at: due, reason: 'ForegroundServiceStartNotAllowedException' });
  const silent = [...started, line(due + 200, 'fired', 'test'), line(due + 210, 'live-start', 'test')];
  assert.equal(evaluateTest(silent, due + 60_000).state, 'waiting');
  assert.deepEqual(evaluateTest(silent, due + 200 + 121_000), { state: 'no-code', at: due });
});

test('evaluateTest looks at the latest test only', () => {
  const old = [line(T0 - 600_000, 'test-set', `${T0 - 540_000} alarm-clock`), line(T0 - 539_000, 'fired', 'test'), line(T0 - 538_000, 'test-pass', 'app closed')];
  assert.equal(evaluateTest([...old, ...started], due + 10_000).state, 'waiting');
  // a kick-off wake-up going off doesn't count as the test's
  assert.equal(evaluateTest([...started, line(due + 100, 'fired', 'kick-off'), line(due + 120, 'live-start', 'wake-up')], due + 95_000).state, 'not-fired');
});

test('makerOf groups brands by the maker whose settings they share', () => {
  assert.equal(makerOf({ manufacturer: 'TECNO MOBILE LIMITED', brand: 'TECNO' }), 'transsion');
  assert.equal(makerOf({ manufacturer: 'INFINIX MOBILITY LIMITED', brand: 'Infinix' }), 'transsion');
  assert.equal(makerOf({ manufacturer: 'itel', brand: 'Itel' }), 'transsion');
  assert.equal(makerOf({ manufacturer: 'Xiaomi', brand: 'Redmi' }), 'xiaomi');
  assert.equal(makerOf({ manufacturer: 'samsung', brand: 'samsung' }), 'samsung');
  assert.equal(makerOf({ manufacturer: 'HONOR', brand: 'HONOR' }), 'huawei');
  assert.equal(makerOf({ manufacturer: 'OnePlus', brand: 'OnePlus' }), 'oppo');
  assert.equal(makerOf({ manufacturer: 'Google', brand: 'google' }), 'other');
  assert.equal(makerOf(null), 'other');
});

test('fmtDelay', () => {
  assert.equal(fmtDelay(20_000), 'under a minute');
  assert.equal(fmtDelay(60_000), '1 minute');
  assert.equal(fmtDelay(9 * 60_000), '9 minutes');
  assert.equal(fmtDelay(3 * 3600_000), '3 hours');
});
