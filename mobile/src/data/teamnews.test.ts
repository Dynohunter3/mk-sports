/**
 * Football team news (changes to each starting XI from the team's last match) and the line-up
 * timing rules. The end-to-end test reuses the saved Galatasaray v Stuttgart summary as "last
 * match" and builds today's line-ups from it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import type { Lineup, LineupPlayer } from './centre';
import { get, setFetch } from './http';
import { memoryKV, setKV } from './kv';
import { handleLocal } from './localApi';
import { competitionSlug, lastMatch, lineupChanges, msUntilWatch, summaryTtl, watchingForLineups } from './teamnews';

setKV(memoryKV());
const FIXTURE = JSON.parse(readFileSync(join(__dirname, '__fixtures__', 'summary-gal-stu.json'), 'utf8'));
const MIN = 60_000;
const KICKOFF = '2026-12-20T20:00:00Z';
const K = Date.parse(KICKOFF);

test('summaries are reused for a minute from two hours before kick-off, five minutes before that', () => {
  assert.equal(summaryTtl({ status: 'scheduled', start: KICKOFF }, 1800, K - 3 * 3600 * 1000), 300);
  assert.equal(summaryTtl({ status: 'scheduled', start: KICKOFF }, 1800, K - 119 * MIN), 60);
  assert.equal(summaryTtl({ status: 'scheduled', start: KICKOFF }, 1800, K + 5 * MIN), 60); // late kick-off
  assert.equal(summaryTtl({ status: 'live', start: KICKOFF }, 1800, K + 30 * MIN), 20);
  assert.equal(summaryTtl({ status: 'finished', start: KICKOFF }, 1800, K + 3 * 3600 * 1000), 1800);
});

test('the match page looks for line-ups from 90 minutes before kick-off, and knows when to start', () => {
  assert.equal(watchingForLineups('scheduled', KICKOFF, K - 91 * MIN), false);
  assert.equal(watchingForLineups('scheduled', KICKOFF, K - 90 * MIN), true);
  assert.equal(watchingForLineups('scheduled', KICKOFF, K + 2 * MIN), true); // the source hasn't flipped to live yet
  assert.equal(watchingForLineups('live', KICKOFF, K + 2 * MIN), false);
  assert.equal(msUntilWatch('scheduled', KICKOFF, K - 2 * 3600 * 1000), 30 * MIN);
  assert.equal(msUntilWatch('scheduled', KICKOFF, K - 10 * MIN), 0);
  assert.equal(msUntilWatch('finished', KICKOFF, K), null);
});

test('a caller that needs fresher data is not served an older copy saved for a less fussy caller', async () => {
  let calls = 0;
  setFetch((async () => {
    calls++;
    return new Response(JSON.stringify({ n: calls }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch);
  const url = 'https://example.test/summary?event=1';
  assert.deepEqual(await get(url, { ttl: 900 }), { n: 1 });
  assert.deepEqual(await get(url, { ttl: 900 }), { n: 1 }); // still fresh for this caller
  assert.deepEqual(await get(url, { ttl: 0 }), { n: 2 }); // too old for this one: fetched again
  assert.equal(calls, 2);
});

test('competitions are matched by exact name, the current one by its header', () => {
  const current = { slug: 'eng.1', names: ['English Premier League', 'Premier League', 'Premier League'] };
  assert.equal(competitionSlug(['English Premier League', 'Premier League'], current), 'eng.1');
  assert.equal(competitionSlug(['UEFA Europa League', 'UEFA Europa League'], current), 'uefa.europa');
  assert.equal(competitionSlug(['Spanish LALIGA', 'LALIGA'], null), 'esp.1'); // case doesn't matter
  assert.equal(competitionSlug(['English Carabao Cup', 'Carabao Cup'], current), null); // not a name we use
  assert.equal(competitionSlug(['German DFB Pokal', 'DFB Pokal'], current), null);
  assert.equal(competitionSlug(['', null], current), null);
});

const P = (id: string, starter: boolean): LineupPlayer => ({ id, name: `Player ${id}`, short: `P. ${id}`, jersey: id, position: starter ? 'M' : 'SUB', positionName: null, place: 0, starter, headshot: null, subbedIn: null, subbedOut: null, goals: 0, assists: 0, ownGoals: 0, yellow: false, red: false, stats: {} });
const L = (xi: string[], bench: string[]): Lineup => ({ side: 'home', teamId: '1', formation: null, rows: [xi.slice(0, 1).map((i) => P(i, true)), xi.slice(1).map((i) => P(i, true))], bench: bench.map((i) => P(i, false)), color: null });

test('changes: who comes into the XI, and who drops out to the bench or out of the squad', () => {
  const last = L(['1', '2', '3', '4'], ['5', '6']);
  const today = L(['1', '2', '5', '7'], ['3', '6']);
  assert.deepEqual(lineupChanges(last, today), {
    in: ['P. 5', 'P. 7'],
    out: [
      { name: 'P. 3', bench: true },
      { name: 'P. 4', bench: false },
    ],
  });
  assert.deepEqual(lineupChanges(last, last), { in: [], out: [] });
});

test("the last match is the team's latest before this one, with the score from its side", () => {
  const data = {
    header: { league: { slug: 'eng.1', name: 'English Premier League', abbreviation: 'Premier League' } },
    lastFiveGames: [
      {
        team: { id: '1' },
        events: [
          { id: '10', gameDate: '2026-12-06T15:00Z', homeTeamId: '1', awayTeamId: '9', homeTeamScore: '2', awayTeamScore: '0', gameResult: 'W', leagueName: 'English Premier League', leagueAbbreviation: 'Premier League', opponent: { displayName: 'Chelsea' } },
          { id: '11', gameDate: '2026-12-13T15:00Z', homeTeamId: '8', awayTeamId: '1', homeTeamScore: '3', awayTeamScore: '1', gameResult: 'L', leagueName: 'UEFA Europa League', leagueAbbreviation: 'UEFA Europa League', opponent: { displayName: 'Porto' } },
          { id: '12', gameDate: '2026-12-20T20:00Z', homeTeamId: '1', awayTeamId: '2', gameResult: null, leagueName: 'English Premier League', opponent: { displayName: 'Today' } },
        ],
      },
    ],
  };
  const last = lastMatch(data, '1', K, '12');
  assert.deepEqual(last, { id: '11', date: '2026-12-13T15:00Z', competition: 'UEFA Europa League', slug: 'uefa.europa', home: false, homeTeamId: '8', opponent: 'Porto', score: '1-3', result: 'L' });
  assert.equal(lastMatch(data, '2', K, '12'), null); // no list for that team
});

test('team news end to end: changes from the last match, and none where its line-up is out of reach', async () => {
  const clone = () => JSON.parse(JSON.stringify(FIXTURE));
  const today = clone();
  today.header.id = '9001';
  today.header.league = { slug: 'uefa.europa', name: 'UEFA Europa League', abbreviation: 'UEFA Europa League' };
  const comp = today.header.competitions[0];
  comp.date = '2026-12-10T20:00Z';
  comp.status = { type: { id: '1', name: 'STATUS_SCHEDULED', state: 'pre', completed: false, description: 'Scheduled', detail: 'Thu', shortDetail: 'Thu' } };
  for (const c of comp.competitors) delete c.score;
  // Galatasaray: drop one starter from the squad, move one to the bench, bring two from the bench
  const home = today.rosters.find((r: any) => r.homeAway === 'home');
  const starters = home.roster.filter((p: any) => p.starter);
  const bench = home.roster.filter((p: any) => !p.starter);
  const [dropped, benched] = [starters[3], starters[5]];
  const [in1, in2] = [bench[0], bench[1]];
  home.roster = home.roster.filter((p: any) => p !== dropped);
  benched.starter = false;
  for (const p of [in1, in2]) p.starter = true;
  const fresh = (p: any) => {
    delete p.subbedIn;
    delete p.subbedOut;
    delete p.plays;
  };
  home.roster.forEach(fresh);
  const away = today.rosters.find((r: any) => r.homeAway === 'away');
  away.roster.forEach(fresh);
  today.lastFiveGames = [
    { team: { id: '432' }, events: [{ id: '401915311', gameDate: '2026-11-03T17:45Z', homeTeamId: '432', awayTeamId: '134', homeTeamScore: '1', awayTeamScore: '1', gameResult: 'D', leagueName: 'UEFA Champions League', leagueAbbreviation: 'UEFA Champions League', opponent: { displayName: 'VfB Stuttgart' } }] },
    { team: { id: '134' }, events: [{ id: '777', gameDate: '2026-12-06T17:30Z', homeTeamId: '134', awayTeamId: '5', homeTeamScore: '2', awayTeamScore: '0', gameResult: 'W', leagueName: 'German DFB Pokal', leagueAbbreviation: 'DFB Pokal', opponent: { displayName: 'Mainz' } }] },
  ];
  const fetched: string[] = [];
  setFetch((async (u: string) => {
    const url = new URL(u);
    fetched.push(`${url.pathname.split('/').slice(-2).join('/')}?${url.searchParams.get('event')}`);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (url.pathname.endsWith('/soccer/uefa.europa/summary') && url.searchParams.get('event') === '9001') return json(today);
    if (url.pathname.endsWith('/soccer/uefa.champions/summary') && url.searchParams.get('event') === '401915311') return json(FIXTURE);
    return json({ error: 'not found' }, 404);
  }) as unknown as typeof fetch);

  const news: any = await handleLocal('GET', '/matches/uefa.europa~9001/team-news', null);
  assert.equal(news.lineups_out, true);
  const short = (p: any) => p.athlete.shortName ?? p.athlete.displayName;
  assert.deepEqual([...news.home.changes.in].sort(), [short(in1), short(in2)].sort());
  assert.deepEqual(
    [...news.home.changes.out].sort((a: any, b: any) => a.name.localeCompare(b.name)),
    [{ name: short(dropped), bench: false }, { name: short(benched), bench: true }].sort((a, b) => a.name.localeCompare(b.name)),
  );
  assert.equal(news.home.last.match_id, 'uefa.champions~401915311');
  assert.equal(news.home.last.score, '1-1');
  // Stuttgart's last match was a cup the app doesn't cover: named, but nothing to compare with, and not fetched
  assert.equal(news.away.changes, null);
  assert.equal(news.away.last.competition, 'DFB Pokal');
  assert.equal(news.away.last.match_id, null);
  assert.ok(!fetched.some((f) => f.includes('777')));
});
