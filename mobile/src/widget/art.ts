/** The widget's drawings (SVG strings), kept apart from the widget primitives so they can be tested in Node. */
import { forWhiteText, mix } from '@/theme/color';

/** in dp, as Android reports it; `scale`: the phone's font size setting (1 is the default, 1.3 is "large") */
export type WidgetSize = { width: number; height: number; scale?: number };
export const INK = '#0B1222';
export const BRAND = '#2CF59A';
export const LIVE = '#E5243B';

/** The card: your team's colour fading into ink, a glow of it top left and a faint brand glow bottom right. */
/** A football drawn in faint white lines: the empty widget's watermark. */
function ballMark(w: number, h: number): string {
  const r = h * 0.62;
  const cx = w - r * 0.55;
  const cy = h * 0.78;
  const p = (a: number, k: number) => `${(cx + Math.cos(a) * r * k).toFixed(1)},${(cy + Math.sin(a) * r * k).toFixed(1)}`;
  const pent = (k: number) => [0, 1, 2, 3, 4].map((i) => p(-Math.PI / 2 + (i * 2 * Math.PI) / 5, k)).join(' ');
  const spokes = [0, 1, 2, 3, 4].map((i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5; return `<line x1="${p(a, 0.36).split(',')[0]}" y1="${p(a, 0.36).split(',')[1]}" x2="${p(a, 0.72).split(',')[0]}" y2="${p(a, 0.72).split(',')[1]}"/>`; }).join('');
  return `<g fill="none" stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="3"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}"/><polygon points="${pent(0.36)}" fill="#FFFFFF" fill-opacity="0.06"/>${spokes}</g>`;
}

export function backdropSvg(color: string, { width, height }: WidgetSize, accent: string = BRAND, mark = false): string {
  const top = forWhiteText(mix(color, '#000000', 0.2), 4.5);
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="0.75" stop-color="${mix(top, INK, 0.75)}"/><stop offset="1" stop-color="${INK}"/></linearGradient>
<radialGradient id="g1" cx="0.12" cy="0" r="0.75"><stop offset="0" stop-color="${color}" stop-opacity="0.55"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="1" cy="1" r="0.6"><stop offset="0" stop-color="${accent}" stop-opacity="0.22"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${w}" height="${h}" rx="24" fill="url(#bg)"/>
<rect width="${w}" height="${h}" rx="24" fill="url(#g1)"/>
<rect width="${w}" height="${h}" rx="24" fill="url(#g2)"/>
${mark ? `<clipPath id="c"><rect width="${w}" height="${h}" rx="24"/></clipPath><g clip-path="url(#c)">${ballMark(w, h)}</g>` : ''}
<rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="23.25" fill="none" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1.5"/>
</svg>`;
}

/** The live line: a track, the part played in white, a dot at the current minute and a tick at half-time. */
export function progressSvg(share: number, width = 96): string {
  const x = 4 + Math.max(0, Math.min(1, share)) * (width - 8);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="10" viewBox="0 0 ${width} 10">
<rect x="4" y="3.5" width="${width - 8}" height="3" rx="1.5" fill="#FFFFFF" fill-opacity="0.25"/>
<rect x="${width / 2 - 0.75}" y="2" width="1.5" height="6" rx="0.75" fill="#FFFFFF" fill-opacity="0.5"/>
<rect x="4" y="3.5" width="${x - 4}" height="3" rx="1.5" fill="#FFFFFF"/>
<circle cx="${x}" cy="5" r="4" fill="#FFFFFF"/><circle cx="${x}" cy="5" r="2.2" fill="${LIVE}"/>
</svg>`;
}

