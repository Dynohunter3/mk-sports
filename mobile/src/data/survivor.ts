/**
 * Survivor: a free weekly football game against the AI, stored on this phone.
 *
 * - Each week (Monday to Sunday by kick-off, UTC, the same weeks as the banker) pick one team to win.
 * - A team can be picked only once in a run.
 * - A win keeps you in. A draw or a defeat ends the run, and so does a week without a pick.
 * - A match called off (or moved to another week) doesn't count: pick again if there's time; if not, you survive it.
 *
 * The AI plays alongside you, in the same weeks and on the same matches: when you make a week's pick, it makes its
 * own from that week's matches that haven't kicked off, taking the team the model gives the best chance of winning
 * among those it hasn't used. Its run ends on a draw or defeat too; whoever lasts longer wins the run.
 *
 * No money and no prizes; nothing leaves the phone except the run length on private-league score cards.
 */
import type { SEvent, TeamInfo } from './espn';
import { gameState, loadGame, PickError, persistGame, weekKey } from './game';

export type SvSide = 'home' | 'away';
export type SvPick = {
  week: string;
  matchId: string;
  league: string;
  kickoff: string;
  side: SvSide;
  team: { id: string; name: string; code: string; color: string; logo: string | null };
  opponent: { id: string; name: string; code: string; color: string; logo: string | null };
  /** the model's chance of this team winning when the pick was made, if it had one */
  prob: number | null;
  status: 'pending' | 'won' | 'lost' | 'void';
  score: [number, number] | null;
  made_at: string;
};
export type SvEnd = { week: string; reason: 'lost' | 'draw' | 'missed' };
export type SvRun = { id: string; started: string; picks: SvPick[]; ai: SvPick[]; ended: SvEnd | null; ai_ended: SvEnd | null };
export type SurvivorState = { runs: SvRun[] };

/** The model's win chances for an upcoming match, or null when it has no prediction. */
export type ChanceFn = (ev: SEvent) => { home: number; away: number } | null;

// ------------------------------------------------------------------ weeks
const DAY = 86_400_000;
/** The Monday 00:00 UTC that starts ISO week `wk` ("2026-W49"). */
export function weekStart(wk: string): number {
  const m = /^(\d{4})-W(\d{2})$/.exec(wk);
  if (!m) throw new Error(`bad week ${wk}`);
  const y = Number(m[1]);
  const jan4 = Date.UTC(y, 0, 4);
  const dow = new Date(jan4).getUTCDay() || 7;
  return jan4 - (dow - 1) * DAY + (Number(m[2]) - 1) * 7 * DAY;
}
export const weekEnd = (wk: string) => weekStart(wk) + 7 * DAY;
export const nextWeek = (wk: string) => weekKey(new Date(weekStart(wk) + 7 * DAY + DAY));
export const weekOf = (iso: string | number) => weekKey(new Date(iso));

// ------------------------------------------------------------------ pure rules
export const emptySurvivor = (): SurvivorState => ({ runs: [] });
export const currentRun = (s: SurvivorState): SvRun | null => {
  const r = s.runs[s.runs.length - 1];
  return r && !r.ended ? r : null;
};
const counts = (p: SvPick) => p.status !== 'void';
/** Weeks survived: won picks, plus weeks whose match was called off with no time to pick again. */
export const weeksSurvived = (picks: SvPick[]) => {
  const weeks = new Set<string>();
  for (const p of picks) if (p.status === 'won' || (p.status === 'void' && !picks.some((q) => q.week === p.week && q !== p && q.status !== 'void'))) weeks.add(p.week);
  return weeks.size;
};
const usedTeams = (picks: SvPick[], exceptWeek?: string) => new Set(picks.filter((p) => counts(p) && p.week !== exceptWeek).map((p) => p.team.id));
const activePick = (picks: SvPick[], wk: string) => picks.find((p) => p.week === wk && p.status !== 'void') ?? null;
const lastWeek = (picks: SvPick[]) => picks.reduce<string | null>((w, p) => (!w || p.week > w ? p.week : w), null);

const teamOf = (t: TeamInfo) => ({ id: t.id, name: t.short || t.name, code: t.abbr, color: t.color, logo: t.logo ?? null });
function pickFor(ev: SEvent, side: SvSide, prob: number | null, now: number): SvPick {
  const [mine, theirs] = side === 'home' ? [ev.home, ev.away] : [ev.away, ev.home];
  return { week: weekOf(ev.start), matchId: ev.id, league: ev.league, kickoff: ev.start, side, team: teamOf(mine), opponent: teamOf(theirs), prob, status: 'pending', score: null, made_at: new Date(now).toISOString() };
}

/**
 * End runs whose next week passed without a pick (yours, then the AI's, which only picks when you do). Returns true
 * if anything changed. A week counts as picked when it holds a pick that wasn't called off, or one that was called
 * off too late to pick again.
 */
export function closeMissedWeeks(s: SurvivorState, now: number): boolean {
  const run = currentRun(s);
  if (!run) return false;
  const last = lastWeek(run.picks);
  if (!last) return false;
  if (run.picks.some((p) => p.status === 'pending')) return false; // wait for the result first
  const due = nextWeek(last);
  if (now < weekEnd(due)) return false;
  run.ended = { week: due, reason: 'missed' };
  return true;
}

/** Can this match be picked now, for this run? Throws PickError with a reason the screen shows. */
export function checkPick(s: SurvivorState, ev: SEvent, side: SvSide, now: number) {
  if (ev.sport !== 'football') throw new PickError('not_supported', 'Survivor is for football matches');
  if (ev.status !== 'scheduled' || now >= Date.parse(ev.start)) throw new PickError('locked', 'That match has kicked off', 409);
  const wk = weekOf(now);
  if (weekOf(ev.start) !== wk) throw new PickError('wrong_week', "Pick a match from this week (Monday to Sunday). Next week's opens on Monday.");
  const run = currentRun(s);
  if (!run) return;
  const cur = activePick(run.picks, wk);
  if (cur && now >= Date.parse(cur.kickoff)) throw new PickError('week_locked', `This week's pick (${cur.team.name}) has already kicked off`, 409);
  const team = side === 'home' ? ev.home : ev.away;
  if (usedTeams(run.picks, wk).has(team.id)) throw new PickError('team_used', `You've already used ${team.short || team.name} in this run`);
}

/** The AI's pick for a week: the best chance of winning among teams it hasn't used, from matches not yet started. */
export function aiChoice(run: SvRun, wk: string, pool: SEvent[], chance: ChanceFn, now: number): SvPick | null {
  const used = usedTeams(run.ai);
  let best: { ev: SEvent; side: SvSide; p: number } | null = null;
  for (const ev of pool) {
    if (ev.sport !== 'football' || ev.status !== 'scheduled' || now >= Date.parse(ev.start) || weekOf(ev.start) !== wk) continue;
    const c = chance(ev);
    if (!c) continue;
    for (const side of ['home', 'away'] as const) {
      const team = side === 'home' ? ev.home : ev.away;
      if (used.has(team.id)) continue;
      const p = c[side];
      // ties: the earlier kick-off, then the match id (the same answer every time)
      if (!best || p > best.p + 1e-9 || (Math.abs(p - best.p) <= 1e-9 && (ev.start < best.ev.start || (ev.start === best.ev.start && ev.id < best.ev.id)))) best = { ev, side, p };
    }
  }
  return best ? pickFor(best.ev, best.side, best.p, now) : null;
}

/** Make (or change) this week's pick. Starts a run if none is going. The AI picks for the week at the same moment. */
export function applyPick(s: SurvivorState, ev: SEvent, side: SvSide, pool: SEvent[], chance: ChanceFn, now: number): { pick: SvPick; ai: SvPick | null; started: boolean } {
  closeMissedWeeks(s, now);
  checkPick(s, ev, side, now);
  let run = currentRun(s);
  const started = !run;
  const wk = weekOf(now);
  if (!run) {
    run = { id: `${wk}-${Math.round(now / 1000).toString(36)}`, started: wk, picks: [], ai: [], ended: null, ai_ended: null };
    s.runs.push(run);
  }
  const c = chance(ev);
  const pick = pickFor(ev, side, c ? c[side] : null, now);
  run.picks = run.picks.filter((p) => !(p.week === wk && p.status === 'pending')).concat(pick);
  let ai = activePick(run.ai, wk);
  if (!run.ai_ended && !ai) {
    ai = aiChoice(run, wk, pool, chance, now);
    if (ai) run.ai.push(ai);
  }
  return { pick, ai, started };
}

/** Remove this week's pick before it kicks off. A run with no other pick is removed too. */
export function removePick(s: SurvivorState, now: number) {
  const run = currentRun(s);
  const wk = weekOf(now);
  const cur = run ? activePick(run.picks, wk) : null;
  if (!run || !cur) throw new PickError('not_found', 'No Survivor pick this week', 404);
  if (now >= Date.parse(cur.kickoff)) throw new PickError('week_locked', 'That pick has already kicked off', 409);
  run.picks = run.picks.filter((p) => p !== cur);
  if (!run.picks.length) s.runs.pop(); // the run never really started (the AI's pick goes with it)
}

function settleOne(p: SvPick, ev: SEvent): 'won' | 'lost' | 'draw' | 'void' | null {
  if (p.status !== 'pending') return null;
  if (ev.status === 'cancelled' || ev.status === 'postponed' || (ev.status === 'scheduled' && weekOf(ev.start) !== p.week)) return 'void';
  if (ev.status !== 'finished' || ev.homeScore === null || ev.awayScore === null) return null;
  const [mine, theirs] = p.side === 'home' ? [ev.homeScore, ev.awayScore] : [ev.awayScore, ev.homeScore];
  p.score = [ev.homeScore, ev.awayScore];
  return mine > theirs ? 'won' : mine === theirs ? 'draw' : 'lost';
}

/** Settle pending picks (yours and the AI's) from fresh results. Returns the number settled. */
export function settleRuns(s: SurvivorState, events: SEvent[]): number {
  const byId = new Map(events.map((e) => [e.id, e]));
  let n = 0;
  for (const run of s.runs) {
    for (const who of ['picks', 'ai'] as const) {
      for (const p of run[who]) {
        const ev = byId.get(p.matchId);
        if (!ev) continue;
        const r = settleOne(p, ev);
        if (!r) continue;
        n++;
        p.status = r === 'draw' ? 'lost' : r;
        const endKey = who === 'picks' ? 'ended' : 'ai_ended';
        if ((r === 'lost' || r === 'draw') && !run[endKey]) run[endKey] = { week: p.week, reason: r };
      }
    }
  }
  return n;
}

/**
 * Who lasted longer in a run: 'you' once you have survived more weeks than the AI and it is out; when you are out,
 * decided as soon as the AI's last pick has settled (it only picks while you do). null while it's still open.
 */
export function verdict(r: SvRun): 'you' | 'ai' | 'level' | null {
  const y = weeksSurvived(r.picks);
  const a = weeksSurvived(r.ai);
  if (r.ended && (r.ai_ended || !r.ai.some((p) => p.status === 'pending'))) return y > a ? 'you' : a > y ? 'ai' : 'level';
  if (!r.ended && r.ai_ended && y > a) return 'you';
  return null;
}

/** What the Survivor screen and the score cards show. */
export function summary(s: SurvivorState, now: number) {
  const run = currentRun(s) ?? s.runs[s.runs.length - 1] ?? null;
  const wk = weekOf(now);
  const runOut = (r: SvRun) => ({
    id: r.id,
    started: r.started,
    alive: !r.ended,
    weeks: weeksSurvived(r.picks),
    ai_weeks: weeksSurvived(r.ai),
    ai_alive: !r.ai_ended,
    ended: r.ended,
    ai_ended: r.ai_ended,
    verdict: verdict(r),
  });
  const alive = !!currentRun(s);
  const thisWeek = alive && run ? activePick(run.picks, wk) : null;
  const all = s.runs.map((r) => weeksSurvived(r.picks));
  return {
    week: wk,
    week_ends: new Date(weekEnd(wk)).toISOString(),
    alive,
    run: run ? { ...runOut(run), picks: [...run.picks].sort((a, b) => b.week.localeCompare(a.week) || b.made_at.localeCompare(a.made_at)), ai: [...run.ai].sort((a, b) => b.week.localeCompare(a.week)) } : null,
    this_week: thisWeek,
    ai_this_week: alive && run ? activePick(run.ai, wk) : null,
    used: alive && run ? [...usedTeams(run.picks, wk)] : [],
    best: all.length ? Math.max(...all) : 0,
    runs: s.runs.length,
    beat_ai: s.runs.filter((r) => verdict(r) === 'you').length,
    lost_to_ai: s.runs.filter((r) => verdict(r) === 'ai').length,
    history: s.runs.slice(0, -1).reverse().slice(0, 20).map(runOut),
  };
}

/** Badges earned from Survivor (slugs not yet held). */
export function survivorBadges(s: SurvivorState, held: Record<string, string>): string[] {
  const best = Math.max(0, ...s.runs.map((r) => weeksSurvived(r.picks)));
  const out: string[] = [];
  if (best >= 3) out.push('survivor-3');
  if (best >= 10) out.push('survivor-10');
  if (s.runs.some((r) => verdict(r) === 'you')) out.push('survivor-ai');
  return out.filter((b) => !held[b]);
}

/** For private-league score cards: weeks survived in the run going on (0 if none), and the best run. */
export function cardFields(s: SurvivorState | undefined): { sv: number; svb: number } {
  if (!s) return { sv: 0, svb: 0 };
  const run = currentRun(s);
  return { sv: run ? weeksSurvived(run.picks) : 0, svb: Math.max(0, ...s.runs.map((r) => weeksSurvived(r.picks))) };
}

// ------------------------------------------------------------------ stored actions (the game state keeps Survivor)
async function state() {
  const st = await loadGame();
  if (!st.survivor) st.survivor = emptySurvivor();
  return st;
}

function award(st: Awaited<ReturnType<typeof loadGame>>): string[] {
  const fresh = survivorBadges(st.survivor!, st.badges);
  for (const b of fresh) st.badges[b] = new Date().toISOString();
  return fresh;
}

export async function survivorPick(ev: SEvent, side: SvSide, pool: SEvent[], chance: ChanceFn, now = Date.now()) {
  const st = await state();
  if (!st.profile.consented_at) throw new PickError('consent_required', 'Please accept the terms first', 403);
  const r = applyPick(st.survivor!, ev, side, pool, chance, now);
  await persistGame();
  return r;
}

export async function survivorRemove(now = Date.now()) {
  const st = await state();
  removePick(st.survivor!, now);
  await persistGame();
}

/** Settle from fresh results and close missed weeks. Returns true if anything changed. */
export async function survivorSettle(events: SEvent[], now = Date.now()): Promise<{ changed: boolean; badges: string[] }> {
  const st = await state();
  const n = settleRuns(st.survivor!, events);
  const closed = closeMissedWeeks(st.survivor!, now);
  const badges = n || closed ? award(st) : [];
  if (n || closed) await persistGame();
  return { changed: n > 0 || closed, badges };
}

export async function survivorSummary(now = Date.now()) {
  const st = await state();
  if (closeMissedWeeks(st.survivor!, now)) {
    award(st);
    await persistGame();
  }
  return summary(st.survivor!, now);
}

/** Picks still waiting for a result (yours and the AI's), so their competitions can be fetched. */
export function pendingPicks(): SvPick[] {
  const s = gameState()?.survivor;
  if (!s) return [];
  return s.runs.flatMap((r) => [...r.picks, ...r.ai]).filter((p) => p.status === 'pending');
}
