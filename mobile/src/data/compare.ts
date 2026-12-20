/**
 * The team comparison on the match page: both sides' league numbers this season, counting only matches played
 * before this one kicked off. Worked out on the phone from data the app keeps anyway:
 *
 * - results, goals, clean sheets and home/away records from the league's results history (history.ts);
 * - xG from the shots the xG table saves for each finished league match (xgtable.ts). Missing matches are
 *   downloaded once (each is then saved), or with data saver on only when asked.
 *
 * Only for football league matches: in a cup tie the two teams' seasons are in different competitions.
 */
import { useEffect, useState } from 'react';

import type { MatchDetail } from '@/api/types';

import { Compact, ensureHistory } from './history';
import { LEAGUE_BY_SLUG } from './leagues';
import { seasonStart } from './playerxg';
import { MatchShots, shotsFor } from './xgtable';

export type Wdl = { w: number; d: number; l: number };
export type Venue = Wdl & { played: number; points: number };
export type SideNumbers = {
  played: number;
  record: Wdl;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  /** the home side's home matches, or the away side's away matches (neutral grounds left out) */
  venue: Venue;
};
export type SideXg = { matches: number; xgFor: number; xgAgainst: number };
export type Comparison = { home: SideNumbers; away: SideNumbers };

/** At least this many league matches each, or the card is not shown (a number from one match says little). */
export const MIN_PLAYED = 3;
/** Matches finished this recently may still have their shots corrected, so they are not saved yet. */
const SETTLE_MS = 3 * 3600 * 1000;

const empty = (): SideNumbers => ({ played: 0, record: { w: 0, d: 0, l: 0 }, points: 0, goalsFor: 0, goalsAgainst: 0, cleanSheets: 0, venue: { played: 0, w: 0, d: 0, l: 0, points: 0 } });

/** The league matches in [from, before) that a team played, skipping this match. Exported for tests. */
export function seasonMatches(matches: Compact[], team: string, from: number, before: number, skip?: string): Compact[] {
  return matches.filter((m) => m[1] >= from && m[1] < before && m[0] !== skip && (m[2] === team || m[3] === team));
}

/** One side's numbers. `at` picks the venue record: 'home' for the home side, 'away' for the away side. */
export function sideNumbers(matches: Compact[], team: string, at: 'home' | 'away'): SideNumbers {
  const s = empty();
  for (const m of matches) {
    const home = m[2] === team;
    if (!home && m[3] !== team) continue;
    const gf = home ? m[4] : m[5];
    const ga = home ? m[5] : m[4];
    const res = gf > ga ? 'w' : gf === ga ? 'd' : 'l';
    const pts = res === 'w' ? 3 : res === 'd' ? 1 : 0;
    s.played += 1;
    s.record[res] += 1;
    s.points += pts;
    s.goalsFor += gf;
    s.goalsAgainst += ga;
    if (ga === 0) s.cleanSheets += 1;
    if (m[6] !== 1 && home === (at === 'home')) {
      s.venue.played += 1;
      s.venue[res] += 1;
      s.venue.points += pts;
    }
  }
  return s;
}

/** Both sides' numbers before kick-off, or null when either has played fewer than MIN_PLAYED league matches. */
export function compareFrom(matches: Compact[], home: string, away: string, from: number, before: number, skip?: string): Comparison | null {
  const h = sideNumbers(seasonMatches(matches, home, from, before, skip), home, 'home');
  const a = sideNumbers(seasonMatches(matches, away, from, before, skip), away, 'away');
  return h.played >= MIN_PLAYED && a.played >= MIN_PLAYED ? { home: h, away: a } : null;
}

/** A side's xG for and against over the matches with usable shots (the rest are left out, as in the xG table). */
export function sideXg(matches: Compact[], team: string, shots: Map<string, MatchShots | null | undefined>): SideXg {
  const out: SideXg = { matches: 0, xgFor: 0, xgAgainst: 0 };
  for (const m of matches) {
    const s = shots.get(m[0]);
    if (!s || !s.usable) continue;
    const h = s.h.reduce((x, y) => x + y, 0);
    const a = s.a.reduce((x, y) => x + y, 0);
    const home = m[2] === team;
    out.matches += 1;
    out.xgFor += home ? h : a;
    out.xgAgainst += home ? a : h;
  }
  return out;
}

export type CompareState = {
  loading: boolean;
  data: Comparison | null;
  /** both sides' league matches in the comparison */
  counted: { home: number; away: number };
  xg: { home: SideXg; away: SideXg } | null;
  /** matches whose shots are not on the phone yet (data saver on and not asked for) */
  xgToFetch: number;
  xgLoading: boolean;
};

const IDLE: CompareState = { loading: false, data: null, counted: { home: 0, away: 0 }, xg: null, xgToFetch: 0, xgLoading: false };

/** The comparison for a match page. `download`: fetch match reports that are not saved yet (data saver off, or asked). */
export function useTeamCompare(m: MatchDetail | undefined, download: boolean): CompareState {
  const [state, setState] = useState<CompareState>(IDLE);
  const league = m?.league.id ?? '';
  const ok = !!m && m.sport === 'football' && LEAGUE_BY_SLUG[league]?.kind === 'league';
  const homeId = m?.home.id.split(':')[1] ?? '';
  const awayId = m?.away.id.split(':')[1] ?? '';
  const kickoff = m ? Date.parse(m.start_time) : 0;
  const matchId = m?.id.split('~')[1];
  useEffect(() => {
    if (!ok || !homeId || !awayId || !Number.isFinite(kickoff)) {
      setState(IDLE);
      return;
    }
    let alive = true;
    setState((s) => ({ ...s, loading: true })); // keeps the card in place when xG is asked for
    void (async () => {
      const h = await ensureHistory(league);
      const from = seasonStart(league, kickoff);
      const hm = seasonMatches(h.matches, homeId, from, kickoff, matchId);
      const am = seasonMatches(h.matches, awayId, from, kickoff, matchId);
      const data = compareFrom(h.matches, homeId, awayId, from, kickoff, matchId);
      if (!alive) return;
      const counted = { home: hm.length, away: am.length };
      setState({ ...IDLE, data, counted, xgLoading: !!data });
      if (!data) return;
      // xG: saved shots first; the rest downloaded (once each) unless data saver holds them back
      const ids = [...new Set([...hm, ...am].filter((x) => x[1] < Date.now() - SETTLE_MS).map((x) => x[0]))];
      const shots = new Map<string, MatchShots | null | undefined>();
      for (const id of ids) shots.set(id, await shotsFor(league, id, false));
      const missing = ids.filter((id) => shots.get(id) === undefined);
      if (missing.length && !download) {
        if (alive) setState((s) => ({ ...s, xgLoading: false, xgToFetch: missing.length }));
        return;
      }
      const queue = [...missing];
      const worker = async () => {
        while (queue.length && alive) {
          const id = queue.shift()!;
          shots.set(id, await shotsFor(league, id, true));
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      if (!alive) return;
      const xg = { home: sideXg(hm, homeId, shots), away: sideXg(am, awayId, shots) };
      setState((s) => ({ ...s, xgLoading: false, xgToFetch: 0, xg: xg.home.matches && xg.away.matches ? xg : null }));
    })().catch(() => alive && setState(IDLE));
    return () => {
      alive = false;
    };
  }, [ok, league, homeId, awayId, kickoff, matchId, download]);
  return state;
}
