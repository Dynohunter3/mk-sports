/**
 * On-device implementation of the MK Sports API. Screens call the same paths as with the
 * server (`/feed`, `/matches`, `/matches/:id`, ...); here they are answered from live
 * public data (ESPN) plus the on-device models and pick game.
 */
import { ApiError, OfflineError } from '@/api/errors';
import type { LeagueVsBookmakers, SportVsBookmakers, TeamNews, TeamNewsSide } from '@/api/types';
import { argmax, Outcome, Probs, SOURCE_INFO, XG_MODEL } from '@/engine';
import { isProfilePhoto } from '@/lib/photo';
import { nbaZone, tableFromResults, zoneOf } from './tables';

import { clubEloFixtures } from './clubelo';
import * as espn from './espn';
import type { SEvent, TeamInfo } from './espn';
import * as game from './game';
import * as sv from './survivor';
import * as pl from './pleagues';
import * as live from '../live/sync';
import { LiveError } from '../live/client';
import { type Compact, ensureSport, historyError, historyVersion, ingest, loadedHistory, onHistoryChange, sportMatches, sportReady, teamInfo } from './history';
import { get, SourceError } from './http';
import * as tn from './teamnews';
import * as centreApi from './centre';
import * as pm from './playermatch';
import { LEAGUE_BY_SLUG, LEAGUES, LeagueDef, MATCH_LEAGUES, SportSlug, SPORTS, sportOf } from './leagues';
import * as more from './more';
import { AccAgg, ensureRemoteLoaded, onRemoteChange, refreshRemote, remoteAccuracy, remoteCovers, remoteFile, RemoteMatch, remoteSource } from './remote';
import { DEVICE_TRACK, MODEL_DRAW_NOTE } from '../engine/calls';
import { backtest, bookFor, clearPredictionStores, fromRemote, getBacktest, onPredictionDataChange, PREDICTED_SPORTS, scheduleBacktest, FullPrediction, liveEvaluations, mini, predictEvent, preMatchSnapshot, registerTeams, scoreFinished, scorePrediction, snapshot, sourceStats, storesReady } from './predict';

const DAY = 86_400_000;
export const DISCLAIMER =
  'Predictions are for information and entertainment only and are not betting advice. The pick game is free to play: there are no real-money stakes or prizes.';

// ------------------------------------------------------------------ change notifications
const listeners = new Set<() => void>();
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
export function onLocalDataChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify() {
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    listeners.forEach((f) => f());
  }, 800);
}
onHistoryChange(notify);
onPredictionDataChange(notify);
onRemoteChange(notify); // a newer published predictions file refreshes open screens

// ------------------------------------------------------------------ fetching
const events = new Map<string, SEvent>(); // everything seen recently, by id
const liveLeagues = new Set<string>();
const seasons = new Map<string, string>();
const leagueErrors = new Map<string, string>();

async function afterFetch(slug: string, list: SEvent[]) {
  for (const e of list) events.set(e.id, e);
  registerTeams(list.flatMap((e) => [e.home, e.away]));
  if (list.some((e) => e.status === 'live')) liveLeagues.add(slug);
  else liveLeagues.delete(slug);
  ingest(slug, list);
  scoreFinished(list);
  if (await game.settle(list)) notify();
  if ((await sv.survivorSettle(list)).changed) notify();
}

async function fetchLeague(slug: string, from: number, to: number): Promise<SEvent[]> {
  const now = Date.now();
  const ttl = to < now - DAY ? 3600 : from > now + DAY ? 600 : liveLeagues.has(slug) ? 20 : 90;
  try {
    const sb = await espn.scoreboard(slug, new Date(from), new Date(to), ttl);
    if (sb.season) seasons.set(slug, sb.season);
    leagueErrors.delete(slug);
    await afterFetch(slug, sb.events);
    return sb.events;
  } catch (e) {
    leagueErrors.set(slug, e instanceof Error ? e.message : 'failed');
    throw e;
  }
}

/** Fetch several competitions; tolerate individual failures, fail only if all fail. */
async function fetchLeagues(slugs: string[], from: number, to: number): Promise<SEvent[]> {
  const res = await Promise.allSettled(slugs.map((s) => fetchLeague(s, from, to)));
  const ok = res.filter((r): r is PromiseFulfilledResult<SEvent[]> => r.status === 'fulfilled');
  if (!ok.length && res.length) {
    const err = (res[0] as PromiseRejectedResult).reason;
    if (err instanceof SourceError) throw new ApiError(502, 'source_unavailable', `Live data source unavailable (${err.message})`);
    throw new OfflineError("Can't reach the live data source");
  }
  return ok.flatMap((r) => r.value);
}

function warmSport(sport: SportSlug) {
  if (sportReady(sport)) return;
  // the backtest feeds the source weights and the accuracy page; it runs in the background
  ensureSport(sport).then(() => scheduleBacktest(sport));
}

// ------------------------------------------------------------------ payload builders
const teamMini = (t: TeamInfo) => ({ id: t.id, name: t.name, short_name: t.short, code: t.abbr, color: t.color, logo: t.logo ?? null });
const leagueMini = (slug: string) => ({ id: slug, slug, short_name: LEAGUE_BY_SLUG[slug]?.shortName ?? slug });

function myPick(id: string) {
  const p = game.gameState()?.picks[id];
  return p ? { pick: p.pick, home_score: p.home_score, away_score: p.away_score, status: p.status, points: p.points, banker: !!p.banker, probs: p.probs ?? null } : null;
}

function predictionFor(ev: SEvent): FullPrediction | null {
  if (ev.status !== 'scheduled') return null;
  if (!sportReady(ev.sport)) warmSport(ev.sport);
  const p = predictEvent(ev);
  if (p) snapshot(ev, p);
  return p;
}

function card(ev: SEvent, withPrediction = true) {
  const p = withPrediction ? predictionFor(ev) : null;
  return {
    id: ev.id,
    sport: ev.sport,
    league: leagueMini(ev.league),
    start_time: ev.start,
    status: ev.status,
    clock: ev.clock,
    round: ev.round,
    home: teamMini(ev.home),
    away: teamMini(ev.away),
    home_score: ev.homeScore,
    away_score: ev.awayScore,
    prediction: p ? mini(p) : null,
    my_pick: myPick(ev.id),
    locked: game.isLocked(ev),
    goals: ev.details
      .filter((d) => d.type === 'goal' || d.type === 'own_goal' || d.type === 'penalty_goal')
      .slice(0, 8)
      .map((d) => ({ side: d.side, player: d.player, clock: d.clock, type: d.type })),
  };
}

function leagueOut(l: LeagueDef) {
  return { id: l.slug, slug: l.slug, sport: l.sport, name: l.name, short_name: l.shortName, country: l.country, region: l.region, kind: l.kind, format: l.format, is_featured: l.featured, is_active: true, season: seasons.get(l.slug) ?? null, theme: l.theme, has_leaders: !!l.leaders };
}

function sportOut(s: (typeof SPORTS)[number]) {
  return { id: s.slug, slug: s.slug, name: s.name, color: s.color, icon: s.icon, has_draws: s.hasDraws, score_unit: s.scoreUnit, tier: s.tier, is_active: s.active, predictions: s.predictions, scoring: s.scoring, max_score: s.maxScore, stepper: s.stepper, phase: s.active ? null : s.tier === 1 ? 2 : 3 };
}

function histEvent(sport: SportSlug, m: ReturnType<typeof sportMatches>[number]): SEvent | null {
  const h = teamInfo(sport, m.home);
  const a = teamInfo(sport, m.away);
  if (!h || !a) return null;
  return {
    id: espn.makeEventId(m.league, m.espnId),
    espnId: m.espnId,
    league: m.league,
    sport,
    start: m.date.toISOString(),
    status: 'finished',
    clock: 'FT',
    home: h,
    away: a,
    homeScore: m.homeScore,
    awayScore: m.awayScore,
    venue: null,
    neutral: m.neutral,
    round: null,
    details: [],
    quarters: null,
    market: m.market,
    preseason: false,
  };
}

/** A team as a form or fixture strip shows it: crest and three-letter code (null when no competition lists it). */
function opponentMini(sport: SportSlug, teamId: string) {
  const t = teamInfo(sport, teamId.split(':')[1] ?? teamId);
  return t ? { id: t.id, code: t.abbr, short_name: t.short, logo: t.logo ?? null, color: t.color } : null;
}

function formGames(sport: SportSlug, teamId: string, before?: number) {
  const entry = bookFor(sport, before);
  if (!entry) return [];
  return entry.book
    .teamState(teamId)
    .recent.slice(0, 5)
    .map((r, i) => {
      const opp = opponentMini(sport, r.opponent);
      return {
        match_id: `${teamId}-${i}`,
        date: r.date.toISOString(),
        opponent: opp?.short_name ?? r.opponent,
        opponent_team: opp,
        home: r.isHome,
        score: r.isHome ? `${r.scored}-${r.conceded}` : `${r.conceded}-${r.scored}`,
        result: r.result,
      };
    });
}

/**
 * Each side's next matches in this match's competition (up to five, over the next 60 days), for the form card's
 * Upcoming view. Cup and European ties in other competitions aren't included.
 */
async function nextFixtures(id: string) {
  const ids = espn.splitEventId(id);
  if (!ids || !LEAGUE_BY_SLUG[ids.league]) throw new ApiError(404, 'not_found', 'Match not found');
  let ev = events.get(id);
  if (!ev) {
    const sum = await espn.summary(id, 300).catch(() => null);
    if (!sum?.event) throw new OfflineError("Can't reach the live data source");
    ev = sum.event;
  }
  const from = Date.parse(ev.start);
  const evs = await fetchLeagues([ev.league], from, from + 60 * DAY);
  const after = [...new Map(evs.map((e) => [e.id, e])).values()].filter((e) => e.id !== id && Date.parse(e.start) > from && (e.status === 'scheduled' || e.status === 'live')).sort((a, b) => a.start.localeCompare(b.start));
  const side = (teamId: string) =>
    after
      .filter((e) => e.home.id === teamId || e.away.id === teamId)
      .slice(0, 5)
      .map((e) => {
        const home = e.home.id === teamId;
        const o = home ? e.away : e.home;
        return { match_id: e.id, date: e.start, opponent: o.short, opponent_team: { id: o.id, code: o.abbr, short_name: o.short, logo: o.logo ?? teamInfo(e.sport, o.espnId)?.logo ?? null, color: o.color }, home, status: e.status };
      });
  return { competition: LEAGUE_BY_SLUG[ev.league].shortName, home: side(ev.home.id), away: side(ev.away.id) };
}

function parseQuery(path: string): [string, URLSearchParams] {
  const i = path.indexOf('?');
  return i < 0 ? [path, new URLSearchParams()] : [path.slice(0, i), new URLSearchParams(path.slice(i + 1))];
}

const idsParam = (q: URLSearchParams, k: string) => (q.get(k) ?? '').split(',').filter(Boolean);

function localDayBounds(dateStr: string): [number, number] {
  const [y, m, d] = dateStr.split('-').map(Number);
  const start = new Date(y, m - 1, d).getTime();
  return [start, start + DAY];
}

// ------------------------------------------------------------------ handlers
async function feed(q: URLSearchParams) {
  const favSports = idsParam(q, 'sports');
  const favLeagues = idsParam(q, 'leagues').filter((l) => LEAGUE_BY_SLUG[l]?.format === 'match');
  const favTeams = new Set(idsParam(q, 'teams'));
  const myTeam = q.get('team');
  if (myTeam) favTeams.add(myTeam);
  const only = q.get('league');
  // what to download: one competition (league chip), else the favourites, else the featured ones
  const leagues: LeagueDef[] = only
    ? [LEAGUE_BY_SLUG[only]].filter((l) => l && l.format === 'match')
    : favLeagues.length
      ? favLeagues.map((l) => LEAGUE_BY_SLUG[l])
      : MATCH_LEAGUES.filter((l) => l.featured && (!favSports.length || favSports.includes(l.sport)));
  if (!leagues.length) leagues.push(...MATCH_LEAGUES.filter((l) => l.featured));
  const now = Date.now();
  const startToday = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
  const all = await fetchLeagues(
    leagues.map((l) => l.slug),
    now - 2 * DAY,
    now + 4 * DAY,
  );
  const interestLeagues = new Set(only ? [only] : favLeagues.length || favTeams.size ? favLeagues : leagues.map((l) => l.slug));
  const interest = (e: SEvent) => interestLeagues.has(e.league) || favTeams.has(e.home.id) || favTeams.has(e.away.id);
  const byTime = (a: SEvent, b: SEvent) => a.start.localeCompare(b.start);
  const seen = new Set<string>();
  const sections: { key: string; title: string; items: ReturnType<typeof card>[] }[] = [];
  const add = (key: string, title: string, list: SEvent[], limit: number) => {
    const fresh = list.filter((e) => !seen.has(e.id)).slice(0, limit);
    fresh.forEach((e) => seen.add(e.id));
    if (fresh.length) sections.push({ key, title, items: fresh.map((e) => card(e)) });
  };
  if (myTeam) {
    const mine = all.filter((e) => e.home.id === myTeam || e.away.id === myTeam);
    const liveMine = mine.filter((e) => e.status === 'live');
    const next = mine.filter((e) => e.status === 'scheduled').sort(byTime)[0];
    const last = mine.filter((e) => e.status === 'finished').sort((a, b) => b.start.localeCompare(a.start))[0];
    add('my_team', 'Your team', [...liveMine, ...(next ? [next] : []), ...(last ? [last] : [])], 3);
  }
  const live = all.filter((e) => e.status === 'live').sort((a, b) => Number(interest(b)) - Number(interest(a)) || byTime(a, b));
  add('live', 'Live now', live, 12);
  if (favTeams.size) add('my_teams', 'Your teams', all.filter((e) => (favTeams.has(e.home.id) || favTeams.has(e.away.id)) && e.status === 'scheduled' && Date.parse(e.start) < now + 7 * DAY).sort(byTime), 8);
  const endToday = startToday + DAY;
  add('today', 'Today', all.filter((e) => interest(e) && e.status === 'scheduled' && Date.parse(e.start) >= startToday && Date.parse(e.start) < endToday).sort(byTime), 20);
  const soon = all.filter((e) => e.status === 'scheduled' && Date.parse(e.start) > now && Date.parse(e.start) < now + 2 * DAY);
  const scored = soon
    .map((e) => ({ e, p: predictionFor(e) }))
    .filter((x) => x.p)
    .sort((x, y) => Math.max(y.p!.probabilities.home ?? 0, y.p!.probabilities.away ?? 0) - Math.max(x.p!.probabilities.home ?? 0, x.p!.probabilities.away ?? 0));
  add('top_predictions', 'Most confident predictions', scored.map((x) => x.e), 5);
  add('upcoming', 'Coming up', all.filter((e) => interest(e) && e.status === 'scheduled' && Date.parse(e.start) >= endToday).sort(byTime), 15);
  add('results', 'Latest results', all.filter((e) => interest(e) && e.status === 'finished').sort((a, b) => b.start.localeCompare(a.start)), 10);
  const st = await game.loadGame();
  const sportsInFeed = new Set(all.map((e) => e.sport));
  return {
    personalised: !!(favSports.length || favLeagues.length || favTeams.size),
    open_picks: Object.values(st.picks).filter((p) => p.status === 'pending').length,
    predictions_loading: [...sportsInFeed].some((s) => !sportReady(s)),
    unavailable: [...leagueErrors.keys()].filter((s) => leagues.some((l) => l.slug === s)).map((s) => LEAGUE_BY_SLUG[s].shortName),
    sections,
  };
}

let fixtureBudgetMs = 20000;
/** Tests only. */
export function setFixtureBudgetForTests(ms: number) {
  fixtureBudgetMs = ms;
}

/** The model's live record: graded predictions (the last one before kick-off), from the published tracker. */
function modelRecord() {
  const a = remoteAccuracy();
  return { last_7_days: a?.live.last_7_days ?? null, last_30_days: a?.live.last_30_days ?? null, graded: a?.live.overall.n ?? 0, generated_at: a?.generated_at ?? null };
}

/** A card for a published prediction when its fixture can't be loaded from the live source. */
function offlineCard(m: RemoteMatch) {
  const team = (t: RemoteMatch['home']): TeamInfo => ({ id: t.id, espnId: t.id, name: t.name, short: t.name, abbr: t.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(), color: '#334155', logo: null });
  const ev: SEvent = {
    id: `offline~${m.match_id}`, espnId: m.match_id, league: m.competition, sport: 'football', start: m.kickoff, status: 'scheduled', clock: null,
    home: team(m.home), away: team(m.away), homeScore: null, awayScore: null, venue: null, neutral: false, round: null, details: [], quarters: null, market: null, preseason: false,
  };
  return { ...card(ev, false), prediction: mini(fromRemote(ev, m)), locked: true, offline: true };
}

/** Football competitions on the Predictions screen: the leagues, plus the Champions and Europa League. */
const PREDICTION_LEAGUES = MATCH_LEAGUES.filter((l) => l.sport === 'football' && (l.kind === 'league' || l.slug === 'uefa.champions' || l.slug === 'uefa.europa')).map((l) => l.slug);

/** Every upcoming football prediction for the next few days, with the call, its strength and the safer call. */
async function predictionsList(q: URLSearchParams) {
  const days = Math.min(10, Math.max(1, Number(q.get('days') ?? 7) || 7));
  const now = Date.now();
  let items: ReturnType<typeof card>[];
  let offline = false;
  let slow = false;
  let all: SEvent[] | null = null;
  const fetched = fetchLeagues(PREDICTION_LEAGUES, now - DAY, now + (days + 1) * DAY);
  try {
    // a connection that hangs (weak signal, captive Wi-Fi) can take minutes to fail: after the budget, show the
    // published predictions and let the fixtures keep loading in the background for the next refresh
    const first = await Promise.race([fetched, new Promise<null>((r) => setTimeout(() => r(null), fixtureBudgetMs))]);
    if (first !== null) all = first;
    else if (remoteFile()) {
      slow = true;
      fetched.catch(() => undefined);
    } else all = await fetched;
  } catch (e) {
    if (!remoteFile()) throw e;
    offline = true;
  }
  if (all) {
    const upcoming = [...new Map(all.map((e) => [e.id, e])).values()]
      .filter((e) => e.status === 'scheduled' && Date.parse(e.start) > now - 3 * 3600 * 1000 && Date.parse(e.start) < now + days * DAY)
      .sort((a, b) => a.start.localeCompare(b.start));
    items = upcoming.map((e) => card(e)).filter((c) => c.prediction);
  } else {
    // fixtures can't be loaded (or are slow): list the published predictions themselves (built in or saved), so
    // the screen still works. Rows are marked so the app doesn't open a match page it can't load.
    const f = remoteFile()!;
    items = f.matches
      .filter((m) => remoteCovers(m.competition) && Date.parse(m.kickoff) > now - 3 * 3600 * 1000 && Date.parse(m.kickoff) < now + days * DAY)
      .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
      .map(offlineCard);
  }
  const counts = new Map<string, number>();
  for (const c of items) counts.set(c.league.id, (counts.get(c.league.id) ?? 0) + 1);
  const rec = remoteAccuracy()?.track_record;
  const f = remoteFile();
  return {
    days,
    offline: offline || slow,
    slow,
    results: { record: modelRecord(), items: (remoteAccuracy()?.live.recent ?? []).slice(0, 120) },
    items,
    leagues: PREDICTION_LEAGUES.filter((l) => counts.has(l)).map((l) => ({ slug: l, short_name: LEAGUE_BY_SLUG[l].shortName, n: counts.get(l)! })),
    model: f ? { version: f.model_version, generated_at: f.generated_at, source: remoteSource() } : null,
    // backtest hit rates of the published model (two seasons), and of the on-device engine for matches it predicts
    track: {
      model: rec
        ? {
            tiers: Object.fromEntries(Object.entries(rec.tiers).map(([k, v]) => [k, v?.hit_rate ?? null])),
            draw_calls: rec.draw_calls.hit_rate,
            draw_base_rate: rec.draw_calls.base_rate,
            safer: rec.double_chance.hit_rate,
            safer_strong: rec.double_chance.strong.hit_rate,
            draw_note: rec.draw_note?.ended_level ?? MODEL_DRAW_NOTE.drawn,
          }
        : null,
      device: { tiers: DEVICE_TRACK.tiers, safer: DEVICE_TRACK.safer, draw_note: DEVICE_TRACK.drawNote.drawn },
    },
    unavailable: [...leagueErrors.keys()].filter((s) => PREDICTION_LEAGUES.includes(s)).map((s) => LEAGUE_BY_SLUG[s].shortName),
  };
}

async function matches(q: URLSearchParams) {
  const sport = q.get('sport') as SportSlug | null;
  const leagueId = q.get('league_id');
  const teamId = q.get('team_id');
  const status = q.get('status');
  const order = q.get('order') === 'desc' ? 'desc' : 'asc';
  const limit = Math.min(100, Number(q.get('limit') ?? 30));
  const offset = Number(q.get('cursor') ?? 0) || 0;
  const teamSport = teamId ? (teamId.split(':')[0] as SportSlug) : null;
  const leagues = leagueId ? [leagueId] : (idsParam(q, 'leagues').length ? idsParam(q, 'leagues') : MATCH_LEAGUES.filter((l) => !(sport ?? teamSport) || l.sport === (sport ?? teamSport)).map((l) => l.slug)).filter((l) => LEAGUE_BY_SLUG[l]?.format === 'match');
  const now = Date.now();
  let from: number;
  let to: number;
  if (q.get('date')) [from, to] = localDayBounds(q.get('date')!);
  else {
    from = q.get('from') ? Date.parse(q.get('from')!) : status === 'finished' ? now - 30 * DAY : now - DAY;
    to = q.get('to') ? Date.parse(q.get('to')!) : status === 'finished' ? now : from + (teamId ? 24 : 30) * DAY;
  }
  let list: SEvent[] = [];
  const season = q.get('season') ? Number(q.get('season')) : null;
  if (season !== null && leagueId) {
    const { current } = await leagueSeasons(leagueId);
    if (season !== current) {
      const past = (await pastEvents(leagueId, season)).filter((e) => !teamId || e.home.id === teamId || e.away.id === teamId);
      past.sort((a, b) => (order === 'asc' ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start)));
      return { items: past.slice(offset, offset + limit).map((e) => card(e, false)), next_cursor: offset + limit < past.length ? String(offset + limit) : null };
    }
  }
  if (status === 'finished' && !q.get('date')) {
    // results come from the stored history (no extra download), plus anything from the last 2 days
    const sports = new Set(leagues.map((s) => LEAGUE_BY_SLUG[s].sport as SportSlug));
    for (const sp of sports) {
      if (!sportReady(sp)) await ensureSport(sp);
      for (const m of sportMatches(sp)) if (leagues.includes(m.league)) {
        const e = histEvent(sp, m);
        if (e) list.push(e);
      }
    }
    const recent = await fetchLeagues(leagues, now - 2 * DAY, now).catch(() => []);
    const ids = new Set(list.map((e) => e.id));
    list.push(...recent.filter((e) => e.status === 'finished' && !ids.has(e.id)));
  } else {
    // pad by a day each side: the source buckets dates in its own time zone
    list = (await fetchLeagues(leagues, from - DAY, to + DAY)).filter((e) => Date.parse(e.start) >= from && Date.parse(e.start) < to);
  }
  if (teamId) list = list.filter((e) => e.home.id === teamId || e.away.id === teamId);
  if (status) list = list.filter((e) => e.status === status);
  const uniq = [...new Map(list.map((e) => [e.id, e])).values()];
  uniq.sort((a, b) => (order === 'asc' ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start)));
  const page = uniq.slice(offset, offset + limit);
  return { items: page.map((e) => card(e)), next_cursor: offset + limit < uniq.length ? String(offset + limit) : null };
}

async function matchDetail(id: string) {
  const ids = espn.splitEventId(id);
  if (!ids || !LEAGUE_BY_SLUG[ids.league]) throw new ApiError(404, 'not_found', 'Match not found');
  const known = events.get(id);
  let extra: Awaited<ReturnType<typeof espn.summary>> | null = null;
  try {
    extra = await espn.summary(id, known ? tn.summaryTtl(known, 900) : 60);
  } catch (e) {
    if (!known) throw e instanceof SourceError ? new ApiError(502, 'source_unavailable', e.message) : new OfflineError();
  }
  const fresh = extra?.event ?? known!;
  if (!sportReady(fresh.sport)) await ensureSport(fresh.sport); // history also supplies short team names
  const better = (t: TeamInfo, k?: TeamInfo) => {
    const b = k && k.espnId === t.espnId ? k : teamInfo(fresh.sport, t.espnId) ?? t;
    return { ...b, logo: b.logo ?? t.logo ?? k?.logo ?? null }; // stored history may predate crests
  };
  const ev: SEvent = {
    ...fresh,
    home: better(fresh.home, known?.home),
    away: better(fresh.away, known?.away),
    venue: fresh.venue ?? known?.venue ?? null,
    round: fresh.round ?? known?.round ?? null,
    market: fresh.market ?? known?.market ?? null,
    details: espn.mergeDetails(fresh.details ?? [], known?.details ?? []), // goals from the newer copy, cards from both
  };
  await afterFetch(ev.league, [ev]);
  const sport = ev.sport;
  const started = ev.status !== 'scheduled';
  const kickoff = Date.parse(ev.start);
  const opts = { injuries: extra?.injuries ?? null, espnPredictor: extra?.predictor ?? null, before: started ? kickoff : undefined };
  const p = predictEvent(ev, opts);
  if (p && !started) snapshot(ev, p);
  if (p && started) {
    const snap = preMatchSnapshot(id);
    if (snap) p.trigger = 'pre-match (saved before kick-off)';
    if (ev.status === 'finished' && ev.homeScore !== null && ev.awayScore !== null) {
      // judged on the call that was shown (a draw call included), not only the most likely outcome
      const o = ev.homeScore > ev.awayScore ? 'home' : ev.homeScore < ev.awayScore ? 'away' : 'draw';
      p.correct = p.pick ? p.pick === o : scorePrediction(p.probabilities, ev.homeScore, ev.awayScore).correct;
    }
  }
  const lg = LEAGUE_BY_SLUG[ev.league];
  let table: Awaited<ReturnType<typeof standingsRows>> = [];
  try {
    table = await standingsRows(ev.league);
  } catch {
    table = [];
  }
  let h2h: { match_id: string; date: string; opponent: string; home: boolean; score: string; result: 'W' | 'D' | 'L' }[] = [];
  if (extra?.h2h?.length) {
    h2h = extra.h2h.slice(0, 5).map((g, i) => {
      const homeIsOurHome = g.homeEspnId === ev.home.espnId;
      const ours = homeIsOurHome ? g.homeScore! : g.awayScore!;
      const theirs = homeIsOurHome ? g.awayScore! : g.homeScore!;
      return { match_id: `h2h-${i}`, date: g.date, opponent: ev.away.short, home: homeIsOurHome, score: `${g.homeScore}-${g.awayScore}`, result: ours > theirs ? 'W' : ours < theirs ? 'L' : 'D' };
    });
  } else {
    const entry = bookFor(sport, started ? kickoff : undefined);
    h2h = (entry?.book.headToHead(ev.home.id, ev.away.id) ?? []).slice(0, 5).map((m, i) => {
      const homeIsOurHome = m.home === ev.home.id;
      const ours = homeIsOurHome ? m.homeScore : m.awayScore;
      const theirs = homeIsOurHome ? m.awayScore : m.homeScore;
      return { match_id: `h2h-${i}`, date: m.date.toISOString(), opponent: ev.away.short, home: homeIsOurHome, score: `${m.homeScore}-${m.awayScore}`, result: ours > theirs ? 'W' : ours < theirs ? 'L' : 'D' };
    });
  }
  const entry = bookFor(sport, started ? kickoff : undefined);
  const rating = (t: TeamInfo) => {
    if (!entry) return null;
    const s = entry.book.teamState(t.id);
    return { elo: Math.round(s.elo), attack: sport === 'football' ? s.attack : null, defence: sport === 'football' ? s.defence : null, points_for: s.pointsFor, points_against: s.pointsAgainst, games: s.games, form: s.recent.slice(0, 5).map((r) => r.result).join('') };
  };
  const sp = sportOf(sport)!;
  return {
    ...card(ev, false),
    prediction: p ? mini(p) : null,
    venue: ev.venue,
    neutral: ev.neutral,
    score_detail: ev.quarters ? { quarters: ev.quarters } : {},
    events: ev.details.map((d) => ({ type: d.type, minute: d.minute, clock: d.clock, side: d.side, player: d.player })),
    prediction_full: p,
    form: { home: formGames(sport, ev.home.id, started ? kickoff : undefined), away: formGames(sport, ev.away.id, started ? kickoff : undefined) },
    head_to_head: h2h,
    standings: table,
    injuries: extra?.injuries ?? { home: [], away: [] },
    injuries_available: !!extra?.injuries,
    ratings: { home: rating(ev.home), away: rating(ev.away) },
    scoring: sp.scoring,
    has_draws: sp.hasDraws,
    score_unit: sp.scoreUnit,
    league_name: lg.name,
    attendance: extra?.attendance ?? null,
  };
}

// ------------------------------------------------------------------ past seasons
/** Football competitions offer past seasons: their tables, results and player stats. */
const hasSeasons = (slug: string) => LEAGUE_BY_SLUG[slug]?.sport === 'football' && LEAGUE_BY_SLUG[slug]?.format === 'match';
const MAX_SEASONS = 20;

/** The seasons ESPN keeps for a competition (newest first, the current one included), from its current table. */
async function leagueSeasons(slug: string) {
  if (!LEAGUE_BY_SLUG[slug]) throw new ApiError(404, 'not_found', 'League not found');
  if (!hasSeasons(slug)) return { current: null, seasons: [] };
  const r = await espn.standingsFor(slug, null);
  const list = (r?.seasons ?? []).filter((x) => x.start && x.end).slice(0, MAX_SEASONS);
  return { current: r?.year ?? list[0]?.year ?? null, seasons: list.map((x) => ({ year: x.year, label: x.label, start: x.start, end: x.end, has_table: x.hasTable })) };
}

async function seasonOf(slug: string, year: number) {
  const s = (await leagueSeasons(slug)).seasons.find((x) => x.year === year);
  if (!s) throw new ApiError(404, 'not_found', 'Season not found');
  return s;
}

/** A past season's finished matches (not added to the app's own history, and never predicted). */
async function pastEvents(slug: string, year: number) {
  const s = await seasonOf(slug, year);
  const list = await espn.seasonEvents(slug, s.start!, s.end!);
  return list.filter((e) => e.status === 'finished' && e.homeScore !== null && e.awayScore !== null && !e.preseason);
}

/**
 * A past season's table: ESPN's own (with its deductions and places). If ESPN has none for that season, a league's
 * table is worked out from the season's results, and its rows say so (`from_results`).
 */
async function pastStandings(slug: string, year: number) {
  const r = await espn.standingsFor(slug, year);
  if (r?.rows.length) return r.rows.map((row) => rowOut(slug, row, ''));
  const lg = LEAGUE_BY_SLUG[slug];
  if (lg.kind !== 'league' || slug === 'usa.1') return []; // cups and conference leagues: no single table from results
  const evs = await pastEvents(slug, year);
  const teams = new Map<string, TeamInfo>();
  for (const e of evs) {
    teams.set(e.home.espnId, e.home);
    teams.set(e.away.espnId, e.away);
  }
  const table = tableFromResults(
    evs.map((e) => [e.espnId, Date.parse(e.start), e.home.espnId, e.away.espnId, e.homeScore!, e.awayScore!, 0] as Compact),
    { from: 0 },
  );
  return table.map((x, i) => ({
    position: i + 1,
    group: null,
    team: teamMini(teams.get(x.id)!),
    played: x.played,
    won: x.won,
    drawn: x.drawn,
    lost: x.lost,
    points_for: x.gf,
    points_against: x.ga,
    points: x.points,
    ot_losses: null,
    win_pct: null,
    games_behind: null,
    streak: null,
    note: null,
    zone: null,
    deduction: null,
    form: '',
    from_results: true,
  }));
}

async function seasonStandings(slug: string, year: number) {
  const { current } = await leagueSeasons(slug);
  return year === current ? standingsRows(slug) : pastStandings(slug, year);
}

async function standingsRows(slug: string) {
  const rows = await espn.standings(slug);
  const sport = LEAGUE_BY_SLUG[slug].sport as SportSlug;
  const entry = bookFor(sport);
  return rows.map((r) => rowOut(slug, r, entry ? entry.book.teamState(r.team.id).recent.slice(0, 5).map((x) => x.result).join('') : ''));
}

function rowOut(slug: string, r: espn.StandingRowRaw, form: string) {
  return {
    position: r.position,
    group: r.group,
    team: teamMini(r.team),
    played: r.played,
    won: r.won,
    drawn: r.drawn,
    lost: r.lost,
    points_for: r.pf,
    points_against: r.pa,
    points: r.points,
    ot_losses: r.otLosses,
    win_pct: r.winPct,
    games_behind: r.gamesBehind,
    streak: r.streak,
    note: r.note,
    zone: zoneOf(r.note, r.noteColor) ?? (slug === 'nba' ? nbaZone(r.position) : null),
    deduction: r.deductions,
    form,
  };
}

async function teamsSearch(q: URLSearchParams) {
  const search = (q.get('search') ?? '').toLowerCase();
  const sport = q.get('sport');
  const leagueId = q.get('league_id');
  const limit = Number(q.get('limit') ?? 30);
  const slugs = leagueId ? [leagueId] : MATCH_LEAGUES.filter((l) => !sport || l.sport === sport).map((l) => l.slug);
  const lists = await Promise.allSettled(slugs.map((s) => espn.teams(s)));
  const seen = new Map<string, TeamInfo>();
  const leaguesByTeam = new Map<string, string[]>();
  lists.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    for (const t of r.value) {
      seen.set(t.id, t);
      leaguesByTeam.set(t.id, [...(leaguesByTeam.get(t.id) ?? []), slugs[i]]);
    }
  });
  if (!seen.size && lists.length && lists.every((r) => r.status === 'rejected')) throw new OfflineError("Can't reach the live data source");
  let out = [...seen.values()];
  if (search) out = out.filter((t) => t.name.toLowerCase().includes(search) || t.short.toLowerCase().includes(search) || t.abbr.toLowerCase() === search);
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out.slice(0, limit).map((t) => {
    const sp = t.id.split(':')[0] as SportSlug;
    const s = bookFor(sp)?.book.teamState(t.id);
    return { ...teamMini(t), sport: sp, country: null, venue_name: null, venue_city: null, elo: s && s.games ? Math.round(s.elo) : null, form: s ? s.recent.slice(0, 5).map((r) => r.result).join('') : null, leagues: leaguesByTeam.get(t.id) ?? [] };
  });
}

async function me() {
  const st = await game.loadGame();
  return {
    id: 'device',
    display_name: st.profile.display_name,
    avatar: st.profile.avatar ?? '⚽',
    photo: isProfilePhoto(st.profile.photo) ? st.profile.photo : null,
    email: null,
    phone: null,
    country: st.profile.country,
    auth_provider: 'device',
    consented: !!st.profile.consented_at,
    marketing_opt_in: false,
    onboarded: true,
    notification_prefs: {},
    favourites: { sports: [], leagues: [], teams: [] },
    stats: game.stats(st),
    badges: game.BADGES.map((b) => ({ ...b, awarded_at: st.badges[b.slug] ?? null })),
    created_at: st.profile.created_at,
  };
}

// ------------------------------------------------------------------ private leagues
/** My score card for private leagues, from the game on this phone. */
async function myCard(): Promise<pl.Card> {
  const st = await game.loadGame();
  const s = game.stats(st);
  const pts = game.pointsByPeriod(st);
  const wk = pts.weeks.find((w) => w.key === pts.current_week);
  const prevKey = game.weekKey(new Date(Date.now() - 7 * DAY));
  const prev = pts.weeks.find((w) => w.key === prevKey);
  return {
    id: st.profile.member_id ?? 'unknown0000',
    name: st.profile.display_name === 'You' ? 'Player' : st.profile.display_name,
    avatar: st.profile.avatar ?? '⚽',
    points: s.total_points,
    week: wk?.points ?? 0,
    wk: pts.current_week,
    correct: s.picks_correct,
    settled: s.picks_settled,
    streak: s.current_streak,
    at: Math.floor(Date.now() / 1000),
    pw: prev?.points ?? 0,
    pwk: prevKey,
    ...sv.cardFields(st.survivor),
  };
}

async function privateLeagues() {
  const me = await myCard();
  await pl.refreshMine(me);
  // live leagues: sync in the background (never holds up the screen); a changed table refreshes it
  live.syncLeagues(me).then((changed) => changed && notify()).catch(() => undefined);
  const list = await pl.leagues();
  return {
    me,
    week: me.wk,
    live: { available: live.liveAvailable(), active: await live.liveActive() },
    leagues: list.map((l) => {
      const season = pl.table(Object.values(l.members), me.wk, 'season');
      const cards = Object.values(l.members);
      const lastWeek = me.pwk ?? game.weekKey(new Date(Date.now() - 7 * DAY));
      return {
        code: l.code, name: l.name, created_at: l.created_at, live: !!l.live, synced_at: l.synced_at ?? null,
        members: season, week_table: pl.table(cards, me.wk, 'week'), my_rank: season.find((r) => r.id === me.id)?.rank ?? null,
        awards: { last_week: { week: lastWeek, items: pl.weeklyAwards(cards, lastWeek) }, this_week: { week: me.wk, items: pl.weeklyAwards(cards, me.wk, true) } },
      };
    }),
  };
}

async function shareLeague(code: string) {
  const me = await myCard();
  await pl.refreshMine(me);
  const l = (await pl.leagues()).find((x) => x.code === pl.normaliseCode(code));
  if (!l) throw new ApiError(404, 'not_found', 'League not found');
  // my fresh card first, then everyone else's latest
  const cards = [me, ...Object.values(l.members).filter((c) => c.id !== me.id).sort((a, b) => b.at - a.at)];
  const url = pl.linkFor(pl.encodeLeague(l, cards));
  const rank = pl.table(cards, me.wk).find((r) => r.id === me.id)?.rank;
  const how = l.live ? 'Tap to join (the table updates by itself)' : 'Tap to join or update the table';
  const text = `🏆 MK Sports league "${l.name}" (code ${l.code})\n${me.avatar} ${me.name}: ${me.points} pts${rank ? ` · #${rank} of ${cards.length}` : ''}\n${how}: ${url}\n\nFree to play, no money involved.`;
  return { url, text, code: l.code, name: l.name };
}

/** Live features run on the phone's own schedule too (app opened, every few minutes): sync the tables. */
export async function liveTick(force = false): Promise<void> {
  if (!(await live.liveActive())) return;
  const me = await myCard();
  await pl.refreshMine(me);
  if (await live.syncLeagues(me, force)) notify();
}

/** Server errors as the screens expect them. */
function liveError(e: unknown): never {
  if (e instanceof LiveError) throw e.status === 0 ? new OfflineError() : new ApiError(e.status >= 400 && e.status < 600 ? e.status : 500, e.code ?? 'live_error', e.message);
  throw e;
}

async function needConsent() {
  if (!live.liveAvailable()) throw new ApiError(503, 'unavailable', 'Live leagues are not available in this version');
  if (!(await live.hasConsent())) throw new ApiError(400, 'consent_needed', 'Turn on live leagues first');
}

/** Everything the game screens need: level, you vs the AI, streaks, badges, results to celebrate. */
async function gameSummary() {
  const st = await game.loadGame();
  const s = game.stats(st);
  const brief = (p: game.LocalPick) => ({
    match_id: p.matchId, sport: p.sport, league: p.league, kickoff: p.kickoff, home: p.homeName, away: p.awayName,
    home_code: p.homeCode, away_code: p.awayCode, home_color: p.homeColor, away_color: p.awayColor, home_logo: p.homeLogo ?? null, away_logo: p.awayLogo ?? null,
    pick: p.pick, ai_pick: p.ai_pick, status: p.status, points: p.points, final_score: p.final_score, exact_score: p.exact_score, banker: !!p.banker,
  });
  const settled = Object.values(st.picks).filter((p) => p.status !== 'pending').sort((a, b) => (b.settled_at ?? b.kickoff).localeCompare(a.settled_at ?? a.kickoff));
  return {
    consented: !!st.profile.consented_at,
    display_name: st.profile.display_name,
    level: game.levelFor(s.total_points),
    stats: s,
    vs_ai: game.vsAI(st),
    badges: game.BADGES.map((b) => ({ ...b, awarded_at: st.badges[b.slug] ?? null })),
    unseen: game.unseenResults(st).map(brief),
    recent: settled.slice(0, 12).map(brief),
    pending: Object.values(st.picks).filter((p) => p.status === 'pending').sort((a, b) => a.kickoff.localeCompare(b.kickoff)).map(brief),
    banker: (() => {
      const b = game.bankerOfWeek(st, game.weekKey(new Date()));
      return b ? brief(b) : null;
    })(),
    seasons: game.seasonArchive(st),
    probability: game.probabilityRecord(st),
    specials: Object.values(st.specials ?? {}).sort((a, b) => b.start.localeCompare(a.start)),
    recap: recapOut(game.seasonRecap(st)),
    week_report: game.weekReport(st),
  };
}

function recapOut(r: ReturnType<typeof game.seasonRecap>) {
  const b = r.best_pick;
  return {
    ...r,
    best_pick: b
      ? { match: `${b.pick.homeName} v ${b.pick.awayName}`, kickoff: b.pick.kickoff, pick: b.pick.pick, home: b.pick.homeName, away: b.pick.awayName, final_score: b.pick.final_score, points: b.pick.points, ai_chance: b.ai_chance, against_ai: b.against_ai }
      : null,
  };
}

// ------------------------------------------------------------------ F1 and tennis picks
let specialsTried = 0;
/** Settle F1 and tennis picks from ESPN's current scoreboards (at most every 10 minutes). */
async function settleSpecialPicks(force = false) {
  const st = await game.loadGame();
  const pending = Object.values(st.specials ?? {}).filter((x) => x.status === 'pending' && Date.parse(x.start) < Date.now());
  if (!pending.length || (!force && Date.now() - specialsTried < 10 * 60 * 1000)) return;
  specialsTried = Date.now();
  const results: game.SpecialResults = { f1: {}, tennis: {} };
  if (pending.some((x) => x.kind === 'f1')) {
    try {
      const board = await more.f1();
      for (const w of board.current) {
        const race = [...w.sessions].reverse().find((x) => /race/i.test(x.name)) ?? w.sessions[w.sessions.length - 1];
        if (race?.state === 'post' && race.results.length >= 3) results.f1![`f1:${w.id}`] = [race.results[0].driver, race.results[1].driver, race.results[2].driver];
      }
    } catch {
      // try again later
    }
  }
  for (const tour of ['atp', 'wta'] as const) {
    if (!pending.some((x) => x.kind === 'tennis' && x.tour === tour)) continue;
    try {
      const board = await more.tennis(tour);
      for (const m of board.matches) {
        if (m.state !== 'post') continue;
        const w = m.players[0].winner ? 0 : m.players[1].winner ? 1 : null;
        if (w === null) continue;
        const sets = Math.max(m.players[0].sets.filter((x) => x !== null).length, m.players[1].sets.filter((x) => x !== null).length);
        if (sets > 0) results.tennis![`tennis:${tour}:${m.id}`] = { winner: w, sets };
      }
    } catch {
      // try again later
    }
  }
  if (await game.settleSpecials(results)) notify();
}

async function myPicks(q: URLSearchParams) {
  const st = await game.loadGame();
  const status = q.get('status') ?? 'all';
  const limit = Number(q.get('limit') ?? 20);
  const offset = Number(q.get('cursor') ?? 0) || 0;
  const list = Object.values(st.picks)
    .filter((p) => status === 'all' || (status === 'pending' ? p.status === 'pending' : p.status !== 'pending'))
    .sort((a, b) => b.kickoff.localeCompare(a.kickoff));
  const page = list.slice(offset, offset + limit).map((p) => {
    const ev = events.get(p.matchId);
    const match = ev
      ? card(ev, false)
      : {
          id: p.matchId,
          sport: p.sport,
          league: leagueMini(p.league),
          start_time: p.kickoff,
          status: p.status === 'pending' ? 'scheduled' : p.status === 'void' ? 'cancelled' : 'finished',
          clock: p.final_score ? 'FT' : null,
          round: null,
          home: { id: `${p.matchId}-h`, name: p.homeName, short_name: p.homeName, code: p.homeCode, color: p.homeColor, logo: p.homeLogo ?? null },
          away: { id: `${p.matchId}-a`, name: p.awayName, short_name: p.awayName, code: p.awayCode, color: p.awayColor, logo: p.awayLogo ?? null },
          home_score: p.final_score?.[0] ?? null,
          away_score: p.final_score?.[1] ?? null,
          prediction: null,
          my_pick: null,
          locked: Date.parse(p.kickoff) <= Date.now(),
        };
    return { match, pick: { pick: p.pick, home_score: p.home_score, away_score: p.away_score, status: p.status, points: p.points }, created_at: p.created_at };
  });
  return { items: page, next_cursor: offset + limit < list.length ? String(offset + limit) : null };
}

/** Settle picks whose matches finished while the app was closed. */
// ------------------------------------------------------------------ Survivor (data/survivor.ts)
/** The model's win chances for Survivor (the same prediction the match card shows). */
const survivorChance: sv.ChanceFn = (ev) => {
  const p = predictionFor(ev);
  return p ? { home: p.probabilities.home ?? 0, away: p.probabilities.away ?? 0 } : null;
};

/** This week's football matches that haven't kicked off, from every competition with predictions. */
async function survivorWeek(now: number): Promise<SEvent[]> {
  const wk = sv.weekOf(now);
  const all = await fetchLeagues(PREDICTION_LEAGUES, now - 3 * 3600 * 1000, sv.weekEnd(wk));
  return [...new Map(all.map((e) => [e.id, e])).values()]
    .filter((e) => e.sport === 'football' && e.status === 'scheduled' && Date.parse(e.start) > now && sv.weekOf(e.start) === wk)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

/** The Survivor picker: this week's matches, each team's chance of winning, and the teams already used in this run. */
async function survivorOptions() {
  const now = Date.now();
  const list = await survivorWeek(now);
  const st = await game.loadGame();
  const run = st.survivor ? sv.currentRun(st.survivor) : null;
  const usedIn = new Map<string, string>();
  for (const p of run?.picks ?? []) if (p.status !== 'void' && p.week !== sv.weekOf(now)) usedIn.set(p.team.id, p.week);
  const items = list.map((e) => {
    const c = card(e);
    const ch = survivorChance(e);
    return { ...c, chance: ch, used: { home: usedIn.get(e.home.id) ?? null, away: usedIn.get(e.away.id) ?? null } };
  });
  const counts = new Map<string, number>();
  for (const c of items) counts.set(c.league.id, (counts.get(c.league.id) ?? 0) + 1);
  return {
    week: sv.weekOf(now),
    week_ends: new Date(sv.weekEnd(sv.weekOf(now))).toISOString(),
    items,
    leagues: PREDICTION_LEAGUES.filter((l) => counts.has(l)).map((l) => ({ slug: l, short_name: LEAGUE_BY_SLUG[l].shortName, n: counts.get(l)! })),
  };
}

export async function settlePending(): Promise<void> {
  const st = await game.loadGame();
  const pending = [
    ...Object.values(st.picks).filter((p) => p.status === 'pending'),
    ...sv.pendingPicks(), // Survivor: yours and the AI's
  ].filter((p) => Date.parse(p.kickoff) < Date.now());
  const byLeague = new Map<string, number[]>();
  for (const p of pending) byLeague.set(p.league, [...(byLeague.get(p.league) ?? []), Date.parse(p.kickoff)]);
  await Promise.allSettled([...byLeague.entries()].map(([slug, ts]) => fetchLeague(slug, Math.min(...ts) - DAY, Math.max(...ts) + DAY)));
}

/** Same rule as the pipeline (mkmodel.production.record_check), for files published before it existed. */
export function recordCheck(n: number, live: number | null, expected: number | null): import('@/api/types').RecordCheck {
  const MIN = 100;
  if (!expected || !n || live === null) return { status: 'no_data', n: n ?? 0, expected, band: null, min_n: MIN, message: 'No graded matches yet.' };
  const band = 1.96 * Math.sqrt((expected * (1 - expected)) / n);
  const range = `${((expected - band) * 100).toFixed(1)}–${((expected + band) * 100).toFixed(1)}%`;
  const status = n < MIN ? 'too_few' : live < expected - band ? 'below' : live > expected + band ? 'above' : 'within';
  const message =
    status === 'too_few'
      ? `${n} graded matches: chance alone moves the hit rate by about ±${Math.round(band * 100)} points, so it is too early to judge.`
      : `Live hit rate ${(live * 100).toFixed(1)}% over ${n} matches is ${status === 'within' ? 'within' : status} the tested range (${range}).`;
  return { status, n, live, expected, band, min_n: MIN, message };
}

const SPORT_ROW_LABEL: Partial<Record<SportSlug, string>> = { football: 'Football', basketball: 'NBA', 'ice-hockey': 'NHL', 'american-football': 'NFL', baseball: 'MLB' };

/**
 * One row per sport: the model's hit rate, and the bookmakers' favourite on the same games (Step 13). The published
 * backtests where there is one (football: two seasons of all 20 leagues, graded on the call shown; NBA, NHL, NFL:
 * Step 12's test season), otherwise this phone's replay of the last 12 months. No total across sports.
 */
function vsBookmakers(sports: SportSlug[]): SportVsBookmakers[] {
  const ra = remoteAccuracy();
  const rows: SportVsBookmakers[] = [];
  const hit = (p: Probs, o: Outcome) => (argmax(p) === o ? 1 : 0);
  for (const sp of PREDICTED_SPORTS.filter((x) => sports.includes(x))) {
    const pub = ra?.sports?.[sp];
    if (pub) {
      rows.push({
        sport: sp,
        label: sp === 'football' && pub.competitions ? `Football · ${pub.competitions} leagues` : pub.label,
        n: pub.model.n,
        hit_rate: pub.model.hit_rate,
        same_games: pub.same_games ? { n: pub.same_games.n, model: pub.same_games.model, bookmaker: pub.same_games.bookmaker } : null,
        bookmaker_label: pub.bookmaker_label,
        period: pub.period,
        measured: 'published',
        graded_on: pub.graded_on,
        note: pub.model_note ?? null,
      });
      continue;
    }
    if (!sportReady(sp)) continue;
    const recs = (getBacktest(sp) ?? backtest(sp)).records;
    if (!recs.length) continue;
    const priced = recs.filter((r) => r.market);
    rows.push({
      sport: sp,
      label: SPORT_ROW_LABEL[sp] ?? sportOf(sp)!.name,
      n: recs.length,
      hit_rate: recs.reduce((x, r) => x + hit(r.model, r.outcome), 0) / recs.length,
      same_games: priced.length
        ? { n: priced.length, model: priced.reduce((x, r) => x + hit(r.model, r.outcome), 0) / priced.length, bookmaker: priced.reduce((x, r) => x + hit(r.market!, r.outcome), 0) / priced.length }
        : null,
      bookmaker_label: "ESPN's listed line",
      period: 'the last 12 months, replayed on this phone',
      measured: 'phone',
      graded_on: sp === 'football' ? 'the most likely outcome' : 'the favourite (no draws)',
      note: 'the model on its own; when ESPN lists a line, the forecast you see blends it in',
    });
  }
  return rows;
}

async function accuracy(q: URLSearchParams) {
  const source = q.get('source') ?? 'all';
  const sportFilter = q.get('sport');
  type Item = { sport: string; league: string; correct: boolean; brier: number; logLoss: number; confidence: string };
  const items: Item[] = [];
  const perSource: Record<string, { n: number; correct: number; brier: number; ll: number }> = {};
  const addSource = (s: string, p: Probs, o: Outcome) => {
    const a = (perSource[s] ??= { n: 0, correct: 0, brier: 0, ll: 0 });
    const r = scorePrediction(p, o === 'home' ? 1 : 0, o === 'away' ? 1 : 0);
    a.n += 1;
    a.correct += r.correct ? 1 : 0;
    a.brier += r.brier;
    a.ll += r.logLoss;
  };
  const sports = PREDICTED_SPORTS.filter((s) => (!sportFilter || s === sportFilter) && (sportFilter || s === 'football' || s === 'basketball' || sportReady(s)));
  // football: the published tracker (every pipeline prediction graded + its backtest) replaces on-device numbers
  const ra = remoteAccuracy();
  const fbRemote = !!ra && sports.includes('football');
  for (const sp of sports) {
    if (fbRemote && sp === 'football') continue;
    if (!sportReady(sp)) await ensureSport(sp);
    if (source !== 'live') {
      for (const r of (getBacktest(sp) ?? backtest(sp)).records) {
        const s = scorePrediction(r.model, r.outcome === 'home' ? 1 : 0, r.outcome === 'away' ? 1 : 0);
        items.push({ sport: sp, league: r.league, correct: s.correct, brier: s.brier, logLoss: s.logLoss, confidence: r.confidence });
        addSource('model', r.model, r.outcome);
        if (r.market) addSource('market', r.market, r.outcome);
      }
    }
  }
  const live = liveEvaluations().filter((e) => sports.includes(e.sport) && !(fbRemote && e.sport === 'football'));
  if (source !== 'backtest') {
    for (const e of live) {
      const s = scorePrediction(e.blended, e.outcome === 'home' ? 1 : 0, e.outcome === 'away' ? 1 : 0);
      items.push({ sport: e.sport, league: e.league, correct: s.correct, brier: s.brier, logLoss: s.logLoss, confidence: e.confidence });
      for (const [k, p] of Object.entries(e.sources)) addSource(`${k}:live`, p!, e.outcome);
      addSource('blended:live', e.blended, e.outcome);
    }
  }
  const row = (key: string, name: string, sport: string, list: Item[]) => {
    const n = list.length;
    const conf: Record<string, { n: number; hit_rate: number }> = {};
    for (const c of ['high', 'medium', 'low']) {
      const l = list.filter((x) => x.confidence === c);
      if (l.length) conf[c] = { n: l.length, hit_rate: l.filter((x) => x.correct).length / l.length };
    }
    return {
      key,
      name,
      sport,
      n,
      correct: list.filter((x) => x.correct).length,
      hit_rate: n ? list.filter((x) => x.correct).length / n : null,
      brier: n ? list.reduce((s, x) => s + x.brier, 0) / n : null,
      log_loss: n ? list.reduce((s, x) => s + x.logLoss, 0) / n : null,
      by_confidence: conf,
    };
  };
  const weights = Object.fromEntries(sports.filter((sp) => !(fbRemote && sp === 'football')).map((sp) => [sp, sourceStats(sp)]));
  type Row = ReturnType<typeof row>;
  const fromAgg = (key: string, name: string, sport: string, a: Partial<AccAgg> & { n: number }): Row => ({
    key, name, sport, n: a.n, correct: a.correct ?? Math.round((a.hit_rate ?? 0) * a.n), hit_rate: a.hit_rate ?? null, brier: a.brier ?? null, log_loss: a.log_loss ?? null,
    by_confidence: (a.by_confidence ?? {}) as Row['by_confidence'],
  });
  const combine = (key: string, name: string, sport: string, rows: Row[]): Row => {
    const rs = rows.filter((r) => r.n);
    const n = rs.reduce((x, r) => x + r.n, 0);
    const w = (f: (r: Row) => number | null) => (n ? rs.reduce((x, r) => x + (f(r) ?? 0) * r.n, 0) / n : null);
    const conf: Row['by_confidence'] = {};
    for (const c of ['high', 'medium', 'low'] as const) {
      const parts = rs.map((r) => r.by_confidence[c]).filter((b): b is { n: number; hit_rate: number } => !!b);
      const m = parts.reduce((x, b) => x + b.n, 0);
      if (m) conf[c] = { n: m, hit_rate: parts.reduce((x, b) => x + b.hit_rate * b.n, 0) / m };
    }
    return { key, name, sport, n, correct: rs.reduce((x, r) => x + r.correct, 0), hit_rate: w((r) => r.hit_rate), brier: w((r) => r.brier), log_loss: w((r) => r.log_loss), by_confidence: conf };
  };
  const fbLeagues: Row[] = [];
  if (fbRemote) {
    for (const l of MATCH_LEAGUES.filter((x) => x.sport === 'football')) {
      const lv = ra!.live.competitions[l.slug];
      const bt = ra!.backtest?.competitions[l.slug];
      const liveRow = lv && lv.n ? fromAgg(l.slug, l.name, 'football', lv) : null;
      const btRow = bt ? fromAgg(l.slug, l.name, 'football', { n: bt.n, hit_rate: bt.new.accuracy, log_loss: bt.new.log_loss, brier: bt.new.brier }) : null;
      const pick = source === 'live' ? [liveRow] : source === 'backtest' ? [btRow] : [liveRow, btRow];
      const r = combine(l.slug, l.name, 'football', pick.filter((x): x is Row => !!x));
      if (r.n) fbLeagues.push(r);
    }
  }
  const deviceSports = sports.filter((sp) => !(fbRemote && sp === 'football')).map((sp) => row(sp, sportOf(sp)!.name, sp, items.filter((i) => i.sport === sp)));
  const sportRows = [...(fbRemote ? [combine('football', sportOf('football')!.name, 'football', fbLeagues)] : []), ...deviceSports].filter((r) => r.n);
  const fbRecent = fbRemote && source !== 'backtest'
    ? ra!.live.recent.map((g) => ({ match_id: g.match_id, home: g.home, away: g.away, score: g.score, predicted: g.pick, probability: g.probability, correct: !!g.correct, confidence: g.confidence_label }))
    : [];
  const btAll = ra?.backtest?.competitions['all'];
  const fbSources = fbRemote && btAll && source !== 'live'
    ? [
        { source: 'model', kind: 'backtest', label: 'MK Sports model (football)', n: btAll.n, hit_rate: btAll.new.accuracy, brier: btAll.new.brier, log_loss: btAll.new.log_loss },
        ...(btAll.previous ? [{ source: 'previous', kind: 'backtest', label: 'Previous engine (football)', n: btAll.n, hit_rate: btAll.previous.accuracy, brier: btAll.previous.brier, log_loss: btAll.previous.log_loss }] : []),
        ...(btAll.bookmaker ? [{ source: 'market', kind: 'backtest', label: 'Bookmaker closing odds (football)', n: btAll.n, hit_rate: btAll.bookmaker.accuracy, brier: btAll.bookmaker.brier, log_loss: btAll.bookmaker.log_loss }] : []),
      ]
    : [];
  const footballBacktest = fbRemote && ra!.backtest
    ? MATCH_LEAGUES.filter((l) => ra!.backtest!.competitions[l.slug]).map((l) => {
        const c = ra!.backtest!.competitions[l.slug];
        return { key: l.slug, name: l.name, n: c.n, new_log_loss: c.new.log_loss, previous_log_loss: c.previous?.log_loss ?? null, bookmaker_log_loss: c.bookmaker?.log_loss ?? null };
      })
    : [];
  // per league: the model on all its matches, and model vs bookmakers on the matches with closing odds (Step 13)
  const footballLeagues: LeagueVsBookmakers[] = fbRemote && ra!.backtest && source !== 'live'
    ? MATCH_LEAGUES.filter((l) => l.sport === 'football' && ra!.backtest!.competitions[l.slug]).map((l) => {
        const c = ra!.backtest!.competitions[l.slug];
        const same = c.model_same_matches ?? null;
        return { key: l.slug, name: l.name, n: c.n, hit_rate: c.new.accuracy, same_n: same?.n ?? null, model_same: same?.accuracy ?? null, bookmaker: same ? c.bookmaker?.accuracy ?? null : null };
      })
    : [];
  return {
    source,
    updated_at: new Date().toISOString(),
    // a mix of sports with different numbers of outcomes: kept for older screens, not shown
    overall: combine('all', 'All sports (mixed)', 'all', [row('all', 'All sports (mixed)', 'all', items), ...fbLeagues]),
    // published rows need nothing on this phone, so every sport with one is listed; the rest once replayed here
    vs_bookmakers: source === 'live' ? [] : vsBookmakers(sportFilter ? sports : PREDICTED_SPORTS),
    football_groups: sports.includes('football') ? ra?.sports?.football?.groups ?? null : null,
    football_leagues: footballLeagues,
    odds_split: fbRemote && source !== 'backtest' ? ra!.live.odds_split ?? null : null,
    sports: sportRows,
    leagues: [...fbLeagues, ...MATCH_LEAGUES.filter((l) => !(fbRemote && l.sport === 'football')).map((l) => row(l.slug, l.name, l.sport, items.filter((i) => i.league === l.slug))).filter((r) => r.n)],
    football_backtest: footballBacktest,
    football_note: fbRemote ? ra!.note : null,
    football_track: fbRemote ? ra!.track_record ?? null : null,
    football_quality: fbRemote && ra!.track_record
      ? {
          backtest_n: ra!.track_record.all_matches.n,
          rps: ra!.track_record.rps ?? null,
          bookmaker_rps: ra!.track_record.bookmaker_rps ?? null,
          model_rps_same_matches: ra!.track_record.model_rps_same_matches ?? null,
          live_rps: ra!.live.overall.rps ?? null,
          live_n: ra!.live.overall.n,
          calibration: ra!.track_record.pick_calibration ?? [],
          record: ra!.live.record_check ?? recordCheck(ra!.live.overall.n, ra!.live.overall.hit_rate, ra!.track_record.all_matches.hit_rate),
          live_bookmaker: ra!.live.bookmaker_same_matches ?? null,
        }
      : null,
    recent: [...fbRecent, ...live.slice(0, 10).map((e) => ({ match_id: e.id, home: e.home, away: e.away, score: e.score, predicted: argmax(e.blended), probability: Math.max(...Object.values(e.blended).map(Number)), correct: argmax(e.blended) === e.outcome, confidence: e.confidence }))].slice(0, 20),
    by_source: [...fbSources, ...Object.entries(perSource).map(([k, v]) => {
      const [src, kind] = k.split(':');
      const info = (SOURCE_INFO as Record<string, { label: string }>)[src];
      return { source: src, kind: kind ?? 'backtest', label: src === 'blended' ? 'MK Sports (blended)' : info?.label ?? src, n: v.n, hit_rate: v.correct / v.n, brier: v.brier / v.n, log_loss: v.ll / v.n };
    })],
    source_evidence: weights,
    baseline_note:
      "Other sports: backtest = every game of the last 12 months predicted on this phone only from results before it (cold starts skipped); live = forecasts this phone saved before kick-off, scored after the final whistle. Hit rate = share of games the call shown got right (in the US sports, the favourite); Brier score and log loss measure probability quality (lower is better).",
  };
}

// ------------------------------------------------------------------ match centre, players, stats, news
async function matchCentre(id: string) {
  const ids = espn.splitEventId(id);
  if (!ids || !LEAGUE_BY_SLUG[ids.league]) throw new ApiError(404, 'not_found', 'Match not found');
  let ev = events.get(id);
  if (!ev) {
    const sum = await espn.summary(id, 60).catch(() => null);
    if (!sum?.event) throw new OfflineError("Can't reach the live data source");
    ev = sum.event;
  }
  const ttl = tn.summaryTtl(ev, 1800);
  try {
    const c = await centreApi.centre(ids.league, ids.espnId, ttl, ev.sport, ev.home.espnId, ev.home.name);
    return { ...c, match_id: id, sport: ev.sport, status: ev.status, clock: ev.clock, home: teamMini(ev.home), away: teamMini(ev.away), home_score: ev.homeScore, away_score: ev.awayScore, xg_model: { shots: XG_MODEL.shots, matches: XG_MODEL.matches } };
  } catch (e) {
    if (e instanceof SourceError) throw new ApiError(502, 'source_unavailable', e.message);
    throw new OfflineError();
  }
}

/**
 * Football team news: when line-ups are out, each team's changes to its starting XI from its previous
 * match (from ESPN's own match reports; ESPN publishes no injury list for football).
 */
async function teamNews(id: string): Promise<TeamNews> {
  const ids = espn.splitEventId(id);
  if (!ids || !LEAGUE_BY_SLUG[ids.league]) throw new ApiError(404, 'not_found', 'Match not found');
  let ev = events.get(id);
  if (!ev) {
    const sum = await espn.summary(id, 60).catch(() => null);
    if (!sum?.event) throw new OfflineError("Can't reach the live data source");
    ev = sum.event;
  }
  let data: any;
  try {
    data = await get(centreApi.summaryUrl(ids.league, ids.espnId), { ttl: tn.summaryTtl(ev, 1800) });
  } catch (e) {
    if (e instanceof SourceError) throw new ApiError(502, 'source_unavailable', e.message);
    throw new OfflineError();
  }
  const lineups = centreApi.parseLineups(data, ev.home.espnId);
  const kickoff = Date.parse(ev.start);
  const side = async (team: TeamInfo, mine: centreApi.Lineup | null): Promise<TeamNewsSide> => {
    const last = tn.lastMatch(data, team.espnId, kickoff, ids.espnId);
    let changes: TeamNewsSide['changes'] = null;
    if (mine && last?.slug && LEAGUE_BY_SLUG[last.slug]) {
      const prev = await get<any>(centreApi.summaryUrl(last.slug, last.id), { ttl: 6 * 3600 }).catch(() => null);
      // only the match asked for, and only this team's side of it
      if (prev && String(prev?.header?.id ?? '') === last.id) {
        const both = centreApi.parseLineups(prev, last.homeTeamId);
        const theirs = both ? (last.home ? both.home : both.away) : null;
        if (theirs && theirs.teamId === team.espnId) changes = tn.lineupChanges(theirs, mine);
      }
    }
    return {
      last: last ? { match_id: last.slug ? `${last.slug}~${last.id}` : null, date: last.date, competition: last.competition, opponent: last.opponent, home: last.home, score: last.score, result: last.result } : null,
      changes,
    };
  };
  const [home, away] = await Promise.all([side(ev.home, lineups?.home ?? null), side(ev.away, lineups?.away ?? null)]);
  return { lineups_out: !!lineups, kickoff: ev.start, home, away };
}

async function player(id: string, q: URLSearchParams) {
  const league = q.get('league') ?? '';
  if (!LEAGUE_BY_SLUG[league]) throw new ApiError(400, 'bad_request', 'league is required');
  let page: centreApi.PlayerPage;
  try {
    page = await centreApi.playerPage(league, id);
  } catch (e) {
    if (e instanceof SourceError && e.status === 404) throw new ApiError(404, 'not_found', 'Player not found');
    if (e instanceof SourceError) throw new ApiError(502, 'source_unavailable', e.message);
    throw new OfflineError();
  }
  let thisMatch: centreApi.LineupPlayer | null = null;
  let matchExtra: { state: string; side: 'home' | 'away'; shots: pm.PlayerShot[]; shots_located: boolean; highlights: pm.Highlight[] } | null = null;
  const matchId = q.get('match');
  if (matchId) {
    const c = (await matchCentre(matchId).catch(() => null)) as Awaited<ReturnType<typeof matchCentre>> | null;
    const all = c?.lineups ? [c.lineups.home, c.lineups.away].flatMap((l) => pm.allPlayers(l)) : [];
    thisMatch = all.find((p) => p.id === id) ?? null;
    if (c?.lineups && thisMatch) {
      const side = pm.allPlayers(c.lineups.home).includes(thisMatch) ? 'home' : 'away';
      // only players who have been on the pitch are compared
      const played = all.filter((p) => p.starter || p.subbedIn !== null);
      matchExtra = { state: c.status, side, shots: pm.playerShots(thisMatch, c.shots), shots_located: !!c.xg, highlights: pm.matchHighlights(thisMatch, played) };
    }
  }
  const teamLogo = page.team ? teamInfo(LEAGUE_BY_SLUG[league].sport as SportSlug, page.team.espnId)?.logo ?? page.team.logo : null;
  return { ...page, team: page.team ? { ...page.team, id: `${LEAGUE_BY_SLUG[league].sport}:${page.team.espnId}`, logo: teamLogo } : null, this_match: thisMatch, this_match_extra: matchExtra, league };
}

async function leagueLeaders(slug: string, year: number | null = null) {
  const lg = LEAGUE_BY_SLUG[slug];
  if (!lg) throw new ApiError(404, 'not_found', 'League not found');
  if (year !== null && hasSeasons(slug)) {
    const { current } = await leagueSeasons(slug);
    if (year !== current) return pastLeaders(slug, year);
  }
  const out: { key: string; label: string; team_stat: boolean; rows: { rank: number; athlete_id: string | null; name: string; position: string | null; headshot: string | null; team: ReturnType<typeof teamMini> | null; value: string }[] }[] = [];
  if (lg.leaders) {
    try {
      for (const c of await more.leaders(slug, 5)) {
        out.push({ key: c.key, label: c.label, team_stat: false, rows: c.rows.map((r) => ({ rank: r.rank, athlete_id: r.athleteId || null, name: r.name, position: r.position, headshot: r.headshot, team: r.team ? teamMini(teamInfo(lg.sport as SportSlug, r.team.espnId) ?? r.team) : null, value: r.value })) });
      }
    } catch {
      /* falls back to the team numbers below */
    }
  }
  // team clean sheets / goals from this season's real results
  if (lg.sport === 'football' && lg.format === 'match') {
    if (!sportReady('football')) await ensureSport('football');
    const season = await espn.currentSeason(slug);
    const since = season?.start ? Date.parse(season.start) : Date.now() - 300 * DAY;
    const per = new Map<string, { cs: number; gf: number; ga: number; p: number }>();
    for (const m of sportMatches('football')) {
      if (m.league !== slug || m.date.getTime() < since) continue;
      for (const [t, f, a] of [
        [m.home, m.homeScore, m.awayScore],
        [m.away, m.awayScore, m.homeScore],
      ] as const) {
        const r = per.get(t) ?? { cs: 0, gf: 0, ga: 0, p: 0 };
        r.p += 1;
        r.gf += f;
        r.ga += a;
        if (a === 0) r.cs += 1;
        per.set(t, r);
      }
    }
    const rows = (key: 'cs' | 'gf' | 'ga', asc = false) =>
      [...per.entries()]
        .map(([t, r]) => ({ t, r, info: teamInfo('football', t) }))
        .filter((x) => x.info)
        .sort((a, b) => (asc ? a.r[key] - b.r[key] : b.r[key] - a.r[key]) || a.r.p - b.r.p)
        .slice(0, 5)
        .map((x, i) => ({ rank: i + 1, athlete_id: null, name: x.info!.name, position: null, headshot: null, team: teamMini(x.info!), value: `${x.r[key]} in ${x.r.p}` }));
    if (per.size) {
      out.push({ key: 'cleanSheets', label: 'Clean sheets (team)', team_stat: true, rows: rows('cs') });
      out.push({ key: 'teamGoals', label: 'Goals scored (team)', team_stat: true, rows: rows('gf') });
      out.push({ key: 'bestDefence', label: 'Fewest conceded (team)', team_stat: true, rows: rows('ga', true) });
    }
  }
  return { league: slug, season: seasons.get(slug) ?? null, categories: out };
}

/** A past season's player leaders (ESPN) and team numbers worked out from that season's results. */
async function pastLeaders(slug: string, year: number) {
  const lg = LEAGUE_BY_SLUG[slug];
  const s = await seasonOf(slug, year);
  const evs = await pastEvents(slug, year);
  const teams = new Map<string, TeamInfo>();
  for (const e of evs) {
    teams.set(e.home.espnId, e.home);
    teams.set(e.away.espnId, e.away);
  }
  const out: { key: string; label: string; team_stat: boolean; rows: { rank: number; athlete_id: string | null; name: string; position: string | null; headshot: string | null; team: ReturnType<typeof teamMini> | null; value: string }[] }[] = [];
  try {
    const seasonType = (await espn.standingsFor(slug, null))?.seasons.find((x) => x.year === year)?.type ?? '1';
    for (const c of await more.leaders(slug, 5, { year, type: seasonType, teams: [...teams.values()] })) {
      out.push({ key: c.key, label: c.label, team_stat: false, rows: c.rows.map((r) => ({ rank: r.rank, athlete_id: r.athleteId || null, name: r.name, position: r.position, headshot: r.headshot, team: r.team ? teamMini(r.team) : null, value: r.value })) });
    }
  } catch {
    /* ESPN may have no player figures that far back: the team numbers below still show */
  }
  const per = new Map<string, { cs: number; gf: number; ga: number; p: number }>();
  for (const e of evs) {
    for (const [t, f, a] of [
      [e.home.espnId, e.homeScore!, e.awayScore!],
      [e.away.espnId, e.awayScore!, e.homeScore!],
    ] as const) {
      const r = per.get(t) ?? { cs: 0, gf: 0, ga: 0, p: 0 };
      r.p += 1;
      r.gf += f;
      r.ga += a;
      if (a === 0) r.cs += 1;
      per.set(t, r);
    }
  }
  const rows = (key: 'cs' | 'gf' | 'ga', asc = false) =>
    [...per.entries()]
      .filter(([t]) => teams.has(t))
      .sort((a, b) => (asc ? a[1][key] - b[1][key] : b[1][key] - a[1][key]) || a[1].p - b[1].p)
      .slice(0, 5)
      .map(([t, r], i) => ({ rank: i + 1, athlete_id: null, name: teams.get(t)!.name, position: null, headshot: null, team: teamMini(teams.get(t)!), value: `${r[key]} in ${r.p}` }));
  if (per.size && lg.kind !== 'cup') {
    out.push({ key: 'cleanSheets', label: 'Clean sheets (team)', team_stat: true, rows: rows('cs') });
    out.push({ key: 'teamGoals', label: 'Goals scored (team)', team_stat: true, rows: rows('gf') });
    out.push({ key: 'bestDefence', label: 'Fewest conceded (team)', team_stat: true, rows: rows('ga', true) });
  }
  return { league: slug, season: s.label, categories: out };
}

async function newsFeed(q: URLSearchParams) {
  const leagues = idsParam(q, 'leagues').filter((l) => LEAGUE_BY_SLUG[l]);
  const list = leagues.length ? leagues : MATCH_LEAGUES.filter((l) => l.featured).map((l) => l.slug);
  const team = q.get('team');
  const teamLeague = q.get('team_league');
  const limit = Math.min(60, Number(q.get('limit') ?? 30));
  const teamEspn = team?.split(':')[1] ?? null;
  const jobs: Promise<more.Article[]>[] = list.slice(0, 8).map((l) => more.news(l, null, 15));
  if (teamEspn && teamLeague && LEAGUE_BY_SLUG[teamLeague]) jobs.unshift(more.news(teamLeague, teamEspn, 15));
  const res = await Promise.allSettled(jobs);
  if (res.every((r) => r.status === 'rejected')) throw new OfflineError("Can't reach the news source");
  const seen = new Set<string>();
  const items: (more.Article & { my_team: boolean })[] = [];
  res.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    for (const a of r.value) {
      const k = a.headline.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      items.push({ ...a, my_team: !!teamEspn && (a.teamIds.includes(teamEspn) || (i === 0 && !!teamLeague)) });
    }
  });
  items.sort((a, b) => b.published.localeCompare(a.published));
  return { items: items.slice(0, limit), my_team: items.filter((a) => a.my_team).slice(0, 10) };
}

async function teamHub(id: string, q: URLSearchParams) {
  const [sport, espnId] = id.split(':') as [SportSlug, string];
  if (!sportOf(sport) || !espnId || !MATCH_LEAGUES.some((l) => l.sport === sport)) throw new ApiError(404, 'not_found', 'Team not found');
  const given = idsParam(q, 'leagues').filter((l) => LEAGUE_BY_SLUG[l]?.sport === sport && LEAGUE_BY_SLUG[l].format === 'match');
  let info: TeamInfo | null = teamInfo(sport, espnId);
  // every competition the team is entered in (team lists are cached for a week)
  const cands = MATCH_LEAGUES.filter((l) => l.sport === sport);
  const lists = await Promise.allSettled(cands.map((l) => espn.teams(l.slug)));
  const found = cands
    .filter((l, i) => {
      const r = lists[i];
      if (r.status !== 'fulfilled') return false;
      const t = r.value.find((x) => x.espnId === espnId);
      if (t && !info) info = t;
      return !!t;
    })
    .map((l) => l.slug);
  const leagueIds = [...new Set([...given, ...found])].sort((a, b) => MATCH_LEAGUES.findIndex((l) => l.slug === a) - MATCH_LEAGUES.findIndex((l) => l.slug === b));
  if (!leagueIds.length) throw new ApiError(404, 'not_found', 'Team not found');
  const primary = given.find((l) => LEAGUE_BY_SLUG[l].kind === 'league') ?? leagueIds.find((l) => LEAGUE_BY_SLUG[l].kind === 'league') ?? leagueIds[0];
  const now = Date.now();
  const evs = await fetchLeagues(leagueIds, now - 45 * DAY, now + 45 * DAY);
  const mine = [...new Map(evs.filter((e) => e.home.id === id || e.away.id === id).map((e) => [e.id, e])).values()];
  const fromEv = mine[0] ? (mine[0].home.id === id ? mine[0].home : mine[0].away) : null;
  const t = fromEv ? { ...fromEv, logo: fromEv.logo ?? info?.logo ?? null } : info;
  if (!t) throw new ApiError(404, 'not_found', 'Team not found');
  const upcoming = mine.filter((e) => e.status === 'scheduled' || e.status === 'live').sort((a, b) => a.start.localeCompare(b.start));
  const recent = mine.filter((e) => e.status === 'finished').sort((a, b) => b.start.localeCompare(a.start));
  const [table, articles, ld, sq] = await Promise.all([
    standingsRows(primary).catch(() => []),
    more.news(primary, espnId, 12).catch(() => [] as more.Article[]),
    LEAGUE_BY_SLUG[primary].leaders ? leagueLeaders(primary).catch(() => null) : Promise.resolve(null),
    more.squad(primary, espnId).catch(() => [] as more.SquadPlayer[]),
  ]);
  const idx = table.findIndex((r) => r.team.id === id);
  const entry = bookFor(sport);
  const st = entry?.book.teamState(id);
  return {
    team: teamMini(t),
    sport,
    league: leagueOut(LEAGUE_BY_SLUG[primary]),
    leagues: leagueIds.map((l) => leagueOut(LEAGUE_BY_SLUG[l])),
    standing: idx >= 0 ? table[idx] : null,
    table: idx >= 0 ? table.filter((r) => r.group === table[idx].group) : [],
    upcoming: upcoming.slice(0, 6).map((e) => card(e)),
    recent: recent.slice(0, 8).map((e) => card(e, false)),
    form: st ? st.recent.slice(0, 5).map((r) => r.result).join('') : '',
    elo: st && st.games ? Math.round(st.elo) : null,
    news: articles,
    leaders: (ld?.categories ?? []).filter((c) => !c.team_stat).map((c) => ({ ...c, rows: c.rows.filter((r) => r.team?.id === id) })).filter((c) => c.rows.length),
    squad: sq,
  };
}

// ------------------------------------------------------------------ router
export async function handleLocal(method: string, fullPath: string, body: any): Promise<unknown> {
  await Promise.all([game.loadGame(), storesReady()]);
  clubEloFixtures().catch(() => undefined); // best effort, refreshes hourly
  ensureRemoteLoaded(); // the built-in snapshot, until a newer file is saved or downloaded
  refreshRemote().catch(() => undefined); // published football predictions, best effort, every 15 min
  const [path, q] = parseQuery(fullPath);
  const seg = path.split('/').filter(Boolean);

  if (method === 'GET') {
    if (path === '/meta') return { app: 'MK Sports', mode: 'device', disclaimer: DISCLAIMER, free_to_play: true, shows_odds: false, age_gate_required: false, sources: ['MK Sports model (football: football-data.co.uk, openfootball)', 'ESPN (fixtures, scores, other sports)'] };
    if (path === '/sports') return SPORTS.filter((s) => q.get('include_inactive') === 'true' || s.active).map(sportOut);
    if (path === '/leagues') return LEAGUES.filter((l) => (!q.get('sport') || l.sport === q.get('sport')) && (q.get('format') !== 'match' || l.format === 'match')).map(leagueOut);
    if (seg[0] === 'leagues' && seg.length === 2) {
      const l = LEAGUE_BY_SLUG[seg[1]];
      if (!l) throw new ApiError(404, 'not_found', 'League not found');
      const logo = await espn.leagueLogo(l.slug).catch(() => null);
      return { ...leagueOut(l), color: sportOf(l.sport)!.color, history_loaded: !!loadedHistory(l.slug), error: historyError(l.slug), logo: logo?.light ?? null, logo_dark: logo?.dark ?? null };
    }
    if (seg[0] === 'leagues' && seg[2] === 'seasons') return leagueSeasons(seg[1]);
    if (seg[0] === 'leagues' && seg[2] === 'standings') return q.get('season') ? seasonStandings(seg[1], Number(q.get('season'))) : standingsRows(seg[1]);
    if (path === '/teams') return teamsSearch(q);
    if (seg[0] === 'teams' && seg.length === 2) return teamHub(decodeURIComponent(seg[1]), q);
    if (seg[0] === 'leagues' && seg[2] === 'leaders') return leagueLeaders(seg[1], q.get('season') ? Number(q.get('season')) : null);
    if (seg[0] === 'matches' && seg[2] === 'centre') return matchCentre(decodeURIComponent(seg[1]));
    if (seg[0] === 'matches' && seg[2] === 'next') return nextFixtures(decodeURIComponent(seg[1]));
    if (seg[0] === 'matches' && seg[2] === 'team-news') return teamNews(decodeURIComponent(seg[1]));
    if (seg[0] === 'players' && seg.length === 2) return player(decodeURIComponent(seg[1]), q);
    if (path === '/news') return newsFeed(q);
    if (seg[0] === 'tennis' && (seg[1] === 'atp' || seg[1] === 'wta')) return seg[2] === 'rankings' ? more.tennisRankings(seg[1]) : more.tennis(seg[1]);
    if (path === '/f1') return more.f1();
    if (path === '/f1/standings') return more.f1Standings();
    if (path === '/cricket') return more.cricket();
    if (path === '/feed') return feed(q);
    if (path === '/matches') return matches(q);
    if (path === '/predictions') return predictionsList(q);
    if (path === '/model/record') return modelRecord();
    if (path === '/matches/live') {
      const now = Date.now();
      const wanted = idsParam(q, 'leagues').filter((l) => LEAGUE_BY_SLUG[l]?.format === 'match');
      const all = await fetchLeagues(
        wanted.length ? wanted : MATCH_LEAGUES.filter((l) => l.featured).map((l) => l.slug),
        now - DAY,
        now + DAY,
      );
      return all.filter((e) => e.status === 'live').map((e) => card(e, false));
    }
    if (seg[0] === 'matches' && seg.length === 2) return matchDetail(decodeURIComponent(seg[1]));
    if (path === '/me') return me();
    if (path === '/me/picks') return myPicks(q);
    if (path === '/me/game') {
      void settleSpecialPicks();
      return gameSummary();
    }
    if (path === '/pleagues') return privateLeagues();
    if (seg[0] === 'pleagues' && seg[2] === 'share') return shareLeague(seg[1]);
    if (path === '/me/export') {
      const st = await game.loadGame();
      return { profile: st.profile, picks: Object.values(st.picks), badges: st.badges, exported_at: new Date().toISOString() };
    }
    if (path === '/picks') {
      const ids = idsParam(q, 'match_ids');
      const st = await game.loadGame();
      return ids.map((id) => st.picks[id]).filter(Boolean);
    }
    if (path === '/local/points') return game.pointsByPeriod(await game.loadGame());
    if (path === '/survivor') {
      void settlePending().catch(() => undefined);
      return { consented: !!(await game.loadGame()).profile.consented_at, ...(await sv.survivorSummary()) };
    }
    if (path === '/survivor/options') return survivorOptions();
    if (path === '/accuracy') return accuracy(q);
    if (path === '/auth/config') return { mode: 'device', methods: [] };
  }
  if (method === 'PUT' && path === '/survivor/pick') {
    const id = String(body?.match_id ?? '');
    const side = body?.side === 'away' ? 'away' : body?.side === 'home' ? 'home' : null;
    if (!side) throw new ApiError(400, 'bad_side', 'Pick the home or the away team');
    const now = Date.now();
    await survivorWeek(now).catch(() => undefined); // this week's matches, for the AI's choice (cached)
    const ev = events.get(id) ?? (await matchDetail(id).then(() => events.get(id)));
    if (!ev) throw new ApiError(404, 'not_found', 'Match not found');
    try {
      const wk = sv.weekOf(now);
      const pool = [...events.values()].filter((e) => e.sport === 'football' && sv.weekOf(e.start) === wk);
      const r = await sv.survivorPick(ev, side, pool, survivorChance, now);
      notify();
      return { pick: r.pick, ai: r.ai, started: r.started };
    } catch (e) {
      if (e instanceof game.PickError) throw new ApiError(e.status, e.code, e.message, { code: e.code, message: e.message });
      throw e;
    }
  }
  if (method === 'DELETE' && path === '/survivor/pick') {
    try {
      await sv.survivorRemove();
      notify();
      return null;
    } catch (e) {
      if (e instanceof game.PickError) throw new ApiError(e.status, e.code, e.message, { code: e.code, message: e.message });
      throw e;
    }
  }
  if (method === 'PUT' && seg[0] === 'picks') {
    const id = decodeURIComponent(seg[1]);
    let ev = events.get(id);
    if (!ev) {
      const d = await matchDetail(id);
      ev = events.get(id) ?? undefined;
      if (!ev) throw new ApiError(404, 'not_found', `Match ${d.id} not found`);
    }
    try {
      const p = predictEvent(ev);
      const aiProbs = p ? { home: p.probabilities.home ?? 0, draw: p.probabilities.draw ?? 0, away: p.probabilities.away ?? 0 } : null;
      const { pick, newBadges } = await game.makePick(ev, body ?? {}, p ? argmax(p.probabilities) : null, aiProbs);
      notify();
      return { match_id: id, pick: pick.pick, home_score: pick.home_score, away_score: pick.away_score, status: pick.status, points: pick.points, result_correct: null, exact_score: false, locks_at: ev.start, new_badges: newBadges, banker: !!pick.banker, probs: pick.probs ?? null };
    } catch (e) {
      if (e instanceof game.PickError) throw new ApiError(e.status, e.code, e.message, { code: e.code, message: e.message });
      throw e;
    }
  }
  if (method === 'PUT' && seg[0] === 'specials' && (seg[1] === 'f1' || seg[1] === 'tennis')) {
    try {
      const b = body ?? {};
      const p =
        seg[1] === 'f1'
          ? await game.makeSpecial({ kind: 'f1', id: `f1:${String(b.weekend_id)}`, name: String(b.name ?? 'Grand Prix'), start: String(b.start), podium: (b.podium ?? []).map(String).slice(0, 3) as [string, string, string] })
          : await game.makeSpecial({
              kind: 'tennis', id: `tennis:${b.tour}:${String(b.match_id)}`, tour: b.tour === 'wta' ? 'wta' : 'atp', name: String(b.name ?? ''), start: String(b.start),
              players: [String(b.players?.[0] ?? ''), String(b.players?.[1] ?? '')], winner: b.winner === 1 ? 1 : 0, sets: Number(b.sets), bestOf: b.best_of === 5 ? 5 : 3,
            });
      notify();
      return p;
    } catch (e) {
      if (e instanceof game.PickError) throw new ApiError(e.status, e.code, e.message, { code: e.code, message: e.message });
      throw e;
    }
  }
  if (method === 'DELETE' && seg[0] === 'specials' && seg[1]) {
    try {
      await game.deleteSpecial(decodeURIComponent(seg[1]));
      notify();
      return null;
    } catch (e) {
      if (e instanceof game.PickError) throw new ApiError(e.status, e.code, e.message, { code: e.code, message: e.message });
      throw e;
    }
  }
  if (method === 'DELETE' && seg[0] === 'picks') {
    const id = decodeURIComponent(seg[1]);
    const ev = events.get(id);
    if (!ev) throw new ApiError(404, 'not_found', 'Match not found');
    try {
      await game.deletePick(ev);
      notify();
      return null;
    } catch (e) {
      if (e instanceof game.PickError) throw new ApiError(e.status, e.code, e.message, { code: e.code, message: e.message });
      throw e;
    }
  }
  if (method === 'PATCH' && path === '/me') {
    await game.updateProfile({
      ...(body?.display_name ? { display_name: String(body.display_name).slice(0, 40) } : {}),
      ...(body?.country ? { country: body.country } : {}),
      ...(body?.avatar && game.AVATARS.includes(String(body.avatar)) ? { avatar: String(body.avatar) } : {}),
      ...(body?.photo === null ? { photo: null } : isProfilePhoto(body?.photo) ? { photo: body.photo } : {}),
    });
    return me();
  }
  if (method === 'POST' && path === '/live/consent') {
    if (!live.liveAvailable()) throw new ApiError(503, 'unavailable', 'Live leagues are not available in this version');
    await live.giveConsent();
    return { ok: true };
  }
  if (method === 'POST' && path === '/pleagues') {
    const me = await myCard();
    if (body?.live) {
      await needConsent();
      const l = await live.createLive(String(body?.name ?? ''), me).catch(liveError);
      notify();
      return { code: l.code, live: true };
    }
    const l = await pl.create(String(body?.name ?? ''), me);
    notify();
    return { code: l.code, live: false };
  }
  if (method === 'POST' && path === '/pleagues/join') {
    const me = await myCard();
    const code = String(body?.code ?? '');
    if (!pl.validCode(pl.normaliseCode(code))) throw new ApiError(400, 'bad_code', 'League codes have 6 letters and numbers');
    // a live league first (when this phone has live leagues on); otherwise, or offline, a link league
    if (live.liveAvailable() && (await live.hasConsent())) {
      try {
        const l = await live.joinLive(code, me);
        if (l) {
          notify();
          return { code: l.code, live: true };
        }
      } catch (e) {
        if (!(e instanceof LiveError && e.status === 0)) liveError(e);
      }
    }
    try {
      const l = await pl.join(code, body?.name ? String(body.name) : null, me);
      notify();
      return { code: l.code, live: false };
    } catch (e) {
      throw new ApiError(400, 'bad_code', e instanceof Error ? e.message : 'Invalid code');
    }
  }
  if (method === 'POST' && path === '/pleagues/link') {
    let d: ReturnType<typeof pl.decodeLeague>;
    try {
      d = pl.decodeLeague(String(body?.data ?? ''));
    } catch (e) {
      throw new ApiError(400, 'bad_link', e instanceof Error ? e.message : 'This link could not be read');
    }
    const me = await myCard();
    const before = (await pl.leagues()).some((x) => x.code === d.code);
    const l = await pl.join(d.code, d.name, me, d.cards);
    // a live league's link: join it on the server too when this phone has live leagues on, or offer to
    let isLive = !!l.live;
    let liveOffer = false;
    if (d.live && !l.live && live.liveAvailable()) {
      if (await live.hasConsent()) isLive = !!(await live.joinLive(d.code, me).catch(() => null));
      else liveOffer = true;
    }
    notify();
    return { code: l.code, name: l.name, joined: !before, members: Object.keys(l.members).length, live: isLive, live_offer: liveOffer };
  }
  if (method === 'POST' && seg[0] === 'pleagues' && seg[2] === 'live') {
    await needConsent();
    await live.goLive(seg[1], await myCard()).catch(liveError);
    notify();
    return { ok: true };
  }
  if (method === 'DELETE' && seg[0] === 'pleagues' && seg[1]) {
    const l = (await pl.leagues()).find((x) => x.code === pl.normaliseCode(seg[1]));
    if (l?.live) await live.leaveLive(l.code).catch(liveError);
    await pl.leave(seg[1]);
    notify();
    return { ok: true };
  }
  if (method === 'POST' && path === '/me/game/seen') {
    await game.markSeen(Array.isArray(body?.ids) ? body.ids.map(String) : []);
    notify();
    return gameSummary();
  }
  if (method === 'POST' && path === '/me/consent') {
    await game.updateProfile({ consented_at: new Date().toISOString() });
    return me();
  }
  if (method === 'PUT' && path === '/me/favourites') return me();
  if (method === 'DELETE' && path === '/me') {
    // "Delete my data": picks, profile and saved forecasts (public match history is kept), and anything on the
    // live leagues server (best effort: offline, the server copy stays until deleted from Settings later)
    if (await live.liveActive()) await live.deleteServerData().catch(() => undefined);
    await game.resetGame();
    await clearPredictionStores();
    notify();
    return null;
  }
  throw new ApiError(404, 'not_found', `No such endpoint: ${method} ${path}`);
}

export { historyVersion };
