import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stateFrom } from './data';
import { describeWidget, spokenClock } from './describe';

const team = (code: string, name: string, score: string | null, fav = false) => ({ id: code, code, name, color: '#C8102E', score, logo: null, fav });
const base = { matchId: 'eng.1~1', competition: 'Premier League', time: null, progress: null, result: null, last: null, ai: null, updated: '11:15' };

test('widget TalkBack: one sentence per state, with names rather than codes', () => {
  const next: any = { ...base, kind: 'next', when: 'Sat 12 Dec', day: 'Saturday 12 December', time: '17:00', home: team('LIV', 'Liverpool', null, true), away: team('LEE', 'Leeds', null), ai: { text: 'LIV win', pct: 57, team: 'Liverpool' }, last: { text: 'CHE 3–0 LIV', result: 'L', spoken: 'Chelsea 3, Liverpool 0' } };
  assert.equal(describeWidget(next), 'Next match: Liverpool v Leeds, Saturday 12 December at 17:00. Premier League. The AI picks Liverpool to win, 57%. Last match: Chelsea 3, Liverpool 0, lost. Tap to open the match.');
  assert.match(describeWidget({ ...next, ai: { text: 'Draw', pct: 31, team: null }, last: null, time: null }), /time to be confirmed\. Premier League\. The AI expects a draw, 31%\. Tap/);
  const live: any = { ...base, kind: 'live', when: "63'", home: team('LIV', 'Liverpool', '1', true), away: team('LEE', 'Leeds', '0') };
  assert.equal(describeWidget(live), 'Live, 63 minutes: Liverpool 1, Leeds 0. Premier League. Tap for the live match centre.');
  const last: any = { ...base, kind: 'last', when: 'Full time', result: 'L', home: team('AVL', 'Aston Villa', '3'), away: team('ARS', 'Arsenal', '0', true) };
  assert.equal(describeWidget(last), 'Full time: Aston Villa 3, Arsenal 0. Arsenal lost. Premier League. Tap for the match report.');
  assert.match(describeWidget({ kind: 'none', reason: 'no_team', updated: '11:15' }), /No team chosen\. Tap to choose your team/);
  assert.deepEqual(["63'", 'HT', "90'+3'", '45+2', 'FT', 'Delayed'].map(spokenClock), ['63 minutes', 'half time', '90 minutes plus 3', '45 minutes plus 2', 'full time', 'Delayed']);
});

test('widget TalkBack: the data carries the full names and the day in full', () => {
  const ev = (id: string, date: string, state: string, h: [string, string, string | undefined], a: [string, string, string | undefined]) => ({
    id, date,
    competitions: [{ status: { type: { state } }, competitors: [
      { homeAway: 'home', team: { id: h[1], abbreviation: h[0], shortDisplayName: h[2] ?? h[0] }, score: h[0] === 'CHE' ? { displayValue: '3' } : undefined },
      { homeAway: 'away', team: { id: a[1], abbreviation: a[0], shortDisplayName: a[2] ?? a[0] }, score: a[0] === 'LIV' && state === 'post' ? { displayValue: '0' } : undefined },
    ] }],
  });
  const s = stateFrom(
    { events: [ev('1', '2026-12-02T20:00Z', 'post', ['CHE', '363', 'Chelsea'], ['LIV', '364', 'Liverpool'])] },
    { events: [ev('2', '2026-12-12T15:00Z', 'pre', ['LIV', '364', 'Liverpool'], ['LEE', '357', 'Leeds'])] },
    'eng.1', '#C8102E', new Date('2026-12-06T10:00Z'), '364',
  );
  assert.ok(s.kind === 'next');
  if (s.kind === 'next') {
    assert.equal(s.last?.spoken, 'Chelsea 3, Liverpool 0');
    assert.equal(s.last?.result, 'L');
    assert.match(s.day ?? '', /12/);
    assert.match(describeWidget(s), /^Next match: Liverpool v Leeds, .*12.* at /);
  }
});
