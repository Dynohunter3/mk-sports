/**
 * What the "My team" home-screen widget shows: the favourite team's live match, otherwise its next match
 * (with the AI's call and the last result), otherwise its last result. Runs without the app open (Android
 * calls the widget task), so it reads the saved settings and asks ESPN's team schedule directly (on the phone,
 * like the rest of the app). The AI's call comes from the predictions file the app last saved: no download.
 */
import { LEAGUE_BY_SLUG } from '@/data/leagues';
import { loadSavedRemote, remoteForTeams } from '@/data/remote';
import { matchProgress } from '@/lib/format';

export type Result = 'W' | 'D' | 'L';
export type WidgetTeam = { id: string | null; code: string; name: string; color: string; score: string | null; logo: string | null; fav: boolean };
export type WidgetMatch = {
  kind: 'live' | 'next' | 'last';
  matchId: string;
  competition: string;
  /** live: the clock ("63'", "HT"); next: "Today", "Tomorrow" or "Sat 13 Dec"; last: "Full time" */
  when: string;
  /** next: the kick-off time ("15:00") */
  time: string | null;
  /** live football: how far the match has gone, 0 to 1 */
  progress: number | null;
  home: WidgetTeam;
  away: WidgetTeam;
  /** last: your team's result */
  result: Result | null;
  /** next: the previous result, e.g. "NEW 2–2 ARS", with your team's result (and the full names, for TalkBack) */
  last: { text: string; result: Result | null; spoken?: string } | null;
  /** next: the day in full, for TalkBack ("Saturday 12 December") */
  day?: string;
  /** next: the published model's call, e.g. { text: "ARS win", pct: 58, team: "Arsenal" } (team: null for a draw) */
  ai: { text: string; pct: number; team?: string | null } | null;
  /** when the widget was drawn ("14:05") */
  updated: string;
};
export type WidgetState = { kind: 'none'; reason: 'no_team' | 'unsupported' | 'offline'; updated: string } | WidgetMatch;

const SITE = 'https://site.api.espn.com/apis/site/v2/sports';
/** "c8102e" or "#C8102E" as "#c8102e"; anything else null */
const hex = (c: unknown) => (typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c) ? `#${c.replace('#', '')}` : null);
const OTHER = '#334155';
const clock = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** ESPN's resizer, so the widget downloads a 96 px crest instead of the 500 px original. */
export function smallLogo(url: unknown): string | null {
  if (typeof url !== 'string' || !/^https:\/\//.test(url)) return null;
  const m = /^https:\/\/a\.espncdn\.com(\/i\/[^?#]+\.(?:png|jpg|jpeg))/i.exec(url);
  return m ? `https://a.espncdn.com/combiner/i?img=${m[1]}&w=96&h=96` : url;
}

function teamOf(c: any, favId: string | null, favColor: string | null): WidgetTeam {
  const score = c?.score && typeof c.score === 'object' ? c.score.displayValue : c?.score;
  const id = c?.team?.id != null ? String(c.team.id) : null;
  const fav = !!favId && id === favId;
  return {
    id,
    code: String(c?.team?.abbreviation ?? c?.team?.shortDisplayName ?? '???').toUpperCase().slice(0, 4),
    name: String(c?.team?.shortDisplayName ?? c?.team?.displayName ?? ''),
    // your team: the colour the app saved for it (the one the app uses everywhere; ESPN's team schedule usually
    // leaves colours out, which left the card slate grey in 2.14.0); the other side: ESPN's colour, or slate
    color: (fav ? favColor : null) ?? hex(c?.team?.color) ?? OTHER,
    score: score === undefined || score === null || score === '' ? null : String(score),
    logo: smallLogo(c?.team?.logo ?? c?.team?.logos?.[0]?.href),
    fav,
  };
}

function dayLabel(iso: string, now: Date) {
  const d = new Date(iso);
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (d.toDateString() === new Date(now.getTime() + 86400000).toDateString()) return 'Tomorrow';
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

function spokenDay(iso: string, now: Date) {
  const short = dayLabel(iso, now);
  return short === 'Today' || short === 'Tomorrow' ? short.toLowerCase() : new Date(iso).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Your team's result in a finished match (null if it isn't one of the two sides or a score is missing). */
export function resultFor(home: WidgetTeam, away: WidgetTeam): Result | null {
  const h = Number(home.score);
  const a = Number(away.score);
  if (home.score === null || away.score === null || !Number.isFinite(h) || !Number.isFinite(a)) return null;
  const mine = home.fav ? h - a : away.fav ? a - h : null;
  if (mine === null) return null;
  return mine > 0 ? 'W' : mine < 0 ? 'L' : 'D';
}

type Sides = { home: WidgetTeam; away: WidgetTeam };
const sides = (e: any, favId: string | null, favColor: string | null): Sides => {
  const c = e.competitions[0];
  return {
    home: teamOf(c.competitors.find((x: any) => x.homeAway === 'home'), favId, favColor),
    away: teamOf(c.competitors.find((x: any) => x.homeAway === 'away'), favId, favColor),
  };
};

/** Build the state from the two schedule responses (results newest first, fixtures soonest first). Exported for tests. */
export function stateFrom(results: any, fixtures: any, league: string, teamColor: string | null, now = new Date(), favId: string | null = null): WidgetState {
  const favColor = hex(teamColor);
  const all = [...(fixtures?.events ?? []), ...(results?.events ?? [])];
  const st = (e: any) => e?.competitions?.[0]?.status?.type?.state;
  const lg = LEAGUE_BY_SLUG[league];
  const base = (e: any, kind: WidgetMatch['kind'], s: Sides): WidgetMatch => ({
    kind,
    matchId: `${league}~${e.id}`,
    competition: lg?.shortName ?? league,
    when: '',
    time: null,
    progress: null,
    ...s,
    result: null,
    last: null,
    ai: null,
    updated: clock(now),
  });
  const live = all.find((e) => st(e) === 'in');
  if (live) {
    const c = live.competitions[0];
    const shown = c?.status?.type?.shortDetail ?? c?.status?.displayClock ?? 'Live';
    return { ...base(live, 'live', sides(live, favId, favColor)), when: shown, progress: matchProgress(lg?.sport ?? '', c?.status?.displayClock ?? shown) };
  }
  const lastE = (results?.events ?? []).find((e: any) => st(e) === 'post');
  const lastS = lastE ? sides(lastE, favId, favColor) : null;
  const next = (fixtures?.events ?? []).find((e: any) => st(e) === 'pre');
  if (next) {
    return {
      ...base(next, 'next', sides(next, favId, favColor)),
      when: dayLabel(next.date, now),
      day: spokenDay(next.date, now),
      time: clock(new Date(next.date)),
      last: lastS
        ? {
            text: `${lastS.home.code} ${lastS.home.score ?? ''}–${lastS.away.score ?? ''} ${lastS.away.code}`,
            result: resultFor(lastS.home, lastS.away),
            spoken: `${lastS.home.name || lastS.home.code} ${lastS.home.score ?? ''}, ${lastS.away.name || lastS.away.code} ${lastS.away.score ?? ''}`,
          }
        : null,
    };
  }
  if (lastE && lastS) return { ...base(lastE, 'last', lastS), when: 'Full time', result: resultFor(lastS.home, lastS.away) };
  return { kind: 'none', reason: 'offline', updated: clock(now) };
}

/** The model's call for the next match, from the app's saved predictions file (football only). */
async function aiFor(s: WidgetMatch, league: string, start: string): Promise<WidgetMatch['ai']> {
  if (s.kind !== 'next' || LEAGUE_BY_SLUG[league]?.sport !== 'football') return null;
  if (!(await loadSavedRemote().catch(() => false))) return null;
  const m = remoteForTeams(league, start, [s.home.name, s.home.code], [s.away.name, s.away.code]);
  if (!m) return null;
  const pick = m.call?.pick ?? (['home', 'draw', 'away'] as const).reduce((a, b) => (m.p[b] > m.p[a] ? b : a), 'home' as 'home' | 'draw' | 'away');
  const pct = Math.round((m.call?.pick_probability ?? m.p[pick]) * 100);
  const side = pick === 'draw' ? null : pick === 'home' ? s.home : s.away;
  return { text: side ? `${side.code} win` : 'Draw', pct, team: side ? side.name || side.code : null };
}

/** `team`: the widget's own team (see teams.ts); without one, your team from the app's settings. */
export async function loadWidgetState(prefs: any, now = new Date(), team?: { id: string; color?: string; leagues?: string[] } | null): Promise<WidgetState> {
  const updated = clock(now);
  const fav = team ?? prefs?.favoriteTeam;
  if (!fav?.id) return { kind: 'none', reason: 'no_team', updated };
  const espnId = String(fav.id).split(':').pop() ?? null;
  const league = (fav.leagues ?? []).find((l: string) => LEAGUE_BY_SLUG[l]?.format === 'match') as string | undefined;
  const lg = league ? LEAGUE_BY_SLUG[league] : null;
  if (!lg || !espnId) return { kind: 'none', reason: 'unsupported', updated };
  const url = (q: string) => `${SITE}/${lg.espnSport}/${lg.slug}/teams/${espnId}/schedule${q}`;
  try {
    const [r, f] = await Promise.all([fetch(url('')).then((x) => x.json()), fetch(url('?fixture=true')).then((x) => x.json())]);
    const s = stateFrom(r, f, lg.slug, fav.color ?? null, now, espnId);
    if (s.kind === 'next') {
      const start = (f?.events ?? []).find((e: any) => `${lg.slug}~${e.id}` === s.matchId)?.date;
      if (start) s.ai = await aiFor(s, lg.slug, start).catch(() => null);
    }
    return s;
  } catch {
    return { kind: 'none', reason: 'offline', updated };
  }
}
