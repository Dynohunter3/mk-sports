/**
 * Live tracking (Android): while one of your matches is live or about to start, a foreground service
 * shows a live-score notification and checks for goals and full time every 30 seconds, so those alerts
 * no longer depend on Android's 15-minute background schedule (which battery savers delay or skip).
 * It stops by itself a couple of minutes after your last match ends.
 *
 * Two ways in, one loop:
 *  - the app is open during a match: startLiveTracking() (react-native-background-actions);
 *  - the app is closed: a kick-off wake-up (wakeup.ts, an exact alarm two minutes before kick-off) starts the
 *    same service natively, and the service runs kickoffTask() (registered in index.js). Android allows that
 *    start from the background because it follows an exact alarm; a phone that restricts MK Sports' battery
 *    use can still refuse it, and then the kick-off alert and background checks remain.
 */
import { AppState, NativeModules, Platform } from 'react-native';
import BackgroundService from 'react-native-background-actions';

import { readJSON } from '@/lib/storage';
import { PREFS_KEY } from '@/state/prefsKey';
import type { Prefs } from '@/state/prefs';

import { ensureChannels, type LiveMatch, liveState, runAlertCheck, showNow } from './notifications';
import { logAlert } from './wakeup';

export const LIVE_SUPPORTED = Platform.OS === 'android';
const EVERY_MS = 30_000;
const MAX_MS = 5 * 3600_000; // a safety stop
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let starting = false;
/** A loop is running (from either way in): never two at once. */
let active = false;
let stopAsked = false;

const NOTIFICATION = { taskIcon: { name: 'notification_icon', type: 'drawable' }, color: '#2CF59A', linkingURI: 'mksports://' };

const line = (m: LiveMatch) => (m.status === 'live' ? `${m.home} ${m.hs ?? 0}–${m.as ?? 0} ${m.away}${m.clock ? ` (${m.clock})` : ''}` : `${m.home} v ${m.away} · kicks off soon`);

export function texts(ms: LiveMatch[]) {
  if (!ms.length) return { taskTitle: 'MK Sports live', taskDesc: 'Watching for kick-off, goals and full time' };
  const first = ms.find((m) => m.status === 'live') ?? ms[0];
  return { taskTitle: first.status === 'live' ? `LIVE · ${line(first)}` : line(first), taskDesc: ms.length > 1 ? ms.filter((m) => m !== first).map(line).join(' · ') : 'Goal and full-time alerts within about 30 seconds' };
}

/** Check every 30 seconds until nothing of yours has been live for two minutes. `show`: update the live-score notification. */
async function loop(show: (t: { taskTitle: string; taskDesc: string }) => Promise<unknown>) {
  const t0 = Date.now();
  let idle = 0;
  active = true;
  stopAsked = false;
  try {
    while (!stopAsked && Date.now() - t0 < MAX_MS) {
      try {
        await runAlertCheck(true);
      } catch {
        // keep going: a failed check is retried on the next pass
      }
      const ms = liveState().matches;
      idle = ms.length ? 0 : idle + 1;
      if (idle >= 4) break; // two minutes with nothing live: done
      await show(texts(ms)).catch(() => undefined);
      // keep the "My team" home-screen widget's score current while a match is on
      await import('@/widget/handler').then((w) => w.updateMyTeamWidget()).catch(() => undefined);
      await sleep(EVERY_MS);
    }
  } finally {
    active = false;
  }
}

export const liveTrackingRunning = () => LIVE_SUPPORTED && (active || BackgroundService.isRunning());

/** From the app (it must be open: Android only lets an app start this from the foreground, or after an exact alarm). */
export async function startLiveTracking(): Promise<boolean> {
  if (!LIVE_SUPPORTED) return false;
  if (active || starting || BackgroundService.isRunning()) return true;
  starting = true;
  try {
    await BackgroundService.start(
      async () => {
        await loop((t) => BackgroundService.updateNotification(t));
        await BackgroundService.stop().catch(() => undefined);
      },
      {
        taskName: 'MKSportsLive',
        ...texts(liveState().matches),
        ...NOTIFICATION,
        foregroundServiceType: ['dataSync'],
      },
    );
    return true;
  } catch {
    return false; // not allowed right now (e.g. the app is in the background): alerts fall back to checks
  } finally {
    starting = false;
  }
}

/**
 * Run by the live-tracking service when a kick-off wake-up started it (index.js registers it as MKSportsKickoff).
 * When it returns, the service stops by itself. Does nothing if tracking already runs or was turned off.
 */
export async function kickoffTask(data?: { test?: boolean; why?: string } | null): Promise<void> {
  if (!LIVE_SUPPORTED) return;
  // the closed-app test (Settings › Alerts late or missing?): getting here means the alarm went off, Android let
  // live tracking start and the app's code ran, which is everything a kick-off wake-up needs
  if (data?.test) {
    const closed = AppState.currentState !== 'active';
    logAlert('test-pass', closed ? 'app closed' : 'app open');
    await ensureChannels().catch(() => undefined);
    await showNow(
      `test-live:${Date.now()}`,
      'Live tracking works ✅',
      closed
        ? 'It started by itself with MK Sports closed, so goal and full-time alerts will too.'
        : 'It started by itself, but MK Sports was open. Close it and run the test again to be sure.',
      '/alerts-check',
    ).catch(() => undefined);
    return;
  }
  if (active || starting || BackgroundService.isRunning()) return;
  const prefs = await readJSON<Prefs>(PREFS_KEY);
  if (!prefs?.notify?.matchAlerts || prefs.notify.liveTracking === false) {
    logAlert('tracking', 'off in settings');
    return;
  }
  logAlert('tracking', data?.why ?? 'wake-up');
  const native = NativeModules.RNBackgroundActions as { updateNotification?: (o: object) => Promise<void> } | undefined;
  await loop(async (t) => {
    // the service's notification, updated in place (the same call the library makes)
    if (!stopAsked) await native?.updateNotification?.({ taskName: 'MKSportsKickoff', ...t, ...NOTIFICATION, foregroundServiceType: ['dataSync'] });
  });
}

export async function stopLiveTracking() {
  if (!LIVE_SUPPORTED) return;
  stopAsked = true; // a loop started by a wake-up ends at its next pass, and its service with it
  if (BackgroundService.isRunning()) await BackgroundService.stop().catch(() => undefined);
}
