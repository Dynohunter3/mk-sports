// Matchweek awards from members' score cards. A copy of weeklyAwards() in mobile/src/data/pleagues.ts (that file
// needs the phone's storage, so it can't be imported here); functions/tests/awards.test.ts checks that both
// give the same awards.
export type Card = {
  id: string; name: string; avatar: string; points: number; week: number; wk: string; correct: number; settled: number; streak: number; at: number;
  pw?: number; pwk?: string;
};
export type Award = { key: 'sharpshooter' | 'climber' | 'streak'; emoji: string; title: string; winners: { id: string; name: string; avatar: string }[]; detail: string };

export function pointsIn(c: Card, wk: string): number | null {
  if (c.wk === wk) return c.week;
  if (c.pwk === wk) return c.pw ?? 0;
  if (c.wk && c.wk < wk) return 0;
  return null;
}

function totalAfter(c: Card, wk: string): number | null {
  if (!c.wk || c.wk <= wk) return c.points;
  if (c.pwk === wk) return c.points - c.week;
  return null;
}

export function weeklyAwards(members: Card[], wk: string, streakNow = false): Award[] {
  const out: Award[] = [];
  const who = (c: Card) => ({ id: c.id, name: c.name, avatar: c.avatar });
  const known = members.map((c) => ({ c, pts: pointsIn(c, wk), end: totalAfter(c, wk) })).filter((x) => x.pts !== null && x.end !== null) as { c: Card; pts: number; end: number }[];
  const top = Math.max(0, ...known.map((x) => x.pts));
  if (top > 0) {
    const w = known.filter((x) => x.pts === top);
    out.push({ key: 'sharpshooter', emoji: '🎯', title: 'Sharpshooter of the week', winners: w.map((x) => who(x.c)), detail: `${top} point${top === 1 ? '' : 's'}` });
  }
  if (known.length >= 3) {
    const rank = (vals: { id: string; v: number }[]) => {
      const sorted = [...vals].sort((a, b) => b.v - a.v);
      const r = new Map<string, number>();
      sorted.forEach((x, i) => r.set(x.id, i > 0 && sorted[i - 1].v === x.v ? r.get(sorted[i - 1].id)! : i + 1));
      return r;
    };
    const before = rank(known.map((x) => ({ id: x.c.id, v: x.end - x.pts })));
    const after = rank(known.map((x) => ({ id: x.c.id, v: x.end })));
    const gains = known.map((x) => ({ x, g: before.get(x.c.id)! - after.get(x.c.id)! }));
    const best = Math.max(0, ...gains.map((y) => y.g));
    if (best > 0) {
      const w = gains.filter((y) => y.g === best);
      out.push({ key: 'climber', emoji: '📈', title: 'Biggest climber', winners: w.map((y) => who(y.x.c)), detail: `up ${best} place${best === 1 ? '' : 's'}` });
    }
  }
  if (streakNow) {
    const s = Math.max(0, ...members.map((c) => c.streak));
    if (s >= 3) out.push({ key: 'streak', emoji: '🔥', title: 'On fire', winners: members.filter((c) => c.streak === s).map(who), detail: `${s} right in a row` });
  }
  return out;
}
