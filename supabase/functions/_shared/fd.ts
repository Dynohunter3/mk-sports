// Full-time results from football-data.org's free plan (10 calls a minute, scores delayed). The app's match ids
// come from ESPN, which this server never calls, so matches are found by competition, kick-off time and team
// names. When that is not certain, no alert is sent: a missing alert is better than a wrong score.
// Attribution (their terms): "Football data provided by the Football-Data.org API", shown in the app.

/** App league slug -> football-data.org competition code (the 10 free competitions the app has). */
export const FD_CODES: Record<string, string> = {
  'eng.1': 'PL', 'eng.2': 'ELC', 'esp.1': 'PD', 'ita.1': 'SA', 'ger.1': 'BL1', 'fra.1': 'FL1', 'ned.1': 'DED', 'por.1': 'PPL',
  'uefa.champions': 'CL', 'fifa.world': 'WC',
};
export const FD_API = 'https://api.football-data.org/v4';

export type FdMatch = {
  id: number;
  utcDate: string;
  status: string;
  competition?: { code?: string };
  homeTeam: { name?: string | null; shortName?: string | null; tla?: string | null };
  awayTeam: { name?: string | null; shortName?: string | null; tla?: string | null };
  score?: { duration?: string; fullTime?: { home: number | null; away: number | null }; regularTime?: { home: number | null; away: number | null } };
};
export type Watched = { user_id: string; match_id: string; league: string; kickoff: string; home: string; away: string; pick: 'home' | 'draw' | 'away' | null };
export type Final = { home: number; away: number; extraTime: boolean; fd: FdMatch };

// words that say nothing about which club it is
const NOISE = new Set(['fc', 'afc', 'cf', 'sc', 'ac', 'as', 'ss', 'ssc', 'us', 'cd', 'ud', 'sd', 'rc', 'rcd', 'sv', 'vfb', 'vfl', 'tsg', 'bv', 'fk', 'sk', 'nk', 'club', 'de', 'del', 'la', 'le', 'the', 'and', 'of', 'calcio', 'football', 'futebol', 'clube', '1', '04', '05', '1899', '1900', '1907', '1909', '1910', '1913']);
const SAME: Record<string, string> = { munich: 'munchen', milan: 'milano', utd: 'united', internazionale: 'inter', wolves: 'wolverhampton', spurs: 'tottenham', psg: 'paris', man: 'manchester', prague: 'praha' };

export function tokens(name: string | null | undefined): string[] {
  if (!name) return [];
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !NOISE.has(t))
    .map((t) => SAME[t] ?? t);
}

const close = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** How many club-name words two names share (0 = none). */
export function nameScore(espn: string, team: FdMatch['homeTeam']): number {
  const mine = tokens(espn);
  const theirs = [...new Set([...tokens(team.name), ...tokens(team.shortName)])];
  let n = mine.filter((t) => theirs.some((u) => close(t, u))).length;
  if (team.tla && mine.length > 1 && mine.map((t) => t[0]).join('').toUpperCase() === team.tla.toUpperCase()) n += 1;
  return n;
}

/** Two clubs that only share a word: each has a word the other lacks (Manchester City, Manchester United). */
function differs(espn: string, team: FdMatch['homeTeam']): boolean {
  const mine = tokens(espn);
  const other = (name: string | null | undefined) => {
    const theirs = tokens(name);
    return mine.some((t) => !theirs.some((u) => close(t, u))) && theirs.some((u) => !mine.some((t) => close(t, u)));
  };
  return [team.name, team.shortName].filter(Boolean).every(other);
}

/** The football-data.org match for one of ours, or null when none is a clear match. */
export function findMatch(w: Watched, matches: FdMatch[]): FdMatch | null {
  const code = FD_CODES[w.league];
  if (!code) return null;
  const k = Date.parse(w.kickoff);
  const near = matches.filter((m) => (!m.competition?.code || m.competition.code === code) && Math.abs(Date.parse(m.utcDate) - k) <= 15 * 60_000);
  const scored = near
    .map((m) => ({ m, h: nameScore(w.home, m.homeTeam), a: nameScore(w.away, m.awayTeam) }))
    .filter((x) => x.h > 0 && x.a > 0)
    // Manchester City v West Ham was moved, and Manchester United v Leeds United is on at its old time: not ours
    .filter((x) => !(differs(w.home, x.m.homeTeam) && differs(w.away, x.m.awayTeam)))
    .sort((x, y) => y.h + y.a - (x.h + x.a));
  if (!scored.length) return null;
  if (scored.length > 1 && scored[0].h + scored[0].a === scored[1].h + scored[1].a) return null; // can't tell them apart
  return scored[0].m;
}

/** The final score, when football-data.org says the match is over (score after 90 minutes kept apart). */
export function finalScore(m: FdMatch): Final | null {
  if (m.status !== 'FINISHED' && m.status !== 'AWARDED') return null;
  const s = m.score ?? {};
  const extraTime = !!s.duration && s.duration !== 'REGULAR';
  const ft = (extraTime ? s.regularTime : null) ?? s.fullTime;
  if (!ft || ft.home === null || ft.away === null || ft.home === undefined || ft.away === undefined) return null;
  return { home: ft.home, away: ft.away, extraTime, fd: m };
}

/** One request for every watched match that may have finished (dateTo is inclusive). */
export function fdRequest(items: Watched[]): string | null {
  const codes = [...new Set(items.map((w) => FD_CODES[w.league]).filter(Boolean))].sort();
  if (!codes.length) return null;
  const days = items.filter((w) => FD_CODES[w.league]).map((w) => w.kickoff.slice(0, 10)).sort();
  const to = new Date(Date.parse(days[days.length - 1]) + 86_400_000).toISOString().slice(0, 10);
  return `${FD_API}/matches?competitions=${codes.join(',')}&dateFrom=${days[0]}&dateTo=${to}`;
}
