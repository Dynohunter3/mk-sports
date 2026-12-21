import assert from 'node:assert/strict';
import { test } from 'node:test';

import { baseName, cricketChance, familyOf, homeSide, parseCricketModel } from './cricketmodel';

const doc = {
  generated_at: '2026-12-21T10:00:00+00:00',
  home_rule: { min_matches: 2, times_opponent: 3 },
  pools: {
    'male:long:international': { home_advantage: 80, draw_rate: 0.1, teams: { Australia: { rating: 1740, matches: 234, last: '2026-12-09' }, 'New Zealand': { rating: 1680, matches: 172, last: '2026-12-09' } } },
    'female:t20:international': { home_advantage: 80, draw_rate: null, teams: { Australia: { rating: 2090, matches: 155, last: '2026-10-20' }, 'Sri Lanka': { rating: 1970, matches: 156, last: '2026-11-25' } } },
    'male:t20:club': { home_advantage: 25, draw_rate: null, teams: { 'Melbourne Stars': { rating: 1500, matches: 80, last: '2026-01-20' }, 'Brisbane Heat': { rating: 1520, matches: 82, last: '2026-01-21' }, Hyderabad: { rating: 1510, matches: 60, last: '2026-12-01' } } },
  },
  places: {
    international: { Australia: { Adelaide: 22, 'Adelaide Oval': 38, Melbourne: 40 }, 'New Zealand': { 'Mount Maunganui': 12, Adelaide: 1 } },
    club: { 'Melbourne Stars': { Melbourne: 60 }, 'Brisbane Heat': { Brisbane: 70, Melbourne: 18 } },
  },
  backtest: null,
};
const m = parseCricketModel(doc)!;
const team = (name: string) => ({ name, abbr: '', logo: null, score: '', winner: false });

test('formats map to the three families', () => {
  assert.equal(familyOf('Test'), 'long');
  assert.equal(familyOf('First-class'), 'long');
  assert.equal(familyOf("Women's ODI"), 'oneday');
  assert.equal(familyOf('List A'), 'oneday');
  assert.equal(familyOf('Other OD'), 'oneday');
  assert.equal(familyOf('T20I'), 't20');
  assert.equal(familyOf('Twenty20'), 't20');
  assert.equal(familyOf("Women's T20I"), 't20');
  assert.equal(familyOf(null), null);
  assert.equal(familyOf('The Hundred?'), null);
});

test('ESPN names are matched the way Cricsheet writes them', () => {
  assert.equal(baseName('New Zealand Women'), 'New Zealand');
  assert.equal(baseName('Hyderabad (India)'), 'Hyderabad');
  assert.equal(baseName('Melbourne Stars'), 'Melbourne Stars');
});

test('a Test at Adelaide: Australia at home, with the draw rate', () => {
  const c = cricketChance({ format: 'Test', venue: 'Adelaide Oval', teams: [team('Australia'), team('New Zealand')] }, m)!;
  assert.equal(c.home, 0);
  assert.equal(c.kind, 'international');
  assert.equal(c.draw, 0.1);
  const p = 1 / (1 + 10 ** (-(1740 - 1680 + 80) / 400));
  assert.ok(Math.abs(c.a - 0.9 * p) < 1e-9);
  assert.ok(Math.abs(c.a + c.b + c.draw! - 1) < 1e-9);
});

test("women's matches use the women's pool; an unknown ground is neutral", () => {
  const c = cricketChance({ format: "Women's T20I", venue: 'Somewhere Park', teams: [team('Sri Lanka Women'), team('Australia Women')] }, m)!;
  assert.equal(c.home, null);
  assert.equal(c.draw, null);
  assert.ok(Math.abs(c.b - 1 / (1 + 10 ** (-(2090 - 1970) / 400))) < 1e-9);
});

test('club derby in a city both play in often enough to call it neutral; a team with no rating gets nothing', () => {
  // Melbourne Stars 60 there, Brisbane Heat 18: 60 >= 3 x 18, so the Stars are at home
  assert.equal(homeSide(m, 'club', 'Melbourne Stars', 'Brisbane Heat', 'Junction Oval, Melbourne'), 0);
  assert.equal(homeSide(m, 'club', 'Brisbane Heat', 'Melbourne Stars', 'The Gabba, Brisbane'), 0);
  assert.equal(homeSide(m, 'club', 'Melbourne Stars', 'Brisbane Heat', null), null);
  assert.equal(cricketChance({ format: 'Twenty20', venue: 'Junction Oval, Melbourne', teams: [team('Melbourne Stars'), team('Sydney Sixers')] }, m), null);
  assert.equal(cricketChance({ format: 'Twenty20', venue: null, teams: [team('Hyderabad (India)'), team('Brisbane Heat')] }, m)!.kind, 'club');
  assert.equal(cricketChance({ format: 'T20I', venue: null, teams: [team('Australia'), team('New Zealand')] }, m), null); // no men's T20 pool here
  assert.equal(cricketChance({ format: 'Test', venue: null, teams: [team('Australia'), team('New Zealand')] }, null), null);
});

test('a place is matched as whole words, longest first', () => {
  // "Adelaide Oval" (38 for Australia) wins over "Adelaide"; New Zealand's single match there doesn't count
  assert.equal(homeSide(m, 'international', 'New Zealand', 'Australia', 'Adelaide Oval'), 1);
  // "Melbourne" is not found inside "Melbournevale"
  assert.equal(homeSide(m, 'international', 'Australia', 'New Zealand', 'Melbournevale Park'), null);
});

test('rejects files that are not cricket ratings', () => {
  assert.equal(parseCricketModel(null), null);
  assert.equal(parseCricketModel({ generated_at: 'x' }), null);
});
