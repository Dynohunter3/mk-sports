import assert from 'node:assert/strict';
import { test } from 'node:test';

import { centreSquare, isProfilePhoto } from './photo';

test('profile photo: the centre square, and only small JPEG data URIs', () => {
  assert.deepEqual(centreSquare(400, 300), { originX: 50, originY: 0, width: 300, height: 300 });
  assert.deepEqual(centreSquare(301, 500), { originX: 0, originY: 99, width: 301, height: 301 });
  assert.ok(isProfilePhoto('data:image/jpeg;base64,' + 'A'.repeat(200)));
  assert.ok(!isProfilePhoto('data:image/jpeg;base64,AAAA'));
  assert.ok(!isProfilePhoto('data:image/svg+xml;base64,' + 'A'.repeat(200)));
  assert.ok(!isProfilePhoto(null));
});
