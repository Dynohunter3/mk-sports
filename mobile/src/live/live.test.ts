/** Live leagues against a fake Supabase: two phones, anonymous accounts, tables that update without links. */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { memoryKV, readKV, setKV, type KV, writeKV } from '../data/kv';
import * as pl from '../data/pleagues';
import { LiveClient, LiveError, validConfig } from './client';
import * as live from './sync';
import { CFG, fakeSupabase } from './testing/fakeSupabase';

const card = (id: string, p: Partial<pl.Card> = {}): pl.Card => ({ id, name: id, avatar: '⚽', points: 0, week: 0, wk: '2026-W49', correct: 0, settled: 0, streak: 0, at: 1000, ...p });

let server = fakeSupabase();
const phones = new Map<string, KV>();
/** Switch to another phone: its own storage, league store and live client. */
function phone(name: string) {
  if (!phones.has(name)) phones.set(name, memoryKV());
  setKV(phones.get(name)!);
  pl.resetForTests();
  live.resetLiveForTests();
  live.initLive(CFG, server.fetch);
}

beforeEach(() => {
  server = fakeSupabase();
  phones.clear();
});

test('the config must be an https Supabase URL and a publishable key (never a secret key)', () => {
  assert.deepEqual(validConfig({ url: 'https://abcdefghijklmnopqrst.supabase.co/', key: 'sb_publishable_x' }), { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_x' });
  assert.equal(validConfig({ url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_secret_x' }), null);
  assert.equal(validConfig({ url: 'http://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_x' }), null);
  assert.equal(validConfig({ url: 'https://evil.example.com', key: 'sb_publishable_x' }), null);
  assert.equal(validConfig(undefined), null);
  live.resetLiveForTests();
  live.initLive(null);
  assert.equal(live.liveAvailable(), false, 'no project configured: everything stays off');
});

test('nothing reaches the server until a live feature is turned on', async () => {
  phone('ann');
  assert.equal(await live.liveActive(), false);
  assert.equal(await live.syncLeagues(card('anncard001'), true), false);
  assert.equal(await live.pushCard(card('anncard001')), false);
  assert.equal(await live.uploadWatch([{ id: '1', league: 'eng.1', kickoff: '2026-12-06T15:00:00Z', home: 'A', away: 'B' }]), false);
  assert.deepEqual(server.calls, []);
});

test('a live league: Ann creates it, Bob joins with the code, points update without sharing links', async () => {
  phone('ann');
  const ann = card('anncard001', { name: 'Ann', points: 10, at: 2000 });
  const l = await live.createLive('Office League', ann);
  assert.equal(l.live, true);
  assert.equal(server.leagues.get(l.code)?.name, 'Office League');
  assert.deepEqual(server.calls.slice(0, 2), ['/auth/v1/signup', '/rest/v1/rpc/create_league'], 'the anonymous account is made when needed');
  assert.equal(server.cards.size, 1);

  phone('bob');
  const bob = card('bobcard001', { name: 'Bob', points: 4, at: 2100 });
  const joined = await live.joinLive(l.code.toLowerCase(), bob);
  assert.equal(joined?.name, 'Office League');
  assert.deepEqual(Object.keys(joined!.members).sort(), ['anncard001', 'bobcard001'], "Ann's card arrives straight away");

  // Bob scores; Ann's table follows on her next sync, no link needed
  await live.syncLeagues({ ...bob, points: 25, at: 3000 }, true);
  phone('ann');
  assert.equal(await live.syncLeagues(ann, true), true);
  const mine = (await pl.leagues()).find((x) => x.code === l.code)!;
  assert.equal(mine.members.bobcard001.points, 25);
  assert.equal(pl.table(Object.values(mine.members), '2026-W49')[0].name, 'Bob');
  // an unchanged card is not uploaded again
  const before = server.calls.filter((c) => c.endsWith('put_card')).length;
  await live.syncLeagues({ ...ann, at: 9999 }, true);
  assert.equal(server.calls.filter((c) => c.endsWith('put_card')).length, before);
});

test('links still work: a live league link says so, and older cards from links are kept', async () => {
  phone('ann');
  const l = await live.createLive('Five-a-side', card('anncard001', { points: 3 }));
  const link = pl.encodeLeague(l, [...Object.values(l.members), card('oldphone01', { name: 'Cy', points: 7 })]);
  const d = pl.decodeLeague(link);
  assert.equal(d.live, true);
  assert.equal(pl.decodeLeague(pl.encodeLeague({ code: 'ABC234', name: 'x' }, [])).live, false);
  // Cy is on an old version: his card came by link and stays alongside the server's cards
  await pl.join(d.code, d.name, card('anncard001', { points: 3 }), d.cards);
  await live.syncLeagues(card('anncard001', { points: 3 }), true);
  const now = (await pl.leagues()).find((x) => x.code === l.code)!;
  assert.deepEqual(Object.keys(now.members).sort(), ['anncard001', 'oldphone01']);
});

test('a league that went live on a friend\'s phone goes live here too', async () => {
  phone('ann');
  const ann = card('anncard001');
  const local = await pl.create('Family', ann);
  phone('bob');
  await pl.join(local.code, 'Family', card('bobcard001'));
  await live.giveConsent();
  // Bob turns on live leagues with another league; Family is still a link league on his phone
  await live.createLive('Other', card('bobcard001'));
  phone('ann');
  await live.goLive(local.code, ann);
  phone('bob');
  await live.syncLeagues(card('bobcard001'), true);
  assert.equal((await pl.leagues()).find((x) => x.code === local.code)?.live, true);
  assert.ok(server.leagues.get(local.code)?.members.size === 2);
});

test('going live with a code another live league uses is refused clearly', async () => {
  phone('ann');
  const l = await live.createLive('Mine', card('anncard001'));
  phone('dan');
  await pl.join(l.code, 'Someone else\'s', card('dancard001'));
  // Dan isn't a member on the server, so he can't claim the code
  server.leagues.get(l.code)!.members.clear();
  server.leagues.get(l.code)!.members.add('someone');
  await assert.rejects(live.goLive(l.code, card('dancard001')), (e: unknown) => e instanceof LiveError && e.code === 'code_taken');
});

test('a restored backup on a new account rejoins its live leagues; a vanished league becomes a link league', async () => {
  phone('ann');
  const l = await live.createLive('Office', card('anncard001'));
  const gone = await live.createLive('Old', card('anncard001'));
  server.leagues.delete(gone.code);
  const backup = await pl.leagues();
  phone('ann-new-phone');
  await pl.replaceAll(backup);
  await live.joinLive('ZZZZZZ', card('anncard001')).catch(() => null); // any live action makes the new account
  await live.syncLeagues(card('anncard001'), true);
  const after = await pl.leagues();
  assert.equal(after.find((x) => x.code === l.code)?.live, true);
  assert.equal(after.find((x) => x.code === gone.code)?.live, false);
  assert.ok([...server.leagues.get(l.code)!.members].length === 2, 'the old and the new account');
});

test('sessions: an expired token is refreshed once; a refused refresh ends the session; offline keeps it', async () => {
  phone('ann');
  await live.createLive('X', card('anncard001'));
  server.expireAll();
  // the server forgot the access token; the client refreshes and retries
  assert.ok(Array.isArray(await live.liveClient()!.rpc('my_leagues')));
  server.setDown(true);
  await assert.rejects(live.liveClient()!.rpc('my_leagues'), (e: unknown) => e instanceof LiveError && e.status === 0);
  assert.equal(await live.liveActive(), true, 'no connection is not the end of the session');
  assert.equal(await live.syncLeagues(card('anncard001'), true), false, 'sync never throws');
  server.setDown(false);
  // a client whose clock thinks the token expired, with a refresh token the server no longer knows
  const kv = phones.get('ann')!;
  const s = JSON.parse((await kv.get('live:session:v1'))!);
  await kv.set('live:session:v1', JSON.stringify({ ...s, expires_at: 0, refresh_token: 'unknown' }));
  const c = new LiveClient(CFG, { get: async () => readKV('live:session:v1'), set: async (x) => (x ? kv.set('live:session:v1', JSON.stringify(x)) : kv.remove(['live:session:v1'])) }, server.fetch);
  assert.equal(await c.session(), null);
  assert.equal(await kv.get('live:session:v1'), null);
});

test('alerts: devices and the watch list; delete my data removes everything and keeps the leagues as link leagues', async () => {
  phone('ann');
  const l = await live.createLive('Office', card('anncard001'));
  await live.registerDevice('web', 'https://push.example/1', { endpoint: 'https://push.example/1', keys: { p256dh: 'K', auth: 'A' } }, { kickoff: true, results: true, league: true });
  assert.equal(server.devices.size, 1);
  const items = [{ id: '740001', league: 'eng.1', kickoff: '2026-12-06T15:00:00Z', home: 'Arsenal', away: 'Chelsea', pick: 'home' as const }];
  assert.equal(await live.uploadWatch(items, 0), true);
  assert.equal(await live.uploadWatch(items, 1000), false, 'unchanged: not uploaded again');
  assert.equal(await live.uploadWatch(items, 7 * 3600_000), true, 'but refreshed every 6 hours');
  assert.equal(await live.liveClient()!.publicSetting('vapid_public_key'), 'BVAPIDPUBLIC');
  await live.deleteServerData();
  assert.equal(server.cards.size, 0);
  assert.equal(server.devices.size, 0);
  assert.equal(server.watch.size, 0);
  assert.equal(await live.liveActive(), false);
  assert.equal(await live.hasConsent(), false);
  const kept = (await pl.leagues()).find((x) => x.code === l.code)!;
  assert.equal(kept.live, false, 'the league stays on the phone, as a link league');
});

test('turning alerts off without a connection is finished later, so they do stop', async () => {
  phone('ann');
  await live.registerDevice('android', 'ann-phone-token', null, { kickoff: false, results: false, league: true });
  await writeKV(live.PUSH_KEY, 'ann-phone-token');
  server.setDown(true);
  assert.equal(await live.turnOffPush(), false);
  assert.equal(server.devices.size, 1, 'the server could not be told');
  server.setDown(false);
  assert.equal(await live.turnOffPush(), true, 'the next try removes it');
  assert.equal(server.devices.size, 0);
  const n = server.calls.length;
  assert.equal(await live.turnOffPush(), true);
  assert.equal(server.calls.length, n, 'and then there is nothing more to send');
});

test('test alerts: only with a device set up, not twice in a row, and the messages say what to do', async () => {
  phone('ann');
  await live.createLive('Office', card('anncard001'));
  await assert.rejects(live.requestTestAlert(), (e: unknown) => e instanceof LiveError && e.code === 'no_device' && /Turn an alert off and on again/.test(e.message));
  await live.registerDevice('android', 'fcm-ann', null, { kickoff: false, results: false, league: true });
  assert.deepEqual(await live.requestTestAlert(), { devices: 1 });
  await assert.rejects(live.requestTestAlert(), (e: unknown) => e instanceof LiveError && e.code === 'too_soon' && /Try again in a minute/.test(e.message));
});
