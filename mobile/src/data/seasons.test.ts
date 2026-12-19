/**
 * Past seasons and the competition emblem, against real ESPN responses (data/__fixtures__/espn, saved 29 Nov 2026)
 * and past-season scoreboards made from them.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { currentSeason, leagueLogo, parseLeagueLogos, parseSeasons, seasonEvents, seasonOptionLabel, scoreboardCurrent, standingsFor } from './espn';
import { setFetch } from './http';
import { memoryKV, setKV } from './kv';
import { handleLocal } from './localApi';

setKV(memoryKV());
const fx = (name: string) => JSON.parse(readFileSync(join(__dirname, '__fixtures__', name), 'utf8'));
const SB = fx('espn/scoreboard-soccer-eng.1.json');
const ST = fx('espn/standings-soccer-eng.1.json');

/** The stored table as ESPN would send it for another season. */
const tableFor = (year: number) => ({ ...ST, season: { ...ST.season, year }, children: ST.children.map((c: any) => ({ ...c, standings: { ...c.standings, season: year } })) });

/** A month of a past season: the stored matches moved into October of `year`, or no matches in other months. */
function pastBoard(year: number, month: string) {
  const season = { year, startDate: `${year}-06-01T04:00Z`, endDate: `${year + 1}-06-01T03:59Z`, displayName: `${year}-${String(year + 1).slice(2)} English Premier League`, type: { id: '1' } };
  const leagues = [{ ...SB.leagues[0], season }];
  if (month !== `${year}10`) return { leagues, events: [] };
  const events = SB.events.map((e: any, i: number) => {
    const date = `${year}-10-0${i + 1}T14:00Z`;
    return { ...e, id: `${year}${i}`, date, competitions: e.competitions.map((c: any) => ({ ...c, id: `${year}${i}`, date })), season: { year, type: e.season.type, slug: `${year}-english-premier-league` } };
  });
  return { leagues, events };
}

/** ESPN for these tests: `pastTable` decides what a request for a past season's table gets. */
function serve(pastTable: (year: number) => unknown) {
  setFetch((async (u: string) => {
    const url = new URL(u);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.pathname.endsWith('/soccer/eng.1/standings')) {
      const y = url.searchParams.get('season');
      return json(y ? pastTable(Number(y)) : ST);
    }
    if (url.pathname.endsWith('/soccer/eng.1/scoreboard')) {
      const d = url.searchParams.get('dates');
      if (!d) return json(SB);
      const year = Number(d.slice(0, 4)) - (Number(d.slice(4, 6)) < 6 ? 1 : 0);
      return json(pastBoard(year, d));
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch);
}

test('competition emblem: both of ESPN\'s logos from the scoreboard, also through the league details', async () => {
  const want = { light: 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png', dark: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/23.png' };
  assert.deepEqual(parseLeagueLogos(SB.leagues[0].logos), want);
  assert.equal(parseLeagueLogos(undefined), null);
  assert.equal(parseLeagueLogos([{ href: 'http://insecure.example/x.png', rel: ['default'] }]), null, 'only https images');
  assert.deepEqual(parseLeagueLogos([{ href: 'https://a.espncdn.com/x.png', rel: ['full'] }]), { light: 'https://a.espncdn.com/x.png', dark: null });
  serve(() => ST);
  assert.deepEqual(await leagueLogo('eng.1'), want);
  const lg: any = await handleLocal('GET', '/leagues/eng.1', null);
  assert.equal(lg.logo, want.light);
  assert.equal(lg.logo_dark, want.dark);
});

test('seasons: ESPN\'s list, newest first, written as the app writes them', async () => {
  const list = parseSeasons(ST);
  assert.equal(list.length, 25);
  assert.deepEqual(list[0], { year: 2026, label: '2026/27', start: '2026-06-01T04:00Z', end: '2027-06-01T03:59Z', type: '1', hasTable: true });
  assert.equal(list[24].label, '2002/03');
  assert.equal(seasonOptionLabel({ seasonYears: '2026' }), '2026');
  assert.equal(seasonOptionLabel({ displayName: '2019-20 English Premier League' }), '2019/20');
  serve(() => ST);
  const s: any = await handleLocal('GET', '/leagues/eng.1/seasons', null);
  assert.equal(s.current, 2026);
  assert.equal(s.seasons.length, 20, 'the last 20 seasons');
  assert.deepEqual(s.seasons.slice(0, 2).map((x: any) => x.label), ['2026/27', '2025/26']);
  const nba: any = await handleLocal('GET', '/leagues/nba/seasons', null);
  assert.deepEqual(nba, { current: null, seasons: [] }, 'football only');
});

test('a past table is ESPN\'s when it sends that season, and refused when it sends another', async () => {
  serve((y) => (y === 2023 ? tableFor(2023) : ST)); // 2022: ESPN answers with the current table
  const t23 = await standingsFor('eng.1', 2023);
  assert.equal(t23!.year, 2023);
  assert.equal(t23!.rows.length, ST.children[0].standings.entries.length);
  assert.equal(await standingsFor('eng.1', 2022), null);
  const rows: any = await handleLocal('GET', '/leagues/eng.1/standings?season=2023', null);
  assert.equal(rows.length, t23!.rows.length);
  assert.ok(rows.every((r: any) => !r.from_results && r.form === ''), 'no form from today\'s ratings for an old season');
});

test('past results, and a table worked out from them when ESPN has none; the current season stays current', async () => {
  serve(() => ST);
  await scoreboardCurrent('eng.1', 0);
  assert.equal((await currentSeason('eng.1'))!.year, 2026);
  const evs = await seasonEvents('eng.1', '2022-06-01T04:00Z', '2023-06-01T03:59Z');
  assert.deepEqual(evs.map((e) => e.start.slice(0, 10)), ['2022-10-01', '2022-10-02', '2022-10-03']);
  assert.equal((await currentSeason('eng.1'))!.year, 2026, 'reading 2022 did not make it the current season');

  const res: any = await handleLocal('GET', '/matches?league_id=eng.1&status=finished&season=2022&order=desc', null);
  assert.equal(res.items.length, 3);
  assert.equal(res.items[0].start_time.slice(0, 10), '2022-10-03');
  assert.ok(res.items.every((m: any) => m.prediction === null), 'old matches are not predicted with today\'s ratings');

  const table: any = await handleLocal('GET', '/leagues/eng.1/standings?season=2022', null);
  assert.ok(table.every((r: any) => r.from_results));
  // Everton 1-1 Liverpool, Brighton 0-1 Newcastle, Crystal Palace 2-3 Hull City
  assert.deepEqual(
    table.map((r: any) => [r.team.name, r.played, r.points]),
    [
      ['Hull City', 1, 3],
      ['Newcastle United', 1, 3],
      // level on everything: in ESPN team id order, as the app's other results tables (Liverpool 364, Everton 368)
      ['Liverpool', 1, 1],
      ['Everton', 1, 1],
      ['Crystal Palace', 1, 0],
      ['Brighton & Hove Albion', 1, 0],
    ],
  );
  await assert.rejects(handleLocal('GET', '/leagues/eng.1/standings?season=1990', null), /Season not found/);
});
