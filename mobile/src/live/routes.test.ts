/** The Private leagues screen's calls with live leagues on: consent first, links offer the live table, leaving. */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import type { SEvent } from '../data/espn';
import type { LocalPick } from '../data/game';
import * as game from '../data/game';
import { memoryKV, setKV, type KV } from '../data/kv';
import { handleLocal } from '../data/localApi';
import * as pl from '../data/pleagues';
import * as live from './sync';
import { CFG, fakeSupabase } from './testing/fakeSupabase';
import { uploadAfterPicks, watchItems } from './watch';

let server = fakeSupabase();
const phones = new Map<string, KV>();
async function phone(name: string) {
  if (!phones.has(name)) phones.set(name, memoryKV());
  setKV(phones.get(name)!);
  pl.resetForTests();
  await game.resetGame().catch(() => undefined);
  live.resetLiveForTests();
  live.initLive(CFG, server.fetch);
}

beforeEach(() => {
  server = fakeSupabase();
  phones.clear();
});

test('live leagues through the app: consent, create, share, a friend opens the link, leave', async () => {
  await phone('ann');
  await assert.rejects(handleLocal('POST', '/pleagues', { name: 'Office', live: true }), (e: any) => e.code === 'consent_needed');
  assert.equal(server.calls.length, 0, 'nothing sent before consent');
  await handleLocal('POST', '/live/consent', {});
  const r: any = await handleLocal('POST', '/pleagues', { name: 'Office', live: true });
  assert.equal(r.live, true);
  const list: any = await handleLocal('GET', '/pleagues', null);
  assert.deepEqual(list.live, { available: true, active: true });
  assert.equal(list.leagues[0].live, true);
  const share: any = await handleLocal('GET', `/pleagues/${r.code}/share`, null);
  assert.match(share.text, /Tap to join \(the table updates by itself\)/);
  const data = share.url.split('#d=')[1];

  // Bob opens the link without live leagues on: he joins as before, and is offered the live table
  await phone('bob');
  const opened: any = await handleLocal('POST', '/pleagues/link', { data });
  assert.equal(opened.joined, true);
  assert.equal(opened.live, false);
  assert.equal(opened.live_offer, true);
  assert.equal(server.leagues.get(r.code)!.members.size, 1, 'nothing sent for Bob yet');
  await handleLocal('POST', '/live/consent', {});
  const j: any = await handleLocal('POST', '/pleagues/join', { code: r.code });
  assert.equal(j.live, true);
  assert.equal(server.leagues.get(r.code)!.members.size, 2);

  // an unknown code joins a link league, as before
  const other: any = await handleLocal('POST', '/pleagues/join', { code: 'QQQ234' });
  assert.equal(other.live, false);
  await assert.rejects(handleLocal('POST', '/pleagues/join', { code: 'x' }), (e: any) => e.code === 'bad_code');

  await handleLocal('DELETE', `/pleagues/${r.code}`, null);
  assert.equal(server.leagues.get(r.code)!.members.size, 1, 'leaving a live league leaves it on the server too');
  assert.equal((await pl.leagues()).some((l) => l.code === r.code), false);
});

test('a link league can be made live; offline it fails clearly', async () => {
  await phone('ann');
  await handleLocal('POST', '/live/consent', {});
  const r: any = await handleLocal('POST', '/pleagues', { name: 'Family' });
  assert.equal(r.live, false);
  server.setDown(true);
  await assert.rejects(handleLocal('POST', `/pleagues/${r.code}/live`, {}), (e: any) => e.name === 'OfflineError' || e.code === 'offline' || /connection|offline/i.test(e.message));
  server.setDown(false);
  await handleLocal('POST', `/pleagues/${r.code}/live`, {});
  assert.equal((await pl.leagues()).find((l) => l.code === r.code)?.live, true);
  assert.ok(server.leagues.has(r.code));
});

test('without a server configured the screen works exactly as before', async () => {
  await phone('cy');
  live.resetLiveForTests();
  live.initLive(undefined);
  const list: any = await handleLocal('GET', '/pleagues', null);
  assert.deepEqual(list.live, { available: false, active: false });
  const r: any = await handleLocal('POST', '/pleagues', { name: 'Five-a-side' });
  assert.equal(r.live, false);
  await assert.rejects(handleLocal('POST', `/pleagues/${r.code}/live`, {}), (e: any) => e.code === 'unavailable');
});

test('the watch list: open picks and watched fixtures in the next 8 days, at most 80', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  const pick = (id: string, kickoff: string, status: LocalPick['status'] = 'pending') => ({ matchId: id, sport: 'football', league: 'eng.1', kickoff, homeName: 'Arsenal', awayName: 'Chelsea', pick: 'home', status }) as LocalPick;
  const ev = (id: string, start: string, home = 't1') => ({ id, league: 'eng.1', sport: 'football', start, status: 'scheduled', home: { id: home, name: 'Leeds United' }, away: { id: 't9', name: 'Burnley' } }) as unknown as SEvent;
  const items = watchItems(
    [pick('eng.1~1', '2026-12-06T15:00:00Z'), pick('eng.1~2', '2026-12-01T15:00:00Z'), pick('eng.1~3', '2026-12-05T15:00:00Z', 'won'), pick('eng.1~4', '2026-12-20T15:00:00Z')],
    [ev('eng.1~5', '2026-12-04T19:45:00Z'), ev('eng.1~6', '2026-12-04T19:45:00Z', 't2'), ev('eng.1~1', '2026-12-06T15:00:00Z')],
    (e) => e.home.id === 't1',
    now,
  );
  assert.deepEqual(items.map((x) => x.id), ['eng.1~5', 'eng.1~1'], 'by kick-off; settled, past and far-off picks left out; unwatched fixtures left out');
  assert.equal(items[1].pick, 'home');
  assert.equal(items[0].pick, null);
  const many = watchItems(Array.from({ length: 100 }, (_, i) => pick(`eng.1~${i}`, new Date(now + (i + 1) * 3600_000).toISOString())), [], () => false, now);
  assert.equal(many.length, 80);
});

test('a pick goes to the server moments later, not at the next 5-minute pass (a round of picks is one upload)', async () => {
  await phone('ann');
  await game.updateProfile({ consented_at: new Date().toISOString() });
  let uploads = 0;
  const stop = uploadAfterPicks(() => (uploads += 1), 20);
  const wait = () => new Promise((r) => setTimeout(r, 60));
  const team = (n: string) => ({ id: `football:${n}`, espnId: n, name: n, short: n, abbr: n, color: '#000', logo: null });
  const ev = (id: string) => ({ id, espnId: id, league: 'eng.1', sport: 'football', start: '2035-06-05T12:00:00Z', status: 'scheduled', home: team('A'), away: team('B') }) as unknown as SEvent;
  await game.makePick(ev('eng.1~1'), { pick: 'home' }, null);
  await game.makePick(ev('eng.1~2'), { pick: 'away' }, null);
  assert.equal(uploads, 0);
  await wait();
  assert.equal(uploads, 1);
  await game.deletePick(ev('eng.1~1'));
  await wait();
  assert.equal(uploads, 2, 'taking a pick back counts too');
  stop();
  await game.deletePick(ev('eng.1~2'));
  await wait();
  assert.equal(uploads, 2);
});
