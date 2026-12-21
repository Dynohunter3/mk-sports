/**
 * Formula 1 chances from the MK Sports pipeline (pipeline/mkmodel/f1.py): each driver's chance to win and to finish
 * on the podium in the next Grand Prix, from recent form and, once it's done, qualifying. Built from Jolpica-F1 data
 * (CC BY-NC-SA 4.0), not ESPN. Published as f1.json on the site; empty between seasons and before round 1's
 * qualifying. Tested on 2022-26 (docs/audit/F1_MODEL.md).
 */
import { get } from './http';
import { SITE } from './pleagues';

export type F1Chance = { id: string; name: string; family: string | null; code: string | null; team: string; grid: number | null; win: number; podium: number };
export type F1Stage = 'before_qualifying' | 'after_qualifying';
export type F1Prediction = {
  race: { season: number; round: number; name: string; date: string; time: string | null; circuit: string | null; country: string | null };
  stage: F1Stage;
  drivers: F1Chance[];
};
type StageRecord = { races: number; favourite_won: number; podium_named_right: number; win_log_loss: number };
export type F1Backtest = {
  seasons: [number, number];
  total: Record<F1Stage, StageRecord>;
  baselines: { races: number; pole_sitter_won: number; championship_leader_won: number; qualifying_top3_podium_named_right: number; grid_only_win_log_loss: number };
};
export type F1Model = { generatedAt: string; prediction: F1Prediction | null; backtest: F1Backtest | null };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export function parseF1Model(j: any): F1Model | null {
  if (!j || typeof j !== 'object' || typeof j.generated_at !== 'string') return null;
  let prediction: F1Prediction | null = null;
  const p = j.prediction;
  if (p && p.race && Array.isArray(p.drivers) && (p.stage === 'before_qualifying' || p.stage === 'after_qualifying')) {
    const drivers = (p.drivers as any[])
      .map((d) => ({ id: str(d?.id) ?? '', name: str(d?.name) ?? '', family: str(d?.family), code: str(d?.code), team: str(d?.team) ?? '', grid: num(d?.grid), win: num(d?.win) ?? -1, podium: num(d?.podium) ?? -1 }))
      .filter((d) => d.id && d.name && d.win >= 0 && d.win <= 1 && d.podium >= 0 && d.podium <= 1);
    if (drivers.length >= 3 && str(p.race.name) && str(p.race.date)) {
      prediction = {
        race: { season: num(p.race.season) ?? 0, round: num(p.race.round) ?? 0, name: p.race.name, date: p.race.date, time: str(p.race.time), circuit: str(p.race.circuit), country: str(p.race.country) },
        stage: p.stage,
        drivers: drivers.sort((a, b) => b.win - a.win || b.podium - a.podium),
      };
    }
  }
  const b = j.backtest;
  const backtest: F1Backtest | null = b?.total?.after_qualifying && b?.baselines ? (b as F1Backtest) : null;
  return { generatedAt: j.generated_at, prediction, backtest };
}

/** The published chances, or null when there are none (or the site can't be reached). Never throws. */
export async function f1Model(): Promise<F1Model | null> {
  try {
    return parseF1Model(await get<any>(`${SITE}/f1.json`, { ttl: 1800, retries: 1, timeoutMs: 10000 }));
  } catch {
    return null;
  }
}

const DAY = 86_400_000;
/** Is this prediction for the race starting at `raceStart`? (ESPN's weekend; the race date within two days.) */
export function forRace(p: F1Prediction | null | undefined, raceStart: string | null | undefined): boolean {
  if (!p || !raceStart) return false;
  const a = Date.parse(`${p.race.date}T12:00:00Z`);
  const b = Date.parse(raceStart);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 2 * DAY;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The model's entry for a driver as another source names them ("Max Verstappen", "Kimi Antonelli"). */
export function chanceFor(name: string, p: F1Prediction | null | undefined): F1Chance | undefined {
  if (!p || !name) return undefined;
  const n = norm(name);
  const exact = p.drivers.find((d) => norm(d.name) === n);
  if (exact) return exact;
  const last = n.split(' ').pop() ?? '';
  const byFamily = p.drivers.filter((d) => norm(d.family ?? d.name.split(' ').pop() ?? '') === last);
  return byFamily.length === 1 ? byFamily[0] : undefined;
}

/** The AI's podium: the three likeliest to finish in the top three, the likeliest winner first. */
export function aiPodium(p: F1Prediction): [F1Chance, F1Chance, F1Chance] {
  const top = [...p.drivers].sort((a, b) => b.podium - a.podium).slice(0, 3);
  return top.sort((a, b) => b.win - a.win) as [F1Chance, F1Chance, F1Chance];
}
