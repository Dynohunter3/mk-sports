import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { MatchCard } from '@/api/types';

import { aiCall, dealDeck, viewDeck } from './deck';

type Opts = { picked?: boolean; locked?: boolean; offline?: boolean; noPrediction?: boolean };
const card = (id: string, o: Opts = {}) =>
  ({
    id,
    prediction: o.noPrediction ? null : { pick: 'home', home: 0.5, draw: 0.25, away: 0.25 },
    my_pick: o.picked ? 'home' : null,
    locked: !!o.locked,
    offline: !!o.offline,
  }) as unknown as MatchCard;
const ids = (ms: (MatchCard | undefined)[]) => ms.map((m) => m?.id);

test('deals pickable matches in list order, up to the limit', () => {
  const items = [card('a'), card('b', { picked: true }), card('c', { locked: true }), card('d', { offline: true }), card('e', { noPrediction: true }), card('f'), card('g')];
  assert.deepEqual(dealDeck([], items), ['a', 'f', 'g']);
  assert.deepEqual(dealDeck([], items, 2), ['a', 'f']);
});

test('a refresh that drops earlier cards keeps the card on screen (it used to jump ahead)', () => {
  let items = [card('a'), card('b'), card('c'), card('d')];
  const dealt = dealDeck([], items);
  const done = ['a'];
  assert.equal(viewDeck(dealt, done, items).current?.id, 'b');
  // the fresh list: a is now picked, and the order changed
  items = [card('d'), card('b'), card('c'), card('a', { picked: true })];
  const v = viewDeck(dealDeck(dealt, items), done, items);
  assert.equal(v.current?.id, 'b');
  assert.deepEqual(ids(v.next), ['c', 'd']);
  assert.deepEqual([v.position, v.total], [2, 4]);
});

test('a match added earlier in the list joins at the back, so the swiped card is not shown again', () => {
  let items = [card('a'), card('b'), card('c')];
  let dealt = dealDeck([], items);
  const done = ['a'];
  items = [card('x'), card('a'), card('b'), card('c')];
  dealt = dealDeck(dealt, items);
  assert.deepEqual(dealt, ['a', 'b', 'c', 'x']);
  assert.equal(viewDeck(dealt, done, items).current?.id, 'b');
  assert.equal(viewDeck(dealt, [...done, 'b'], items).current?.id, 'c');
});

test('a card that kicks off drops out; the saved copy dealt first loses matches picked meanwhile', () => {
  // dealt from the saved list (hours old); the fresh one says b kicked off and c was picked on the match page
  const saved = [card('a'), card('b'), card('c'), card('d')];
  const dealt = dealDeck([], saved);
  const fresh = [card('a'), card('b', { locked: true }), card('c', { picked: true }), card('d')];
  const v = viewDeck(dealDeck(dealt, fresh), ['a'], fresh);
  assert.equal(v.current?.id, 'd');
  assert.deepEqual([v.position, v.total], [2, 2]);
});

test('undo brings the card back even before the list notices the pick was removed', () => {
  const items = [card('a', { picked: true }), card('b')];
  const dealt = ['a', 'b'];
  assert.equal(viewDeck(dealt, [], items).current?.id, 'b'); // a was picked elsewhere: not shown
  assert.equal(viewDeck(dealt, [], items, ['a']).current?.id, 'a'); // undone here: shown again
});

test('nothing to show once every card is done or gone', () => {
  const items = [card('a'), card('b', { locked: true })];
  const v = viewDeck(['a', 'b'], ['a'], items);
  assert.equal(v.current, undefined);
  assert.deepEqual(v.next, []);
  // a card that leaves the list entirely is dropped too
  assert.equal(viewDeck(['gone'], [], items).current, undefined);
});

test("the AI's call shown on a Quick Picks card", () => {
  const teams = { home: { short_name: 'Liverpool' }, away: { short_name: 'West Ham' } } as unknown as Pick<MatchCard, 'home' | 'away'>;
  const m = (prediction: unknown) => ({ ...teams, prediction }) as unknown as MatchCard;
  assert.deepEqual(aiCall(m({ pick: 'home', home: 0.65, draw: 0.23, away: 0.12 })), { side: 'home', name: 'Liverpool', chance: 0.65 });
  assert.deepEqual(aiCall(m({ pick: 'away', home: 0.3, draw: 0.25, away: 0.45 })), { side: 'away', name: 'West Ham', chance: 0.45 });
  assert.deepEqual(aiCall(m({ pick: 'draw', home: 0.3, draw: 0.39, away: 0.31 })), { side: 'draw', name: 'Draw', chance: 0.39 });
  // no prediction, or a draw call in a sport without draws: nothing is shown
  assert.equal(aiCall(m(null)), null);
  assert.equal(aiCall(m({ pick: 'draw', home: 0.5, draw: null, away: 0.5 })), null);
});
