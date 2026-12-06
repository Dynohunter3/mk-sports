import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { layoutFor, nameFits, WIDGET_NAMES } from './layout';

const require = createRequire(import.meta.url);

test('widget layout: a strip on one row, a square when narrow, the card otherwise', () => {
  assert.equal(layoutFor(null).mode, 'full');
  // 4×2 on a large phone (the size in the 2.14.0 screenshot): the card, with the footer and the larger type
  const big = layoutFor({ width: 397, height: 210 });
  assert.deepEqual([big.mode, big.footer, big.crest], ['full', true, 58]);
  assert.deepEqual([layoutFor({ width: 352, height: 170 }).crest, layoutFor({ width: 250, height: 130 }).footer], [46, false]);
  // one row: the strip; the status line only when there's height for it
  const strip = layoutFor({ width: 397, height: 100 });
  assert.deepEqual([strip.mode, strip.crestInStrip, strip.status], ['strip', true, true]);
  assert.ok(strip.chars >= 9, 'LIVERPOOL fits beside its crest on a full-width strip');
  assert.equal(layoutFor({ width: 150, height: 60 }).status, false);
  // narrow strips: crest without text, then text without crest; never both overflowing
  const s180 = layoutFor({ width: 180, height: 90 });
  assert.deepEqual([s180.crestInStrip, s180.chars], [true, 0]);
  const s110 = layoutFor({ width: 110, height: 90 });
  assert.equal(s110.crestInStrip, false);
  // two columns: the square, with the footer when tall enough
  assert.deepEqual([layoutFor({ width: 180, height: 200 }).mode, layoutFor({ width: 180, height: 200 }).footer, layoutFor({ width: 130, height: 130 }).footer], ['square', true, false]);
  // every size from 2 columns by 1 row up gives a layout whose crests fit the widget
  for (let w = 110; w <= 600; w += 7) {
    for (let h = 40; h <= 400; h += 9) {
      const l = layoutFor({ width: w, height: h });
      assert.ok(l.crest * (l.mode === 'square' ? 2 : 1) < w && l.crest < h, `${w}x${h}`);
    }
  }
});

test('widget layout: a larger phone font fits fewer letters and needs more height', () => {
  const normal = layoutFor({ width: 397, height: 210 });
  const large = layoutFor({ width: 397, height: 210, scale: 1.3 });
  assert.ok(large.chars < normal.chars);
  // the card at 352x170 keeps its footer at the default size, not when everything is 30% bigger
  assert.equal(layoutFor({ width: 352, height: 170 }).footer, true);
  assert.equal(layoutFor({ width: 352, height: 170, scale: 1.3 }).footer, false);
  assert.equal(layoutFor({ width: 397, height: 80, scale: 1.3 }).status, false);
  // a smaller font changes nothing
  assert.deepEqual(layoutFor({ width: 397, height: 210, scale: 0.85 }), normal);
});

test('widget layout: names in full when they fit, else the code', () => {
  const t = { name: 'Wolverhampton', code: 'WOL' };
  assert.equal(nameFits(t, 14), 'WOLVERHAMPTON');
  assert.equal(nameFits(t, 8), 'WOL');
  assert.equal(nameFits(t, 0), '');
  assert.equal(nameFits({ name: '', code: 'LIV' }, 5), 'LIV');
});

test('widget config: every picker entry can be resized down to 2 columns by 1 row, and the app draws all of them', () => {
  const app = JSON.parse(readFileSync(new URL('../../app.json', import.meta.url), 'utf8'));
  const plugins: any[] = app.expo.plugins;
  const at = (name: string) => plugins.findIndex((p) => (Array.isArray(p) ? p[0] : p) === name);
  const widgetsAt = at('react-native-android-widget');
  const resizeAt = at('./plugins/withWidgetResize');
  // the resize plugin must come first in the list so that Expo runs it after the widget plugin has written its files
  assert.ok(resizeAt >= 0 && resizeAt < widgetsAt);
  const widgets = plugins[widgetsAt][1].widgets;
  assert.deepEqual(widgets.map((w: any) => w.name), [...WIDGET_NAMES]);
  assert.deepEqual(Object.keys(plugins[resizeAt][1]), [...WIDGET_NAMES]);
  for (const w of widgets) {
    assert.equal(w.resizeMode, 'horizontal|vertical');
    assert.deepEqual(plugins[resizeAt][1][w.name], { minResizeWidth: '110dp', minResizeHeight: '40dp' });
  }
  const { addMinResize } = require('../../plugins/withWidgetResize');
  const xml = '<appwidget-provider\n    android:minWidth="250dp"\n    android:minHeight="110dp"\n    android:resizeMode="horizontal|vertical">';
  const once = addMinResize(xml, { minResizeWidth: '110dp', minResizeHeight: '40dp' });
  assert.match(once, /android:minHeight="110dp"\n {4}android:minResizeWidth="110dp"\n {4}android:minResizeHeight="40dp"/);
  // running it twice doesn't add the attributes twice
  assert.equal(addMinResize(once, { minResizeWidth: '110dp', minResizeHeight: '40dp' }), once);
  assert.throws(() => addMinResize(xml, { minResizeWidth: '110', minResizeHeight: '40dp' }));
});
