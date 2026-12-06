/**
 * Crash and error reports (Settings › Privacy › Send crash reports; on unless turned off).
 *
 * When the app hits an error, a short report goes to MK Sports' server (supabase/migrations/…_app_errors.sql):
 * the error message, where in the app's code it happened, the screen's route pattern (such as /match/[id], never
 * the match or league in it), the app version and the system (android 14, ios 18.2 or web). No name, id or device
 * details. Before it leaves the phone, links lose their query strings, file paths are cut to the file name, and
 * email addresses and long codes are removed.
 *
 * Reports wait in a small queue on the phone and are sent straight away, or at the next start when the app
 * stopped first (a crash) or there was no connection. Each error is sent at most once a day from one phone, and
 * at most 20 reports a day. Turning the setting off empties the queue.
 *
 * This file is the logic only (no React Native imports, so it's tested with node); crashReports.ts connects it to
 * the app's error handlers.
 */
export type CrashKind = 'crash' | 'error' | 'promise';
export type CrashPayload = {
  kind: CrashKind;
  message: string;
  stack?: string;
  screen?: string;
  app_version: string;
  platform: string;
  os_version?: string;
};
type Queued = { at: number; fp: string; p: CrashPayload };
type Sent = { day: string; n: number; fps: string[] };

export type CrashDeps = {
  config: { url: string; key: string } | null;
  storage: { read<T>(key: string): Promise<T | null>; write(key: string, value: unknown): Promise<void> };
  fetch: typeof fetch;
  /** whether the player allows reports (read when sending, so turning it off stops any that are waiting) */
  consent(): Promise<boolean>;
  meta: { app_version: string; platform: string; os_version?: string };
  screen(): string | null;
  now?: () => number;
};

export const QUEUE_KEY = 'crash:queue:v1';
export const SENT_KEY = 'crash:sent:v1';
export const MAX_QUEUE = 10;
export const MAX_PER_DAY = 20;
const MAX_AGE_MS = 7 * 86_400_000;
const TIMEOUT_MS = 8_000;

/** Errors that are about the connection or the server, not a fault in the app: not reported. */
const NOISE = [
  /network request failed/i,
  /^no connection$/i,
  /failed to fetch/i,
  /^load failed$/i,
  /networkerror/i,
  /\babort(ed)?\b|aborterror/i,
  /timed? ?out/i,
  /^script error\.?$/i, // a browser hides the details of errors from other sites
  /resizeobserver loop/i,
];

/** Removes what could identify a person or a private league from a piece of text (codes: long codes too). */
export function scrub(text: string, codes = true): string {
  const t = text
    // links: keep the address, drop the query string and the part after # (league links carry their data there)
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^\s?#'"()<>]*)[?#][^\s'"()<>]*/gi, '$1?…')
    .replace(/[^\s@'"()<>]+@[^\s@'"()<>]+\.[a-z]{2,}/gi, '[email]');
  // long codes: tokens, league data, ids
  return codes ? t.replace(/[A-Za-z0-9_\-+/=%]{32,}/g, '[…]') : t;
}

/** A stack trace with file paths cut to the file name (they can include the phone's folders), at most 30 lines. */
export function cleanStack(stack: string): string {
  return stack
    .split('\n')
    .slice(0, 30)
    .map((line) =>
      scrub(
        line
          .replace(/\b(?:https?|file|blob):\/\/[^\s()]*\/([^\s/()]+)/g, '$1')
          .replace(/(?:\/(?:data|storage|var|private|Users|home|sdcard)\/)[^\s()]*\/([^\s/()]+)/g, '$1'),
        false, // file names such as entry-80ea22c3….js stay: they say which build it was
      ).trim(),
    )
    .filter(Boolean)
    .join('\n')
    .trim();
}

/** The same error (numbers aside) from the same place: one fingerprint. Matches the server's grouping. */
export function fingerprint(p: Pick<CrashPayload, 'kind' | 'message' | 'stack'>): string {
  return `${p.kind}|${p.message.replace(/[0-9]+/g, 'N')}|${(p.stack ?? '').split('\n')[0]}`;
}

function messageOf(e: unknown): { message: string; stack?: string; status?: number } {
  if (e instanceof Error || (e && typeof e === 'object' && 'message' in e)) {
    const x = e as { name?: string; message?: unknown; stack?: unknown; status?: unknown };
    const msg = String(x.message ?? '');
    const name = typeof x.name === 'string' && x.name && x.name !== 'Error' && !msg.startsWith(x.name) ? `${x.name}: ` : '';
    return { message: name + msg, stack: typeof x.stack === 'string' ? x.stack : undefined, status: typeof x.status === 'number' ? x.status : undefined };
  }
  return { message: typeof e === 'string' ? e : (JSON.stringify(e) ?? String(e)) };
}

/** The report for an error, or null when it isn't one to send (a connection problem, an extension's error). */
export function payloadFor(e: unknown, kind: CrashKind, meta: CrashDeps['meta'], screen: string | null): CrashPayload | null {
  const { message, stack, status } = messageOf(e);
  const m = message.trim();
  if (!m || NOISE.some((r) => r.test(m))) return null;
  // the server's answers: no connection (0) or the server's own fault (5xx)
  if (status !== undefined && (status === 0 || status >= 500)) return null;
  // errors from browser extensions, not from the app
  if (stack && /(chrome|moz|safari(-web)?)-extension:\/\//.test(stack)) return null;
  // the stack usually repeats the message on its first line: keep only the "at …" part
  const frames = stack ? stack.split('\n').filter((l, i) => !(i === 0 && l.includes(m.slice(0, 40)))) : [];
  const s = cleanStack(frames.join('\n'));
  return {
    kind,
    message: scrub(m).slice(0, 500),
    ...(s ? { stack: s.slice(0, 4000) } : {}),
    ...(screen ? { screen: screen.slice(0, 200) } : {}),
    app_version: meta.app_version,
    platform: meta.platform,
    ...(meta.os_version ? { os_version: meta.os_version } : {}),
  };
}

export function createReporter(deps: CrashDeps) {
  const now = deps.now ?? Date.now;
  const seen = new Set<string>(); // this run: an error that repeats (in a loop, on every redraw) is queued once
  let chain: Promise<unknown> = Promise.resolve();
  // queue changes one at a time, so a report arriving while others are being sent isn't lost
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = chain.then(fn, fn);
    chain = p.catch(() => undefined);
    return p;
  };
  const day = () => new Date(now()).toISOString().slice(0, 10);

  async function post(p: CrashPayload): Promise<'sent' | 'refused' | 'later'> {
    if (!deps.config) return 'later';
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
    try {
      const r = await deps.fetch(`${deps.config.url}/rest/v1/rpc/report_app_error`, {
        method: 'POST',
        headers: { apikey: deps.config.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p }),
        signal: ctrl?.signal,
      });
      // a refused report (4xx) would be refused again: dropped. The server being down: kept for later.
      return r.ok ? 'sent' : r.status >= 400 && r.status < 500 && r.status !== 429 ? 'refused' : 'later';
    } catch {
      return 'later';
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** Sends what's waiting, within the daily limits. Nothing is sent, and the queue is emptied, without consent. */
  function flush(): Promise<number> {
    return serial(async () => {
      if (!deps.config) return 0;
      const queue = (await deps.storage.read<Queued[]>(QUEUE_KEY)) ?? [];
      if (!queue.length) return 0;
      if (!(await deps.consent().catch(() => false))) {
        await deps.storage.write(QUEUE_KEY, []);
        return 0;
      }
      const today = day();
      const saved = await deps.storage.read<Sent>(SENT_KEY);
      const sent: Sent = saved && saved.day === today ? saved : { day: today, n: 0, fps: [] };
      const keep: Queued[] = [];
      let count = 0;
      let stop = false;
      for (const q of queue) {
        if (now() - q.at > MAX_AGE_MS || sent.fps.includes(q.fp)) continue;
        if (stop || sent.n >= MAX_PER_DAY) {
          keep.push(q);
          continue;
        }
        const r = await post(q.p);
        if (r === 'later') {
          stop = true; // no connection: try the rest next time too
          keep.push(q);
          continue;
        }
        sent.fps.push(q.fp);
        if (r === 'sent') {
          sent.n += 1;
          count += 1;
        }
      }
      await deps.storage.write(SENT_KEY, sent);
      await deps.storage.write(QUEUE_KEY, keep);
      return count;
    });
  }

  /** Queues a report for an error (saved before it resolves, so a crash right after doesn't lose it). */
  function queue(e: unknown, kind: CrashKind): Promise<boolean> {
    if (!deps.config) return Promise.resolve(false);
    let p: CrashPayload | null;
    try {
      p = payloadFor(e, kind, deps.meta, deps.screen());
    } catch {
      return Promise.resolve(false);
    }
    if (!p) return Promise.resolve(false);
    const fp = fingerprint(p);
    if (seen.has(fp)) return Promise.resolve(false);
    seen.add(fp);
    const item = { at: now(), fp, p };
    return serial(async () => {
      const q = (await deps.storage.read<Queued[]>(QUEUE_KEY)) ?? [];
      await deps.storage.write(QUEUE_KEY, [...q.filter((x) => x.fp !== fp), item].slice(-MAX_QUEUE));
      return true;
    });
  }

  /** Queues the report and tries to send it now. */
  async function report(e: unknown, kind: CrashKind): Promise<void> {
    if (await queue(e, kind)) await flush();
  }

  /** Empties the queue (the setting was turned off). */
  function clear(): Promise<void> {
    return serial(() => deps.storage.write(QUEUE_KEY, []));
  }

  return { queue, report, flush, clear };
}
