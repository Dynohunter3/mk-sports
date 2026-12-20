/** When the match page looks for line-ups, and how fresh match data has to be before kick-off. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { get, setFetch } from './http';
import { msUntilWatch, summaryTtl, watchingForLineups } from './lineuptimes';

const MIN = 60_000;
const KICKOFF = '2026-12-20T20:00:00Z';
const K = Date.parse(KICKOFF);

test('summaries are reused for a minute from two hours before kick-off, five minutes before that', () => {
  assert.equal(summaryTtl({ status: 'scheduled', start: KICKOFF }, 1800, K - 3 * 3600 * 1000), 300);
  assert.equal(summaryTtl({ status: 'scheduled', start: KICKOFF }, 1800, K - 119 * MIN), 60);
  assert.equal(summaryTtl({ status: 'scheduled', start: KICKOFF }, 1800, K + 5 * MIN), 60); // late kick-off
  assert.equal(summaryTtl({ status: 'live', start: KICKOFF }, 1800, K + 30 * MIN), 20);
  assert.equal(summaryTtl({ status: 'finished', start: KICKOFF }, 1800, K + 3 * 3600 * 1000), 1800);
});

test('the match page looks for line-ups from 90 minutes before kick-off, and knows when to start', () => {
  assert.equal(watchingForLineups('scheduled', KICKOFF, K - 91 * MIN), false);
  assert.equal(watchingForLineups('scheduled', KICKOFF, K - 90 * MIN), true);
  assert.equal(watchingForLineups('scheduled', KICKOFF, K + 2 * MIN), true); // the source hasn't flipped to live yet
  assert.equal(watchingForLineups('live', KICKOFF, K + 2 * MIN), false);
  assert.equal(msUntilWatch('scheduled', KICKOFF, K - 2 * 3600 * 1000), 30 * MIN);
  assert.equal(msUntilWatch('scheduled', KICKOFF, K - 10 * MIN), 0);
  assert.equal(msUntilWatch('finished', KICKOFF, K), null);
});

test('a caller that needs fresher data is not served an older copy saved for a less fussy caller', async () => {
  let calls = 0;
  setFetch((async () => {
    calls++;
    return new Response(JSON.stringify({ n: calls }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch);
  const url = 'https://example.test/summary?event=1';
  assert.deepEqual(await get(url, { ttl: 900 }), { n: 1 });
  assert.deepEqual(await get(url, { ttl: 900 }), { n: 1 }); // still fresh for this caller
  assert.deepEqual(await get(url, { ttl: 0 }), { n: 2 }); // too old for this one: fetched again
  assert.equal(calls, 2);
});
