import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanStack, createReporter, type CrashDeps, fingerprint, MAX_PER_DAY, MAX_QUEUE, payloadFor, QUEUE_KEY, scrub } from './crash';

const META = { app_version: '2.15.0', platform: 'android', os_version: '14' };
const CONFIG = { url: 'https://abc.supabase.co', key: 'sb_publishable_test' };

function setup(o: { consent?: boolean; status?: number | 'offline'; config?: CrashDeps['config']; now?: number; store?: Map<string, string> } = {}) {
  const store = o.store ?? new Map<string, string>();
  const calls: { url: string; init: RequestInit; body: { p: Record<string, unknown> } }[] = [];
  const state = { status: o.status ?? 204, now: o.now ?? Date.UTC(2026, 11, 6, 12), consent: o.consent ?? true, screen: '/match/[id]' as string | null };
  const deps: CrashDeps = {
    config: o.config === undefined ? CONFIG : o.config,
    storage: {
      read: async <T,>(k: string) => (store.has(k) ? (JSON.parse(store.get(k)!) as T) : null),
      write: async (k, v) => void store.set(k, JSON.stringify(v)),
    },
    fetch: (async (url: string, init: RequestInit) => {
      if (state.status === 'offline') throw new TypeError('Network request failed');
      calls.push({ url, init, body: JSON.parse(String(init.body)) });
      return new Response(null, { status: state.status });
    }) as unknown as typeof fetch,
    consent: async () => state.consent,
    meta: META,
    screen: () => state.screen,
    now: () => state.now,
  };
  const queued = () => JSON.parse(store.get(QUEUE_KEY) ?? '[]') as unknown[];
  return { r: createReporter(deps), calls, state, store, queued };
}

const err = (message: string, stack?: string, name = 'TypeError') => Object.assign(new Error(message), { name, stack: stack ?? `${name}: ${message}\n    at MatchCard (index.android.bundle:1:23456)\n    at renderWithHooks (index.android.bundle:1:9999)` });

test('crash reports: links lose their query strings, emails and long codes are removed', () => {
  assert.equal(scrub('fetch https://site.example/api/league?code=ABCD&name=Jo failed'), 'fetch https://site.example/api/league?… failed');
  assert.equal(scrub('open mksports://league#eyJuYW1lIjoiSm8ifQ'), 'open mksports://league?…');
  assert.equal(scrub('bad user jo.bloggs@example.com here'), 'bad user [email] here');
  assert.equal(scrub('token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 expired'), 'token […] expired');
  assert.equal(scrub("undefined is not an object (evaluating 'm.home.team')"), "undefined is not an object (evaluating 'm.home.team')");
});

test('crash reports: stack file paths are cut to the file name, which is kept', () => {
  const s = cleanStack(
    [
      'at MatchCard (https://dynohunter3.github.io/mk-sports/app/_expo/static/js/web/entry-80ea22c3ae8cb9c3e0a9187a3514a5e7.js:1:2345)',
      'at load (file:///data/user/0/app.predictpro.mobile/files/index.android.bundle:1:99)',
      'at x (/Users/someone/projects/mk/src/app/match.tsx:10:5)',
      ...Array.from({ length: 40 }, (_, i) => `at f${i} (index.android.bundle:1:${i})`),
    ].join('\n'),
  );
  const lines = s.split('\n');
  assert.equal(lines[0], 'at MatchCard (entry-80ea22c3ae8cb9c3e0a9187a3514a5e7.js:1:2345)');
  assert.equal(lines[1], 'at load (index.android.bundle:1:99)');
  assert.equal(lines[2], 'at x (match.tsx:10:5)');
  assert.equal(lines.length, 30);
  assert.ok(!s.includes('someone') && !s.includes('app.predictpro.mobile'));
});

test('crash reports: what a report holds, and errors that are not sent', () => {
  const p = payloadFor(err("undefined is not an object (evaluating 'm.home')"), 'crash', META, '/match/[id]');
  assert.deepEqual(p, {
    kind: 'crash',
    message: "TypeError: undefined is not an object (evaluating 'm.home')",
    stack: 'at MatchCard (index.android.bundle:1:23456)\nat renderWithHooks (index.android.bundle:1:9999)',
    screen: '/match/[id]',
    app_version: '2.15.0',
    platform: 'android',
    os_version: '14',
  });
  // a plain Error has no name in front; a string or other thrown value still makes a report
  assert.equal(payloadFor(new Error('boom'), 'error', META, null)?.message, 'boom');
  assert.equal(payloadFor('just a string', 'promise', META, null)?.message, 'just a string');
  assert.equal(payloadFor({ code: 7 }, 'promise', META, null)?.message, '{"code":7}');
  assert.equal(payloadFor('word '.repeat(200), 'error', META, null)?.message.length, 500);
  // one long unbroken run is a code (a token, league data): removed
  assert.equal(payloadFor('x'.repeat(900), 'error', META, null)?.message, '[…]');
  assert.equal(payloadFor(err('a'), 'error', { app_version: '2.15.0', platform: 'web' }, null)?.os_version, undefined);
  // connection problems, the server's own faults, a browser's hidden errors and extensions: not app faults
  for (const e of [
    new TypeError('Network request failed'),
    new TypeError('Failed to fetch'),
    Object.assign(new Error('No connection'), { status: 0 }),
    Object.assign(new Error('Server error (503)'), { status: 503 }),
    Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }),
    'Script error.',
    'ResizeObserver loop completed with undelivered notifications.',
    err('x is undefined', 'TypeError: x\n at y (chrome-extension://abc/content.js:1:1)'),
    new Error('   '),
  ]) {
    assert.equal(payloadFor(e, 'promise', META, null), null, String((e as Error).message ?? e));
  }
  // the server refusing something (4xx) may be the app's fault: reported
  assert.ok(payloadFor(Object.assign(new Error('Bad request'), { status: 400 }), 'promise', META, null));
});

test('crash reports: the same error with other numbers in it has one fingerprint (as on the server)', () => {
  const a = payloadFor(err('Index 12 out of range'), 'error', META, null)!;
  const b = payloadFor(err('Index 99 out of range'), 'error', META, null)!;
  assert.equal(fingerprint(a), fingerprint(b));
  assert.notEqual(fingerprint(a), fingerprint({ ...a, kind: 'crash' }));
  // numbers are ignored in the message, not in the place (the first line of the stack)
  assert.equal(fingerprint(a), 'error|TypeError: Index N out of range|at MatchCard (index.android.bundle:1:23456)');
});

test('crash reports: a report is sent to the server function with the app key and nothing else', async () => {
  const { r, calls, queued } = setup();
  await r.report(err('boom'), 'crash');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://abc.supabase.co/rest/v1/rpc/report_app_error');
  assert.deepEqual(calls[0].init.headers, { apikey: 'sb_publishable_test', 'Content-Type': 'application/json' });
  assert.deepEqual(Object.keys(calls[0].body), ['p']);
  assert.deepEqual(Object.keys(calls[0].body.p).sort(), ['app_version', 'kind', 'message', 'os_version', 'platform', 'screen', 'stack']);
  assert.equal(queued().length, 0);
});

test('crash reports: nothing is sent with the setting off, and what was waiting is deleted', async () => {
  const { r, calls, queued, state } = setup({ consent: false });
  await r.report(err('boom'), 'crash');
  assert.equal(calls.length, 0);
  assert.equal(queued().length, 0);
  // turned off while one waits (no connection): deleted at the next try, never sent
  state.consent = true;
  state.status = 'offline';
  await r.report(err('other'), 'crash');
  assert.equal(queued().length, 1);
  state.consent = false;
  state.status = 204;
  await r.flush();
  assert.equal(calls.length, 0);
  assert.equal(queued().length, 0);
  // and clear() empties it straight away
  state.consent = true;
  state.status = 'offline';
  await r.report(err('third'), 'crash');
  await r.clear();
  assert.equal(queued().length, 0);
});

test('crash reports: none without the server set up', async () => {
  const { r, calls, queued } = setup({ config: null });
  assert.equal(await r.queue(err('boom'), 'crash'), false);
  await r.report(err('boom'), 'crash');
  assert.equal(calls.length, 0);
  assert.equal(queued().length, 0);
});

test('crash reports: an error repeating is sent once a day from a phone, with at most 20 a day', async () => {
  const store = new Map<string, string>();
  const a = setup({ store });
  for (let i = 0; i < 5; i++) await a.r.report(err('loop'), 'error');
  assert.equal(a.calls.length, 1);
  // the app restarts: the same error the same day isn't sent again
  const b = setup({ store });
  await b.r.report(err('loop'), 'error');
  assert.equal(b.calls.length, 0);
  // the next day it is
  const c = setup({ store, now: Date.UTC(2026, 11, 7, 9) });
  await c.r.report(err('loop'), 'error');
  assert.equal(c.calls.length, 1);
  // many different errors in a day: 20 sent; the rest wait for tomorrow (at most 10 are kept)
  const d = setup({ store: new Map() });
  // (letters: numbers don't make an error different)
  for (let i = 0; i < 30; i++) await d.r.report(err(`kind ${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}`), 'error');
  assert.equal(d.calls.length, MAX_PER_DAY);
  assert.equal(d.queued().length, MAX_QUEUE);
});

test('crash reports: kept while offline and sent at the next start; refused ones and old ones are dropped', async () => {
  const store = new Map<string, string>();
  const a = setup({ store, status: 'offline' });
  await a.r.report(err('first'), 'crash');
  await a.r.report(err('second'), 'error');
  assert.equal(a.queued().length, 2);
  // next start, online
  const b = setup({ store });
  assert.equal(await b.r.flush(), 2);
  assert.deepEqual(b.calls.map((c) => c.body.p.message), ['TypeError: first', 'TypeError: second']);
  assert.equal(b.queued().length, 0);
  // the server refuses a report: not tried again
  const c = setup({ status: 400 });
  await c.r.report(err('bad'), 'error');
  assert.equal(c.calls.length, 1);
  assert.equal(c.queued().length, 0);
  // the server is down: kept
  const d = setup({ status: 503 });
  await d.r.report(err('later'), 'error');
  assert.equal(d.queued().length, 1);
  // a report more than a week old is dropped unsent
  const s2 = new Map<string, string>();
  await setup({ store: s2, status: 'offline' }).r.report(err('old'), 'crash');
  const e = setup({ store: s2, now: Date.UTC(2026, 11, 14, 12) });
  assert.equal(await e.r.flush(), 0);
  assert.equal(e.calls.length, 0);
  assert.equal(e.queued().length, 0);
});

test('crash reports: reports arriving while others are being sent are not lost', async () => {
  const { r, calls, queued } = setup();
  await Promise.all([r.report(err('one'), 'error'), r.report(err('two'), 'error'), r.report(err('three'), 'promise'), r.flush()]);
  assert.equal(calls.length, 3);
  assert.equal(queued().length, 0);
});
