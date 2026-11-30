import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { setFetch } from './http';
import { memoryKV, setKV } from './kv';
import { checkForUpdate, dismissUpdate, isNewer, parseRelease, RELEASES_API } from './update';

const release = (tag: string, extra: object = {}) => ({
  tag_name: tag,
  html_url: `https://github.com/Dynohunter3/mk-sports/releases/tag/${tag}`,
  published_at: '2026-12-01T10:00:00Z',
  draft: false,
  prerelease: false,
  assets: [{ name: 'MKSports.apk', browser_download_url: `https://github.com/Dynohunter3/mk-sports/releases/download/${tag}/MKSports.apk` }],
  ...extra,
});

let calls = 0;
const serve = (body: unknown, status = 200) =>
  setFetch((async (url: string) => {
    calls++;
    assert.equal(url, RELEASES_API);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch);

beforeEach(() => {
  setKV(memoryKV());
  calls = 0;
});

test('versions compare by number, not by text', () => {
  assert.ok(isNewer('2.10.0', '2.9.0'));
  assert.ok(isNewer('v2.7.0', '2.6.0'));
  assert.ok(isNewer('3.0', '2.9.9'));
  assert.ok(!isNewer('2.6.0', '2.6.0'));
  assert.ok(!isNewer('2.3.0', '2.6.0'));
  assert.ok(!isNewer('nightly', '2.6.0'));
});

test('a release is usable only when published, with the APK when attached', () => {
  const r = parseRelease(release('v2.7.0'))!;
  assert.equal(r.version, '2.7.0');
  assert.match(r.apkUrl, /download\/v2\.7\.0\/MKSports\.apk$/);
  assert.equal(parseRelease(release('v2.7.0', { draft: true })), null);
  assert.equal(parseRelease(release('v2.7.0', { prerelease: true })), null);
  assert.equal(parseRelease(release('latest')), null);
  // no APK attached yet: send people to the download page instead of a broken link
  assert.equal(parseRelease(release('v2.7.0', { assets: [] }))!.apkUrl, 'https://dynohunter3.github.io/mk-sports/');
});

test('the notice appears for a newer release only, and "Later" hides that version', async () => {
  serve(release('v2.7.0'));
  const s = await checkForUpdate('2.6.0', false, 1_000);
  assert.ok(s.available && !s.dismissed);
  await dismissUpdate('2.7.0');
  assert.ok((await checkForUpdate('2.6.0', false, 2_000)).dismissed);
  // an older published release (GitHub still shows 2.3.0) is no update
  setKV(memoryKV());
  serve(release('v2.3.0'));
  assert.ok(!(await checkForUpdate('2.6.0', false, 3_000)).available);
});

test('GitHub is asked at most every 12 hours, and a failure keeps what was known', async () => {
  serve(release('v2.7.0'));
  await checkForUpdate('2.6.0', false, 0);
  await checkForUpdate('2.6.0', false, 6 * 3600_000);
  assert.equal(calls, 1);
  serve({ message: 'API rate limit exceeded' }, 403);
  const s = await checkForUpdate('2.6.0', false, 13 * 3600_000);
  assert.equal(calls, 2); // asked again after 12 hours, refused
  assert.equal(s.latest?.version, '2.7.0');
  assert.ok(s.available);
});
