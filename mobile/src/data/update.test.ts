import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { setFetch } from './http';
import { memoryKV, setKV } from './kv';
import { checkForUpdate, dismissUpdate, isNewer, parseRelease, RELEASE_COPY, RELEASES_API } from './update';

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
let asked: string[] = [];
/** The API answers with `body`; the copy on Pages answers with `copy` (404 when not given). */
const serve = (body: unknown, status = 200, copy?: unknown) =>
  setFetch((async (url: string) => {
    calls++;
    asked.push(url);
    if (url === RELEASE_COPY) return copy === undefined ? new Response('not found', { status: 404 }) : new Response(JSON.stringify(copy), { status: 200, headers: { 'content-type': 'application/json' } });
    assert.equal(url, RELEASES_API);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch);

beforeEach(() => {
  setKV(memoryKV());
  calls = 0;
  asked = [];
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
  // uploaded under another name (v2.7.0 went up as MKSports.2.apk): still that APK
  const renamed = parseRelease(release('v2.7.0', { assets: [{ name: 'MKSports.2.apk', browser_download_url: 'https://x/MKSports.2.apk' }] }))!;
  assert.equal(renamed.apkUrl, 'https://x/MKSports.2.apk');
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

test('the copy on GitHub Pages is read first, and the GitHub API only when it is missing', async () => {
  serve(release('v2.8.0'), 200, release('v2.7.1'));
  assert.equal((await checkForUpdate('2.6.0', false, 0)).latest?.version, '2.7.1');
  assert.deepEqual(asked, [RELEASE_COPY]);
  setKV(memoryKV());
  asked = [];
  serve(release('v2.8.0'));
  assert.equal((await checkForUpdate('2.6.0', false, 0)).latest?.version, '2.8.0');
  assert.deepEqual(asked, [RELEASE_COPY, RELEASES_API]);
});

test('GitHub is asked at most every 12 hours, and a failure keeps what was known', async () => {
  serve(release('v2.7.0'));
  await checkForUpdate('2.6.0', false, 0);
  await checkForUpdate('2.6.0', false, 6 * 3600_000);
  assert.equal(calls, 2); // the copy (missing here), then the API; nothing more within 12 hours
  serve({ message: 'API rate limit exceeded' }, 403);
  const s = await checkForUpdate('2.6.0', false, 13 * 3600_000);
  assert.equal(calls, 4); // asked again after 12 hours, both refused
  assert.equal(s.latest?.version, '2.7.0');
  assert.ok(s.available);
});
