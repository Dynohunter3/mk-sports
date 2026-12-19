/**
 * A player's match (minutes, shots, highlights) and the Players tab ranking, against the real Galatasaray 2-0
 * Stuttgart summary (data/__fixtures__/summary-gal-stu.json) and small made-up cases for live matches and red cards.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { type Lineup, type LineupPlayer, parseCentre } from './centre';
import { rankPlayers } from './matchplayers';
import { allPlayers, attachMinutes, clockMinute, matchClock, matchHighlights, playerShots, shotOutcome } from './playermatch';

const summary = JSON.parse(readFileSync(join(__dirname, '__fixtures__', 'summary-gal-stu.json'), 'utf8'));
const centre = () => parseCentre(summary, 'football', '432', 'Galatasaray');
const everyone = (c: ReturnType<typeof centre>) => [...allPlayers(c.lineups!.home), ...allPlayers(c.lineups!.away)];
const named = (c: ReturnType<typeof centre>, name: string) => everyone(c).find((p) => p.name === name)!;

test('clock minutes: stoppage time is not counted', () => {
  assert.equal(clockMinute("67'"), 67);
  assert.equal(clockMinute("90'+3'"), 90);
  assert.equal(clockMinute('45+2'), 45);
  assert.equal(clockMinute("105'"), 105);
  assert.equal(clockMinute(''), null);
  assert.equal(clockMinute(null), null);
  assert.equal(clockMinute('HT'), null);
});

test('match clock: before, during (including half-time) and after, with extra time', () => {
  const at = (status: object) => matchClock({ header: { competitions: [{ status }] } });
  assert.deepEqual(at({ type: { state: 'pre' } }), { state: 'pre', minute: 0, extraTime: false });
  assert.deepEqual(at({ type: { state: 'in', shortDetail: "63'" }, period: 2, displayClock: "63'" }), { state: 'in', minute: 63, extraTime: false });
  assert.deepEqual(at({ type: { state: 'in', shortDetail: 'HT' }, period: 1, displayClock: 'HT' }), { state: 'in', minute: 45, extraTime: false });
  assert.equal(at({ type: { state: 'in' }, period: 2, clock: 3960 }).minute, 66);
  assert.deepEqual(at({ type: { state: 'post', completed: true, detail: 'FT' } }), { state: 'post', minute: 90, extraTime: false });
  assert.deepEqual(at({ type: { state: 'post', completed: true, detail: 'AET' }, period: 4 }), { state: 'post', minute: 120, extraTime: true });
  assert.deepEqual(matchClock(summary), { state: 'post', minute: 90, extraTime: false });
});

test('minutes in the real match: starters, those taken off, substitutes and the unused', () => {
  const c = centre();
  assert.equal(named(c, 'Victor Osimhen').minutes, 90); // played throughout
  assert.equal(named(c, 'Alexey Batrakov').minutes, 77); // off at 77'
  assert.equal(named(c, 'Atakan Karazor').minutes, 18); // off injured at 18'
  assert.equal(named(c, 'Yanik Spalt').minutes, 72); // on at 18'
  assert.equal(named(c, 'Tiago Tomás').minutes, 8); // on at 82'
  assert.equal(named(c, 'Ilkay Gündogan').minutes, 0); // unused substitute
  // every player who started or came on has some minutes; the two teams' minutes add up to 11 x 90 each
  for (const side of ['home', 'away'] as const) {
    const total = allPlayers(c.lineups![side]).reduce((a, p) => a + (p.minutes ?? 0), 0);
    assert.equal(total, 11 * 90, side);
  }
});

/** A two-a-side line-up, enough to check the clock and red cards. */
function tiny(): { home: Lineup; away: Lineup } {
  const p = (id: string, name: string, starter: boolean, extra: Partial<LineupPlayer> = {}): LineupPlayer => ({ id, name, short: name, jersey: null, position: 'M', positionName: null, place: 0, starter, headshot: null, subbedIn: null, subbedOut: null, goals: 0, assists: 0, ownGoals: 0, yellow: false, red: false, stats: {}, ...extra });
  return {
    home: { side: 'home', teamId: '1', formation: null, rows: [[p('1', 'Ann Able', true), p('2', 'Bo Bright', true, { red: true })]], bench: [p('3', 'Cy Cole', false, { subbedIn: "60'" })], color: null },
    away: { side: 'away', teamId: '2', formation: null, rows: [[p('4', 'Di Dunn', true, { subbedOut: "60'" })]], bench: [p('5', 'Ed East', false)], color: null },
  };
}

test('minutes while live, after a red card, and none before kick-off', () => {
  const l = tiny();
  const reds = [{ minute: "34'", type: 'red_card' as const, side: 'home' as const, player: 'Bo Bright', detail: null, text: '' }];
  attachMinutes(l, { state: 'in', minute: 71, extraTime: false }, reds);
  const m = Object.fromEntries([...allPlayers(l.home), ...allPlayers(l.away)].map((p) => [p.name, p.minutes]));
  assert.deepEqual(m, { 'Ann Able': 71, 'Bo Bright': 34, 'Cy Cole': 11, 'Di Dunn': 60, 'Ed East': 0 });
  attachMinutes(l, { state: 'pre', minute: 0, extraTime: false }, []);
  assert.ok([...allPlayers(l.home), ...allPlayers(l.away)].every((p) => p.minutes === null));
});

test("a player's shots: outcome and xG for each, totalling the player's match xG", () => {
  const c = centre();
  const osimhen = named(c, 'Victor Osimhen');
  const shots = playerShots(osimhen, c.shots);
  assert.deepEqual(
    shots.map((s) => [s.minute, s.outcome]),
    [
      ["24'", 'off_target'],
      ["33'", 'off_target'],
      ["44'", 'blocked'],
      ["51'", 'blocked'],
      ["56'", 'saved'],
      ["57'", 'off_target'],
      ["90'+3'", 'off_target'],
    ],
  );
  assert.equal(shots.length, osimhen.stats.SHOT); // ESPN's own count agrees
  const total = shots.reduce((a, s) => a + (s.xg ?? 0), 0);
  assert.equal(total.toFixed(2), osimhen.xg!.toFixed(2));
  // the commentary gives no athlete ids, so shots are matched by name: Batrakov's two goals and a save
  assert.deepEqual(playerShots(named(c, 'Alexey Batrakov'), c.shots).map((s) => s.outcome), ['goal', 'goal', 'saved']);
  assert.deepEqual(playerShots(named(c, 'Jamie Leweling'), c.shots).map((s) => s.outcome), ['woodwork', 'off_target']);
  assert.deepEqual(playerShots(named(c, 'Ilkay Gündogan'), c.shots), []);
  assert.equal(shotOutcome({ side: 'home', x: null, y: null, penalty: true, goal: false, minute: null, player: null, type: 'penalty---saved' }), 'saved');
  assert.equal(shotOutcome({ side: 'home', x: null, y: null, penalty: true, goal: false, minute: null, player: null, type: 'penalty---missed' }), 'off_target');
});

test('highlights: only where the player led everyone who played, and ties say "Joint"', () => {
  const c = centre();
  const played = everyone(c).filter((p) => p.starter || p.subbedIn !== null);
  assert.deepEqual(matchHighlights(named(c, 'Alexey Batrakov'), played).map((h) => h.text), ['Most goals in the match: 2', 'Most shots on target in the match: 3']);
  assert.deepEqual(matchHighlights(named(c, 'Victor Osimhen'), played).map((h) => h.text), ['Most shots in the match: 7', 'Highest xG in the match: 0.48']);
  assert.deepEqual(matchHighlights(named(c, 'Ugurcan Çakir'), played).map((h) => h.text), ['Most saves in the match: 5']);
  assert.deepEqual(matchHighlights(named(c, 'Jamie Leweling'), played), []);
  // Hendriks won 4 fouls, the most; give someone else 4 as well and it becomes joint
  const hendriks = named(c, 'Ramon Hendriks');
  assert.deepEqual(matchHighlights(hendriks, played).map((h) => h.text), ['Most fouls won in the match: 4']);
  const tied = played.map((p) => (p.name === 'Jamie Leweling' ? { ...p, stats: { ...p.stats, FA: 4 } } : p));
  assert.deepEqual(matchHighlights(hendriks, tied), [{ key: 'FA', joint: true, text: 'Joint most fouls won in the match: 4' }]);
});

test('Players tab: ranked by one number, ties share a rank, and players on 0 are counted not listed', () => {
  const c = centre();
  const ga = rankPlayers(c.lineups!, 'ga');
  assert.deepEqual(
    ga.rows.map((r) => [r.p.name, r.value, r.rank, r.detail]),
    [
      ['Alexey Batrakov', 2, 1, '2 goals'],
      ['Davinson Sánchez', 1, 2, '1 assist'],
    ],
  );
  assert.equal(ga.rest, 30); // 32 players took part
  const saves = rankPlayers(c.lineups!, 'sv');
  assert.deepEqual(saves.rows.map((r) => [r.p.name, r.value, r.detail]), [
    ['Ugurcan Çakir', 5, '0 conceded'],
    ['Fabian Bredlow', 2, '2 conceded'],
  ]);
  const fouls = rankPlayers(c.lineups!, 'fc');
  assert.deepEqual(fouls.rows.slice(0, 4).map((r) => [r.p.name, r.value, r.rank]), [
    ['Ermedin Demirovic', 4, 1],
    ['Alexey Batrakov', 3, 2],
    ['Ramon Hendriks', 3, 2],
    ['Roland Sallai', 2, 4],
  ]);
  // minutes lists everyone who played, unused substitutes not at all
  const mins = rankPlayers(c.lineups!, 'min');
  assert.equal(mins.rows.length, 32);
  assert.equal(mins.rest, 0);
  assert.ok(!mins.rows.some((r) => r.p.name === 'Ilkay Gündogan'));
  assert.deepEqual(mins.rows.at(-1)!.p.name, 'Gabriel Gomes'); // 7 minutes
});
