import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fitFontSize, joinTextPieces, wordWidthEm } from './textfit';

test('word widths match the display font (measured in a browser from the bundled font file)', () => {
  // these words have no kerning pairs, so the sum of advances is the real width
  assert.ok(Math.abs(wordWidthEm('Bournemouth') - 4.967) < 0.01);
  assert.ok(Math.abs(wordWidthEm('BOURNEMOUTH') - 5.365) < 0.01);
  assert.ok(Math.abs(wordWidthEm('Mönchengladbach') - 6.656) < 0.01); // accents ignored
  // kerning only narrows real words, so the estimate is never too small
  assert.ok(wordWidthEm('GALATASARAY') >= 5.149);
  assert.ok(wordWidthEm('Wolverhampton') >= 5.802);
});

test('a team name keeps its size when it fits and shrinks just enough when its longest word does not', () => {
  // match card name column on a 390-wide phone: 85px
  assert.equal(fitFontSize('Liverpool', 85, 20, 13), 20);
  assert.equal(fitFontSize('Real Madrid', 85, 20, 13), 20); // wraps between the words instead
  const b = fitFontSize('Bournemouth', 85, 20, 13);
  assert.ok(b < 20 && wordWidthEm('Bournemouth') * b <= 85, `Bournemouth at ${b}px`);
  assert.ok(wordWidthEm('Bournemouth') * (b + 0.5) > 84, 'no smaller than needed');
  // the match header: upper case with letter spacing, 115px columns
  const g = fitFontSize('Galatasaray', 115, 22, 14, { upper: true, letterSpacing: 0.2 });
  assert.ok(g < 22 && wordWidthEm('GALATASARAY') * g + 0.2 * 11 <= 115, `GALATASARAY at ${g}px`);
  // never below the minimum, and nothing to measure yet keeps the base size
  assert.equal(fitFontSize('Mönchengladbach', 40, 20, 13), 13);
  assert.equal(fitFontSize('Bournemouth', 0, 20, 13), 20);
  assert.equal(fitFontSize('', 85, 20, 13), 20);
});

test('a screen title shrinks until the whole title fits on one line', () => {
  // "PREDICT THE PODIUM" is 7.581 em with its two spaces; "PREDICT", its longest word, is 3.066 em
  const em = wordWidthEm('PREDICT THE PODIUM');
  assert.ok(Math.abs(em - (wordWidthEm('PREDICT') + wordWidthEm('THE') + wordWidthEm('PODIUM') + 0.4)) < 1e-9);
  assert.equal(fitFontSize('Predict the podium', 400, 30, 20, { upper: true, oneLine: true }), 30);
  const fs = fitFontSize('Predict the podium', 200, 30, 20, { upper: true, oneLine: true });
  assert.ok(fs < 30 && fs * em <= 199, `got ${fs}`);
  // word by word it would have kept 30
  assert.equal(fitFontSize('Predict the podium', 200, 30, 20, { upper: true }), 30);
  assert.equal(fitFontSize('Predict the podium', 60, 30, 20, { upper: true, oneLine: true }), 20);
});

test('text written in pieces is drawn as one string (the level badge read "LV 2 ·" on some Android phones)', () => {
  // what <Text>LV {2} · {'AMATEUR'}</Text> passes as children
  assert.equal(joinTextPieces(['LV ', 2, ' · ', 'AMATEUR']), 'LV 2 · AMATEUR');
  // conditional pieces that render nothing are dropped, as React drops them
  assert.equal(joinTextPieces(['Good afternoon', null, false, undefined, ', Sam']), 'Good afternoon, Sam');
  assert.equal(joinTextPieces(['0', 0]), '00');
  // one piece, or anything that isn't plain text (a nested Text, an icon), is left alone
  assert.equal(joinTextPieces('one'), 'one');
  assert.equal(joinTextPieces(7), 7);
  const nested = ['Tap ', { type: 'Text', props: {} }, ' to open'];
  assert.equal(joinTextPieces(nested), nested);
  const single = ['only'];
  assert.equal(joinTextPieces(single), single);
});
