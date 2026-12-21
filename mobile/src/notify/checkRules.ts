/**
 * Rules for the closed-app check (app/alerts-check.tsx), kept free of phone APIs so they can be unit-tested:
 * merging wake-ups, reading the phone's alert log, what the last test found, and the steps for each phone maker.
 */

export const TEST_DELAY_MS = 60_000;

export type LogLine = { at: number; kind: string; detail: string };

/** The wake-ups to set: `times`, plus (when `keep`) those already set that are still to come, the soonest 24. */
export function mergeWakeups(times: number[], existing: number[], keep: boolean, now = Date.now()): number[] {
  const all = new Set(times.filter((t) => t > now));
  if (keep) for (const t of existing) if (t > now) all.add(t);
  return [...all].sort((a, b) => a - b).slice(0, 24);
}

/** The native log's lines ("time|kind|detail") as records. */
export function parseLog(lines: string[]): LogLine[] {
  return lines
    .map((l) => {
      const [at, kind, ...rest] = l.split('|');
      return { at: Number(at), kind: kind ?? '', detail: rest.join('|') };
    })
    .filter((l) => Number.isFinite(l.at) && l.at > 0 && l.kind);
}

export type TestResult =
  | { state: 'none' }
  | { state: 'waiting'; at: number }
  | { state: 'passed'; at: number; closed: boolean; lateMs: number }
  | { state: 'late'; at: number; lateMs: number } // the alarm went off long after it was due (held back by the phone)
  | { state: 'refused'; at: number; reason: string } // Android refused to start live tracking
  | { state: 'no-code'; at: number } // live tracking started but the app's code didn't report back
  | { state: 'not-fired'; at: number }; // the alarm never went off

/** Held back if it went off this long after it was due. */
const LATE_MS = 90_000;

/** What the last test found, from the phone's log. */
export function evaluateTest(log: LogLine[], now = Date.now()): TestResult {
  let start = -1;
  for (let i = log.length - 1; i >= 0; i--) if (log[i].kind === 'test-set') { start = i; break; }
  if (start < 0) return { state: 'none' };
  const at = Number(log[start].detail.split(' ')[0]) || log[start].at + TEST_DELAY_MS;
  const after = log.slice(start + 1);
  const fired = after.find((l) => l.kind === 'fired' && l.detail === 'test');
  const pass = after.find((l) => l.kind === 'test-pass');
  const lateMs = fired ? Math.max(0, fired.at - at) : 0;
  if (pass) return lateMs > LATE_MS ? { state: 'late', at, lateMs } : { state: 'passed', at, closed: pass.detail !== 'app open', lateMs };
  const refused = after.find((l) => l.kind === 'live-refused' && l.detail.startsWith('test'));
  if (refused) return { state: 'refused', at, reason: refused.detail.replace(/^test\s*/, '') };
  if (fired) {
    if (lateMs > LATE_MS) return { state: 'late', at, lateMs };
    // the code reports back within seconds of the start; give it two minutes on a slow phone
    return now - fired.at < 120_000 ? { state: 'waiting', at } : { state: 'no-code', at };
  }
  return now < at + LATE_MS ? { state: 'waiting', at } : { state: 'not-fired', at };
}

export type Maker = 'transsion' | 'xiaomi' | 'samsung' | 'huawei' | 'oppo' | 'vivo' | 'other';

export function makerOf(s: { manufacturer?: string; brand?: string } | null): Maker {
  const b = `${s?.manufacturer ?? ''} ${s?.brand ?? ''}`.toLowerCase();
  if (/tecno|infinix|itel|transsion/.test(b)) return 'transsion';
  if (/xiaomi|redmi|poco/.test(b)) return 'xiaomi';
  if (/samsung/.test(b)) return 'samsung';
  if (/huawei|honor/.test(b)) return 'huawei';
  if (/oppo|realme|oneplus/.test(b)) return 'oppo';
  if (/vivo|iqoo/.test(b)) return 'vivo';
  return 'other';
}

/** What to change on this maker's phones so MK Sports can work while it's closed (menu names vary by version). */
export const MAKER_STEPS: Record<Maker, { name: string; steps: string[] }> = {
  transsion: {
    name: 'Tecno, Infinix and itel phones',
    steps: [
      'Open Phone Master › Auto-start (or App launch) and turn MK Sports on.',
      'In Settings › Battery › App battery management (or Power saving), let MK Sports run in the background.',
      'Open your recent apps, then lock MK Sports (pull its card down or tap the lock) so clean-ups leave it alone.',
    ],
  },
  xiaomi: {
    name: 'Xiaomi, Redmi and POCO phones',
    steps: [
      'Settings › Apps › MK Sports › Autostart: on.',
      'Same screen › Battery saver: No restrictions.',
      'Open your recent apps, press and hold MK Sports and tap the lock.',
    ],
  },
  samsung: {
    name: 'Samsung phones',
    steps: [
      'Settings › Battery › Background usage limits › Never auto sleeping apps (Never sleeping apps on older phones): add MK Sports.',
      'On the same screen, check MK Sports is not under Sleeping apps or Deep sleeping apps.',
      'Settings › Apps › MK Sports › Battery: Unrestricted.',
      'Settings › Apps › MK Sports › Notifications: allowed, with Goals & results and Kick-off reminders on.',
    ],
  },
  huawei: {
    name: 'Huawei and Honor phones',
    steps: ['Settings › Battery › App launch › MK Sports: turn off Manage automatically, then allow Auto-launch, Secondary launch and Run in background.', 'Lock MK Sports in your recent apps.'],
  },
  oppo: {
    name: 'OPPO, realme and OnePlus phones',
    steps: ['Settings › Apps › MK Sports › Battery: allow background activity and auto launch.', 'Lock MK Sports in your recent apps.'],
  },
  vivo: {
    name: 'vivo and iQOO phones',
    steps: ['Settings › Battery › Background power consumption management › MK Sports: allow.', 'i Manager › App manager › Auto-start: turn MK Sports on.'],
  },
  other: {
    name: 'your phone',
    steps: ['Settings › Apps › MK Sports › Battery: Unrestricted (or turn off battery optimisation).', "If your phone has an Auto-start or App launch setting, allow MK Sports there too."],
  },
};

export const fmtDelay = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return m < 1 ? 'under a minute' : m === 1 ? '1 minute' : m < 90 ? `${m} minutes` : `${Math.round(m / 60)} hours`;
};
