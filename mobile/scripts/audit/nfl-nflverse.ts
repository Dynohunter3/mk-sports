/**
 * NFL on-device model re-tuned on nflverse results (CC BY 4.0: github.com/nflverse/nflverse-data, release
 * "schedules", games.csv), not ESPN. Walk-forward: every game is predicted from earlier games only, with the app's
 * own engine (BasketballModel with the american-football settings).
 *
 *   warm-up 1999-2005 · settings chosen on 2006-2018 (log loss) · reported on 2019-2026, never seen while tuning
 *
 * The closing spread in the same file is shown as the market's view for reference (converted with the model's own
 * spread of results). Regular season and play-offs; ties left out.
 *
 *   curl -sSfL -o /tmp/games.csv https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv
 *   node --import tsx scripts/audit/nfl-nflverse.ts /tmp/games.csv
 */
import { readFileSync } from 'node:fs';

import { BASKETBALL_DEFAULTS, BasketballModel, BasketballParams, evaluate, FinishedMatch, MARGIN_SPORTS, outcomeOf, Probs, probabilities } from '../../src/engine';

type Game = FinishedMatch & { season: number; spread: number | null; homeRest: number | null; awayRest: number | null };

function csv(text: string): Record<string, string>[] {
  const [head, ...rows] = text.trim().split('\n');
  const cols = head.split(',');
  return rows.map((r) => {
    const out: Record<string, string> = {};
    // the file has no quoted commas in the columns used here
    r.split(',').forEach((v, i) => (out[cols[i]] = v));
    return out;
  });
}

function load(path: string): Game[] {
  return csv(readFileSync(path, 'utf8'))
    .filter((r) => r.home_score !== 'NA' && r.home_score !== '' && r.away_score !== 'NA' && r.away_score !== '')
    .map((r) => ({
      id: r.game_id,
      season: Number(r.season),
      date: new Date(`${r.gameday}T${/^\d\d:\d\d$/.test(r.gametime) ? r.gametime : '13:00'}:00-05:00`),
      home: r.home_team,
      away: r.away_team,
      homeScore: Number(r.home_score),
      awayScore: Number(r.away_score),
      competition: 'nfl',
      neutral: r.location === 'Neutral',
      spread: r.spread_line && r.spread_line !== 'NA' ? Number(r.spread_line) : null,
      homeRest: r.home_rest && r.home_rest !== 'NA' ? Number(r.home_rest) : null,
      awayRest: r.away_rest && r.away_rest !== 'NA' ? Number(r.away_rest) : null,
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

// relocated franchises keep one rating (the app sees ESPN's current team ids, which carry over)
const SAME: Record<string, string> = { STL: 'LA', SD: 'LAC', OAK: 'LV' };
const team = (t: string) => SAME[t] ?? t;

const phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
function erf(x: number) {
  const s = Math.sign(x);
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}

function score(params: BasketballParams, gs: Game[], from: number, to: number) {
  const m = MARGIN_SPORTS['american-football'];
  const model = new BasketballModel({}, {}, { sport: 'american-football', name: m.name, unit: m.unit, unitShort: m.unitShort, defaults: params });
  const book = model.newBook();
  const pairs: [Probs, ReturnType<typeof outcomeOf>][] = [];
  const market: [Probs, ReturnType<typeof outcomeOf>][] = [];
  for (const g of gs) {
    const h = team(g.home);
    const a = team(g.away);
    if (g.season >= from && g.season <= to) {
      const inp = book.buildInput({ home: h, away: a, kickoff: g.date, competition: 'nfl', neutral: g.neutral });
      const o = outcomeOf(g.homeScore, g.awayScore);
      if (o !== 'draw' && Math.min(inp.home.games, inp.away.games) >= 3) {
        pairs.push([probabilities(model.predict(inp)), o]);
        if (g.spread !== null) {
          const ph = phi(g.spread / 13.5);
          market.push([{ home: ph, draw: 0, away: 1 - ph }, o]);
        }
      }
    }
    book.update({ ...g, home: h, away: a });
  }
  return { model: evaluate(pairs), market: evaluate(market) };
}

const GRID: Partial<Record<keyof BasketballParams, number[]>> = {
  k: [10, 14, 20, 26, 32, 40, 50],
  homeAdvantageElo: [0, 15, 30, 48, 60, 75],
  eloPointsPerPoint: [10, 15, 20, 25, 30, 45],
  eloWeight: [0.3, 0.45, 0.6, 0.7, 0.85, 1],
  netShrink: [0.3, 0.5, 0.6, 0.8, 1],
  pointsAlpha: [0.05, 0.08, 0.12, 0.15, 0.2, 0.3],
  homeCourtPts: [0, 1, 1.6, 2.2, 2.8],
  sigma: [12, 12.5, 13, 13.5, 14, 15],
};

const fmt = (r: ReturnType<typeof evaluate>) => `log loss ${r.logLoss.toFixed(4)}, hit ${(r.accuracy * 100).toFixed(1)}%, Brier ${r.brier.toFixed(4)}, n=${r.n}`;

const gs = load(process.argv[2]);
const current: BasketballParams = { ...BASKETBALL_DEFAULTS, ...MARGIN_SPORTS['american-football'].params };
let best = current;
let bestScore = score(best, gs, 2006, 2018).model;
console.log(`${gs.length} games ${gs[0].date.toISOString().slice(0, 10)} -> ${gs[gs.length - 1].date.toISOString().slice(0, 10)}`);
console.log(`current settings, tuning years 2006-18: ${fmt(bestScore)}`);
for (let round = 0; round < 3; round++) {
  let improved = false;
  for (const [key, values] of Object.entries(GRID) as [keyof BasketballParams, number[]][]) {
    for (const v of values) {
      const cand = { ...best, [key]: v };
      const s = score(cand, gs, 2006, 2018).model;
      if (s.logLoss < bestScore.logLoss - 1e-5) {
        best = cand;
        bestScore = s;
        improved = true;
      }
    }
  }
  if (!improved) break;
}
console.log(`tuned settings, tuning years 2006-18: ${fmt(bestScore)}`);
const keys = Object.keys(GRID) as (keyof BasketballParams)[];
console.log('tuned:', JSON.stringify(Object.fromEntries(keys.map((k) => [k, best[k]]))));
console.log('current:', JSON.stringify(Object.fromEntries(keys.map((k) => [k, current[k]]))));
for (const [label, from, to] of [['test 2019-2026', 2019, 2026], ['2024-2026 only', 2024, 2026]] as const) {
  const c = score(current, gs, from, to);
  const t = score(best, gs, from, to);
  console.log(`${label}: current ${fmt(c.model)} | tuned ${fmt(t.model)} | market (closing spread) ${fmt(t.market)}`);
}
