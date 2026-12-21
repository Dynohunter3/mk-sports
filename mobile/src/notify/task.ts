/**
 * Background task definition. It must be registered at app start-up, before any screen,
 * so the entry file (index.js) imports this module first.
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { readJSON } from '@/lib/storage';
import { PREFS_KEY } from '@/state/prefsKey';
import type { Prefs } from '@/state/prefs';

import { liveTrackingRunning } from './live';
import { ALERT_TASK, liveState, NOTIFY_SUPPORTED, runAlertCheck, runUpdateCheck } from './notifications';
import { logAlert, startLiveNative } from './wakeup';

if (NOTIFY_SUPPORTED) {
  TaskManager.defineTask(ALERT_TASK, async () => {
    logAlert('check', 'background');
    // match alerts (if any are on), then the "new version" check (Android): one failing doesn't stop the other
    const [alerts, update] = await Promise.allSettled([runAlertCheck(), runUpdateCheck()]);
    // a match of yours is on or about to start but live tracking isn't running (its wake-up was missed or
    // refused): start it now. Android allows this from the background when battery optimisation is off for MK Sports.
    try {
      const prefs = await readJSON<Prefs>(PREFS_KEY);
      if (prefs?.notify?.matchAlerts && prefs.notify.liveTracking !== false && liveState().matches.length && !liveTrackingRunning()) startLiveNative('background check');
    } catch {
      // the next check tries again
    }
    return alerts.status === 'rejected' && update.status === 'rejected' ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
  });
}
