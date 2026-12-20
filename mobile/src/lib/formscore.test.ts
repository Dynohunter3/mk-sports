import assert from 'node:assert/strict';
import { test } from 'node:test';

import { teamScore } from './formscore';

test("form scores read from the team's side", () => {
  assert.equal(teamScore({ score: '2-1', home: true }), '2–1');
  assert.equal(teamScore({ score: '2-1', home: false }), '1–2');
  assert.equal(teamScore({ score: '0-0', home: false }), '0–0');
});
