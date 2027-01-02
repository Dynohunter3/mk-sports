/**
 * The matches the server should alert about: open picks, plus (for kick-off and result alerts) the favourite
 * team's matches and matches followed with the bell. Built on the phone from data it already has; the server
 * never fetches fixtures from ESPN itself.
 */
import type { SEvent } from '@/data/espn';
import { type LocalPick, onPicksChange } from '@/data/game';

import type { WatchItem } from './sync';

const DAY = 86_400_000;
export const WATCH_MAX = 80;

/**
 * Send the list soon after a pick changes, not only every 5 minutes: someone who picks and closes the app would
 * otherwise get the Friday "you haven't picked" reminder, and no result alert. Waits a moment, so a round of picks is
 * one upload. Returns a function that stops it.
 */
export function uploadAfterPicks(upload: () => void, waitMs = 1500): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const off = onPicksChange(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(upload, waitMs);
  });
  return () => {
    off();
    if (timer) clearTimeout(timer);
  };
}

/** `events`: upcoming fixtures from the leagues of the favourite team and followed matches (may be empty). */
export function watchItems(picks: LocalPick[], events: SEvent[], watched: (ev: SEvent) => boolean, now = Date.now()): WatchItem[] {
  const inWindow = (iso: string) => {
    const t = Date.parse(iso);
    return t > now - 3 * 3600_000 && t < now + 8 * DAY;
  };
  const out = new Map<string, WatchItem>();
  for (const p of picks) {
    if (p.status !== 'pending' || !inWindow(p.kickoff)) continue;
    out.set(p.matchId, { id: p.matchId, league: p.league, kickoff: p.kickoff, home: p.homeName, away: p.awayName, pick: p.pick === 'home' || p.pick === 'draw' || p.pick === 'away' ? p.pick : null });
  }
  for (const ev of events) {
    if (out.has(ev.id) || !watched(ev) || (ev.status !== 'scheduled' && ev.status !== 'live') || !inWindow(ev.start)) continue;
    out.set(ev.id, { id: ev.id, league: ev.league, kickoff: ev.start, home: ev.home.name, away: ev.away.name, pick: null });
  }
  return [...out.values()].sort((a, b) => a.kickoff.localeCompare(b.kickoff)).slice(0, WATCH_MAX);
}
