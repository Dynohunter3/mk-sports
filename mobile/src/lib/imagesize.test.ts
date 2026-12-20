import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pxStep, sizedImage } from './imagesize';

test('images are asked for at the real screen density, up to 4x', () => {
  assert.equal(pxStep(26, 4), 128); // 104 px wanted
  assert.equal(pxStep(26, 3), 96); // 78
  assert.equal(pxStep(32, 4), 128);
  assert.equal(pxStep(56, 4), 256); // 224
  assert.equal(pxStep(56, 5), 256); // capped at 4x
  assert.equal(pxStep(20, 1), 48);
  assert.equal(pxStep(200, 4), 320); // largest step
  assert.equal(pxStep(10, 0), 48); // an unknown ratio counts as 1x
});

test('only ESPN image URLs are resized', () => {
  assert.equal(sizedImage('https://a.espncdn.com/i/teamlogos/soccer/500/359.png', 128), 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/359.png&w=128&h=128');
  assert.equal(sizedImage('https://example.com/x.png', 128), 'https://example.com/x.png');
});
