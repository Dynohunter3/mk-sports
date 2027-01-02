/**
 * Live leagues and server alerts on this phone: which features are on, and keeping the server in step.
 *
 * Nothing here runs until the player turns a live feature on (and agrees to the short explanation of what is
 * stored). Without a configured project (no URL and publishable key in the app config) everything is off and
 * leagues keep working with links, as before.
 */
import { readKV, removeKV, writeKV } from '@/data/kv';
import * as pl from '@/data/pleagues';

import { type LiveConfig, LiveClient, LiveError, type Session, validConfig } from './client';

const SESSION_KEY = 'live:session:v1';
const CONSENT_KEY = 'live:consent:v1';
const CARD_KEY = 'live:card:v1';
const WATCH_KEY = 'live:watch:v1';
const SYNC_EVERY_MS = 20_000;

let client: LiveClient | null = null;
let lastSync = 0;
let syncing: Promise<boolean> | null = null;

/** Called once at start-up with the app config's `extra.live` ({ url, key }); tests pass a fake fetch. */
export function initLive(cfg: unknown, f?: typeof fetch, now?: () => number) {
  const c: LiveConfig | null = validConfig(cfg);
  client = c
    ? new LiveClient(c, { get: () => readKV<Session>(SESSION_KEY), set: (s) => (s ? writeKV(SESSION_KEY, s) : removeKV([SESSION_KEY])) }, f, now)
    : null;
  lastSync = 0;
}

/** Live features exist in this build (a project is configured). */
export const liveAvailable = () => !!client;
/** This phone has turned a live feature on (it has an account). */
export async function liveActive(): Promise<boolean> {
  return !!client && !!(await readKV<Session>(SESSION_KEY));
}
export const hasConsent = async () => !!(await readKV<{ at: string }>(CONSENT_KEY));
export const giveConsent = () => writeKV(CONSENT_KEY, { at: new Date().toISOString() });
export const liveClient = () => client;

function need(): LiveClient {
  if (!client) throw new LiveError('Live leagues are not available in this version', 503, 'unavailable');
  return client;
}

/** The card without its timestamp: unchanged points shouldn't upload again just because time passed. */
const cardHash = (c: pl.Card) => JSON.stringify([c.id, c.name, c.avatar, c.points, c.week, c.wk, c.correct, c.settled, c.streak, c.pw ?? 0, c.pwk ?? '', c.sv ?? 0, c.svb ?? 0]);

/** Upload my score card if it changed since the last upload (and this phone has an account). */
export async function pushCard(me: pl.Card, force = false): Promise<boolean> {
  if (!(await liveActive())) return false;
  const h = cardHash(me);
  if (!force && (await readKV<string>(CARD_KEY)) === h) return false;
  await need().rpc('put_card', { p: me });
  await writeKV(CARD_KEY, h);
  return true;
}

type ServerList = (pl.ServerLeague & { size: number })[];

/**
 * Upload my card, fetch the live tables, and fix up leagues that are live here but not on the server (rejoin: a
 * restored backup on a new account; a league that no longer exists becomes a link league again). At most every 20
 * seconds unless forced. Returns true when something changed. Never throws (no connection is normal).
 */
export function syncLeagues(me: pl.Card, force = false): Promise<boolean> {
  if (!client) return Promise.resolve(false);
  if (syncing) return syncing;
  if (!force && Date.now() - lastSync < SYNC_EVERY_MS) return Promise.resolve(false);
  syncing = (async () => {
    try {
      if (!(await liveActive())) return false;
      lastSync = Date.now();
      await pushCard(me);
      const before = JSON.stringify(await pl.leagues());
      const missing = await pl.applyServer((await need().rpc<ServerList>('my_leagues')) ?? []);
      for (const code of missing) {
        const r = await need().rpc<{ code: string } | null>('join_league', { p_code: code }).catch((e) => (e instanceof LiveError && e.status === 0 ? undefined : null));
        if (r === null) await pl.setLive(code, false);
      }
      if (missing.length) await pl.applyServer((await need().rpc<ServerList>('my_leagues')) ?? []);
      await adoptLiveCodes(me);
      return JSON.stringify(await pl.leagues()) !== before;
    } catch {
      return false;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

/** Leagues that went live on a friend's phone: join them on the server too (only once this phone is live). */
async function adoptLiveCodes(me: pl.Card) {
  const local = (await pl.leagues()).filter((l) => !l.live).map((l) => l.code);
  if (!local.length) return;
  const live = await need().rpc<string[]>('live_codes', { p_codes: local.slice(0, 30) });
  if (!live?.length) return;
  for (const code of live) await need().rpc('join_league', { p_code: code }).catch(() => null);
  await pushCard(me, true);
  await pl.applyServer((await need().rpc<ServerList>('my_leagues')) ?? []);
}

/** Put a league on the server (keeps its code). Throws LiveError('code_taken') if another league has the code. */
export async function goLive(code: string, me: pl.Card): Promise<void> {
  const l = (await pl.leagues()).find((x) => x.code === pl.normaliseCode(code));
  if (!l) throw new LiveError('League not found', 404);
  try {
    await need().rpc('create_league', { p_code: l.code, p_name: l.name }, { create: true });
  } catch (e) {
    if (e instanceof LiveError && (e.code === '23505' || /code_taken/.test(e.message))) {
      throw new LiveError('Another live league already uses this code. Create a new league to make it live.', 409, 'code_taken');
    }
    throw e;
  }
  await pushCard(me, true);
  await pl.setLive(l.code, true);
  await syncLeagues(me, true);
}

/** Create a league and put it on the server straight away. */
export async function createLive(name: string, me: pl.Card): Promise<pl.League> {
  const l = await pl.create(name, me);
  try {
    await goLive(l.code, me);
  } catch (e) {
    if (e instanceof LiveError && e.code === 'code_taken') {
      // a fresh code clashed with a live league (very unlikely): start again with another
      await pl.leave(l.code);
      return createLive(name, me);
    }
    throw e;
  }
  return (await pl.leagues()).find((x) => x.code === l.code)!;
}

/** Join a live league by code. Null when no live league has that code (the caller joins it as a link league). */
export async function joinLive(code: string, me: pl.Card): Promise<pl.League | null> {
  const c = pl.normaliseCode(code);
  const r = await need().rpc<{ code: string; name: string } | null>('join_league', { p_code: c }, { create: true });
  if (!r) return null;
  await pushCard(me, true);
  await pl.join(r.code, r.name, me);
  await pl.setLive(r.code, true);
  await syncLeagues(me, true);
  return (await pl.leagues()).find((x) => x.code === r.code) ?? null;
}

export async function leaveLive(code: string) {
  if (await liveActive()) await need().rpc('leave_league', { p_code: pl.normaliseCode(code) });
}

export type WatchItem = { id: string; league: string; kickoff: string; home: string; away: string; pick?: 'home' | 'draw' | 'away' | null };

/** Upload the matches to alert about, when the list changed or every 6 hours (keeps the server's copy fresh). */
export async function uploadWatch(items: WatchItem[], now = Date.now()): Promise<boolean> {
  if (!(await liveActive())) return false;
  const list = items.slice(0, 80);
  const h = JSON.stringify(list);
  const prev = await readKV<{ h: string; at: number }>(WATCH_KEY);
  if (prev && prev.h === h && now - prev.at < 6 * 3600_000) return false;
  await need().rpc('set_watch', { p_items: list });
  await writeKV(WATCH_KEY, { h, at: now });
  return true;
}

export type Kinds = { kickoff: boolean; results: boolean; league: boolean };

export async function registerDevice(platform: 'android' | 'web', token: string, subscription: object | null, kinds: Kinds) {
  await need().rpc('register_device', { p_platform: platform, p_token: token, p_subscription: subscription, p_kinds: kinds }, { create: true });
}

/** Ask for a test alert to every device this player turned server alerts on for (sent by the next run, within
 * about 5 minutes). */
export async function requestTestAlert(): Promise<{ devices: number }> {
  try {
    return (await need().rpc<{ devices: number } | null>('request_test_alert')) ?? { devices: 0 };
  } catch (e) {
    if (e instanceof LiveError && /no_device/.test(e.message)) throw new LiveError("This device isn't set up for server alerts yet. Turn an alert off and on again, then try once more.", 409, 'no_device');
    if (e instanceof LiveError && (e.code === '54000' || /too_soon/.test(e.message))) throw new LiveError('You asked a moment ago. Try again in a minute.', 429, 'too_soon');
    throw e;
  }
}

export async function unregisterDevice(token: string) {
  if (await liveActive()) await need().rpc('unregister_device', { p_token: token });
}

/** Where this phone's push address (as registered with the server) is kept. */
export const PUSH_KEY = 'live:push:v1';

/**
 * Take this phone off the server's alert list. Without a connection the address is kept, so the next try can still
 * remove it: forgetting it would leave the alerts coming. Returns whether the server no longer has it.
 */
export async function turnOffPush(): Promise<boolean> {
  const token = await readKV<string>(PUSH_KEY);
  if (!token) return true;
  try {
    await unregisterDevice(token);
  } catch {
    return false;
  }
  await writeKV(PUSH_KEY, null);
  return true;
}

/** Delete everything the server has for this phone, then forget the account here. Leagues stay as link leagues. */
export async function deleteServerData() {
  if (await liveActive()) await need().rpc('delete_my_data');
  await client?.forget();
  await removeKV([CONSENT_KEY, CARD_KEY, WATCH_KEY, SESSION_KEY]);
  for (const l of await pl.leagues()) if (l.live) await pl.setLive(l.code, false);
}

/** Tests only. */
export function resetLiveForTests() {
  client = null;
  lastSync = 0;
  syncing = null;
}
