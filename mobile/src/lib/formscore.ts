/** A form game's score ("2-1", home-away order) as the team saw it, its own goals first: "1–2" for an away 2-1 loss. */
export function teamScore(g: { score: string; home: boolean }): string {
  const [a, b] = g.score.split('-');
  return g.home ? `${a}–${b}` : `${b}–${a}`;
}
