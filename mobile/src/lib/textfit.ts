/**
 * Sizing a team name in the display face (Barlow Condensed ExtraBold) so its longest word fits the space it gets.
 * React Native's adjustsFontSizeToFit does nothing on the web, and a single long word ("Bournemouth") cannot wrap, so
 * it ran past its column and was cut off, or the browser broke it mid-word ("GALATASARA / Y").
 *
 * Widths are each character's advance in em, measured from the bundled font file. Kerning only makes real words
 * narrower than the sum, so the estimate errs on the side of fitting.
 */
const EM: Record<string, number> = Object.fromEntries(
  'A.508|B.477|C.470|D.480|E.441|F.427|G.473|H.483|I.235|J.462|K.505|L.437|M.558|N.522|O.479|P.474|Q.467|R.481|S.454|T.485|U.480|V.506|W.707|X.490|Y.492|Z.419|a.457|b.453|c.445|d.453|e.446|f.305|g.451|h.455|i.223|j.223|k.465|l.219|m.685|n.455|o.452|p.456|q.456|r.336|s.426|t.299|u.455|v.456|w.635|x.462|y.442|z.377|0.456|1.294|2.451|3.446|4.508|5.450|6.451|7.422|8.446|9.446|..235|-.337|\'.188|&.624|/.444|(.343|).343|ß.471|ı.197|Æ.775|æ.698|Ø.517|ø.459|Ł.516|ł.421|đ.453'
    .split('|')
    .map((e) => [e[0], Number(e.slice(1))]),
);
/** Unknown characters (other scripts) count as a wide letter. */
const FALLBACK = 0.56;
/** The space's advance, for text that has to fit on one line. */
EM[' '] = 0.2;
// punctuation in scores, times and percentages ("1–0", "16:30", "62%", "LV 2 · PRO"), from the same font file
Object.assign(EM, { ':': 0.298, '–': 0.383, '%': 0.761, '·': 0.235, '+': 0.437, ',': 0.223 });
/** Every digit's advance with tabular figures on (fontVariant 'tabular-nums'): the font's tnum digits. */
const TABULAR_DIGIT = 0.52;

/** A word's width in em, accents ignored (they don't change the advance). */
export function wordWidthEm(word: string): number {
  let w = 0;
  for (const ch of word.normalize('NFD').replace(/[̀-ͯ]/g, '')) w += EM[ch] ?? FALLBACK;
  return w;
}

/**
 * The largest font size, at most `size` and at least `min`, at which the name's longest word fits `width` pixels
 * (letter spacing included). Names wrap between words, so only the longest word has to fit on a line. With
 * `oneLine` (a screen title) the whole text has to fit.
 */
export function fitFontSize(text: string, width: number, size: number, min: number, opts: { upper?: boolean; letterSpacing?: number; oneLine?: boolean } = {}): number {
  if (!(width > 0)) return size;
  const ls = opts.letterSpacing ?? 0;
  let need = 0; // em, and px of letter spacing, for the longest word
  let spacing = 0;
  for (const raw of opts.oneLine ? [text.replace(/\s+/g, ' ').trim()] : text.split(/\s+/)) {
    const word = opts.upper ? raw.toUpperCase() : raw;
    const em = wordWidthEm(word);
    if (em * size + ls * word.length > need * size + spacing) {
      need = em;
      spacing = ls * word.length;
    }
  }
  if (!need) return size;
  // a pixel of slack for rounding and subpixel text rendering
  const fit = Math.floor(((width - 1 - spacing) / need) * 2) / 2;
  return Math.max(min, Math.min(size, fit));
}

/**
 * Text written as several pieces (`LV {level} · {name}`) as one string. React Native on Android lays out each piece
 * as its own span; on some phones such text was measured on one line but drawn on two, and the second line was cut
 * off (the Home level badge read "LV 2 ·" with a gap). Joined, it is measured and drawn as one piece. Anything
 * other than plain text and numbers (nested Text, icons) is left as it is.
 */
export function joinTextPieces<T>(children: T): T | string {
  if (!Array.isArray(children) || children.length < 2) return children;
  if (!children.every((c) => c === null || c === undefined || typeof c === 'string' || typeof c === 'number' || typeof c === 'boolean')) return children;
  return children.filter((c) => c !== null && c !== undefined && typeof c !== 'boolean').join('');
}

/**
 * The width (dp) to reserve on Android for a short piece of display text: a score, a time, a date, a percentage.
 *
 * Android measures text, sizes its box to fit, then lays the text out again when it draws it. When the second layout
 * comes out a fraction of a pixel wider than the first, the last character no longer fits and drops onto a second
 * line that the box hides. A phone showed "16:30" as "16:3", the 18th as "1" and a 1–0 score as "1–".
 * A box at least this wide leaves room for that difference. The widths are the display face's ExtraBold
 * advances, the widest of the faces it is used with (SemiBold and the italic are narrower), plus a margin.
 */
export function reserveWidth(text: string, size: number, opts: { letterSpacing?: number; upper?: boolean; tabular?: boolean; fontScale?: number } = {}): number {
  const str = opts.upper ? text.toUpperCase() : text;
  let em = 0;
  let n = 0;
  for (const ch of str.normalize('NFD').replace(/[̀-ͯ]/g, '')) {
    em += opts.tabular && ch >= '0' && ch <= '9' ? TABULAR_DIGIT : (EM[ch] ?? FALLBACK);
    n++;
  }
  if (!n) return 0;
  const width = (em * size + (opts.letterSpacing ?? 0) * n) * (opts.fontScale ?? 1);
  return Math.ceil(width * 1.03 + 2);
}

/** Display text this short gets its width reserved; anything longer may need to wrap or shrink to its box. */
export const RESERVE_MAX_CHARS = 12;

/**
 * The minWidth (dp) to give a piece of display text on Android, or null to leave it alone: only text of a dozen
 * characters or fewer whose box is sized by its own content. A box sized by its parent (a width, flex) is already as
 * wide as it needs, and longer text (a name, a heading) is left free to wrap, shrink or end in "…". Text that may wrap
 * ("QUICK PICKS" on two lines) gets room for its longest word only, so it still wraps where it did.
 */
export function displayReserve(
  text: unknown,
  opts: { size: number; letterSpacing?: number; upper?: boolean; tabular?: boolean; fontScale?: number; numberOfLines?: number; shrinks?: boolean; sized?: boolean },
): number | null {
  if (typeof text !== 'string' && typeof text !== 'number') return null;
  const str = String(text);
  if (!str || str.length > RESERVE_MAX_CHARS || str.includes('\n')) return null;
  if (opts.sized || opts.shrinks || (opts.numberOfLines !== undefined && opts.numberOfLines !== 1)) return null;
  const words = str.split(/\s+/).filter(Boolean);
  if (opts.numberOfLines !== 1 && words.length > 1) return Math.max(...words.map((w) => reserveWidth(w, opts.size, opts)));
  return reserveWidth(str, opts.size, opts);
}
