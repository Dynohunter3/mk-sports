import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { validConfig } from '@/live/client';
import { PREFS_KEY } from '@/state/prefsKey';

import { type CrashKind, createReporter } from './crash';
import { readJSON, writeJSON } from './storage';

/**
 * Connects the crash reporter (crash.ts, which explains what a report holds) to the app: uncaught errors, promises
 * that fail with nothing to catch them, and screens that show their error page. Installed from index.js, so it
 * also covers the home-screen widget's background task. Release builds only: during development errors show on
 * screen and nothing is sent. Needs the server (MK_LIVE_URL/MK_LIVE_KEY at build time); without it nothing happens.
 */
const extra = Constants.expoConfig?.extra as { live?: unknown } | undefined;
const config = validConfig(extra?.live);
let screen: string | null = null;

function osVersion(): string | undefined {
  if (Platform.OS === 'android') return String((Platform.constants as { Release?: string } | undefined)?.Release ?? Platform.Version);
  if (Platform.OS === 'ios') return String(Platform.Version);
  return undefined; // web: the browser's details are left out
}

const reporter =
  config && !__DEV__
    ? createReporter({
        config,
        storage: { read: readJSON, write: writeJSON },
        fetch: (...a) => fetch(...a),
        consent: async () => (await readJSON<{ crashReports?: boolean }>(PREFS_KEY))?.crashReports !== false,
        meta: { app_version: Constants.expoConfig?.version ?? '?', platform: Platform.OS, os_version: osVersion() },
        screen: () => screen,
      })
    : null;

/** Whether this build can send reports (Settings shows the switch only then). */
export const crashReportsAvailable = () => config !== null;

/** The screen on view, as its route pattern such as /match/[id] (from the root layout). */
export function setCrashScreen(route: string | null) {
  screen = route;
}

/** A screen failed and showed its error page (components/route-error.tsx). */
export function reportScreenError(error: unknown) {
  void reporter?.report(error, 'error');
}

/** The setting was turned off: reports waiting to be sent are deleted. */
export function clearCrashReports() {
  void reporter?.clear();
}

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
type Globals = {
  ErrorUtils?: { getGlobalHandler?: () => GlobalHandler | undefined; setGlobalHandler?: (h: GlobalHandler) => void };
  HermesInternal?: {
    hasPromise?: () => boolean;
    enablePromiseRejectionTracker?: (o: { allRejections: boolean; onUnhandled: (id: number, rejection: unknown) => void; onHandled: () => void }) => void;
  };
};
let installed = false;

export function installCrashReporter() {
  if (installed || !reporter) return;
  installed = true;
  const r = reporter;
  const send = (e: unknown, kind: CrashKind) => void r.report(e, kind).catch(() => undefined);
  const g = globalThis as unknown as Globals;

  // uncaught errors on phones. A fatal one stops the app once the usual handler runs, so the report is saved first
  // (and sent if it can be within a moment); otherwise it goes at the next start. Not on the web: there the usual
  // handler throws the error back to the code that hit it, and loading the app's parts relies on catching that
  // (delaying it turned errors that are expected and caught into real ones); the page's own events are used instead.
  const prev = Platform.OS === 'web' ? undefined : g.ErrorUtils?.getGlobalHandler?.();
  if (prev && g.ErrorUtils?.setGlobalHandler) {
    g.ErrorUtils.setGlobalHandler((error, isFatal) => {
      if (!isFatal) {
        send(error, 'error');
        prev(error, isFatal);
        return;
      }
      let done = false;
      const crash = () => {
        if (done) return;
        done = true;
        prev(error, isFatal);
      };
      r.queue(error, 'crash')
        .then(() => Promise.race([r.flush(), new Promise((ok) => setTimeout(ok, 1200))]))
        .catch(() => undefined)
        .finally(crash);
      setTimeout(crash, 2000);
    });
  }

  // promises that fail with nothing to catch them (React Native only tracks these during development)
  if (g.HermesInternal?.hasPromise?.() && g.HermesInternal.enablePromiseRejectionTracker) {
    g.HermesInternal.enablePromiseRejectionTracker({ allRejections: true, onUnhandled: (_id, rejection) => send(rejection, 'promise'), onHandled: () => undefined });
  }

  // the web app
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('error', (ev) => send(ev.error ?? ev.message, 'error'));
    window.addEventListener('unhandledrejection', (ev) => send(ev.reason, 'promise'));
  }

  // reports saved before the app stopped, or while there was no connection
  setTimeout(() => void r.flush().catch(() => undefined), 4000);
}
