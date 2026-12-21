import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aiPodium, chanceFor, f1Model, forRace, parseF1Model } from './f1model';
import { setFetch } from './http';

const doc = {
  generated_at: '2027-03-06T07:00:00+00:00',
  model: 'f1-form-grid-1',
  prediction: {
    race: { season: 2027, round: 1, name: 'Australian Grand Prix', date: '2027-03-07', time: '04:00:00Z', circuit: 'Albert Park Grand Prix Circuit', country: 'Australia' },
    stage: 'after_qualifying',
    drivers: [
      { id: 'russell', name: 'George Russell', family: 'Russell', code: 'RUS', team: 'mercedes', grid: 2, win: 0.2, podium: 0.6 },
      { id: 'antonelli', name: 'Andrea Kimi Antonelli', family: 'Antonelli', code: 'ANT', team: 'mercedes', grid: 1, win: 0.45, podium: 0.85 },
      { id: 'leclerc', name: 'Charles Leclerc', family: 'Leclerc', code: 'LEC', team: 'ferrari', grid: 3, win: 0.15, podium: 0.55 },
      { id: 'hulkenberg', name: 'Nico Hülkenberg', family: 'Hülkenberg', code: 'HUL', team: 'audi', grid: 9, win: 0.01, podium: 0.05 },
      { id: 'bad', name: 'Broken', win: 2, podium: 0.1 },
    ],
  },
  backtest: { seasons: [2022, 2026], total: { after_qualifying: { races: 115, favourite_won: 0.574 } }, baselines: { pole_sitter_won: 0.583 } },
};

test('parses the published file, drops bad rows and sorts by win chance', () => {
  const m = parseF1Model(doc)!;
  const p = m.prediction!;
  assert.equal(p.stage, 'after_qualifying');
  assert.deepEqual(
    p.drivers.map((d) => d.id),
    ['antonelli', 'russell', 'leclerc', 'hulkenberg'],
  );
  assert.equal(m.backtest?.total.after_qualifying.favourite_won, 0.574);
  // between seasons there is no prediction, and junk is rejected
  assert.equal(parseF1Model({ ...doc, prediction: null })!.prediction, null);
  assert.equal(parseF1Model({ nope: 1 }), null);
});

test('matches ESPN names to the model: full name, else a unique family name, accents ignored', () => {
  const p = parseF1Model(doc)!.prediction;
  assert.equal(chanceFor('George Russell', p)?.id, 'russell');
  assert.equal(chanceFor('Kimi Antonelli', p)?.id, 'antonelli');
  assert.equal(chanceFor('Nico Hulkenberg', p)?.id, 'hulkenberg');
  assert.equal(chanceFor('Lewis Hamilton', p), undefined);
});

test('a prediction belongs to the race within two days of its date', () => {
  const p = parseF1Model(doc)!.prediction;
  assert.ok(forRace(p, '2027-03-07T04:00Z'));
  assert.ok(!forRace(p, '2027-03-21T07:00Z'));
  assert.ok(!forRace(null, '2027-03-07T04:00Z'));
});

test("the AI's podium: three likeliest to finish on it, likeliest winner first", () => {
  const p = parseF1Model(doc)!.prediction!;
  assert.deepEqual(
    aiPodium(p).map((d) => d.id),
    ['antonelli', 'russell', 'leclerc'],
  );
});

test('f1Model never throws and returns null when the site is down', async () => {
  setFetch(async () => new Response('down', { status: 503 }));
  assert.equal(await f1Model(), null);
  setFetch(async () => new Response(JSON.stringify(doc), { status: 200, headers: { 'content-type': 'application/json' } }));
  assert.equal((await f1Model())?.prediction?.race.name, 'Australian Grand Prix');
});
