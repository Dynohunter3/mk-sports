/**
 * Match events (goals and cards) on the match page, from ESPN's two copies of a match: the scoreboard and the
 * match summary's header. The goals and cards of the real matches below are as ESPN served them (fetched on
 * 4 Dec 2026), keeping only the fields the app reads; scores and status are filler. The summary header names the
 * player under participants and has no yellow cards, which left the match page with goal times but no scorers,
 * and without yellow cards.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type EventDetail, mergeDetails, parseEvent, summary } from './espn';
import { setFetch } from './http';
import { LEAGUE_BY_SLUG } from './leagues';

const TUR = LEAGUE_BY_SLUG['tur.1'];
const ENG = LEAGUE_BY_SLUG['eng.1'];

function match(id: string, home: [string, string], away: [string, string], details: unknown[]) {
  return {
    id,
    competitions: [
      {
        date: '2026-12-04T16:00Z',
        status: { displayClock: "90'", period: 2, type: { name: 'STATUS_SECOND_HALF', state: 'in', completed: false } },
        competitors: [
          { homeAway: 'home', score: '0', team: { id: home[0], displayName: home[1], abbreviation: home[1].slice(0, 3).toUpperCase() } },
          { homeAway: 'away', score: '0', team: { id: away[0], displayName: away[1], abbreviation: away[1].slice(0, 3).toUpperCase() } },
        ],
        details,
      },
    ],
  };
}
const person = (displayName: string) => ({ displayName, shortName: displayName });
const clock = (value: number, displayValue: string) => ({ value, displayValue });

// Galatasaray (432) v Caykur Rizespor (7656)
const GAL: [string, string] = ['432', 'Galatasaray'];
const CAY: [string, string] = ['7656', 'Caykur Rizespor'];
const summaryGoal = (value: number, minute: string, team: string, name: string, penaltyKick = false) => ({
  clock: clock(value, minute),
  scoringPlay: true,
  penaltyKick,
  ownGoal: false,
  redCard: false,
  team: { id: team },
  participants: [{ athlete: person(name) }],
});
const SUMMARY = [
  summaryGoal(544, "10'", '432', 'Baris Alper Yilmaz'),
  summaryGoal(1602, "27'", '432', 'Baris Alper Yilmaz', true),
  summaryGoal(3759, "63'", '7656', 'Emrecan Bulut'),
  summaryGoal(3864, "65'", '432', 'Deniz Gül'),
  summaryGoal(4418, "74'", '7656', 'Gennaro Borrelli'),
];
const boardEvent = (text: string, value: number, minute: string, team: string, name: string, flags: Record<string, boolean>) => ({
  type: { text },
  clock: clock(value, minute),
  team: { id: team },
  scoringPlay: false,
  penaltyKick: false,
  ownGoal: false,
  redCard: false,
  yellowCard: false,
  ...flags,
  athletesInvolved: [person(name)],
});
const SCOREBOARD = [
  boardEvent('Goal', 544, "10'", '432', 'Baris Alper Yilmaz', { scoringPlay: true }),
  boardEvent('Penalty - Scored', 1602, "27'", '432', 'Baris Alper Yilmaz', { scoringPlay: true, penaltyKick: true }),
  boardEvent('Yellow Card', 3448, "58'", '7656', 'Qazim Laçi', { yellowCard: true }),
  boardEvent('Goal', 3759, "63'", '7656', 'Emrecan Bulut', { scoringPlay: true }),
  boardEvent('Goal', 3864, "65'", '432', 'Deniz Gül', { scoringPlay: true }),
  boardEvent('Goal', 4418, "74'", '7656', 'Gennaro Borrelli', { scoringPlay: true }),
];
const rows = (ds: EventDetail[]) => ds.map((d) => [d.clock, d.type, d.side, d.player]);

test('the summary header names the scorer under participants', () => {
  const e = parseEvent(match('401888231', GAL, CAY, SUMMARY), TUR)!;
  assert.deepEqual(rows(e.details), [
    ["10'", 'goal', 'home', 'Baris Alper Yilmaz'],
    ["27'", 'penalty_goal', 'home', 'Baris Alper Yilmaz'],
    ["63'", 'goal', 'away', 'Emrecan Bulut'],
    ["65'", 'goal', 'home', 'Deniz Gül'],
    ["74'", 'goal', 'away', 'Gennaro Borrelli'],
  ]);
});

test('the summary header: an own goal counts for the other side, a red card is named', () => {
  // Liverpool at Everton (Everton 368 at home): Frimpong's own goal counts for Everton
  const og = parseEvent(match('401879229', ['368', 'Everton'], ['364', 'Liverpool'], [{ ...summaryGoal(1461, "25'", '368', 'Jeremie Frimpong'), ownGoal: true }]), ENG)!;
  assert.deepEqual(rows(og.details), [["25'", 'own_goal', 'home', 'Jeremie Frimpong']]);
  // Tottenham at Sunderland (Sunderland 366 at home)
  const red = { clock: clock(700, "12'"), scoringPlay: false, penaltyKick: false, ownGoal: false, redCard: true, team: { id: '366' }, participants: [{ athlete: person('Thomas Meunier') }] };
  const e = parseEvent(match('401879224', ['366', 'Sunderland'], ['367', 'Tottenham Hotspur'], [red]), ENG)!;
  assert.deepEqual(rows(e.details), [["12'", 'red_card', 'home', 'Thomas Meunier']]);
});

test('the match page keeps the yellow cards only the scoreboard has, in match order', () => {
  const fresh = parseEvent(match('401888231', GAL, CAY, SUMMARY), TUR)!.details;
  const known = parseEvent(match('401888231', GAL, CAY, SCOREBOARD), TUR)!.details;
  const expected = [
    ["10'", 'goal', 'home', 'Baris Alper Yilmaz'],
    ["27'", 'penalty_goal', 'home', 'Baris Alper Yilmaz'],
    ["58'", 'yellow_card', 'away', 'Qazim Laçi'],
    ["63'", 'goal', 'away', 'Emrecan Bulut'],
    ["65'", 'goal', 'home', 'Deniz Gül'],
    ["74'", 'goal', 'away', 'Gennaro Borrelli'],
  ];
  assert.deepEqual(rows(mergeDetails(fresh, known)), expected);
  // without the summary (offline), the scoreboard's list is used as it is
  assert.deepEqual(rows(mergeDetails(known, known)), expected);
});

const d = (minute: string, type: EventDetail['type'], side: 'home' | 'away', player: string | null, at?: number): EventDetail => ({
  type,
  clock: minute,
  minute: Number(minute.split("'")[0]),
  side,
  player,
  at,
});

test('a card in both copies is shown once, and added time comes after its minute', () => {
  // the summary lists goals and red cards; the scoreboard also the yellows (a second yellow is listed with its red)
  const fresh = [d("46'", 'goal', 'home', 'Scorer', 2760), d("90'+6'", 'red_card', 'home', 'Sent Off', 5400)];
  const known = [
    d("45'+2'", 'yellow_card', 'away', 'Booked Late', 2700),
    d("45'", 'yellow_card', 'home', 'Booked', 2650),
    d("90'+6'", 'red_card', 'home', 'Sent Off', 5400),
    d("90'+6'", 'yellow_card', 'home', 'Sent Off', 5400),
  ];
  const merged = mergeDetails(fresh, known);
  assert.deepEqual(
    merged.map((x) => [x.clock, x.type, x.side]),
    [
      ["45'", 'yellow_card', 'home'],
      ["45'+2'", 'yellow_card', 'away'],
      ["46'", 'goal', 'home'],
      ["90'+6'", 'red_card', 'home'],
      ["90'+6'", 'yellow_card', 'home'],
    ],
  );
  assert.equal(merged.filter((x) => x.type === 'red_card').length, 1); // the live win probability counts red cards
});

test('goals follow the newer summary: one ruled out since the scoreboard loaded goes', () => {
  const known = [d("12'", 'goal', 'home', 'Stands'), d("70'", 'goal', 'away', 'Ruled Out')];
  assert.deepEqual(mergeDetails([d("12'", 'goal', 'home', 'Stands')], known).map((x) => x.player), ['Stands']);
  // a summary with no goals listed (some feeds have none): the scoreboard's stay
  assert.deepEqual(mergeDetails([], known).map((x) => x.player), ['Stands', 'Ruled Out']);
});

test('a name missing from one copy is taken from the other', () => {
  const merged = mergeDetails([d("12'", 'penalty_goal', 'home', null)], [d("12'", 'goal', 'home', 'B. Saka')]);
  assert.deepEqual(merged.map((x) => [x.type, x.player]), [['penalty_goal', 'B. Saka']]); // the summary's type is kept
  // never across teams or minutes
  assert.equal(mergeDetails([d("12'", 'goal', 'home', null)], [d("12'", 'goal', 'away', 'Other Side')])[0].player, null);
  assert.equal(mergeDetails([d("12'", 'goal', 'home', null)], [d("13'", 'goal', 'home', 'Other Minute')])[0].player, null);
});

test('a match opened directly: the summary alone gives the scorers and the yellow cards', async () => {
  // Neom SC (130899) v Al Kholood (22028): the header lists the goals, keyEvents (the Timeline's list) the cards
  const key = (type: string, value: number, minute: string, team: string, name: string) => ({ type: { type }, clock: clock(value, minute), team: { id: team }, participants: [{ athlete: person(name) }] });
  const body = {
    header: match('401900863', ['130899', 'Neom SC'], ['22028', 'Al Kholood'], [
      summaryGoal(2179, "37'", '22028', 'Julien Domingues'),
      summaryGoal(3692, "62'", '130899', 'Abdulaziz Al Othman'),
      summaryGoal(3877, "65'", '22028', 'Antoin Bikoula'),
      summaryGoal(4053, "68'", '22028', 'Julien Domingues'),
    ]),
    keyEvents: [
      key('yellow-card', 1667, "28'", '130899', 'Abdulmalik Al Oyayari'),
      key('goal', 2179, "37'", '22028', 'Julien Domingues'),
      key('yellow-card', 2520, "42'", '22028', 'Mansour Camara'),
      key('yellow-card', 2700, "45'+2'", '130899', 'Islam Hawsawi'),
      key('goal', 3692, "62'", '130899', 'Abdulaziz Al Othman'),
      key('goal', 3877, "65'", '22028', 'Antoin Bikoula'),
      key('goal', 4053, "68'", '22028', 'Julien Domingues'),
    ],
  };
  setFetch((async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch);
  const s = await summary('ksa.1~401900863', 0);
  const expected = [
    ["28'", 'yellow_card', 'home', 'Abdulmalik Al Oyayari'],
    ["37'", 'goal', 'away', 'Julien Domingues'],
    ["42'", 'yellow_card', 'away', 'Mansour Camara'],
    ["45'+2'", 'yellow_card', 'home', 'Islam Hawsawi'],
    ["62'", 'goal', 'home', 'Abdulaziz Al Othman'],
    ["65'", 'goal', 'away', 'Antoin Bikoula'],
    ["68'", 'goal', 'away', 'Julien Domingues'],
  ];
  assert.deepEqual(rows(s.event!.details), expected);
  // and with the scoreboard's copy too (opened from the feed), each card still shows once
  const board = parseEvent(
    match('401900863', ['130899', 'Neom SC'], ['22028', 'Al Kholood'], [
      boardEvent('Yellow Card', 1667, "28'", '130899', 'Abdulmalik Al Oyayari', { yellowCard: true }),
      boardEvent('Goal', 2179, "37'", '22028', 'Julien Domingues', { scoringPlay: true }),
      boardEvent('Yellow Card', 2520, "42'", '22028', 'Mansour Camara', { yellowCard: true }),
      boardEvent('Yellow Card', 2700, "45'+2'", '130899', 'Islam Hawsawi', { yellowCard: true }),
      boardEvent('Goal', 3692, "62'", '130899', 'Abdulaziz Al Othman', { scoringPlay: true }),
      boardEvent('Goal', 3877, "65'", '22028', 'Antoin Bikoula', { scoringPlay: true }),
      boardEvent('Goal', 4053, "68'", '22028', 'Julien Domingues', { scoringPlay: true }),
    ]),
    LEAGUE_BY_SLUG['ksa.1'],
  )!;
  assert.deepEqual(rows(mergeDetails(s.event!.details, board.details)), expected);
});
