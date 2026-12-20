import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calmWeight, SANS, sansFace } from './faces';

test('each weight picks its own Figtree file (no fake bold)', () => {
  assert.equal(sansFace(undefined), SANS.regular);
  assert.equal(sansFace('normal'), SANS.regular);
  assert.equal(sansFace('500'), SANS.medium);
  assert.equal(sansFace(600), SANS.semibold);
  assert.equal(sansFace('bold'), SANS.bold);
  assert.equal(sansFace('800'), SANS.heavy);
  assert.equal(sansFace('900'), SANS.heavy);
});

test('weights written in styles come out one step lighter and never above bold', () => {
  assert.equal(calmWeight('900'), 700);
  assert.equal(calmWeight('800'), 700);
  assert.equal(calmWeight('700'), 600);
  assert.equal(calmWeight('bold'), 600);
  assert.equal(calmWeight('600'), 600);
  assert.equal(calmWeight('500'), 500);
  assert.equal(calmWeight(undefined), 400);
});
