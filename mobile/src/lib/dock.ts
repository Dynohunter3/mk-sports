/**
 * When the floating dock shrinks. Scrolling down to read shrinks it; scrolling up, or being near the top of the
 * list, brings it back to full size. A few points of jitter in either direction change nothing: the dock only
 * changes after a steady run of DOCK_TRAVEL points one way.
 */

/** Within this many points of the top of a list the dock is always full size. */
export const DOCK_TOP = 48;
/** Points scrolled steadily one way before the dock changes size. */
export const DOCK_TRAVEL = 14;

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
