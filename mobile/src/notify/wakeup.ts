/**
 * Kick-off wake-ups (Android): an alarm-clock alarm just before each watched kick-off starts live tracking, even when
 * MK Sports hasn't been opened (native part: modules/kickoff-wakeup). Also the closed-app test, what the phone allows
 * and the short log of what the alerts did, for the check screen (app/alerts-check.tsx). Elsewhere, and in builds
 * without the native part, this does nothing.
 */
import { requireOptionalNativeModule } from 'expo';

import { type LogLine, mergeWakeups, parseLog } from './checkRules';

export type { LogLine };

export type PhoneStatus = {
  exactAlarms: boolean;
  batteryUnrestricted: boolean;
  powerSaver: boolean;
  manufacturer: string;
  brand: string;
  model: string;
  sdk: number;
  release: string;
};

type Native = {
  setWakeups(times: number[]): number;
  getWakeups?(): number[];
  scheduleTest?(delayMs: number): number;
  startLive?(why: string): boolean;
  status?(): PhoneStatus;
  getLog?(): string[];
  log?(kind: string, detail: string): void;
  openAutoStart?(): string;
};

const native = requireOptionalNativeModule<Native>('KickoffWakeup');
export const WAKEUPS_SUPPORTED = !!native;

let last: string | null = null;

/**
 * Replace the wake-ups with these times (ms). `keep`: some competitions didn't load, so keep the ones already set
 * (they may belong to those) and add these. Skipped when nothing changed since the last call.
 */
export function setWakeups(times: number[], keep = false) {
  if (!native) return;
  let want = times;
  if (keep) {
    try {
      want = mergeWakeups(times, native.getWakeups?.() ?? [], true);
    } catch {
      return; // can't read the current ones: leave them as they are
    }
  }
  const key = want.join(',');
  if (key === last) return;
  try {
    native.setWakeups(want);
    last = key;
  } catch {
    // alarms not available right now: kick-off alerts and background checks still run
  }
}

export const nextWakeups = (): number[] => {
  try {
    return native?.getWakeups?.() ?? [];
  } catch {
    return [];
  }
};

/** A test wake-up in `delayMs`; returns when it goes off, or null. */
export function scheduleWakeupTest(delayMs: number): number | null {
  try {
    const at = native?.scheduleTest?.(delayMs) ?? 0;
    return at > 0 ? at : null;
  } catch {
    return null;
  }
}

/** Start live tracking from the background check (allowed when battery optimisation is off). */
export function startLiveNative(why: string): boolean {
  try {
    return native?.startLive?.(why) ?? false;
  } catch {
    return false;
  }
}

export function phoneStatus(): PhoneStatus | null {
  try {
    return native?.status?.() ?? null;
  } catch {
    return null;
  }
}

export function alertLog(): LogLine[] {
  try {
    return parseLog(native?.getLog?.() ?? []);
  } catch {
    return [];
  }
}

export function logAlert(kind: string, detail = '') {
  try {
    native?.log?.(kind, detail);
  } catch {
    // the log is only for the check screen
  }
}

/** The phone maker's auto-start settings where known, else MK Sports' app settings. */
export function openAutoStart(): string {
  try {
    return native?.openAutoStart?.() ?? 'none';
  } catch {
    return 'none';
  }
}
