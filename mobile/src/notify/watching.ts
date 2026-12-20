/**
 * Which matches alerts watch, in one place for the on-phone alerts (notifications.ts), live tracking, the kick-off
 * wake-ups and the server's kick-off and result alerts (live/useLive.ts):
 *  - every match of My team,
 *  - every match of the teams followed with the bell on their page (no need to follow each match),
 *  - single matches followed with the bell on the match page,
 *  - matches you've picked (on-phone alerts only).
 * Pure: no React Native, so it is tested with the rest of the rules.
 */
import type { FavouriteTeam } from '@/state/prefs';

/** The most teams that can be followed (each adds its competitions to every check). */
export const MAX_FOLLOWED_TEAMS = 20;

type Ev = { id: string; home: { id: string }; away: { id: string } };
type WatchPrefs = { favoriteTeam: FavouriteTeam | null; followedTeams?: FavouriteTeam[] | null; followed?: string[] | null };

/** My team first, then the followed teams (each once). */
export function alertTeams(p: WatchPrefs): FavouriteTeam[] {
  const out: FavouriteTeam[] = [];
  for (const t of [p.favoriteTeam, ...(p.followedTeams ?? [])]) if (t && !out.some((x) => x.id === t.id)) out.push(t);
  return out;
}

/** The competitions to check and a test for watched matches. `pickIds`: matches with a pick (on-phone alerts). */
export function watchList(p: WatchPrefs, pickIds: Iterable<string> = [], pickLeagues: Iterable<string> = []) {
  const teams = alertTeams(p);
  const teamIds = new Set(teams.map((t) => t.id));
  const matchIds = new Set([...(p.followed ?? []), ...pickIds]);
  const leagues = new Set<string>([...teams.flatMap((t) => t.leagues), ...(p.followed ?? []).map((id) => id.split('~')[0]), ...pickLeagues]);
  const watched = (ev: Ev) => teamIds.has(ev.home.id) || teamIds.has(ev.away.id) || matchIds.has(ev.id);
  return { leagues, watched, teamIds };
}

/** Is this team followed (or My team)? */
export const followsTeam = (p: WatchPrefs, id: string) => alertTeams(p).some((t) => t.id === id);

/** Follow or unfollow a team: returns the new list (newest first, at most MAX_FOLLOWED_TEAMS). */
export function toggleTeam(list: FavouriteTeam[] | null | undefined, team: FavouriteTeam): FavouriteTeam[] {
  const cur = list ?? [];
  if (cur.some((t) => t.id === team.id)) return cur.filter((t) => t.id !== team.id);
  return [team, ...cur].slice(0, MAX_FOLLOWED_TEAMS);
}

/** A key that changes when the watched set changes (to restart checks). */
export const watchKey = (p: WatchPrefs) => `${alertTeams(p).map((t) => `${t.id}:${t.leagues.join('+')}`).join(',')}|${(p.followed ?? []).length}`;
