/** Tests only: just enough of Supabase Auth and the database functions in supabase/migrations, in memory. */
import assert from 'node:assert/strict';

import type * as pl from '../../data/pleagues';

export const CFG = { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_test123' };

export function fakeSupabase() {
  let n = 0;
  const tokens = new Map<string, string>(); // access token -> user
  const refresh = new Map<string, string>();
  const cards = new Map<string, pl.Card>();
  const leagues = new Map<string, { name: string; members: Set<string> }>();
  const watch = new Map<string, unknown[]>();
  const devices = new Map<string, { user: string; kinds: unknown }>();
  const tests = new Map<string, number>(); // user -> call number of the last test request
  const calls: string[] = [];
  let down = false;
  const session = (user: string) => {
    n += 1;
    const t = `access-${n}`;
    const r = `refresh-${n}`;
    tokens.set(t, user);
    refresh.set(r, user);
    return { access_token: t, refresh_token: r, expires_in: 3600, user: { id: user } };
  };
  const ok = (b: unknown) => new Response(b === undefined ? '' : JSON.stringify(b), { status: 200 });
  const err = (status: number, message: string, code?: string) => new Response(JSON.stringify({ message, code }), { status });
  const fakeFetch = (async (url: string, init: RequestInit) => {
    if (down) throw new TypeError('Network request failed');
    const h = init.headers as Record<string, string>;
    assert.equal(h.apikey, CFG.key, 'every call carries the publishable key');
    const path = url.slice(CFG.url.length);
    const body = init.body ? JSON.parse(String(init.body)) : {};
    calls.push(path.replace(/\?.*/, ''));
    if (path === '/auth/v1/signup') return ok(session(`user-${n + 1}`));
    if (path.startsWith('/auth/v1/token')) {
      const u = refresh.get(body.refresh_token);
      if (!u) return err(400, 'Invalid Refresh Token');
      refresh.delete(body.refresh_token);
      return ok(session(u));
    }
    if (path.startsWith('/rest/v1/app_config')) return ok([{ value: 'BVAPIDPUBLIC' }]);
    const user = tokens.get(String(h.Authorization ?? '').replace('Bearer ', ''));
    if (!user) return err(401, 'JWT expired');
    const fn = path.replace('/rest/v1/rpc/', '');
    const mine = () => [...leagues.entries()].filter(([, l]) => l.members.has(user));
    switch (fn) {
      case 'put_card':
        cards.set(user, body.p);
        return ok(undefined);
      case 'my_leagues':
        return ok(mine().map(([code, l]) => ({ code, name: l.name, created_at: '2026-12-01T00:00:00Z', size: l.members.size, members: [...l.members].map((u) => cards.get(u)).filter(Boolean) })));
      case 'create_league': {
        const l = leagues.get(body.p_code);
        if (l && !l.members.has(user)) return err(409, 'code_taken', '23505');
        if (!l) leagues.set(body.p_code, { name: body.p_name, members: new Set([user]) });
        return ok({ code: body.p_code, name: body.p_name, created: !l });
      }
      case 'join_league': {
        const l = leagues.get(String(body.p_code).toUpperCase());
        if (!l) return ok(null);
        l.members.add(user);
        return ok({ code: body.p_code, name: l.name, joined: true });
      }
      case 'leave_league':
        leagues.get(body.p_code)?.members.delete(user);
        if (leagues.get(body.p_code)?.members.size === 0) leagues.delete(body.p_code);
        return ok(undefined);
      case 'live_codes':
        return ok((body.p_codes as string[]).filter((c) => leagues.has(c)));
      case 'set_watch':
        watch.set(user, body.p_items);
        return ok(body.p_items.length);
      case 'register_device':
        devices.set(body.p_token, { user, kinds: body.p_kinds });
        return ok(undefined);
      case 'unregister_device':
        if (devices.get(body.p_token)?.user === user) devices.delete(body.p_token);
        return ok(undefined);
      case 'request_test_alert': {
        const n = [...devices.values()].filter((d) => d.user === user).length;
        if (!n) return err(400, 'no_device', 'P0001');
        const last = tests.get(user);
        if (last !== undefined && calls.length - last < 2) return err(400, 'too_soon', '54000'); // "within a minute": the very next call
        tests.set(user, calls.length);
        return ok({ devices: n });
      }
      case 'delete_my_data':
        cards.delete(user);
        for (const l of leagues.values()) l.members.delete(user);
        for (const [t, d] of devices) if (d.user === user) devices.delete(t);
        watch.delete(user);
        for (const [t, u] of [...tokens]) if (u === user) tokens.delete(t);
        for (const [t, u] of [...refresh]) if (u === user) refresh.delete(t);
        return ok(undefined);
    }
    return err(404, `no function ${fn}`);
  }) as unknown as typeof fetch;
  return { fetch: fakeFetch, cards, leagues, watch, devices, tests, calls, tokens, setDown: (v: boolean) => (down = v), expireAll: () => tokens.clear() };
}

