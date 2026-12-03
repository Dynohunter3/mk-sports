/**
 * Root-level: keeps live leagues and server alerts in step while the app is open (on start, on coming back to the
 * front, and every 5 minutes), and opens the screen a tapped web alert points to. Does nothing until the player
 * turns a live feature on.
 */
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import * as espn from '@/data/espn';
import * as game from '@/data/game';
import { readKV, writeKV } from '@/data/kv';
import { LEAGUE_BY_SLUG } from '@/data/leagues';
import { liveTick } from '@/data/localApi';
import { usePrefs } from '@/state/prefs';

import { anyServerAlert, applyServerAlerts, NO_SERVER_ALERTS, serverKinds } from './push';
import * as live from './sync';
import { watchItems } from './watch';

live.initLive((Constants.expoConfig?.extra as { live?: unknown } | undefined)?.live);

const DAY = 86_400_000;
const EVERY_MS = 5 * 60_000;
const REGISTERED_KEY = 'live:registered-at:v1';

/** Only paths inside the app (e.g. /match/eng.1~740001 or /private-leagues). */
const safePath = (p: unknown): p is string => typeof p === 'string' && /^\/[A-Za-z0-9/_.~%-]*$/.test(p) && !p.startsWith('//');

export function useLive(appReady: boolean) {
  const { prefs, ready } = usePrefs();
  const alerts = { ...NO_SERVER_ALERTS, ...(prefs.liveAlerts ?? {}) };
  const alertsOn = anyServerAlert(alerts);
  // the latest settings for the timer below, without restarting it on every change
  const latest = useRef({ alerts, fav: prefs.favoriteTeam, followed: prefs.followed });
  latest.current = { alerts, fav: prefs.favoriteTeam, followed: prefs.followed };
  const key = `${alertsOn}|${alerts.kickoff}|${alerts.results}|${alerts.league}|${prefs.favoriteTeam?.id ?? ''}|${prefs.followed.length}`;

  // web: a tapped alert opens the app at /?open=<path>, or messages an open window
  useEffect(() => {
    if (Platform.OS !== 'web' || !appReady || typeof window === 'undefined') return;
    const q = new URLSearchParams(window.location.search).get('open');
    if (safePath(q)) {
      window.history.replaceState(null, '', window.location.pathname);
      setTimeout(() => router.push(q as never), 300);
    }
    const onMessage = (e: MessageEvent) => {
      if (safePath(e.data?.open)) router.push(e.data.open as never);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [appReady]);

  useEffect(() => {
    if (!appReady || !ready || !live.liveAvailable()) return;
    let stopped = false;
    const pass = async () => {
      if (stopped || !(await live.liveActive())) return;
      const { alerts, fav, followed } = latest.current;
      const alertsOn = anyServerAlert(alerts);
      await liveTick().catch(() => undefined);
      if (alertsOn) {
        // re-register once a day: keeps the server's copy of this device fresh (it forgets devices after 120 days)
        const at = (await readKV<number>(REGISTERED_KEY)) ?? 0;
        if (Date.now() - at > DAY && !(await applyServerAlerts(alerts, false))) await writeKV(REGISTERED_KEY, Date.now());
      }
      // open picks go up even without alerts: league-mates' Friday reminder counts who has picked
      const st = await game.loadGame();
      const picks = Object.values(st.picks);
      const kinds = serverKinds(alerts);
      let events: espn.SEvent[] = [];
      if (kinds.kickoff || kinds.results) {
        // the favourite team's and followed matches, from the same feed the app already shows
        const leagues = new Set<string>([...(fav?.leagues ?? []), ...followed.map((id) => id.split('~')[0])]);
        const now = Date.now();
        const res = await Promise.allSettled([...leagues].filter((l) => LEAGUE_BY_SLUG[l]?.format === 'match').map((slug) => espn.scoreboard(slug, new Date(now - DAY / 4), new Date(now + 8 * DAY), 600)));
        events = res.flatMap((r) => (r.status === 'fulfilled' ? r.value.events : []));
      }
      const watched = (ev: espn.SEvent) => (!!fav && (ev.home.id === fav.id || ev.away.id === fav.id)) || followed.includes(ev.id);
      await live.uploadWatch(watchItems(picks, events, watched)).catch(() => undefined);
    };
    pass();
    const timer = setInterval(() => AppState.currentState === 'active' && pass(), EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && pass());
    return () => {
      stopped = true;
      clearInterval(timer);
      sub.remove();
    };
  }, [appReady, ready, key]);
}
