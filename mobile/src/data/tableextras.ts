/**
 * What a league table can show beyond ESPN's official rows: position changes over the last week, home and away
 * tables, and league-only form. Worked out from the season's results on the phone (data/history.ts), and only
 * offered when they agree with the official table (see data/tables.ts).
 */
import type { StandingRow } from '@/api/types';

import { seasonEvents } from './espn';
import { type Compact, ensureHistory } from './history';
import { LEAGUE_BY_SLUG } from './leagues';
import { seasonStart } from './playerxg';
import { agrees, leagueForm, movement, type Result, tableFromResults, type TableRow } from './tables';

export type TableExtras = {
  /** places gained (+) or lost (-) in the last 7 days, by team id ("football:359") */
  movement: Map<string, number> | null;
  /** home-only and away-only tables as official-style rows (null when not available) */
  home: StandingRow[] | null;
  away: StandingRow[] | null;
  /** last five league results per team id, oldest first */
  form: Record<string, Result[]>;
};

const espnOf = (r: StandingRow) => r.team.id.split(':').pop() ?? r.team.id;

async function pastCompact(league: string, start: string, end: string, now: number): Promise<Compact[]> {
  const evs = await seasonEvents(league, start, end, now);
  return evs
    .filter((e) => e.status === 'finished' && e.homeScore !== null && e.awayScore !== null && !e.preseason)
    .map((e) => [e.espnId, Date.parse(e.start), e.home.espnId, e.away.espnId, e.homeScore!, e.awayScore!, 0] as Compact);
}

/** Football league tables in one group (not conference tables such as MLS); null when not applicable or not in agreement. */
export async function tableExtras(league: string, rows: StandingRow[], now = Date.now(), past?: { start: string; end: string }): Promise<TableExtras | null> {
  const lg = LEAGUE_BY_SLUG[league];
  if (!lg || lg.sport !== 'football' || lg.kind === 'cup' || !rows.length || rows.some((r) => r.group)) return null;
  // a past season: that season's results from ESPN (not kept in the phone's history), and no "last 7 days" movement
  const h = past ? { matches: await pastCompact(league, past.start, past.end, now) } : await ensureHistory(league);
  const from = past ? Date.parse(past.start) : seasonStart(league, now);
  const deductions: Record<string, number> = {};
  for (const r of rows) if (r.deduction) deductions[espnOf(r)] = r.deduction;
  const official = rows.map((r) => ({ id: espnOf(r), played: r.played, points: r.points }));
  if (!agrees(official, tableFromResults(h.matches, { from, deductions }))) return null;

  const byId = new Map(rows.map((r) => [espnOf(r), r]));
  const asRows = (table: TableRow[]): StandingRow[] =>
    table
      .filter((x) => byId.has(x.id))
      .map((x, i) => ({
        ...byId.get(x.id)!,
        position: i + 1,
        played: x.played,
        won: x.won,
        drawn: x.drawn,
        lost: x.lost,
        points_for: x.gf,
        points_against: x.ga,
        points: x.points,
        zone: null, // places are decided by the full table
        deduction: null,
      }));
  const mv = past ? null : movement(official, h.matches, { from, now, deductions });
  return {
    movement: mv ? new Map([...mv].map(([id, d]) => [byId.get(id)!.team.id, d])) : null,
    home: asRows(tableFromResults(h.matches, { from, venue: 'home' })),
    away: asRows(tableFromResults(h.matches, { from, venue: 'away' })),
    form: Object.fromEntries(rows.map((r) => [r.team.id, leagueForm(h.matches, espnOf(r), from)])),
  };
}
