/**
 * Background task definition. It must be registered at app start-up, before any screen,
 * so the entry file (index.js) imports this module first.
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { ALERT_TASK, NOTIFY_SUPPORTED, runAlertCheck, runUpdateCheck } from './notifications';

if (NOTIFY_SUPPORTED) {
  TaskManager.defineTask(ALERT_TASK, async () => {
    // match alerts (if any are on), then the "new version" check (Android): one failing doesn't stop the other
    const [alerts, update] = await Promise.allSettled([runAlertCheck(), runUpdateCheck()]);
    return alerts.status === 'rejected' && update.status === 'rejected' ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
  });
}
