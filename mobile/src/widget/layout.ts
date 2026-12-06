/**
 * How the "My team" widget lays itself out at a given size (in dp, as Android reports it). Kept apart from the widget
 * primitives so it can be tested in Node.
 *
 * - strip: one home-screen row (under 120 dp tall): crests, names or codes and the time or score on one line.
 * - square: two columns or so (under 230 dp wide): the two crests side by side, the time or score under them.
 * - full: the card from 2.14.0, with a footer from 140 dp tall and larger type from 180 dp.
 *
 * Names are shown in full when they fit and as the three-letter code when they don't, so nothing is cut off with
 * "...". Widths are estimates: Barlow Condensed ExtraBold capitals are about half an em wide. Text in a widget grows
 * with the phone's font size setting, so with larger fonts fewer letters fit and the bigger layouts need more height.
 */
import type { WidgetSize } from './art';

/** The widget's entries in the widget picker, as named in app.json (react-native-android-widget and
 * plugins/withWidgetResize): the card (4×2), a strip (4×1) and a small square (2×2). Same widget, any size. */
export const WIDGET_NAMES = ['MyTeam', 'MyTeamStrip', 'MyTeamSmall'] as const;

export type WidgetLayout = {
  mode: 'full' | 'strip' | 'square';
  /** the AI's call, last result and refresh along the bottom */
  footer: boolean;
  crest: number;
  /** font sizes */
  name: number;
  time: number;
  score: number;
  label: number;
  /** how many capitals of a team name fit beside or under its crest (0: no text, crest only) */
  chars: number;
  /** strip: whether the crest fits (when it doesn't, only the code is shown) */
  crestInStrip: boolean;
  /** strip: whether the status line (the day, "LIVE 63'", "FULL TIME") fits above the time or score */
  status: boolean;
};

const EM0 = 0.5;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** width of "17:00" or "2–1" in the display face, plus a little padding */
const timeWidth = (size: number, em: number) => 5 * em * size + 12;

export function layoutFor(size: WidgetSize | null): WidgetLayout {
  if (!size) return { mode: 'full', footer: true, crest: 46, name: 15, time: 34, score: 40, label: 12, chars: 14, crestInStrip: true, status: true };
  const { width, height } = size;
  // larger fonts: text takes more room (smaller fonts: keep the default layout, it only gains room)
  const k = clamp(size.scale ?? 1, 1, 2);
  const EM = EM0 * k;
  if (height < 120) {
    // one row: padding 12 each side; the centre holds the time or score
    const time = Math.round(clamp(height * 0.32, 20, 30));
    const crest = Math.round(clamp(height * 0.36, 24, 34));
    const side = (width - 24 - timeWidth(time, EM)) / 2;
    const name = 15;
    const codeW = 3 * EM * name;
    // crest and name (or code); else the crest alone; else the code alone
    const crestInStrip = side >= crest;
    const chars = !crestInStrip ? Math.floor(side / (EM * name)) : side >= crest + 8 + codeW ? Math.floor((side - crest - 8) / (EM * name)) : 0;
    return { mode: 'strip', footer: false, crest, name, time, score: time, label: 11, chars: Math.max(0, chars), crestInStrip, status: height >= 72 * k };
  }
  if (width < 230) {
    const crest = Math.round(clamp(Math.min(width * 0.26, height * 0.24), 30, 48));
    return { mode: 'square', footer: height >= 170 * k, crest, name: 13, time: Math.round(clamp(width * 0.2, 26, 36)), score: Math.round(clamp(width * 0.22, 28, 40)), label: 11, chars: 0, crestInStrip: true, status: true };
  }
  const tall = height >= 180 * k;
  const footer = height >= 140 * k;
  const name = tall ? 17 : 15;
  const time = tall ? 42 : footer ? 34 : 28;
  const score = tall ? 48 : footer ? 40 : 32;
  const side = (width - 28 - timeWidth(score, EM)) / 2;
  return { mode: 'full', footer, crest: tall ? 58 : footer ? 46 : 36, name, time, score, label: tall ? 13 : 12, chars: Math.max(3, Math.floor(side / (EM * name))), crestInStrip: true, status: true };
}

/** The team's name in capitals if it fits in `chars`, else its code (and nothing when there's no room at all). */
export function nameFits(t: { name: string; code: string }, chars: number): string {
  if (chars <= 0) return '';
  const name = (t.name || t.code).toUpperCase();
  return name.length <= chars ? name : t.code.toUpperCase();
}
