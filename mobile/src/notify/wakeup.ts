/**
 * Kick-off wake-ups (Android): an exact alarm just before each watched kick-off starts live tracking, even when
 * MK Sports hasn't been opened (native part: modules/kickoff-wakeup). Elsewhere, and in builds without the native
 * part, this does nothing.
 */
import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{ setWakeups(times: number[]): number }>('KickoffWakeup');
export const WAKEUPS_SUPPORTED = !!native;

let last: string | null = null;

/** Replace the wake-ups with these times (ms). Skipped when nothing changed since the last call. */
export function setWakeups(times: number[]) {
  if (!native) return;
  const key = times.join(',');
  if (key === last) return;
  try {
    native.setWakeups(times);
    last = key;
  } catch {
    // alarms not available right now: kick-off alerts and background checks still run
  }
}
