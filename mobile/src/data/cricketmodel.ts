/**
 * Cricket win chances from the MK Sports pipeline (pipeline/mkmodel/cricket.py): Elo ratings built from Cricsheet
 * results (Open Data Commons Attribution License), not ESPN, published as cricket.json. The phone matches ESPN's
 * team names and format to a rating pool and works out the chance, with home advantage when the ground is one of a
 * team's home cities (the same rule the backtest used). Tested on 2023-26 (docs/audit/CRICKET_MODEL.md).
 */
import { get } from './http';
import { SITE } from './pleagues';

export type CricketPool = { home_advantage: number; draw_rate: number | null; teams: Record<string, { rating: number; matches: number; last: string }> };
type KindRecord = { test: { matches: number; hit_rate: number; log_loss: number }; plain_elo: { matches: number; hit_rate: number; log_loss: number } };
export type CricketModel = {
  generated_at: string;
  pools: Record<string, CricketPool>;
  places: Record<'international' | 'club', Record<string, Record<string, number>>>;
  home_rule: { min_matches: number; times_opponent: number };
  backtest: Partial<Record<'international' | 'club' | 'all', KindRecord>> | null;
};
export type CricketChance = { a: number; b: number; draw: number | null; home: 0 | 1 | null; kind: 'international' | 'club' };

export function parseCricketModel(j: any): CricketModel | null {
  if (!j || typeof j !== 'object' || typeof j.generated_at !== 'string' || !j.pools || typeof j.pools !== 'object') return null;
  return {
    generated_at: j.generated_at,
    pools: j.pools,
    places: { international: j.places?.international ?? {}, club: j.places?.club ?? {} },
    home_rule: { min_matches: Number(j.home_rule?.min_matches) || 2, times_opponent: Number(j.home_rule?.times_opponent) || 3 },
    backtest: j.backtest ?? null,
  };
}

/** The published ratings, or null when they can't be had. Never throws. */
export async function cricketModel(): Promise<CricketModel | null> {
  try {
    return parseCricketModel(await get<any>(`${SITE}/cricket.json`, { ttl: 6 * 3600, retries: 1, timeoutMs: 10000 }));
  } catch {
    return null;
  }
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const WOMEN = /\s+women$/i;
/** ESPN's name as Cricsheet writes it: "New Zealand Women" -> "New Zealand", "Hyderabad (India)" -> "Hyderabad". */
export const baseName = (name: string) =>
  name
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(WOMEN, '')
    .trim();

/** Tests and first-class, one-day, or T20, from ESPN's class card ("Test", "Women's ODI", "List A", "Twenty20"…). */
export function familyOf(format: string | null): 'long' | 'oneday' | 't20' | null {
  const f = (format ?? '').toLowerCase();
  if (/test|first-class|first class/.test(f)) return 'long';
  if (/t20|twenty20/.test(f)) return 't20';
  if (/odi|list a|one-day|one day|\bod\b/.test(f)) return 'oneday';
  return null;
}

const findTeam = (pool: CricketPool, name: string) => {
  const n = fold(name);
  const key = Object.keys(pool.teams).find((k) => fold(k) === n);
  return key ? { key, ...pool.teams[key] } : null;
};

/** Which team is at home, by the published counts of matches each has played in the place named in ESPN's venue. */
export function homeSide(model: CricketModel, kind: 'international' | 'club', a: string, b: string, venue: string | null): 0 | 1 | null {
  if (!venue) return null;
  const pa = model.places[kind]?.[a] ?? {};
  const pb = model.places[kind]?.[b] ?? {};
  const v = ` ${fold(venue).replace(/[^a-z0-9]+/g, ' ')} `;
  const hit = [...new Set([...Object.keys(pa), ...Object.keys(pb)])]
    .filter((c) => v.includes(` ${fold(c).replace(/[^a-z0-9]+/g, ' ').trim()} `))
    .sort((x, y) => y.length - x.length)[0];
  if (!hit) return null;
  const ca = pa[hit] ?? 0;
  const cb = pb[hit] ?? 0;
  const { min_matches: min, times_opponent: times } = model.home_rule;
  if (ca >= min && ca >= times * Math.max(cb, 0.5)) return 0;
  if (cb >= min && cb >= times * Math.max(ca, 0.5)) return 1;
  return null;
}

/** Each side's chance (and the draw's, for Tests and first-class) for one ESPN match, or null when the model has
 * no rating for both teams in that format. */
export function cricketChance(m: { format: string | null; venue: string | null; teams: { name: string }[] }, model: CricketModel | null | undefined): CricketChance | null {
  if (!model || m.teams.length !== 2) return null;
  const fam = familyOf(m.format);
  if (!fam) return null;
  const [ta, tb] = m.teams;
  const women = WOMEN.test(ta.name) || WOMEN.test(tb.name) || /women/i.test(m.format ?? '');
  const gender = women ? 'female' : 'male';
  for (const kind of ['international', 'club'] as const) {
    const pool = model.pools[`${gender}:${fam}:${kind}`];
    if (!pool) continue;
    const ra = findTeam(pool, baseName(ta.name));
    const rb = findTeam(pool, baseName(tb.name));
    if (!ra || !rb || ra.key === rb.key) continue;
    const home = homeSide(model, kind, ra.key, rb.key, m.venue);
    const adv = home === 0 ? pool.home_advantage : home === 1 ? -pool.home_advantage : 0;
    const p = 1 / (1 + 10 ** (-(ra.rating - rb.rating + adv) / 400));
    const d = fam === 'long' && pool.draw_rate != null ? pool.draw_rate : null;
    return { a: (1 - (d ?? 0)) * p, b: (1 - (d ?? 0)) * (1 - p), draw: d, home, kind };
  }
  return null;
}
