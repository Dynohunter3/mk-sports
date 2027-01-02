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
import { watchKey, watchList } from '@/notify/watching';
import { usePrefs } from '@/state/prefs';

import { anyServerAlert, applyServerAlerts, NO_SERVER_ALERTS, serverKinds } from './push';
import * as live from './sync';
import { uploadAfterPicks, watchItems } from './watch';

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
  const latest = useRef({ alerts, prefs });
  latest.current = { alerts, prefs };
  const key = `${alertsOn}|${alerts.kickoff}|${alerts.results}|${alerts.league}|${watchKey(prefs)}`;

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
      const { alerts } = latest.current;
      const alertsOn = anyServerAlert(alerts);
      await liveTick().catch(() => undefined);
      if (alertsOn) {
        // re-register once a day: keeps the server's copy of this device fresh (it forgets devices after 120 days)
        const at = (await readKV<number>(REGISTERED_KEY)) ?? 0;
        if (Date.now() - at > DAY && !(await applyServerAlerts(alerts, false))) await writeKV(REGISTERED_KEY, Date.now());
      } else {
        // turned off while offline: tell the server now (does nothing when it already knows)
        await applyServerAlerts(alerts, false);
      }
      await upload();
    };
    // one at a time, so an older list never lands after a newer one
    let last: Promise<void> = Promise.resolve();
    const upload = () => (last = last.then(send, send));
    const send = async () => {
      if (stopped || !(await live.liveActive())) return;
      const { alerts, prefs } = latest.current;
      // My team, the teams you follow and matches with the bell on
      const { leagues, watched } = watchList(prefs);
      // open picks go up even without alerts: league-mates' Friday reminder counts who has picked
      const st = await game.loadGame();
      const picks = Object.values(st.picks);
      const kinds = serverKinds(alerts);
      let events: espn.SEvent[] = [];
      if (kinds.kickoff || kinds.results) {
        // from the same feed the app already shows
        const now = Date.now();
        const res = await Promise.allSettled([...leagues].filter((l) => LEAGUE_BY_SLUG[l]?.format === 'match').map((slug) => espn.scoreboard(slug, new Date(now - DAY / 4), new Date(now + 8 * DAY), 600)));
        events = res.flatMap((r) => (r.status === 'fulfilled' ? r.value.events : []));
      }
      await live.uploadWatch(watchItems(picks, events, watched)).catch(() => undefined);
    };
    pass();
    const timer = setInterval(() => AppState.currentState === 'active' && pass(), EVERY_MS);
    const stopUploads = uploadAfterPicks(() => void upload().catch(() => undefined));
    const sub = AppState.addEventListener('change', (s) => s === 'active' && pass());
    return () => {
      stopped = true;
      clearInterval(timer);
      stopUploads();
      sub.remove();
    };
  }, [appReady, ready, key]);
}
