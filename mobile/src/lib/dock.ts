/**
 * When the floating dock shrinks. Scrolling down to read shrinks it; scrolling up, or being near the top of the
 * list, brings it back to full size. A few points of jitter in either direction change nothing: the dock only
 * changes after a steady run of DOCK_TRAVEL points one way.
 */

/** Within this many points of the top of a list the dock is always full size. */
export const DOCK_TOP = 48;
/** Points scrolled steadily one way before the dock changes size. */
export const DOCK_TRAVEL = 14;

/** The dock's height at full size. */
export const DOCK_H = 64;
/** Space between the end of a tab's list and the dock. */
const DOCK_CLEAR = 24;
/** From this much on, the phone's own bar at the bottom is Android's three buttons, not a thin gesture handle. */
const BUTTON_BAR = 40;

/**
 * How far the dock sits from the bottom of the screen, given the height of the phone's own bar there. It rests on a
 * gesture handle's strip, which is see-through, and keeps a gap to the three-button bar, which has an edge.
 */
export function dockBottom(inset: number): number {
  return inset >= BUTTON_BAR ? inset + 8 : Math.max(inset, 10);
}

/** The room a tab's list leaves at its end, so its last line can scroll clear of the full-size dock. */
export function dockSpaceFor(inset: number): number {
  return dockBottom(inset) + DOCK_H + DOCK_CLEAR;
}

export type DockScroll = {
  /** The last scroll position seen, or null after a tab switch (the next list starts somewhere else). */
  last: number | null;
  /** Points scrolled in the current direction: positive going down, negative going up. */
  run: number;
  compact: boolean;
};

export const DOCK_START: DockScroll = { last: null, run: 0, compact: false };

export function dockAfterScroll(s: DockScroll, y: number): DockScroll {
  if (!Number.isFinite(y)) return s;
  if (y <= DOCK_TOP) return { last: y, run: 0, compact: false };
  if (s.last === null) return { last: y, run: 0, compact: s.compact };
  const d = y - s.last;
  if (d === 0) return s;
  const run = d > 0 === s.run > 0 ? s.run + d : d;
  const compact = run >= DOCK_TRAVEL ? true : run <= -DOCK_TRAVEL ? false : s.compact;
  return { last: y, run, compact };
}
