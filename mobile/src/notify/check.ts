/**
 * Settings › Alerts late or missing? (app/alerts-check.tsx): a test with the app closed, what it found, and the
 * steps for the phone's maker. The test sets two things a minute ahead, the same way real alerts are set:
 *  - a kick-off-style alert (an alarm-clock alarm that shows a notification by itself);
 *  - a test wake-up (modules/kickoff-wakeup) that starts live tracking, whose code then posts "Live tracking works".
 * The phone's log (wakeup.ts) says how far the wake-up got, so a failure names its step.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { ensureChannels, requestPermission } from './notifications';
import { TEST_DELAY_MS } from './checkRules';
import { logAlert, scheduleWakeupTest } from './wakeup';

export * from './checkRules';

/** Start the test. Returns when the alerts are due, or why it couldn't start. */
export async function runClosedAppTest(): Promise<{ ok: true; at: number; wakeup: boolean } | { ok: false; reason: 'notifications' }> {
  if (!(await requestPermission())) return { ok: false, reason: 'notifications' };
  await ensureChannels();
  const at = Date.now() + TEST_DELAY_MS;
  await Notifications.scheduleNotificationAsync({
    identifier: `test-ko:${at}`,
    content: { title: 'Kick-off alerts work ✅', body: 'This alert was set a minute ago, the same way kick-off alerts are, and arrived on time.', data: { url: '/alerts-check' }, sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), ...(Platform.OS === 'android' ? { channelId: 'match', delivery: 'alarmClock' as const } : {}) },
  });
  const wake = scheduleWakeupTest(TEST_DELAY_MS);
  logAlert('test', wake ? 'started' : 'started, no wake-up');
  return { ok: true, at, wakeup: !!wake };
}
