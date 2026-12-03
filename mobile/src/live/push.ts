/**
 * Server alerts on this phone or browser: get a push address and register it with the kinds of alert wanted.
 *  - Android: an FCM token (needs the Firebase config in the build; without it server alerts are unavailable).
 *  - Web app (iPhone home-screen app, desktop browsers): a Web Push subscription. On iPhone this only works in
 *    the app added to the Home Screen (iOS 16.4 or later), and permission must be asked from a tap.
 * Android keeps its own on-phone kick-off and result alerts, so it asks the server for league alerts only.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { readKV, writeKV } from '@/data/kv';
import { requestPermission } from '@/notify/notifications';

import * as live from './sync';

export type ServerAlertPrefs = { kickoff: boolean; results: boolean; league: boolean };
export const NO_SERVER_ALERTS: ServerAlertPrefs = { kickoff: false, results: false, league: false };
const TOKEN_KEY = 'live:push:v1';

type Target = { platform: 'android' | 'web'; token: string; subscription: object | null };

/** What this device can do: 'ok', or why not (shown in Settings). */
export function pushSupport(): 'ok' | 'add-to-home-screen' | 'unsupported' {
  if (Platform.OS === 'android') return 'ok';
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof navigator === 'undefined') return 'unsupported';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = (navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') return ios && !standalone ? 'add-to-home-screen' : 'unsupported';
  if (ios && !standalone) return 'add-to-home-screen';
  return 'ok';
}

/** The kinds this platform asks the server for (Android has its own kick-off and result alerts). */
export const serverKinds = (p: ServerAlertPrefs): ServerAlertPrefs => (Platform.OS === 'android' ? { kickoff: false, results: false, league: p.league } : p);
export const anyServerAlert = (p?: Partial<ServerAlertPrefs> | null) => !!p && Object.values(serverKinds({ ...NO_SERVER_ALERTS, ...p })).some(Boolean);

function keyBytes(b64: string): Uint8Array {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** The push address, asking for permission when `ask` (must be from a tap on iPhone). Null when refused. */
async function target(ask: boolean): Promise<Target | null> {
  if (Platform.OS === 'android') {
    if (ask ? !(await requestPermission()) : !(await Notifications.getPermissionsAsync()).granted) return null;
    const t = await Notifications.getDevicePushTokenAsync(); // throws without the Firebase config in the build
    return typeof t.data === 'string' && t.data ? { platform: 'android', token: t.data, subscription: null } : null;
  }
  if (pushSupport() !== 'ok') return null;
  if (Notification.permission !== 'granted') {
    if (!ask || (await Notification.requestPermission()) !== 'granted') return null;
  }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const key = await live.liveClient()?.publicSetting('vapid_public_key');
    if (!key) throw new Error('Alerts are not set up on the server yet');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) as BufferSource });
  }
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
  return { platform: 'web', token: json.endpoint, subscription: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } } };
}

/**
 * Turn server alerts on, change their kinds, or turn them off (all false). `ask`: from a tap, may show the
 * permission prompt. Returns null when it worked, or a message saying why not.
 */
export async function applyServerAlerts(p: ServerAlertPrefs, ask: boolean): Promise<string | null> {
  if (!live.liveAvailable()) return 'Not available in this version.';
  const kinds = serverKinds(p);
  const on = Object.values(kinds).some(Boolean);
  const prev = await readKV<string>(TOKEN_KEY);
  if (!on) {
    if (prev) await live.unregisterDevice(prev).catch(() => undefined);
    await writeKV(TOKEN_KEY, null);
    return null;
  }
  try {
    const t = await target(ask);
    if (!t) return Platform.OS === 'web' && pushSupport() === 'add-to-home-screen' ? 'Add MK Sports to your Home Screen first, then open it from there.' : 'Allow notifications for MK Sports, then try again.';
    if (prev && prev !== t.token) await live.unregisterDevice(prev).catch(() => undefined);
    await live.registerDevice(t.platform, t.token, t.subscription, kinds);
    await writeKV(TOKEN_KEY, t.token);
    return null;
  } catch (e) {
    if (Platform.OS === 'android' && /FirebaseApp|google-services|FCM|Default FirebaseApp/i.test(String(e))) return 'Server alerts are not in this build of the app yet.';
    return e instanceof Error ? e.message : 'Could not turn on alerts';
  }
}
