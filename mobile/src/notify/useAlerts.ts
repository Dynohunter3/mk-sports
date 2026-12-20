import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { usePrefs } from '@/state/prefs';

import { startLiveTracking, stopLiveTracking } from './live';
import { anyOn, ensureChannels, liveState, NOTIFY_SUPPORTED, runAlertCheck, syncBackground, updatesOn } from './notifications';
import { watchKey } from './watching';

const openFrom = (r: Notifications.NotificationResponse | null) => {
  // server alerts (FCM) shown by Android while the app was closed carry their data on the remote message
  const remote = (r?.notification.request.trigger as { remoteMessage?: { data?: Record<string, unknown> } } | null)?.remoteMessage?.data;
  const url = r?.notification.request.content.data?.url ?? remote?.url;
  if (typeof url === 'string' && url.startsWith('/')) {
    router.push(url as never);
    Notifications.clearLastNotificationResponse();
    return;
  }
  const id = r?.notification.request.content.data?.matchId;
  if (typeof id === 'string' && id) {
    router.push(`/match/${id}`);
    Notifications.clearLastNotificationResponse(); // don't reopen it on the next launch
  }
};

/** Root-level: tapping an alert opens its match; checks run every minute while the app is open. */
export function useAlerts(appReady: boolean) {
  const { prefs, ready } = usePrefs();
  const on = anyOn(prefs.notify);
  const updates = updatesOn(prefs.notify);
  // My team, followed teams and matches: a change re-checks at once (new kick-off alerts, reminders, wake-ups)
  const watching = watchKey(prefs);

  // the "My team" home-screen widget: refresh on launch and when the favourite team changes
  useEffect(() => {
    if (Platform.OS !== 'android' || !ready || !appReady) return;
    import('@/widget/handler').then((w) => w.updateMyTeamWidget()).catch(() => undefined);
  }, [ready, appReady, prefs.favoriteTeam?.id]);

  useEffect(() => {
    if (!NOTIFY_SUPPORTED || !appReady) return;
    ensureChannels().catch(() => undefined);
    // emulator verification builds only (set at build time; never in a release): start live tracking now
    if (process.env.EXPO_PUBLIC_E2E_LIVE === '1') startLiveTracking().catch(() => undefined);
    // the app was opened by tapping an alert: go to that match once the navigator is up
    const t = setTimeout(() => openFrom(Notifications.getLastNotificationResponse()), 400);
    const sub = Notifications.addNotificationResponseReceivedListener(openFrom);
    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, [appReady]);

  useEffect(() => {
    if (!NOTIFY_SUPPORTED || !ready) return;
    syncBackground(on, updates).catch(() => undefined);
    // turned off in Settings: end live tracking now, however it was started
    if (!(prefs.notify.matchAlerts && prefs.notify.liveTracking !== false)) stopLiveTracking().catch(() => undefined);
    if (!on) {
      // no checks from here on: one last pass clears the kick-off wake-ups (after the settings are saved)
      const last = setTimeout(() => runAlertCheck().catch(() => undefined), 1500);
      return () => clearTimeout(last);
    }
    // while the app is open: check, and start live tracking when one of your matches is on (it then keeps running
    // when the app is closed; with the app closed, only a kick-off wake-up can start it)
    const pass = () =>
      runAlertCheck()
        .then(() => {
          if (prefs.notify.matchAlerts && prefs.notify.liveTracking !== false && liveState().matches.length) startLiveTracking().catch(() => undefined);
        })
        .catch(() => undefined);
    // prefs are saved asynchronously; give the write a moment before the first pass
    const first = setTimeout(pass, 1500);
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') pass();
    }, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [ready, on, updates, prefs.notify.matchAlerts, prefs.notify.reminders, prefs.notify.pickResults, prefs.notify.liveTracking, watching]);
}
