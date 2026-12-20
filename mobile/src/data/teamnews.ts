/**
 * Team news for football, from ESPN's own match data.
 *
 * ESPN publishes no injury or suspension list for football (its match summaries have no `injuries`
 * block, unlike the US sports), so the phone can't say who is injured. What it can say, once the
 * line-ups are out, is how each team has changed from its previous match: who comes into the
 * starting XI, and who drops out, to the bench or out of the squad altogether. That is fact, not a
 * guess at the reason.
 *
 * Also here: when line-ups are due, and how often to look for them.
 */
import type { Lineup, LineupPlayer } from './centre';
import { LEAGUES } from './leagues';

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

export type LastMatch = {
  id: string;
  date: string;
  /** ESPN's name for the competition, e.g. "UEFA Europa League". */
  competition: string;
  /** Our competition id when it is one of ours, so its line-up can be fetched; null otherwise. */
  slug: string | null;
  home: boolean;
  homeTeamId: string;
  opponent: string;
  /** From this team's side, e.g. "2-1". */
  score: string | null;
  result: 'W' | 'D' | 'L' | null;
};

const norm = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase() : '');

/**
 * Our id for a competition ESPN names in a team's recent games (it gives names, not ids). The
 * current match's own competition is matched by the names in its header; any other only when
 * exactly one of our football competitions has that exact name or short name.
 */
export function competitionSlug(names: unknown[], current: { slug: string; names: unknown[] } | null): string | null {
  const wanted = new Set(names.map(norm).filter(Boolean));
  if (!wanted.size) return null;
  if (current && current.names.map(norm).some((n) => n && wanted.has(n))) return current.slug;
  const hits = new Set(LEAGUES.filter((l) => l.sport === 'football' && l.format === 'match' && (wanted.has(norm(l.name)) || wanted.has(norm(l.shortName)))).map((l) => l.slug));
  return hits.size === 1 ? [...hits][0] : null;
}

/** The team's most recent match before this one, from the summary's `lastFiveGames`. */
export function lastMatch(data: any, teamEspnId: string, before: number, skipId: string): LastMatch | null {
  const block = (data?.lastFiveGames ?? []).find((b: any) => String(b?.team?.id ?? '') === teamEspnId);
  const games: any[] = (block?.events ?? []).filter((e: any) => e?.id && String(e.id) !== skipId && Date.parse(e?.gameDate) < before);
  if (!games.length) return null;
  const g = games.reduce((a, b) => (Date.parse(b.gameDate) > Date.parse(a.gameDate) ? b : a));
  const lg = data?.header?.league;
  const current = lg?.slug ? { slug: String(lg.slug), names: [lg.name, lg.abbreviation, lg.shortName] } : null;
  const home = String(g.homeTeamId ?? '') === teamEspnId;
  const hs = String(g.homeTeamScore ?? '');
  const as = String(g.awayTeamScore ?? '');
  const result = g.gameResult === 'W' || g.gameResult === 'D' || g.gameResult === 'L' ? g.gameResult : null;
  return {
    id: String(g.id),
    date: String(g.gameDate),
    competition: String(g.leagueAbbreviation || g.leagueName || ''),
    slug: competitionSlug([g.leagueName, g.leagueAbbreviation], current),
    home,
    homeTeamId: String(g.homeTeamId ?? ''),
    opponent: String(g.opponent?.displayName ?? g.opponent?.abbreviation ?? ''),
    score: /^\d+$/.test(hs) && /^\d+$/.test(as) ? (home ? `${hs}-${as}` : `${as}-${hs}`) : null,
    result,
  };
}

export type Changes = { in: string[]; out: { name: string; bench: boolean }[] };

const key = (p: LineupPlayer) => p.id || p.name;
const label = (p: LineupPlayer) => p.short || p.name;

/** Who is in today's starting XI but didn't start last time, and who started last time but doesn't today. */
export function lineupChanges(prev: Lineup, cur: Lineup): Changes {
  const prevXI = prev.rows.flat();
  const curXI = cur.rows.flat();
  const was = new Set(prevXI.map(key));
  const now = new Set(curXI.map(key));
  const bench = new Set(cur.bench.map(key));
  return {
    in: curXI.filter((p) => !was.has(key(p))).map(label),
    out: prevXI.filter((p) => !now.has(key(p))).map((p) => ({ name: label(p), bench: bench.has(key(p)) })),
  };
}
