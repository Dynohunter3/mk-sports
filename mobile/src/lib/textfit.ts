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
