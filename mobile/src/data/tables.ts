/**
 * League tables beyond ESPN's official one: the qualification and relegation zones, position changes, home and away
 * tables, and league-only form.
 *
 * - Zones come from ESPN's own note on each row ("Champions League", "Relegation playoff", ...), so each
 *   competition gets its real rules; the colours are mapped to one consistent set. The NBA has no notes, but its
 *   lines are fixed (1-6 play-offs, 7-10 play-in in each conference).
 * - Movement, home/away and form are worked out from the season's results stored on the phone (data/history.ts).
 *   They are only shown when that results table agrees with ESPN's official table (played and points for every
 *   team, after points deductions); otherwise they are left out rather than shown wrong. ESPN's own "rankChange"
 *   field was 0 for every team in every league checked (Dec 2026), so it isn't used.
 */
import type { Compact } from './history';

export type Zone = { key: string; label: string; color: string };
export type Venue = 'all' | 'home' | 'away';
export type Result = 'W' | 'D' | 'L';
export type TableRow = { id: string; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; points: number };

// one colour per kind of place, whatever shade ESPN suggests (its are pale pastels for white pages)
const ZONES: [RegExp, string, string][] = [
  [/champions league qual/i, 'ucl-q', '#60A5FA'],
  [/champions league/i, 'ucl', '#2563EB'],
  [/europa league qual/i, 'uel-q', '#FDBA74'],
  [/europa league/i, 'uel', '#F97316'],
  [/conference league/i, 'uecl', '#22C55E'],
  [/libertadores/i, 'lib', '#2563EB'],
  [/sudamericana/i, 'sud', '#F97316'],
  [/promotion play-?off/i, 'promo-po', '#86EFAC'],
  [/promot/i, 'promo', '#16A34A'],
  [/relegation play-?off/i, 'releg-po', '#FCA5A5'],
  [/relegat/i, 'releg', '#DC2626'],
  [/play-?in/i, 'playin', '#C4B5FD'],
  [/play-?off/i, 'playoff', '#8B5CF6'],
];

/** The zone for ESPN's row note (its description, and its colour as a fallback). */
export function zoneOf(description: string | null | undefined, espnColor?: string | null): Zone | null {
  const d = (description ?? '').trim();
  if (!d) return null;
  for (const [re, key, color] of ZONES) if (re.test(d)) return { key, label: d, color };
  const c = (espnColor ?? '').replace(/^#+/, '');
  return { key: d.toLowerCase(), label: d, color: /^[0-9a-f]{6}$/i.test(c) ? `#${c}` : '#94A3B8' };
}

/** NBA: 1-6 in each conference go to the play-offs, 7-10 to the play-in tournament. */
export function nbaZone(positionInConference: number): Zone | null {
  if (positionInConference >= 1 && positionInConference <= 6) return { key: 'playoff', label: 'Play-offs', color: '#8B5CF6' };
  if (positionInConference <= 10) return { key: 'playin', label: 'Play-in', color: '#C4B5FD' };
  return null;
}

/** A league table from results (3 points a win, 1 a draw), between `from` and `before`; deductions apply to "all" only. */
export function tableFromResults(matches: Compact[], opts: { from: number; before?: number; venue?: Venue; deductions?: Record<string, number> }): TableRow[] {
  const venue = opts.venue ?? 'all';
  const rows = new Map<string, TableRow>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 }));
    return r;
  };
  const add = (id: string, gf: number, ga: number) => {
    const r = row(id);
    r.played += 1;
    r.gf += gf;
    r.ga += ga;
    if (gf > ga) {
      r.won += 1;
      r.points += 3;
    } else if (gf === ga) {
      r.drawn += 1;
      r.points += 1;
    } else r.lost += 1;
  };
  for (const m of matches) {
    const [, at, home, away, hg, ag] = m;
    if (at < opts.from || (opts.before !== undefined && at >= opts.before)) continue;
    if (venue !== 'away') add(home, hg, ag);
    else row(home);
    if (venue !== 'home') add(away, ag, hg);
    else row(away);
  }
  if (venue === 'all') for (const [id, pts] of Object.entries(opts.deductions ?? {})) if (pts) row(id).points -= pts;
  return [...rows.values()].sort((a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.id.localeCompare(b.id));
}

/** Does the results table agree with the official one (same played and points for every official team)? */
export function agrees(official: { id: string; played: number; points: number }[], computed: TableRow[]): boolean {
  const byId = new Map(computed.map((r) => [r.id, r]));
  return official.length > 0 && official.every((o) => byId.get(o.id)?.played === o.played && byId.get(o.id)?.points === o.points);
}

/** Places gained (+) or lost (-) since `days` ago, by the results table; null when it doesn't agree with the official one. */
export function movement(
  official: { id: string; played: number; points: number }[],
  matches: Compact[],
  opts: { from: number; now?: number; days?: number; deductions?: Record<string, number> },
): Map<string, number> | null {
  const now = opts.now ?? Date.now();
  const cur = tableFromResults(matches, { from: opts.from, deductions: opts.deductions });
  if (!agrees(official, cur)) return null;
  const before = tableFromResults(matches, { from: opts.from, before: now - (opts.days ?? 7) * 86_400_000, deductions: opts.deductions });
  if (!before.some((r) => r.played > 0)) return null; // the season had not started a week ago
  const rank = (rows: TableRow[]) => new Map(rows.map((r, i) => [r.id, i + 1]));
  const was = rank(before);
  const out = new Map<string, number>();
  official.forEach((o, i) => out.set(o.id, (was.get(o.id) ?? i + 1) - (i + 1)));
  return out;
}

/** A team's last `n` league results, oldest first. */
export function leagueForm(matches: Compact[], teamId: string, from: number, n = 5): Result[] {
  const mine = matches.filter((m) => m[1] >= from && (m[2] === teamId || m[3] === teamId)).sort((a, b) => a[1] - b[1]);
  return mine.slice(-n).map((m) => {
    const [gf, ga] = m[2] === teamId ? [m[4], m[5]] : [m[5], m[4]];
    return gf > ga ? 'W' : gf === ga ? 'D' : 'L';
  });
}

/** "2026/27" for seasons across two years (European football, NBA, NHL); "2026" for calendar-year ones (MLS, NFL, MLB). */
export function seasonLabel(start: number, acrossYears: boolean): string {
  const y = new Date(start).getUTCFullYear();
  return acrossYears ? `${y}/${String((y + 1) % 100).padStart(2, '0')}` : String(y);
}
