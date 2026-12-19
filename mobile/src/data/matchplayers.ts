/**
 * Ranking the players in one match by a single counted number (ESPN's match stats, MK Sports' xG or minutes).
 * Only players who have been on the pitch are ranked; a tie shares a rank ("1, 1, 3").
 */
import type { Lineup, LineupPlayer } from './centre';
import { allPlayers } from './playermatch';

export type SortKey = 'ga' | 'shots' | 'xg' | 'fa' | 'fc' | 'sv' | 'min';

type Sort = {
  key: SortKey;
  label: string;
  value: (p: LineupPlayer) => number;
  /** extra context under the name ("1 G · 1 A", "3 on target") */
  detail?: (p: LineupPlayer) => string | null;
  fmt: (v: number) => string;
  spoken: (v: number) => string;
  /** shown when nobody has any */
  none: string;
  /** list players on 0 too (minutes) */
  keepZero?: boolean;
};

const n = (v: number) => String(v);
const plural = (v: number, one: string, many = `${one}s`) => `${v} ${v === 1 ? one : many}`;
const goals = (p: LineupPlayer) => p.stats.G ?? p.goals;
const assists = (p: LineupPlayer) => p.stats.A ?? p.assists;

export const SORTS: Sort[] = [
  {
    key: 'ga',
    label: 'Goals & assists',
    value: (p) => goals(p) + assists(p),
    detail: (p) => [goals(p) ? plural(goals(p), 'goal') : null, assists(p) ? plural(assists(p), 'assist') : null].filter(Boolean).join(', ') || null,
    fmt: n,
    spoken: (v) => plural(v, 'goal or assist', 'goals and assists'),
    none: 'No goals or assists yet.',
  },
  { key: 'shots', label: 'Shots', value: (p) => p.stats.SHOT ?? 0, detail: (p) => `${p.stats.SOG ?? 0} on target`, fmt: n, spoken: (v) => plural(v, 'shot'), none: 'No shots yet.' },
  {
    key: 'xg',
    label: 'xG',
    value: (p) => p.xg ?? 0,
    detail: (p) => (p.stats.SHOT ? plural(p.stats.SHOT, 'shot') : null),
    fmt: (v) => v.toFixed(2),
    spoken: (v) => `${v.toFixed(2)} expected goals`,
    none: 'No shots with a recorded position yet.',
  },
  { key: 'fa', label: 'Fouls won', value: (p) => p.stats.FA ?? 0, fmt: n, spoken: (v) => `fouled ${plural(v, 'time')}`, none: 'No fouls won yet.' },
  { key: 'fc', label: 'Fouls', value: (p) => p.stats.FC ?? 0, detail: (p) => (p.red ? 'sent off' : p.yellow ? 'booked' : null), fmt: n, spoken: (v) => plural(v, 'foul'), none: 'No fouls yet.' },
  { key: 'sv', label: 'Saves', value: (p) => p.stats.SV ?? 0, detail: (p) => (p.stats.GA !== undefined ? `${p.stats.GA} conceded` : null), fmt: n, spoken: (v) => plural(v, 'save'), none: 'No saves yet.' },
  { key: 'min', label: 'Minutes', value: (p) => p.minutes ?? 0, fmt: (v) => `${v}'`, spoken: (v) => plural(v, 'minute'), none: 'Nobody has played yet.', keepZero: true },
];

export type RankedRow = { p: LineupPlayer; side: 'home' | 'away'; value: number; rank: number; detail: string | null };

/** The players who have been on the pitch, best first; `rest` is how many of them are on 0 (and left out). */
export function rankPlayers(lineups: { home: Lineup; away: Lineup }, key: SortKey): { rows: RankedRow[]; rest: number } {
  const sort = SORTS.find((s) => s.key === key) ?? SORTS[0];
  const played = (['home', 'away'] as const).flatMap((side) => allPlayers(lineups[side]).filter((p) => p.starter || p.subbedIn !== null).map((p) => ({ p, side, value: sort.value(p) })));
  const listed = played.filter((r) => sort.keepZero || r.value > 0);
  // ties: the player with more goals, then fewer minutes (did more in less time), then by name
  listed.sort((a, b) => b.value - a.value || goals(b.p) - goals(a.p) || (a.p.minutes ?? 0) - (b.p.minutes ?? 0) || a.p.name.localeCompare(b.p.name));
  const rows: RankedRow[] = [];
  listed.forEach((r, i) => {
    const rank = i && Math.abs(listed[i - 1].value - r.value) < 1e-9 ? rows[i - 1].rank : i + 1;
    rows.push({ ...r, rank, detail: sort.detail?.(r.p) ?? null });
  });
  return { rows, rest: played.length - listed.length };
}
