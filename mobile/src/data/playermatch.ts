/**
 * A player's match beyond ESPN's own numbers, worked out from what ESPN publishes for the match:
 * - minutes played, from the line-up (started, came on, went off), red cards and the match clock;
 * - each of their shots, with its outcome and MK Sports' xG;
 * - highlights: where they did the most of anyone in the match (shots, xG, saves...).
 * Nothing here is a rating, and nothing is estimated beyond the xG model (engine/xg.ts).
 */
import { ShotEvent, xgFor } from '@/engine/xg';

import type { Lineup, LineupPlayer, TimelineItem } from './centre';

/** "67'", "90'+3'" or "105'" as a whole minute; stoppage time is not counted. */
export function clockMinute(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = /(\d+)\s*'?\s*(?:\+\s*\d+\s*'?)?/.exec(s);
  return m ? Number(m[1]) : null;
}

export type MatchClock = { state: 'pre' | 'in' | 'post'; minute: number; extraTime: boolean };

/** Where the match is, from the summary's header: not started, in play (at minute n) or over (after 90 or 120). */
export function matchClock(data: any): MatchClock {
  const st = data?.header?.competitions?.[0]?.status ?? {};
  const type = st?.type ?? {};
  const state: MatchClock['state'] = type?.state === 'in' ? 'in' : type?.state === 'post' || type?.completed ? 'post' : 'pre';
  const period = Number(st?.period) || 0;
  const extraTime = period >= 3 || /AET|PEN|EXTRA/i.test(`${type?.name ?? ''} ${type?.detail ?? ''} ${type?.shortDetail ?? ''}`);
  if (state === 'post') return { state, minute: extraTime ? 120 : 90, extraTime };
  if (state === 'pre') return { state, minute: 0, extraTime: false };
  const shown = String(st?.displayClock ?? type?.shortDetail ?? '');
  const minute = /^HT$/i.test(shown.trim()) ? 45 : clockMinute(shown) ?? (Number(st?.clock) > 0 ? Math.floor(Number(st.clock) / 60) : 0);
  return { state, minute, extraTime };
}

const norm = (n: string) => n.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const allPlayers = (l: Lineup) => [...l.rows.flat(), ...l.bench];

/**
 * Minutes each player has been on the pitch: from kick-off (or coming on) until going off, a red card, or the
 * minute the match is at (90 or 120 once it's over). Null before kick-off; 0 for a substitute not used.
 */
export function attachMinutes(lineups: { home: Lineup; away: Lineup }, clock: MatchClock, timeline: TimelineItem[]) {
  const sentOff: Record<'home' | 'away', Map<string, number>> = { home: new Map(), away: new Map() };
  for (const it of timeline) {
    if (it.type !== 'red_card' || !it.player || !it.side) continue;
    const at = clockMinute(it.minute);
    if (at !== null) sentOff[it.side].set(norm(it.player), at);
  }
  for (const side of ['home', 'away'] as const) {
    for (const p of allPlayers(lineups[side])) {
      if (clock.state === 'pre') {
        p.minutes = null;
        continue;
      }
      const inAt = p.starter ? 0 : clockMinute(p.subbedIn);
      if (inAt === null) {
        p.minutes = 0; // on the bench throughout
        continue;
      }
      const red = sentOff[side].get(norm(p.name)) ?? (p.short ? sentOff[side].get(norm(p.short)) : undefined);
      const outAt = Math.min(clock.minute, clockMinute(p.subbedOut) ?? clock.minute, red ?? clock.minute);
      p.minutes = Math.max(0, outAt - inAt);
    }
  }
}

export type ShotOutcome = 'goal' | 'saved' | 'off_target' | 'blocked' | 'woodwork';
export const OUTCOME_LABEL: Record<ShotOutcome, string> = { goal: 'Goal', saved: 'Saved', off_target: 'Off target', blocked: 'Blocked', woodwork: 'Hit the woodwork' };

export function shotOutcome(s: ShotEvent): ShotOutcome {
  if (s.goal) return 'goal';
  if (s.type === 'shot-on-target' || s.type === 'penalty---saved') return 'saved';
  if (s.type === 'shot-blocked') return 'blocked';
  if (s.type === 'shot-hit-woodwork') return 'woodwork';
  return 'off_target';
}

export type PlayerShot = ShotEvent & { outcome: ShotOutcome; xg: number | null };

/** The player's attempts in the match, oldest first; xG (unrounded, so a total adds up) only where the position was recorded (or a penalty). */
export function playerShots(p: LineupPlayer, shots: ShotEvent[]): PlayerShot[] {
  const names = new Set([norm(p.name), ...(p.short ? [norm(p.short)] : [])]);
  return shots
    // by id when ESPN gives one, otherwise by name on either side (as attachPlayerXg does: a play's team is sometimes wrong)
    .filter((s) => (s.playerId && p.id ? s.playerId === p.id : !!s.player && names.has(norm(s.player))))
    .map((s) => ({ ...s, outcome: shotOutcome(s), xg: s.penalty || (s.x !== null && s.y !== null) ? xgFor(s.x ?? 0, s.y ?? 0, s.penalty) : null }));
}

/** The numbers compared across everyone in the match, and how a leader is described ("Most shots", "Highest xG"). */
const HIGHLIGHTS: { key: string; value: (p: LineupPlayer) => number; lead: 'most' | 'highest'; what: string; fmt?: (v: number) => string }[] = [
  { key: 'G', value: (p) => p.stats.G ?? p.goals, lead: 'most', what: 'goals' },
  { key: 'A', value: (p) => p.stats.A ?? p.assists, lead: 'most', what: 'assists' },
  { key: 'SHOT', value: (p) => p.stats.SHOT ?? 0, lead: 'most', what: 'shots' },
  { key: 'SOG', value: (p) => p.stats.SOG ?? 0, lead: 'most', what: 'shots on target' },
  { key: 'xg', value: (p) => p.xg ?? 0, lead: 'highest', what: 'xG', fmt: (v) => v.toFixed(2) },
  { key: 'FA', value: (p) => p.stats.FA ?? 0, lead: 'most', what: 'fouls won' },
  { key: 'SV', value: (p) => p.stats.SV ?? 0, lead: 'most', what: 'saves' },
];

export type Highlight = { key: string; text: string; joint: boolean };

/** Where this player did the most of anyone in the match ("Most shots in the match: 4"); a tie says "Joint". */
export function matchHighlights(p: LineupPlayer, everyone: LineupPlayer[]): Highlight[] {
  const out: Highlight[] = [];
  for (const h of HIGHLIGHTS) {
    const mine = h.value(p);
    if (!(mine > 0)) continue;
    const best = Math.max(...everyone.map(h.value));
    if (mine < best) continue;
    const joint = everyone.filter((o) => o !== p && h.value(o) === best).length > 0;
    const lead = h.lead === 'most' ? (joint ? 'Joint most' : 'Most') : joint ? 'Joint highest' : 'Highest';
    out.push({ key: h.key, joint, text: `${lead} ${h.what} in the match: ${h.fmt ? h.fmt(mine) : mine}` });
  }
  return out;
}
