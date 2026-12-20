/**
 * When line-ups are due and how often to look for them. ESPN usually has them about an hour before
 * kick-off; the match page checks every minute from 90 minutes before until they arrive, and match
 * data is never reused for more than a minute in the two hours before kick-off.
 */
const MIN = 60_000;

/** Line-ups are usually named about an hour before kick-off. */
export const LINEUPS_BEFORE_MIN = 60;
/** The match page looks for them every minute from this long before kick-off. */
export const LINEUP_WATCH_MIN = 90;

/**
 * How long a match's ESPN summary may be reused, in seconds: 20 while live; a minute from two hours
 * before kick-off (a staler copy would hold the line-ups back); 5 minutes before that; `done` once
 * it's over.
 */
export function summaryTtl(ev: { status: string; start: string }, done: number, now = Date.now()): number {
  if (ev.status === 'live') return 20;
  if (ev.status === 'scheduled') return Date.parse(ev.start) - now < 2 * 3600 * 1000 ? 60 : 300;
  return done;
}

/** Whether the match page should be checking for line-ups now: from 90 minutes before kick-off until it starts. */
export function watchingForLineups(status: string, kickoff: string, now = Date.now()): boolean {
  const k = Date.parse(kickoff);
  return status === 'scheduled' && Number.isFinite(k) && now >= k - LINEUP_WATCH_MIN * MIN;
}

/** Milliseconds until the page should start checking (0 if it should already, null if never). */
export function msUntilWatch(status: string, kickoff: string, now = Date.now()): number | null {
  const k = Date.parse(kickoff);
  if (status !== 'scheduled' || !Number.isFinite(k)) return null;
  return Math.max(0, k - LINEUP_WATCH_MIN * MIN - now);
}
