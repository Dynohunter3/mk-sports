/**
 * ESPN public JSON feed (site.api.espn.com): fixtures, live scores, results, tables, team
 * news and ESPN Analytics' matchup predictor. Parsers are defensive: every field is
 * optional, and missing data is reported as unavailable rather than guessed.
 */
import { americanToDecimal, impliedFromDecimal, Probs } from '@/engine';

import { CHECKED_SPORTS, checkScoreboard, checkStandings, checkSummary, checkTeams, reportFeed } from './feedhealth';
import { get } from './http';
import { readKV, writeKV } from './kv';
import { LEAGUE_BY_SLUG, LeagueDef, sportOf, SportSlug } from './leagues';

const BASE = 'https://site.api.espn.com/apis/site/v2/sports';
const BASE_V2 = 'https://site.api.espn.com/apis/v2/sports';

export type TeamInfo = { id: string; espnId: string; name: string; short: string; abbr: string; color: string; logo: string | null };
export type MatchStatus = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';
/** at: seconds into the match from the feed (stoppage time not counted), to order events within a minute */
export type EventDetail = { type: 'goal' | 'own_goal' | 'penalty_goal' | 'yellow_card' | 'red_card'; minute: number | null; clock: string | null; side: 'home' | 'away'; player: string | null; at?: number | null };

export type SEvent = {
  id: string; // `${league}~${espnEventId}`
  espnId: string;
  league: string;
  sport: SportSlug;
  start: string; // ISO UTC
  status: MatchStatus;
  clock: string | null;
  home: TeamInfo;
  away: TeamInfo;
  homeScore: number | null;
  awayScore: number | null;
  venue: string | null;
  neutral: boolean;
  round: string | null;
  details: EventDetail[];
  quarters: [number, number][] | null;
  market: Probs | null; // probabilities implied by market prices (prices are never shown)
  preseason: boolean;
};

export type Injury = { player: string; position: string; status: string; detail: string | null; importance: number };
export type SummaryExtra = {
  event: SEvent | null;
  injuries: { home: Injury[]; away: Injury[] } | null;
  predictor: Probs | null;
  h2h: { date: string; homeEspnId: string; awayEspnId: string; homeScore: number; awayScore: number }[] | null;
  attendance: number | null;
};

export const makeEventId = (league: string, espnId: string) => `${league}~${espnId}`;
export function splitEventId(id: string): { league: string; espnId: string } | null {
  const i = id.lastIndexOf('~');
  if (i < 0) return null;
  return { league: id.slice(0, i), espnId: id.slice(i + 1) };
}
export const teamKey = (sport: SportSlug, espnId: string) => `${sport}:${espnId}`;

export const ymd = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** The crest URL in any of ESPN's team layouts. */
export function logoOf(t: any): string | null {
  const direct = typeof t?.logo === 'string' && t.logo ? t.logo : null;
  const list: any[] = Array.isArray(t?.logos) ? t.logos : [];
  const def = list.find((l) => (l?.rel ?? []).includes('default')) ?? list[0];
  const href = direct ?? def?.href ?? null;
  return typeof href === 'string' && /^https:\/\//.test(href) ? href : null;
}

/** A competition's emblem as ESPN publishes it: the standard logo, and the one made for dark backgrounds. */
export type LeagueLogo = { light: string | null; dark: string | null };

export function parseLeagueLogos(logos: unknown): LeagueLogo | null {
  if (!Array.isArray(logos)) return null;
  const ok = (l: any) => typeof l?.href === 'string' && /^https:\/\//.test(l.href);
  const rel = (l: any, r: string) => Array.isArray(l?.rel) && l.rel.includes(r);
  const light = logos.find((l) => ok(l) && rel(l, 'default')) ?? logos.find((l) => ok(l) && !rel(l, 'dark'));
  const dark = logos.find((l) => ok(l) && rel(l, 'dark'));
  return light || dark ? { light: light?.href ?? null, dark: dark?.href ?? null } : null;
}

// emblems seen in scoreboards (which the app downloads anyway), kept on the phone so the banner has one at once
const leagueLogos = new Map<string, LeagueLogo>();
const LOGO_KEY = (slug: string) => `leaguelogo:v1:${slug}`;
function rememberLeagueLogo(slug: string, logo: LeagueLogo) {
  const prev = leagueLogos.get(slug);
  leagueLogos.set(slug, logo);
  if (!prev || prev.light !== logo.light || prev.dark !== logo.dark) void writeKV(LOGO_KEY(slug), logo);
}

/** The competition's emblem: from memory, then the phone, then this season's scoreboard. Null if ESPN has none. */
export async function leagueLogo(slug: string): Promise<LeagueLogo | null> {
  if (leagueLogos.has(slug)) return leagueLogos.get(slug)!;
  const saved = await readKV<LeagueLogo>(LOGO_KEY(slug));
  if (saved && (saved.light || saved.dark)) {
    leagueLogos.set(slug, saved);
    return saved;
  }
  await scoreboardQuery(slug, null, 300).catch(() => null);
  return leagueLogos.get(slug) ?? null;
}

export function team(sport: SportSlug, t: any): TeamInfo {
  const id = String(t?.id ?? '0');
  const raw = typeof t?.color === 'string' ? t.color.replace('#', '') : '';
  const color = /^[0-9a-f]{6}$/i.test(raw) ? `#${raw}` : '#64748B';
  const name = t?.displayName ?? t?.name ?? t?.location ?? 'TBD';
  return { id: teamKey(sport, id), espnId: id, name, short: t?.shortDisplayName ?? name, abbr: (t?.abbreviation ?? name.slice(0, 3)).toUpperCase(), color, logo: logoOf(t) };
}

const REGULATION: Partial<Record<SportSlug, number>> = { basketball: 4, 'american-football': 4, 'ice-hockey': 3, baseball: 9 };
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

function mapStatus(st: any, sport: SportSlug): { status: MatchStatus; clock: string | null } {
  const type = st?.type ?? {};
  const name: string = String(type.name ?? '').toUpperCase();
  const state: string = type.state ?? 'pre';
  if (name.includes('POSTPONED')) return { status: 'postponed', clock: null };
  if (name.includes('CANCEL') || name.includes('ABANDON') || name.includes('FORFEIT')) return { status: 'cancelled', clock: null };
  if (state === 'pre') return { status: 'scheduled', clock: null };
  if (state === 'in') {
    if (name.includes('HALFTIME')) return { status: 'live', clock: 'HT' };
    const period = num(st?.period) ?? 0;
    if (sport === 'baseball') return { status: 'live', clock: type.shortDetail ?? `${ordinal(period)} inning` };
    if (sport === 'basketball' || sport === 'american-football') {
      if (name.includes('END_PERIOD')) return { status: 'live', clock: `End Q${period}` };
      const q = period > 4 ? `OT${period - 4 > 1 ? period - 4 : ''}` : `Q${period}`;
      return { status: 'live', clock: `${q} ${st?.displayClock ?? ''}`.trim() };
    }
    if (sport === 'ice-hockey') {
      const p = period > 4 ? 'SO' : period === 4 ? 'OT' : `P${period}`;
      if (name.includes('END_PERIOD')) return { status: 'live', clock: `End ${p}` };
      return { status: 'live', clock: p === 'SO' ? 'Shootout' : `${p} ${st?.displayClock ?? ''}`.trim() };
    }
    return { status: 'live', clock: st?.displayClock ?? type.shortDetail ?? 'LIVE' };
  }
  // post
  const reg = REGULATION[sport];
  const period = num(st?.period) ?? 0;
  const clock = name.includes('PEN')
    ? 'Pens'
    : name.includes('AET') || name.includes('EXTRA')
      ? 'AET'
      : reg && period > reg
        ? sport === 'baseball'
          ? `F/${period}`
          : sport === 'ice-hockey' && period > 4
            ? 'FT/SO'
            : 'FT/OT'
        : 'FT';
  return { status: type.completed === false && !name.includes('FINAL') && !name.includes('FULL_TIME') ? 'postponed' : 'finished', clock };
}

/** Market prices -> probabilities. Handles both ESPN odds layouts. */
export function parseMarket(odds: any, hasDraws: boolean): Probs | null {
  const o = Array.isArray(odds) ? odds[0] : odds;
  if (!o) return null;
  const pick = (legacy: any, modern: any) => americanToDecimal(legacy?.moneyLine ?? modern?.close?.odds ?? modern?.current?.odds ?? modern?.open?.odds ?? null);
  const prices = {
    home: pick(o.homeTeamOdds, o.moneyline?.home),
    away: pick(o.awayTeamOdds, o.moneyline?.away),
    ...(hasDraws ? { draw: pick(o.drawOdds, o.moneyline?.draw) } : {}),
  };
  if (!prices.home || !prices.away || (hasDraws && !prices.draw)) return null;
  return impliedFromDecimal(prices as Record<string, number>);
}

/**
 * Goals and cards. The scoreboard lists goals, yellow and red cards, naming the player in athletesInvolved. The
 * match summary's header lists goals and red cards only, with no type, naming the player in participants (the
 * scorer first, then the assist). An own goal is on the side of the team it counts for, named after the player
 * who put it in.
 */
function parseDetails(comp: any, homeEspnId: string): EventDetail[] {
  const out: EventDetail[] = [];
  for (const d of comp?.details ?? []) {
    const text = String(d?.type?.text ?? '').toLowerCase();
    let type: EventDetail['type'] | null = null;
    if (d?.redCard || text.includes('red card')) type = 'red_card';
    else if (d?.yellowCard || text.includes('yellow card')) type = 'yellow_card';
    else if (d?.scoringPlay || text.includes('goal')) type = d?.ownGoal || text.includes('own goal') ? 'own_goal' : d?.penaltyKick || text.includes('penalty') ? 'penalty_goal' : 'goal';
    if (!type || d?.shootout) continue;
    const clock = d?.clock?.displayValue ?? null;
    const who = d?.athletesInvolved?.[0] ?? d?.participants?.[0]?.athlete;
    out.push({
      type,
      minute: clock ? num(String(clock).split("'")[0]) : null,
      clock,
      side: String(d?.team?.id) === homeEspnId ? 'home' : 'away',
      player: who?.displayName ?? who?.shortName ?? null,
      at: num(d?.clock?.value),
    });
  }
  return out;
}

/** Yellow cards from a summary's keyEvents (a second yellow comes as a red card, which the header has). */
function keyEventYellows(keyEvents: any, homeEspnId: string): EventDetail[] {
  const out: EventDetail[] = [];
  for (const k of Array.isArray(keyEvents) ? keyEvents : []) {
    if (k?.type?.type !== 'yellow-card' || !k?.team?.id) continue;
    const clock = k?.clock?.displayValue ?? null;
    const who = k?.participants?.[0]?.athlete;
    out.push({
      type: 'yellow_card',
      minute: clock ? num(String(clock).split("'")[0]) : null,
      clock,
      side: String(k.team.id) === homeEspnId ? 'home' : 'away',
      player: who?.displayName ?? who?.shortName ?? null,
      at: num(k?.clock?.value),
    });
  }
  return out;
}

const isGoal = (d: EventDetail) => d.type === 'goal' || d.type === 'own_goal' || d.type === 'penalty_goal';
/** The same moment for the same team (the feeds write the minute the same way, e.g. 45'+2'). */
const sameMoment = (a: EventDetail, b: EventDetail) => a.side === b.side && (a.clock && b.clock ? a.clock === b.clock : a.minute === b.minute);
/** Order: the minute, then added time (45'+2' after 45'), then the seconds where the feed gives them. */
function eventOrder(a: EventDetail, b: EventDetail): number {
  const added = (d: EventDetail) => Number(/\+\s*(\d+)/.exec(d.clock ?? '')?.[1] ?? 0);
  return (a.minute ?? 999) - (b.minute ?? 999) || added(a) - added(b) || (a.at ?? 0) - (b.at ?? 0);
}

/**
 * The match page's goals and cards from its two copies of the match: `fresh` from the summary fetched for the page,
 * `known` from the scoreboard (or the page's last visit). Goals come from the summary when it lists any, as the
 * newer copy (a goal ruled out since then goes); cards come from both, shown once. A name missing from one copy is
 * taken from the other. In match order.
 */
export function mergeDetails(fresh: EventDetail[], known: EventDetail[]): EventDetail[] {
  const all = [...fresh, ...known];
  // the same event in the other copy: any goal at that moment (the copies may disagree on a penalty), or the same card
  const twin = (x: EventDetail, d: EventDetail) => (isGoal(d) ? isGoal(x) : x.type === d.type) && sameMoment(x, d);
  const named = (d: EventDetail) => (d.player ? d : { ...d, player: all.find((x) => x.player && twin(x, d))?.player ?? null });
  const goals = (fresh.some(isGoal) ? fresh : known).filter(isGoal);
  const cards: EventDetail[] = [];
  for (const c of all) {
    if (!isGoal(c) && !cards.some((x) => twin(x, c))) cards.push(c);
  }
  return [...goals, ...cards]
    .map(named)
    .map((d, i) => ({ d, i }))
    .sort((x, y) => eventOrder(x.d, y.d) || x.i - y.i)
    .map(({ d }) => d);
}

/** One ESPN event (scoreboard item, or summary header) -> SEvent. */
export function parseEvent(raw: any, league: LeagueDef): SEvent | null {
  const comp = raw?.competitions?.[0];
  const cs: any[] = comp?.competitors ?? [];
  const h = cs.find((c) => c?.homeAway === 'home') ?? cs[0];
  const a = cs.find((c) => c?.homeAway === 'away') ?? cs[1];
  const espnId = String(raw?.id ?? comp?.id ?? '');
  if (!h || !a || !espnId) return null;
  const sport = league.sport as SportSlug;
  const { status, clock } = mapStatus(comp?.status ?? raw?.status, sport);
  const started = status === 'live' || status === 'finished';
  const home = team(sport, h.team);
  const away = team(sport, a.team);
  const lines = (c: any): number[] => (c?.linescores ?? []).map((l: any) => num(l?.value ?? l?.displayValue) ?? 0);
  const hl = lines(h);
  const al = lines(a);
  const notes = comp?.notes?.[0]?.headline ?? comp?.type?.text ?? null;
  return {
    id: makeEventId(league.slug, espnId),
    espnId,
    league: league.slug,
    sport,
    start: new Date(comp?.date ?? raw?.date).toISOString(),
    status,
    clock,
    home,
    away,
    homeScore: started ? num(h.score?.value ?? h.score) : null,
    awayScore: started ? num(a.score?.value ?? a.score) : null,
    venue: comp?.venue?.fullName ?? null,
    neutral: !!comp?.neutralSite || !!league.neutral,
    round: typeof notes === 'string' && notes.length < 60 ? notes : null,
    details: parseDetails(comp, home.espnId),
    quarters: sport !== 'football' && hl.length && hl.length === al.length ? hl.map((v, i) => [v, al[i]] as [number, number]) : null,
    market: parseMarket(comp?.odds, !!sportOf(sport)?.hasDraws),
    preseason: raw?.season?.type === 1 || raw?.season?.slug === 'preseason',
  };
}

export type Scoreboard = { events: SEvent[]; season: string | null };

// ESPN's scoreboard accepts a single day (YYYYMMDD), a month (YYYYMM) or a year (YYYY), not
// arbitrary day ranges. Month/year buckets follow US Eastern time, so callers pad ranges.
async function scoreboardQuery(slug: string, dates: string | null, ttl: number): Promise<Scoreboard> {
  const lg = LEAGUE_BY_SLUG[slug];
  const q = dates ? `?dates=${dates}&limit=1000` : '';
  // past months are kept for days, so an odd reply mustn't be
  const data: any = await get(`${BASE}/${lg.espnSport}/${slug}/scoreboard${q}`, { ttl, usable: ttl >= 86400 ? (d) => Array.isArray(d?.events) : undefined });
  const events = (data?.events ?? []).map((e: any) => parseEvent(e, lg)).filter(Boolean) as SEvent[];
  if (CHECKED_SPORTS.has(lg.espnSport)) reportFeed('scoreboard', slug, checkScoreboard(data, events.length));
  const logo = parseLeagueLogos(data?.leagues?.[0]?.logos);
  if (logo) rememberLeagueLogo(slug, logo);
  const s = data?.leagues?.[0]?.season;
  // a past month's scoreboard names its own (older) season: the current season only moves forward
  const known = seasonInfo.get(slug);
  if (s?.year && (!known || Number(s.year) >= known.year)) seasonInfo.set(slug, { year: Number(s.year), type: String(s?.type?.id ?? s?.type?.type ?? '1'), start: s?.startDate ?? null, name: s?.displayName ?? String(s.year) });
  return { events, season: s?.displayName ?? (s?.year ? String(s.year) : null) };
}

/** Season year/type as ESPN numbers them (needed by its statistics endpoints). */
export type SeasonInfo = { year: number; type: string; start: string | null; name: string };
const seasonInfo = new Map<string, SeasonInfo>();
export async function currentSeason(slug: string): Promise<SeasonInfo | null> {
  if (!seasonInfo.has(slug)) await scoreboardQuery(slug, null, 300).catch(() => null);
  return seasonInfo.get(slug) ?? null;
}

/** Today's / the current round's matches: the freshest view for live scores. */
export const scoreboardCurrent = (slug: string, ttl: number) => scoreboardQuery(slug, null, ttl);
export const scoreboardYear = (slug: string, year: number, ttl: number) => scoreboardQuery(slug, String(year), ttl);

const monthKey = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

/** Every match in [from, to] (whole months are fetched and cached); live data merged on top. */
export async function scoreboard(slug: string, from: Date, to: Date, ttl: number): Promise<Scoreboard> {
  const now = Date.now();
  const months: string[] = [];
  const cur = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (cur.getTime() <= to.getTime()) {
    months.push(monthKey(cur));
    cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  const thisMonth = monthKey(new Date(now));
  const parts = await Promise.all(
    months.map((m) => scoreboardQuery(slug, m, m === thisMonth ? Math.max(ttl, 120) : m < thisMonth ? 6 * 3600 : 900)),
  );
  const byId = new Map<string, SEvent>();
  let season: string | null = null;
  for (const p of parts) {
    season = p.season ?? season;
    for (const e of p.events) byId.set(e.id, e);
  }
  if (from.getTime() <= now + 2 * DAY_MS && to.getTime() >= now - 2 * DAY_MS) {
    const live = await scoreboardQuery(slug, null, Math.min(ttl, 30));
    season = live.season ?? season;
    for (const e of live.events) byId.set(e.id, e); // freshest status/score wins
  }
  return { events: [...byId.values()], season };
}

const DAY_MS = 86_400_000;

export async function summary(eventId: string, ttl: number): Promise<SummaryExtra> {
  const ids = splitEventId(eventId);
  if (!ids) return { event: null, injuries: null, predictor: null, h2h: null, attendance: null };
  const lg = LEAGUE_BY_SLUG[ids.league];
  const data: any = await get(`${BASE}/${lg.espnSport}/${lg.slug}/summary?event=${ids.espnId}`, { ttl });
  const header = data?.header;
  const event = header ? parseEvent({ id: header.id ?? ids.espnId, competitions: header.competitions, season: header.season }, lg) : null;
  if (CHECKED_SPORTS.has(lg.espnSport)) reportFeed('summary', lg.slug, checkSummary(data, !!event));
  if (event && !event.market) event.market = parseMarket(data?.pickcenter, !!sportOf(lg.sport)?.hasDraws);
  if (event && !event.venue) event.venue = data?.gameInfo?.venue?.fullName ?? null;
  // the header has no yellow cards; keyEvents (the Timeline's list) has them, written like the scoreboard's
  if (event && !event.details.some((d) => d.type === 'yellow_card')) event.details = mergeDetails(event.details, keyEventYellows(data?.keyEvents, event.home.espnId));
  const homeId = event?.home.espnId;

  // Team news (ESPN publishes it for some sports/leagues only)
  let injuries: SummaryExtra['injuries'] = null;
  if (Array.isArray(data?.injuries) && event) {
    const leaders = new Map<string, number>(); // player -> importance from season leaders
    for (const t of data?.leaders ?? []) {
      for (const cat of t?.leaders ?? []) {
        (cat?.leaders ?? []).forEach((l: any, i: number) => {
          const n = l?.athlete?.displayName;
          if (n) leaders.set(n, Math.max(leaders.get(n) ?? 0, i === 0 ? 1 : 0.7));
        });
      }
    }
    injuries = { home: [], away: [] };
    for (const t of data.injuries) {
      const side = String(t?.team?.id) === homeId ? 'home' : 'away';
      for (const inj of t?.injuries ?? []) {
        const player = inj?.athlete?.displayName ?? inj?.athlete?.shortName;
        if (!player) continue;
        const st = String(inj?.status ?? '').toLowerCase();
        const status = st.includes('out') || st.includes('injur') ? 'injured' : st.includes('susp') ? 'suspended' : 'doubtful';
        const detail = [inj?.details?.type, inj?.details?.detail].filter(Boolean).join(' – ') || inj?.shortComment || null;
        injuries[side].push({ player, position: inj?.athlete?.position?.abbreviation ?? '', status, detail, importance: leaders.get(player) ?? 0.3 });
      }
    }
  }

  // ESPN Analytics matchup predictor (win %)
  let predictor: Probs | null = null;
  const ph = num(data?.predictor?.homeTeam?.gameProjection);
  const pa = num(data?.predictor?.awayTeam?.gameProjection);
  if (ph !== null && pa !== null && ph + pa > 0) {
    const tie = lg.sport === 'football' ? Math.max(0, 100 - ph - pa) : 0; // ESPN's soccer predictor leaves the draw implicit
    predictor = lg.sport === 'football' ? { home: ph / 100, draw: tie / 100, away: pa / 100 } : { home: ph / (ph + pa), away: pa / (ph + pa) };
  }

  // head-to-head: ESPN's season-series / last meetings
  let h2h: SummaryExtra['h2h'] = null;
  const series: any[] = (data?.seasonseries ?? []).flatMap((x: any) => x?.events ?? []);
  if (series.length) {
    h2h = series
      .filter((g: any) => g?.statusType?.completed || g?.status === 'post')
      .map((g: any) => {
        const h = (g?.competitors ?? []).find((c: any) => c?.homeAway === 'home');
        const a = (g?.competitors ?? []).find((c: any) => c?.homeAway === 'away');
        return { date: g?.date, homeEspnId: String(h?.team?.id ?? ''), awayEspnId: String(a?.team?.id ?? ''), homeScore: num(h?.score), awayScore: num(a?.score) };
      })
      .filter((g: any) => g.date && g.homeScore !== null && g.awayScore !== null)
      .sort((x: any, y: any) => String(y.date).localeCompare(String(x.date))) as NonNullable<SummaryExtra['h2h']>;
  }
  return { event, injuries, predictor, h2h, attendance: num(data?.gameInfo?.attendance) };
}

export type StandingRowRaw = {
  team: TeamInfo;
  group: string | null;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  otLosses: number | null;
  pf: number;
  pa: number;
  points: number;
  winPct: number | null;
  gamesBehind: string | null;
  streak: string | null;
  note: string | null;
  noteColor: string | null;
  /** points taken off by the competition (shown under the table) */
  deductions: number | null;
};

/** Rows of an ESPN standings response (any season). */
function parseStandingRows(data: any, sport: SportSlug): StandingRowRaw[] {
  const groups: any[] = data?.children?.length ? data.children : [data];
  const out: StandingRowRaw[] = [];
  for (const g of groups) {
    const entries: any[] = g?.standings?.entries ?? [];
    const rows = entries.map((e) => {
      const s: Record<string, number> = {};
      const txt: Record<string, string> = {};
      for (const st of e?.stats ?? []) {
        const v = num(st?.value ?? st?.displayValue);
        if (st?.name && v !== null) s[st.name] = v;
        if (st?.type && v !== null) s[st.type] = v;
        if (st?.name && typeof st?.displayValue === 'string') txt[st.name] = st.displayValue;
      }
      const won = s.wins ?? 0;
      const lost = s.losses ?? 0;
      const ties = s.ties ?? 0;
      const otl = sport === 'ice-hockey' ? s.otLosses ?? s.overtimeLosses ?? 0 : null;
      const played = s.gamesPlayed ?? won + lost + ties + (otl ?? 0);
      return {
        team: team(sport, e?.team),
        group: groups.length > 1 ? g?.name ?? g?.abbreviation ?? null : null,
        position: s.rank ?? s.playoffSeed ?? 0,
        played,
        won,
        drawn: ties,
        lost,
        otLosses: otl,
        pf: s.pointsFor ?? 0,
        pa: s.pointsAgainst ?? 0,
        points: sport === 'football' ? s.points ?? 3 * won + ties : sport === 'ice-hockey' ? s.points ?? 2 * won + (otl ?? 0) : won,
        winPct: s.winPercent ?? (played ? won / played : null),
        gamesBehind: txt.gamesBehind && txt.gamesBehind !== '' ? txt.gamesBehind : null,
        streak: txt.streak ?? null,
        note: e?.note?.description ?? null,
        noteColor: typeof e?.note?.color === 'string' ? e.note.color : null,
        deductions: s.deductions ? s.deductions : null,
      };
    });
    const byRecord = (x: StandingRowRaw, y: StandingRowRaw) =>
      sport === 'football' || sport === 'ice-hockey' ? y.points - x.points || y.pf - y.pa - (x.pf - x.pa) : (y.winPct ?? 0) - (x.winPct ?? 0);
    rows.sort((x, y) => (x.position && y.position ? x.position - y.position : byRecord(x, y)));
    rows.forEach((r, i) => (r.position = i + 1));
    out.push(...rows);
  }
  return out;
}

// ------------------------------------------------------------------ seasons
/** A season ESPN keeps for a competition: the year as ESPN numbers it (2025 is 2025/26), the label, dates and type. */
export type SeasonOption = { year: number; label: string; start: string | null; end: string | null; type: string; hasTable: boolean };

/** ESPN's "2025-26" (or "2026") as the app writes seasons: "2025/26". */
export function seasonOptionLabel(raw: any): string {
  const y = String(raw?.seasonYears ?? '');
  const m = /^(\d{4})-(\d{2})$/.exec(y);
  if (m) return `${m[1]}/${m[2]}`;
  if (/^\d{4}$/.test(y)) return y;
  const d = /(\d{4})-(\d{2})\b/.exec(String(raw?.displayName ?? ''));
  return d ? `${d[1]}/${d[2]}` : String(raw?.year ?? '');
}

/** The seasons listed in a standings response, newest first. */
export function parseSeasons(data: any): SeasonOption[] {
  const list: any[] = Array.isArray(data?.seasons) ? data.seasons : [];
  return list
    .map((x) => ({
      year: Number(x?.year),
      label: seasonOptionLabel(x),
      start: typeof x?.startDate === 'string' ? x.startDate : null,
      end: typeof x?.endDate === 'string' ? x.endDate : null,
      type: String(x?.types?.[0]?.id ?? '1'),
      hasTable: Array.isArray(x?.types) && x.types.some((t: any) => t?.hasStandings === true),
    }))
    .filter((x) => Number.isInteger(x.year) && x.year > 1900 && x.label)
    .sort((a, b) => b.year - a.year);
}

/** The season a standings response is for: ESPN answers with the current table when it has none for the year asked. */
export function standingsYear(data: any): number | null {
  const first = (data?.children?.length ? data.children : [data])[0];
  return num(first?.standings?.season) ?? num(data?.season?.year);
}

export type StandingsResult = { rows: StandingRowRaw[]; year: number | null; seasons: SeasonOption[] };

/**
 * A competition's table for `season` (ESPN's year), or the current one for null. Null when ESPN sends a different
 * season from the one asked for. A past season's table doesn't change, so it is kept for a week.
 */
export async function standingsFor(slug: string, season: number | null): Promise<StandingsResult | null> {
  const lg = LEAGUE_BY_SLUG[slug];
  const sport = lg.sport as SportSlug;
  // (a cup may have no table at all, so only a league's old table is checked before it is kept)
  const usable = season !== null && lg.kind === 'league' ? (d: any) => Array.isArray(d?.children) || !!d?.standings : undefined;
  const data: any = await get(`${BASE_V2}/${lg.espnSport}/${slug}/standings${season === null ? '' : `?season=${season}`}`, { ttl: season === null ? 600 : 7 * 86400, usable });
  const year = standingsYear(data);
  if (season !== null && year !== season) return null;
  const out = parseStandingRows(data, sport);
  if (season === null && CHECKED_SPORTS.has(lg.espnSport)) reportFeed('standings', slug, checkStandings(data, out.length, lg.kind !== 'league'));
  return { rows: out, year, seasons: parseSeasons(data) };
}

export async function standings(slug: string): Promise<StandingRowRaw[]> {
  return (await standingsFor(slug, null))!.rows;
}

/**
 * Every match ESPN has for a past season, read month by month from its scoreboard. Months that are over never
 * change, so they are kept for a week. These matches are not added to the app's own history (data/history.ts).
 */
export async function seasonEvents(slug: string, start: string, end: string, now = Date.now()): Promise<SEvent[]> {
  const from = Date.parse(start);
  const to = Math.min(Date.parse(end), now);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return [];
  const months: string[] = [];
  const cur = new Date(Date.UTC(new Date(from).getUTCFullYear(), new Date(from).getUTCMonth(), 1));
  while (cur.getTime() <= to) {
    months.push(monthKey(cur));
    cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  const thisMonth = monthKey(new Date(now));
  const parts = await Promise.all(months.map((m) => scoreboardQuery(slug, m, m < thisMonth ? 7 * 86400 : 900)));
  const byId = new Map<string, SEvent>();
  for (const p of parts) for (const e of p.events) if (Date.parse(e.start) >= from && Date.parse(e.start) <= to) byId.set(e.id, e);
  return [...byId.values()].sort((a, b) => a.start.localeCompare(b.start));
}

export async function teams(slug: string): Promise<TeamInfo[]> {
  const lg = LEAGUE_BY_SLUG[slug];
  const listOf = (d: any): any[] => d?.sports?.[0]?.leagues?.[0]?.teams ?? [];
  const data: any = await get(`${BASE}/${lg.espnSport}/${slug}/teams`, { ttl: 7 * 86400, usable: (d) => listOf(d).length > 0 });
  const list = listOf(data);
  const out = list.map((t) => team(lg.sport as SportSlug, t?.team ?? t));
  if (CHECKED_SPORTS.has(lg.espnSport)) reportFeed('teams', slug, checkTeams(data, out));
  return out;
}
