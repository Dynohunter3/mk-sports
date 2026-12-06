import assert from 'node:assert/strict';
import { test } from 'node:test';

import { backdropSvg, progressSvg } from './art';
import { resultFor, smallLogo, stateFrom } from './data';

const ev = (id: string, date: string, state: string, h: [string, string | null, string?], a: [string, string | null, string?], detail = '', clock = '') => ({
  id, date,
  competitions: [{ status: { type: { state, shortDetail: detail }, displayClock: clock }, competitors: [
    { homeAway: 'home', team: { id: h[2] ?? h[0], abbreviation: h[0], shortDisplayName: h[0], color: 'c8102e', logos: [{ href: `https://a.espncdn.com/i/teamlogos/soccer/500/${h[2] ?? 1}.png` }] }, score: h[1] === null ? undefined : { displayValue: h[1] } },
    { homeAway: 'away', team: { id: a[2] ?? a[0], abbreviation: a[0], shortDisplayName: a[0] }, score: a[1] === null ? undefined : { displayValue: a[1] } },
  ] }],
});

test('widget: a live match comes first, then the next match with the last result', () => {
  const results = { events: [ev('1', '2026-11-21T17:30Z', 'post', ['NEW', '2', '361'], ['ARS', '2', '359'])] };
  const fixtures = { events: [ev('2', '2026-11-29T16:30Z', 'pre', ['ARS', null, '359'], ['MNC', null, '382'])] };
  const next = stateFrom(results, fixtures, 'eng.1', '#e20520', new Date('2026-11-25T10:00Z'), '359');
  assert.equal(next.kind, 'next');
  if (next.kind === 'next') {
    assert.equal(next.matchId, 'eng.1~2');
    assert.equal(next.home.code, 'ARS');
    assert.ok(next.home.fav && !next.away.fav);
    assert.deepEqual(next.last, { text: 'NEW 2–2 ARS', result: 'D', spoken: 'NEW 2, ARS 2' });
    assert.ok(next.time);
    // the crest at 96 px through ESPN's resizer, not the 500 px original
    assert.equal(next.home.logo, 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/359.png&w=96&h=96');
  }
  const liveF = { events: [ev('3', '2026-11-29T16:30Z', 'in', ['ARS', '1', '359'], ['MNC', '0', '382'], "63'", "63'"), ...fixtures.events] };
  const live = stateFrom(results, liveF, 'eng.1', '#e20520', new Date(), '359');
  assert.equal(live.kind, 'live');
  if (live.kind === 'live') {
    assert.deepEqual([live.when, live.home.score, live.away.score], ["63'", '1', '0']);
    assert.equal(live.progress, 63 / 90);
  }
  assert.equal(stateFrom({ events: [] }, { events: [] }, 'eng.1', '#fff').kind, 'none');
});

test('widget: the last result is shown from your side, whether you were home or away', () => {
  const lost = stateFrom({ events: [ev('1', '2026-11-21T17:30Z', 'post', ['AVL', '3', '362'], ['ARS', '0', '359'])] }, { events: [] }, 'eng.1', '#e20520', new Date(), '359');
  assert.ok(lost.kind === 'last' && lost.result === 'L' && lost.when === 'Full time');
  const t = (fav: boolean, score: string | null) => ({ id: null, code: 'X', name: 'X', color: '#000000', logo: null, fav, score });
  assert.equal(resultFor(t(true, '2'), t(false, '1')), 'W');
  assert.equal(resultFor(t(false, '2'), t(true, '1')), 'L');
  assert.equal(resultFor(t(false, '1'), t(false, '1')), null); // neither side is your team
  assert.equal(resultFor(t(true, null), t(false, '1')), null);
});

test('widget: crests only from https, and the drawings fit the widget', () => {
  assert.equal(smallLogo('http://example.com/a.png'), null);
  assert.equal(smallLogo(undefined), null);
  assert.equal(smallLogo('https://example.com/a.png'), 'https://example.com/a.png');
  const svg = backdropSvg('#EF0107', { width: 320.4, height: 150 });
  assert.match(svg, /width="320" height="150"/);
  assert.match(svg, /stop-color="#EF0107"/);
  // the dot at the current minute stays inside the line at both ends
  assert.match(progressSvg(0), /cx="4"/);
  assert.match(progressSvg(1.4), /cx="92"/);
});

test('widget: your team keeps its colour when ESPN leaves colours out, whether home or away', () => {
  const bare = (id: string, state: string, h: [string, string], a: [string, string]) => ({
    id, date: '2026-12-12T15:00Z',
    competitions: [{ status: { type: { state, shortDetail: "20'" }, displayClock: "20'" }, competitors: [
      { homeAway: 'home', team: { id: h[1], abbreviation: h[0], shortDisplayName: h[0] } },
      { homeAway: 'away', team: { id: a[1], abbreviation: a[0], shortDisplayName: a[0] } },
    ] }],
  });
  // the saved colour, with or without '#', for your side only; slate for the other
  const next = stateFrom({ events: [] }, { events: [bare('9', 'pre', ['LIV', '364'], ['LEE', '357'])] }, 'eng.1', '#C8102E', new Date('2026-12-06T10:00Z'), '364');
  assert.ok(next.kind === 'next');
  if (next.kind === 'next') assert.deepEqual([next.home.color, next.away.color], ['#C8102E', '#334155']);
  // live, your team away: the home side must not take your colour
  const live = stateFrom({ events: [] }, { events: [bare('9', 'in', ['CHE', '363'], ['LIV', '364'])] }, 'eng.1', 'c8102e', new Date(), '364');
  assert.ok(live.kind === 'live');
  if (live.kind === 'live') assert.deepEqual([live.home.color, live.away.color], ['#334155', '#c8102e']);
  // no saved colour: ESPN's if it gives one, else slate
  const none = stateFrom({ events: [] }, { events: [bare('9', 'pre', ['LIV', '364'], ['LEE', '357'])] }, 'eng.1', null, new Date(), '364');
  assert.ok(none.kind === 'next' && none.home.color === '#334155');
});
