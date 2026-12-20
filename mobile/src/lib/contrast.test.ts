import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contrastRatio, forWhiteText, onColor } from '../theme/color';

test('text on team colours: black on yellow and light kits, white on dark ones, by WCAG contrast', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#FFFFFF') - 21) < 1e-9);
  assert.equal(onColor('#FDE100'), '#0B0F14'); // yellow
  assert.equal(onColor('#F97316'), '#0B0F14'); // orange: white would be under 3:1
  assert.equal(onColor('#FFFFFF'), '#0B0F14');
  assert.equal(onColor('#0B1430'), '#FFFFFF'); // navy
  assert.equal(onColor('#C8102E'), '#FFFFFF'); // red
  for (const c of ['#FDE100', '#F97316', '#6CABDD', '#FFFFFF', '#2CF59A']) assert.ok(contrastRatio(onColor(c), c) >= 4.5, c);
});

test('team colours behind white headlines are darkened only as much as needed', () => {
  for (const c of ['#FDE100', '#FFFFFF', '#6CABDD', '#C8102E']) assert.ok(contrastRatio(forWhiteText(c), '#FFFFFF') >= 4.5, c);
  assert.equal(forWhiteText('#0B1430'), '#0B1430'); // already dark: unchanged
});

test('light mode: every text colour reads on the background and on white cards (WCAG AA, 4.5:1)', async () => {
  const { light, dark } = await import('../theme/palette');
  for (const k of ['text', 'textDim', 'textMuted', 'brand', 'accent2', 'win', 'loss', 'pending', 'gold', 'violet', 'hot'] as const) {
    assert.ok(contrastRatio(light[k], light.bg) >= 4.5, `${k} on background: ${contrastRatio(light[k], light.bg).toFixed(2)}`);
    assert.ok(contrastRatio(light[k], '#FFFFFF') >= 4.5, `${k} on white`);
  }
  // fills that carry white text (pills, result badges, buttons)
  for (const k of ['brand', 'live', 'win', 'loss', 'draw'] as const) assert.ok(contrastRatio('#FFFFFF', light[k]) >= 4.5, `white on ${k}`);
  // deep headers keep white text readable in light mode too
  assert.ok(contrastRatio('#FFFFFF', light.heroFrom) >= 4.5 && contrastRatio('#FFFFFF', light.heroTo) >= 4.5);
  // the deep green-to-blue cards with white text (Quick Picks, Call it)
  const { LIGHT_HERO } = await import('../theme/palette');
  for (const c of LIGHT_HERO) assert.ok(contrastRatio('#FFFFFF', c) >= 4.5, `white on ${c}`);
  // dark mode text, for completeness (muted text is small print: 4.5:1 too)
  for (const k of ['text', 'textDim', 'textMuted', 'brand'] as const) assert.ok(contrastRatio(dark[k], dark.bg) >= 4.5, `dark ${k}`);
});

test('light mode soft fills: clean pastels of the same hue, not greyed tints; greys stay grey', async () => {
  const { fromHsl, hsl, mix, pastel, textOn, vivid } = await import('../theme/color');
  // hsl round trip
  for (const c of ['#c8102e', '#077d52', '#8f5f06', '#3d195b', '#808080', '#ffffff', '#000000']) assert.equal(fromHsl(...hsl(c)), c);
  // dark gold and deep red keep their hue and come out brighter and more colourful than a plain mix with white
  for (const c of ['#8F5F06', '#C8102E', '#077D52', '#3D195B']) {
    const p = pastel(c);
    assert.ok(Math.abs(hsl(p)[0] - hsl(c)[0]) < 3, `${c} keeps its hue`);
    assert.ok(hsl(p)[1] > hsl(mix(c, '#FFFFFF', 0.9))[1], `${c} pastel is less grey than a mix with white`);
    assert.ok(hsl(p)[2] >= 0.92, `${c} pastel is light`);
  }
  assert.equal(hsl(pastel('#808080'))[1], 0); // grey stays grey
  assert.equal(hsl(vivid('#1C1C1E', 0.4))[1] < 0.12, true); // near-black competitions (World Cup) stay neutral
  // white text stays readable on the brighter end of a competition banner's gradient
  for (const c of ['#3D195B', '#0A1F6B', '#0B5D3B', '#E8312A']) assert.ok(contrastRatio('#FFFFFF', forWhiteText(vivid(c, 0.42), 3)) >= 3, c);
  // pill text on its own pastel reaches 4.5:1, darkened where needed
  const { light } = await import('../theme/palette');
  for (const k of ['brand', 'win', 'pending', 'draw', 'textMuted', 'accent2', 'loss'] as const) {
    const bg = pastel(light[k], 0.95);
    assert.ok(contrastRatio(textOn(light[k], bg), bg) >= 4.5, `${k} on its pastel`);
  }
  assert.equal(textOn('#0B1222', '#FFFFFF'), '#0B1222'); // already readable: unchanged
});

test('light mode solid fills keep their text readable (selected chips, level and streak pills, icon badges)', async () => {
  const { dark, light } = await import('../theme/palette');
  // level pill: bright gold with dark text; streak pill: pink with white text
  assert.ok(contrastRatio(onColor(dark.gold), dark.gold) >= 4.5);
  assert.ok(contrastRatio(onColor(light.hot), light.hot) >= 4.5);
  // selected chips use the brand (or a competition's accent) with onColor text
  for (const c of [light.brand, '#00FF85', '#FF4B44', '#5AA2FF', '#DAE025', '#D4AF37', '#22C55E']) assert.ok(contrastRatio(onColor(c), c) >= 4.5, c);
});
