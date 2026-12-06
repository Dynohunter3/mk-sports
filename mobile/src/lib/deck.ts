/**
 * The Quick Picks deck. Cards are kept by match ID in the order they were dealt, so a refresh of the match list
 * never moves the card on screen: the list first comes from the saved copy (possibly hours old) and then from the
 * network, and matches kick off while you play.
 *
 * - A dealt card stays in its place. It drops out only once it can't be picked (kicked off, or no longer listed).
 * - New pickable matches join at the back, up to `limit` cards in all.
 * - A card you picked or skipped this session is done; undo makes it current again.
 * - A dealt card that turns out to be picked already (in the fresh list, or on the match page) drops out, unless
 *   you just undid that pick here (the list can lag behind the undo).
 */
import type { MatchCard, Outcome } from '@/api/types';

export const DECK_LIMIT = 25;

/** A new card can join if it has a prediction, isn't picked or locked yet, and isn't a saved offline copy. */
export function canDeal(m: MatchCard | undefined): m is MatchCard {
  return !!m && !!m.prediction && !m.my_pick && !m.locked && !m.offline;
}

/** A dealt card stays playable until it locks, leaves the list, or is picked somewhere else. */
function stillPlayable(m: MatchCard | undefined, reopened: Set<string>): m is MatchCard {
  return !!m && !!m.prediction && !m.locked && !m.offline && (!m.my_pick || reopened.has(m.id));
}

/** The dealt IDs after a list update: the same order, new pickable matches added at the back. */
export function dealDeck(dealt: string[], items: MatchCard[], limit = DECK_LIMIT): string[] {
  const have = new Set(dealt);
  const out = dealt.slice();
  for (const m of items) {
    if (out.length >= limit) break;
    if (!have.has(m.id) && canDeal(m)) {
      out.push(m.id);
      have.add(m.id);
    }
  }
  return out;
}

export type DeckView = {
  /** the card to show, and the next two under it */
  current: MatchCard | undefined;
  next: MatchCard[];
  /** "3 of 12": cards done this session, and the cards still to play */
  position: number;
  total: number;
};

/** reopened: cards whose pick was undone this session. */
export function viewDeck(dealt: string[], done: string[], items: MatchCard[], reopened: string[] = []): DeckView {
  const byId = new Map(items.map((m) => [m.id, m]));
  const finished = new Set(done);
  const again = new Set(reopened);
  const left = dealt.map((id) => byId.get(id)).filter((m): m is MatchCard => stillPlayable(m, again) && !finished.has(m.id));
  return { current: left[0], next: left.slice(1, 3), position: done.length + 1, total: done.length + left.length };
}

/**
 * The AI's call on a card, such as Liverpool at 65%, shown on the card when Settings › Show AI prediction when
 * picking is on (the same setting as the pick screen). Null when the match has no prediction.
 */
export function aiCall(m: Pick<MatchCard, 'home' | 'away' | 'prediction'>): { side: Outcome; name: string; chance: number } | null {
  const p = m.prediction;
  if (!p) return null;
  const chance = p.pick === 'home' ? p.home : p.pick === 'away' ? p.away : p.draw;
  if (chance === null || chance === undefined || !Number.isFinite(chance)) return null;
  return { side: p.pick, name: p.pick === 'home' ? m.home.short_name : p.pick === 'away' ? m.away.short_name : 'Draw', chance };
}
