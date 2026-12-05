import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runChain } from './runchain';

const p = (week: string, status: string, team = 'A') => ({ week, status, team });

test('the timeline lines up your picks and the AI picks by week, oldest first', () => {
  const c = runChain([p('2026-W49', 'won'), p('2026-W48', 'won'), p('2026-W50', 'pending')], [p('2026-W48', 'won'), p('2026-W49', 'lost')], null, { week: '2026-W49', reason: 'lost' });
  assert.deepEqual(c.weeks, ['2026-W48', '2026-W49', '2026-W50']);
  assert.deepEqual(
    c.mine.map((x) => (x && x !== 'missed' ? x.status : x)),
    ['won', 'won', 'pending'],
  );
  // the AI went out in week 49: nothing after it
  assert.deepEqual(
    c.ai.map((x) => (x && x !== 'missed' ? x.status : x)),
    ['won', 'lost', null],
  );
  assert.equal(c.hidden, 0);
});

test('a week without a pick that ended the run shows as missed', () => {
  const c = runChain([p('2026-W48', 'won')], [p('2026-W48', 'won'), p('2026-W49', 'won')], { week: '2026-W49', reason: 'missed' }, null);
  assert.deepEqual(c.weeks, ['2026-W48', '2026-W49']);
  assert.equal(c.mine[1], 'missed');
  assert.equal(c.ai[1] && c.ai[1] !== 'missed' ? c.ai[1].status : c.ai[1], 'won');
});

test('a called-off pick gives way to the pick made after it', () => {
  const c = runChain([p('2026-W48', 'void', 'A'), p('2026-W48', 'won', 'B')], [], null, null);
  const cell = c.mine[0];
  assert.ok(cell && cell !== 'missed' && cell.team === 'B');
  // only a called-off pick that week: it is shown
  const d = runChain([p('2026-W48', 'void', 'A')], [], null, null);
  assert.ok(d.mine[0] && d.mine[0] !== 'missed' && d.mine[0].status === 'void');
});

test('a long run keeps the latest weeks and counts the rest', () => {
  const weeks = Array.from({ length: 11 }, (_, i) => `2026-W${String(30 + i).padStart(2, '0')}`);
  const c = runChain(weeks.map((w) => p(w, 'won')), [], null, null, 8);
  assert.equal(c.weeks.length, 8);
  assert.equal(c.weeks[0], '2026-W33');
  assert.equal(c.weeks[7], '2026-W40');
  assert.equal(c.hidden, 3);
});
