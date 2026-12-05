/**
 * The Survivor run timeline: one column per week of the run, oldest first, with your pick and the AI's in the same
 * column so the two lines can be compared week by week.
 */
type Pick = { week: string; status: string };
type End = { week: string; reason: string } | null;

/** A week's cell: the pick, 'missed' (the week that ended a run for want of a pick), or null (nothing that week). */
export type ChainCell<P> = P | 'missed' | null;

export function runChain<P extends Pick>(mine: P[], ai: P[], ended: End, aiEnded: End, max = 8): { weeks: string[]; mine: ChainCell<P>[]; ai: ChainCell<P>[]; hidden: number } {
  const missed = [ended, aiEnded].filter((e) => e?.reason === 'missed').map((e) => e!.week);
  const all = [...new Set([...mine.map((p) => p.week), ...ai.map((p) => p.week), ...missed])].sort();
  const weeks = all.slice(-max);
  // a called-off pick is replaced by the one made after it, if any
  const cell = (list: P[], end: End, wk: string): ChainCell<P> =>
    list.find((p) => p.week === wk && p.status !== 'void') ?? list.find((p) => p.week === wk) ?? (end?.reason === 'missed' && end.week === wk ? 'missed' : null);
  return { weeks, mine: weeks.map((wk) => cell(mine, ended, wk)), ai: weeks.map((wk) => cell(ai, aiEnded, wk)), hidden: all.length - weeks.length };
}
