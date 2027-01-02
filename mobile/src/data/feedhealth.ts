/**
 * Is ESPN's data still in the shape the app reads?
 *
 * ESPN's feeds are unofficial: they can change without notice, and the app would then quietly show empty lists.
 * Each response the phone receives is checked here (the scoreboards, a match's summary, tables and team lists of
 * the team sports; tennis and F1 have their own readers). A problem is shown on Home and Scores with a "Report"
 * button that writes an email the user can send: nothing is sent automatically, and no server ever fetches ESPN
 * (the project's rule, from ESPN's terms). Developers can run the same checks by hand: `npm run espn-check`.
 */
import { LEAGUE_BY_SLUG } from './leagues';

export type Feed = 'scoreboard' | 'summary' | 'standings' | 'teams';
export type FeedProblem = { feed: Feed; where: string; detail: string; at: number };

/** Sports whose responses go through the shared parsers (espn.ts). */
export const CHECKED_SPORTS = new Set(['soccer', 'basketball', 'football', 'hockey', 'baseball']);
const SHOW_FOR_MS = 60 * 60 * 1000;
/** A team list changes a few times a year and no score depends on it: shown only if it still fails this much later. */
const TEAMS_CONFIRM_MS = 10 * 60 * 1000;

const problems = new Map<string, FeedProblem & { since: number }>();
const listeners = new Set<() => void>();

/** Record the outcome of one check (null = fine, which clears an earlier problem for the same feed). */
export function reportFeed(feed: Feed, where: string, problem: string | null, now = Date.now()) {
  const k = `${feed}|${where}`;
  const had = problems.get(k);
  if (problem) problems.set(k, { feed, where, detail: problem, at: now, since: had?.since ?? now });
  else problems.delete(k);
  if (had || problem) listeners.forEach((f) => f());
}

export function feedProblems(now = Date.now()): FeedProblem[] {
  return [...problems.values()]
    .filter((p) => now - p.at < SHOW_FOR_MS && (p.feed !== 'teams' || p.at - p.since >= TEAMS_CONFIRM_MS))
    .sort((a, b) => b.at - a.at)
    .map(({ since: _since, ...p }) => p);
}

export function onFeedHealth(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Tests only. */
export function resetFeedHealth() {
  problems.clear();
}

const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);

/** A scoreboard: an `events` list whose entries the parser can read. */
export function checkScoreboard(data: unknown, parsed: number): string | null {
  if (!isObj(data)) return 'the response is not a JSON object';
  if (!Array.isArray(data.events)) return 'no "events" list';
  const raw = data.events.length;
  if (raw > 0 && parsed === 0) return `none of ${raw} matches could be read`;
  if (raw >= 4 && parsed < raw / 2) return `only ${parsed} of ${raw} matches could be read`;
  return null;
}

/** A match summary: the header with both teams. */
export function checkSummary(data: unknown, parsedEvent: boolean): string | null {
  if (!isObj(data)) return 'the response is not a JSON object';
  const comp = data.header?.competitions?.[0];
  if (!comp) return 'no match header';
  if (!Array.isArray(comp.competitors) || comp.competitors.length < 2) return 'the match header has no teams';
  if (!parsedEvent) return 'the match could not be read';
  return null;
}

/**
 * A league table: groups of entries, and rows read from them. `mayBeEmpty`: a cup or tournament, where no table is
 * normal (the FA Cup and League Cup never have one; the Champions League only in its league phase). Entries that
 * can't be read are still a problem there.
 */
export function checkStandings(data: unknown, rows: number, mayBeEmpty = false): string | null {
  if (!isObj(data)) return 'the response is not a JSON object';
  const groups: any[] = Array.isArray(data.children) && data.children.length ? data.children : [data];
  const entries = groups.reduce((n, g) => n + (Array.isArray(g?.standings?.entries) ? g.standings.entries.length : 0), 0);
  if (!entries) return mayBeEmpty ? null : 'no table entries';
  if (!rows) return `none of ${entries} table rows could be read`;
  return null;
}

/** A team list: teams with names. */
export function checkTeams(data: unknown, teams: { name: string }[]): string | null {
  if (!isObj(data)) return 'the response is not a JSON object';
  const list = data.sports?.[0]?.leagues?.[0]?.teams;
  if (!Array.isArray(list) || !list.length) return 'no teams list';
  if (!teams.filter((t) => t.name && t.name !== 'TBD').length) return 'no team could be read';
  return null;
}

const FEED_LABEL: Record<Feed, string> = { scoreboard: 'scores', summary: 'match page', standings: 'table', teams: 'team list' };

/** One problem in plain words for the banner, e.g. "Premier League scores: only 3 of 10 matches could be read". */
export function problemLine(p: FeedProblem): string {
  return `${LEAGUE_BY_SLUG[p.where]?.name ?? p.where} ${FEED_LABEL[p.feed]}: ${p.detail}`;
}

/** The email a user can send from the banner: the app version and what failed, nothing personal. */
export function reportEmail(found: FeedProblem[], version: string, platform: string): { subject: string; body: string } {
  const lines = found.map((p) => `- ${p.feed} ${p.where}: ${p.detail} (${new Date(p.at).toISOString().slice(0, 16).replace('T', ' ')} UTC)`);
  return {
    subject: `MK Sports ${version}: live data problem`,
    body: [`MK Sports ${version} on ${platform} found ESPN data it could not read:`, ...lines, '', 'This report contains only the app version and the checks above.'].join('\n'),
  };
}
