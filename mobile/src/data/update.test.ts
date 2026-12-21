import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { setFetch } from './http';
import { memoryKV, setKV } from './kv';
import { AFTER_DOWNLOAD_MS, checkForUpdate, dismissUpdate, formatSize, isNewer, NOT_NOW_MS, parseRelease, PROMPT_MAX_AGE, promptFor, releaseHighlights, RELEASE_COPY, RELEASES_API, RETURN_AWAY_MS, returnCheckDue, updateNotice, type UpdateState } from './update';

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

test('GitHub is asked at most every 3 hours, and a failure keeps what was known', async () => {
  serve(release('v2.7.0'));
  await checkForUpdate('2.6.0', false, 0);
  await checkForUpdate('2.6.0', false, 2.5 * 3600_000);
  assert.equal(calls, 2); // the copy (missing here), then the API; nothing more within 3 hours
  serve({ message: 'API rate limit exceeded' }, 403);
  const s = await checkForUpdate('2.6.0', false, 3.5 * 3600_000);
  assert.equal(calls, 4); // asked again after 3 hours, both refused
  assert.equal(s.latest?.version, '2.7.0');
  assert.ok(s.available);
});

test('the "new version" alert is posted once per release, and never for a version put off with "Later"', () => {
  const latest = { version: '2.14.0', apkUrl: 'x', pageUrl: 'y', publishedAt: null };
  const st = (o: Partial<UpdateState> = {}): UpdateState => ({ current: '2.13.0', latest, available: true, dismissed: false, checkedAt: 0, ...o });
  const n = updateNotice(st(), null);
  assert.equal(n?.title, 'MK Sports 2.14.0 is out');
  assert.equal(n?.id, 'update:2.14.0');
  assert.match(n!.body, /over this version \(2\.13\.0\)/);
  // already posted for this version; an older alert doesn't stop the next release's
  assert.equal(updateNotice(st(), '2.14.0'), null);
  assert.ok(updateNotice(st(), '2.13.1'));
  // "Later" on the Home card, up to date, or nothing known
  assert.equal(updateNotice(st({ dismissed: true }), null), null);
  assert.equal(updateNotice(st({ available: false }), null), null);
  assert.equal(updateNotice(st({ latest: null, available: false }), null), null);
});

const NOTES = [
  '**Download:** `MKSports.apk` below. It needs Android 7.0 or newer.',
  '',
  '**On iPhone?** Everything in this version is already in the web app.',
  '',
  '## In 2.16.0',
  '',
  "**New: the AI's pick on Quick Picks cards.** Each card now shows the AI's call.",
  '',
  '**Fixed: line-ups before kick-off.** Before a match started, the starting players were marked "off".',
  '',
  '**Smaller improvements:**',
  '',
  '- Times under a minute ago read "just now".',
  '',
  '**Fixed: the level badge on Home.** On some phones it read "LV 2 ·".',
  '',
  'APK SHA-256: `dfce`',
].join('\n');

test("the pop-up's what's new comes from the bold leads of the notes' \"In\" part", () => {
  assert.deepEqual(releaseHighlights(NOTES), ["New: the AI's pick on Quick Picks cards", 'Fixed: line-ups before kick-off', 'Fixed: the level badge on Home']);
  assert.deepEqual(releaseHighlights(NOTES, 2).length, 2);
  // nothing before "## In" counts (Download, On iPhone?), and notes without that part give nothing
  assert.deepEqual(releaseHighlights('**Download:** below\n**New: thing.** text'), []);
  assert.deepEqual(releaseHighlights(undefined), []);
  // GitHub's JSON: the APK's size and the highlights
  const r = parseRelease(release('v2.16.0', { body: NOTES, assets: [{ name: 'MKSports.apk', size: 55263857, browser_download_url: 'https://x/MKSports.apk' }] }))!;
  assert.equal(r.size, 55263857);
  assert.equal(r.highlights?.length, 3);
  assert.equal(parseRelease(release('v2.16.0'))!.size, null);
});

test('download sizes read as Android shows them', () => {
  assert.equal(formatSize(55263857), '55\u00a0MB'); // kept on one line
  assert.equal(formatSize(5_250_000), '5.3\u00a0MB');
  assert.equal(formatSize(null), null);
  assert.equal(formatSize(0), null);
});

test('the pop-up shows at each start while a newer version is out, unless put off', () => {
  const now = Date.UTC(2026, 11, 8, 12);
  const latest = { version: '2.17.0', apkUrl: 'x', pageUrl: 'y', publishedAt: null };
  const state: UpdateState = { current: '2.16.0', latest, available: true, dismissed: false, checkedAt: now };
  assert.deepEqual(promptFor(state, null, 'wifi', now), { show: true, mobile: false });
  // on mobile data it says so
  assert.deepEqual(promptFor(state, null, 'cellular', now), { show: true, mobile: true });
  // no update, the Home card's "Later" for this version, or no connection: nothing
  assert.equal(promptFor({ ...state, available: false }, null, 'wifi', now).show, false);
  assert.equal(promptFor({ ...state, dismissed: true }, null, 'wifi', now).show, false);
  assert.equal(promptFor(state, null, 'offline', now).show, false);
  assert.equal(promptFor(null, null, 'wifi', now).show, false);
  // "Not now": a day; "Download": 6 hours
  const notNow = { version: '2.17.0', until: now + NOT_NOW_MS };
  assert.equal(promptFor(state, notNow, 'wifi', now + NOT_NOW_MS - 1).show, false);
  assert.equal(promptFor(state, notNow, 'wifi', now + NOT_NOW_MS).show, true);
  assert.equal(promptFor(state, { version: '2.17.0', until: now + AFTER_DOWNLOAD_MS }, 'wifi', now + 3600_000).show, false);
  // "Wait for Wi-Fi": not on mobile data, yes on Wi-Fi
  const wifi = { version: '2.17.0', wifi: true };
  assert.equal(promptFor(state, wifi, 'cellular', now).show, false);
  assert.deepEqual(promptFor(state, wifi, 'wifi', now), { show: true, mobile: false });
  // putting off one version doesn't put off the next
  assert.equal(promptFor({ ...state, latest: { ...latest, version: '2.18.0' } }, notNow, 'wifi', now).show, true);
});

test('opening the app checks again when the last check is over 10 minutes old', async () => {
  assert.equal(PROMPT_MAX_AGE, 10 * 60 * 1000);
  serve(null, 404, release('v2.16.0'));
  await checkForUpdate('2.16.0', false, 1_000, PROMPT_MAX_AGE);
  serve(null, 404, release('v2.17.0'));
  assert.equal((await checkForUpdate('2.16.0', false, 1_000 + PROMPT_MAX_AGE - 1, PROMPT_MAX_AGE)).available, false);
  assert.equal((await checkForUpdate('2.16.0', false, 1_000 + PROMPT_MAX_AGE + 1, PROMPT_MAX_AGE)).available, true);
});

test('coming back to the app checks again only after a minute or more away', () => {
  const left = 5_000_000;
  // never left (the app just started), or back from a quick trip to the photo picker or a permission dialog
  assert.equal(returnCheckDue(null, left), false);
  assert.equal(returnCheckDue(left, left + 2_000), false);
  assert.equal(returnCheckDue(left, left + RETURN_AWAY_MS - 1), false);
  // back after a minute or an hour
  assert.equal(returnCheckDue(left, left + RETURN_AWAY_MS), true);
  assert.equal(returnCheckDue(left, left + 3_600_000), true);
});
