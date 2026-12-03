/**
 * A small client for MK Sports' Supabase project (live leagues and alerts), on plain fetch so it works the same on
 * Android and in the web app with no extra libraries.
 *
 * Sign-in is a silent anonymous account: no email, no phone, just a random id the server knows this phone by. The
 * account is only made when the player turns on a live feature. The publishable key in the app identifies the app,
 * not a person; what each account may see is decided by the database's row level security.
 */
export type LiveConfig = { url: string; key: string };
export type Session = { access_token: string; refresh_token: string; expires_at: number; user_id: string };
export type SessionStore = { get(): Promise<Session | null>; set(s: Session | null): Promise<void> };

export class LiveError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 12_000;

/** The config is usable only with an https project URL and a publishable (never a secret) key. */
export function validConfig(c: unknown): LiveConfig | null {
  const x = c as Partial<LiveConfig> | null | undefined;
  if (!x || typeof x.url !== 'string' || typeof x.key !== 'string') return null;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(x.url.replace(/\/+$/, ''))) return null;
  if (!x.key.startsWith('sb_publishable_')) return null;
  return { url: x.url.replace(/\/+$/, ''), key: x.key };
}

/** A readable message from a Supabase error body. */
function message(body: unknown, status: number): { msg: string; code?: string } {
  const b = body as { message?: string; msg?: string; error_description?: string; code?: string; error_code?: string } | null;
  const m = b?.message ?? b?.msg ?? b?.error_description;
  return { msg: m && m.length < 200 ? m : status === 0 ? 'No connection' : `Server error (${status})`, code: b?.code ?? b?.error_code };
}

export class LiveClient {
  private refreshing: Promise<Session | null> | null = null;
  private creating: Promise<Session> | null = null;

  constructor(
    private cfg: LiveConfig,
    private store: SessionStore,
    private f: typeof fetch = (...a) => fetch(...a),
    private now: () => number = Date.now,
  ) {}

  private async call(path: string, init: { method?: string; body?: unknown; token?: string }): Promise<unknown> {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
    let r: Response;
    try {
      r = await this.f(`${this.cfg.url}${path}`, {
        method: init.method ?? 'POST',
        headers: { apikey: this.cfg.key, 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: ctrl?.signal,
      });
    } catch {
      throw new LiveError('No connection', 0);
    } finally {
      if (timer) clearTimeout(timer);
    }
    const text = await r.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!r.ok) {
      const m = message(body, r.status);
      throw new LiveError(m.msg, r.status, m.code);
    }
    return body;
  }

  private toSession(b: any): Session {
    if (!b?.access_token || !b?.refresh_token || !b?.user?.id) throw new LiveError('Sign-in failed', 500);
    const exp = typeof b.expires_at === 'number' ? b.expires_at : Math.floor(this.now() / 1000) + (b.expires_in ?? 3600);
    return { access_token: b.access_token, refresh_token: b.refresh_token, expires_at: exp, user_id: b.user.id };
  }

  /** The current session, refreshed when it is about to expire; null when this phone has none. */
  async session(): Promise<Session | null> {
    const s = await this.store.get();
    if (!s) return null;
    if (s.expires_at * 1000 - this.now() > 60_000) return s;
    return this.refresh(s);
  }

  private refresh(s: Session): Promise<Session | null> {
    this.refreshing ??= (async () => {
      try {
        const fresh = this.toSession(await this.call('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: s.refresh_token } }));
        await this.store.set(fresh);
        return fresh;
      } catch (e) {
        // a refused refresh token (account deleted, or used elsewhere) ends the session; no connection keeps it
        if (e instanceof LiveError && (e.status === 400 || e.status === 401 || e.status === 403)) {
          await this.store.set(null);
          return null;
        }
        throw e;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  /** The session, making the anonymous account first if there is none. */
  async ensureSession(): Promise<Session> {
    const s = await this.session();
    if (s) return s;
    this.creating ??= (async () => {
      try {
        const fresh = this.toSession(await this.call('/auth/v1/signup', { body: { data: {}, gotrue_meta_security: {} } }));
        await this.store.set(fresh);
        return fresh;
      } finally {
        this.creating = null;
      }
    })();
    return this.creating;
  }

  /** Call a database function as this phone's account (`create`: make the account if needed). */
  async rpc<T>(fn: string, args: Record<string, unknown> = {}, opts: { create?: boolean } = {}): Promise<T> {
    let s = opts.create ? await this.ensureSession() : await this.session();
    if (!s) throw new LiveError('Not signed in', 401, 'no_session');
    try {
      return (await this.call(`/rest/v1/rpc/${fn}`, { body: args, token: s.access_token })) as T;
    } catch (e) {
      if (!(e instanceof LiveError) || e.status !== 401) throw e;
      // an expired token the clock didn't catch: refresh once and try again
      s = await this.refresh(s);
      if (!s) throw e;
      return (await this.call(`/rest/v1/rpc/${fn}`, { body: args, token: s.access_token })) as T;
    }
  }

  /** A public setting (no account needed), e.g. the Web Push key. */
  async publicSetting(key: string): Promise<string | null> {
    const rows = (await this.call(`/rest/v1/app_config?select=value&key=eq.${encodeURIComponent(key)}`, { method: 'GET' })) as { value: string }[] | null;
    return rows?.[0]?.value ?? null;
  }

  async forget() {
    await this.store.set(null);
  }
}
