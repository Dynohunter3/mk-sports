import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';

import { scoreboardCurrent, scoreboardYear, standings, standingsFor, standingsYear, summary, teams } from './espn';
import { checkStandings, feedProblems, problemLine, reportEmail, reportFeed, resetFeedHealth } from './feedhealth';
import { setFetch } from './http';

// real ESPN responses saved once from a developer machine (29 Nov 2026), trimmed: the app's parsers must keep
// reading them, and a response in a different shape must be flagged
const fx = (name: string) => JSON.parse(readFileSync(join(__dirname, '__fixtures__', name), 'utf8'));
let served: Record<string, unknown> = {};
const serve = (byPath: Record<string, unknown>) => {
  served = byPath;
  setFetch((async (url: string) => {
    const key = Object.keys(served).find((k) => url.includes(k));
    if (!key) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(served[key]), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch);
};
const strip = (sb: any) => ({ ...sb, events: sb.events.map((e: any) => ({ ...e, competitions: undefined })) });

beforeEach(() => resetFeedHealth());

const BOARDS: [string, string, string][] = [
  ['eng.1', 'soccer/eng.1/scoreboard', 'scoreboard-soccer-eng.1.json'],
  ['nba', 'basketball/nba/scoreboard', 'scoreboard-basketball-nba.json'],
  ['nfl', 'football/nfl/scoreboard', 'scoreboard-football-nfl.json'],
  ['nhl', 'hockey/nhl/scoreboard', 'scoreboard-hockey-nhl.json'],
];

test('real scoreboards from four sports are read, with no problem flagged', async () => {
  for (const [slug, path, file] of BOARDS) {
    const raw = fx(`espn/${file}`);
    serve({ [path]: raw });
    const sb = await scoreboardCurrent(slug, 0);
    assert.equal(sb.events.length, raw.events.length, slug);
    assert.ok(sb.events.every((e) => e.home.name && e.away.name && e.start), slug);
  }
  assert.deepEqual(feedProblems(), []);
});

test('a scoreboard in a new shape is flagged, and clears when the old shape returns', async () => {
  const raw = fx('espn/scoreboard-soccer-eng.1.json');
  serve({ 'soccer/eng.1/scoreboard': strip(raw) });
  assert.equal((await scoreboardCurrent('eng.1', 0)).events.length, 0);
  assert.match(feedProblems()[0].detail, /none of 3 matches could be read/);
  serve({ 'soccer/eng.1/scoreboard': { leagues: raw.leagues } });
  await scoreboardCurrent('eng.1', 0);
  assert.match(feedProblems()[0].detail, /no "events" list/);
  serve({ 'soccer/eng.1/scoreboard': raw });
  await scoreboardCurrent('eng.1', 0);
  assert.deepEqual(feedProblems(), []);
});

test('tables, team lists and match summaries are checked too', async () => {
  serve({ 'soccer/eng.1/standings': fx('espn/standings-soccer-eng.1.json'), 'soccer/eng.1/teams': fx('espn/teams-soccer-eng.1.json'), 'summary?event=': fx('summary-gal-stu.json') });
  assert.ok((await standings('eng.1')).length >= 18);
  assert.ok((await teams('eng.1')).length >= 18);
  assert.ok((await summary('uefa.champions~1', 0)).event);
  assert.deepEqual(feedProblems(), []);

  serve({ 'soccer/eng.1/standings': { children: [{ standings: {} }] }, 'soccer/eng.1/teams': { sports: [] }, 'summary?event=': { header: { competitions: [{}] } } });
  await standings('eng.1');
  reportFeed('teams', 'eng.1', 'no teams list', Date.now() - 11 * 60_000); // it already failed 11 minutes ago
  await teams('eng.1');
  await summary('uefa.champions~1', 0);
  const found = feedProblems().map((p) => `${p.feed}: ${p.detail}`).sort();
  assert.deepEqual(found, ['standings: no table entries', 'summary: the match header has no teams', 'teams: no teams list']);
});

/** Serve these replies in turn (the last one again and again) and count the requests. */
const serveInTurn = (...replies: unknown[]) => {
  const asked = { n: 0 };
  setFetch((async () => new Response(JSON.stringify(replies[Math.min(asked.n++, replies.length - 1)]), { status: 200 })) as typeof fetch);
  return asked;
};

test('one empty team list is asked for again, not kept for a week or warned about (FA Cup, 2 Jan 2027)', async () => {
  const asked = serveInTurn({ sports: [] }, fx('espn/teams-soccer-eng.1.json'));
  assert.ok((await teams('eng.fa')).length >= 18);
  assert.equal(asked.n, 2);
  await teams('eng.fa');
  assert.equal(asked.n, 2, 'the good list is kept');
  assert.deepEqual(feedProblems(), []);
});

test('a team list that stays empty is asked for again after a minute, and shown once it has failed for 10', async (t) => {
  const asked = serveInTurn({ sports: [] });
  const start = Date.now();
  let now = start;
  t.mock.method(Date, 'now', () => now);
  assert.deepEqual(await teams('eng.fa'), []);
  await teams('eng.fa');
  assert.equal(asked.n, 2, 'within the minute the same reply is used');
  assert.deepEqual(feedProblems(), []);
  now = start + 61_000;
  await teams('eng.fa');
  assert.equal(asked.n, 4);
  assert.deepEqual(feedProblems(), []);
  now = start + 11 * 60_000;
  await teams('eng.fa');
  assert.deepEqual(feedProblems().map(problemLine), ['FA Cup team list: no teams list']);
});

test('an odd reply for past results or an old table is not kept for a week either', async () => {
  const board = fx('espn/scoreboard-soccer-eng.1.json');
  let asked = serveInTurn({}, board);
  assert.equal((await scoreboardYear('eng.1', 2025, 7 * 86400)).events.length, board.events.length);
  assert.equal(asked.n, 2);
  const table = fx('espn/standings-soccer-eng.1.json');
  asked = serveInTurn({}, table);
  assert.ok((await standingsFor('eng.1', standingsYear(table)))!.rows.length >= 18);
  assert.equal(asked.n, 2);
  // live scores never wait for a second try: the next poll is seconds away
  asked = serveInTurn({}, board);
  assert.deepEqual((await scoreboardCurrent('eng.1', 30)).events, []);
  assert.equal(asked.n, 1);
});

test('a cup with no table is not a feed problem; a league with none still is (FA Cup, 5 Dec 2026)', async () => {
  // what ESPN sends for a knockout cup: the competition, no table entries
  const empty = { children: [{ name: 'FA Cup', standings: { entries: [] } }] };
  serve({ 'soccer/eng.fa/standings': empty, 'soccer/eng.league_cup/standings': {}, 'soccer/eng.1/standings': empty });
  assert.deepEqual(await standings('eng.fa'), []);
  assert.deepEqual(await standings('eng.league_cup'), []);
  assert.deepEqual(feedProblems(), []);
  await standings('eng.1');
  assert.deepEqual(feedProblems().map((p) => `${p.where}: ${p.detail}`), ['eng.1: no table entries']);
  // a cup whose table has entries the app can't read is still flagged
  assert.equal(checkStandings({ children: [{ standings: { entries: [{}, {}] } }] }, 0, true), 'none of 2 table rows could be read');
  assert.equal(checkStandings('<html>', 0, true), 'the response is not a JSON object');
});

test('the problem report holds the app version and the checks, nothing else', () => {
  const r = reportEmail([{ feed: 'scoreboard', where: 'eng.1', detail: 'none of 3 matches could be read', at: Date.UTC(2026, 10, 30, 12, 5) }], '2.7.0', 'android');
  assert.equal(r.subject, 'MK Sports 2.7.0: live data problem');
  assert.match(r.body, /- scoreboard eng\.1: none of 3 matches could be read \(2026-11-30 12:05 UTC\)/);
});

test('the banner names the league and the data that failed', () => {
  const at = Date.UTC(2026, 11, 5, 20);
  assert.equal(problemLine({ feed: 'scoreboard', where: 'eng.1', detail: 'only 3 of 10 matches could be read', at }), 'Premier League scores: only 3 of 10 matches could be read');
  assert.equal(problemLine({ feed: 'standings', where: 'nba', detail: 'no table entries', at }), 'NBA table: no table entries');
  assert.equal(problemLine({ feed: 'summary', where: 'no.such', detail: 'no match header', at }), 'no.such match page: no match header');
});
