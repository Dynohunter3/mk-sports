/**
 * Data layer end-to-end against a fake ESPN/ClubElo server (payloads shaped like the public
 * feeds). Exercises: history load, feed, match detail + multi-source blend, picks, locking,
 * settlement and accuracy.
 */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';

import { matchFixture, nameSimilarity, parseFixturesCsv } from './clubelo';
import { parseEvent, parseMarket } from './espn';
import { ensureSport } from './history';
import { setFetch } from './http';
import { memoryKV, setKV } from './kv';
import { LEAGUE_BY_SLUG } from './leagues';
import { handleLocal } from './localApi';
import { setBundledForTests } from './remote';
import { DEVICE_TRACK } from '../engine/calls';

import { buildWorld, db, EPL, eventJson, fakeFetch, NOW, requests } from './testing/fakeSources';

before(async () => {
  setBundledForTests(null); // the fake world is predicted by the on-device engine, whatever today's date
  buildWorld();
  setKV(memoryKV());
  setFetch(fakeFetch);
  await ensureSport('football');
  await ensureSport('basketball');
});

test('parsers: event, status, market', () => {
  const lg = LEAGUE_BY_SLUG['eng.1'];
  const e = parseEvent(eventJson('eng.1', db['eng.1'][0]), lg)!;
  assert.equal(e.status, 'finished');
  assert.equal(e.home.id, 'football:' + (100 + db['eng.1'][0].h));
  assert.equal(e.home.color, '#cc0000');
  const p = parseMarket([{ moneyline: { home: { close: { odds: '-150' } }, away: { close: { odds: '+400' } }, draw: { close: { odds: '+275' } } } }], true)!;
  assert.ok(Math.abs(p.home! + p.draw! + p.away! - 1) < 1e-9 && p.home! > p.draw!);
  assert.equal(parseMarket([{ homeTeamOdds: { moneyLine: -150 } }], true), null);
  const live = parseEvent(eventJson('eng.1', db['eng.1'].find((x) => x.id === '9001')!), lg)!;
  assert.deepEqual([live.status, live.clock, live.homeScore], ['live', "34'", 1]);
});

test('ClubElo: CSV parsing and cross-source team matching', () => {
  const rows = parseFixturesCsv('Date,Country,Home,Away,GD<-5,GD=-1,GD=0,GD=1,GD>5\n2026-11-08,ENG,Man City,Spurs,0.05,0.15,0.25,0.30,0.25\n');
  assert.equal(rows.length, 1);
  assert.ok(Math.abs(rows[0].probs.home! - 0.55) < 1e-9 && Math.abs(rows[0].probs.draw! - 0.25) < 1e-9);
  assert.ok(nameSimilarity('Manchester City', 'Man City') >= 0.9);
  assert.ok(nameSimilarity('Tottenham Hotspur', 'Spurs') >= 0.9);
  assert.ok(nameSimilarity('Arsenal', 'Chelsea') < 0.3);
  const ev = parseEvent(eventJson('eng.1', { ...db['eng.1'][0], t: Date.UTC(2026, 10, 8, 15), h: 3, a: 5 }), LEAGUE_BY_SLUG['eng.1'])!;
  assert.equal(matchFixture(ev, rows)?.home, 'Man City');
});

test('feed: live, today and predictions from real-format data', async () => {
  const feed: any = await handleLocal('GET', '/feed?tz=UTC', null);
  const keys = feed.sections.map((s: any) => s.key);
  assert.ok(keys.includes('live'), keys.join());
  const live = feed.sections.find((s: any) => s.key === 'live').items[0];
  assert.equal(live.locked, true);
  const all = feed.sections.flatMap((s: any) => s.items);
  const upcoming = all.find((c: any) => c.id === 'eng.1~9002');
  assert.ok(upcoming?.prediction, 'upcoming match has a prediction');
  assert.ok(Math.abs(upcoming.prediction.home + upcoming.prediction.draw + upcoming.prediction.away - 1) < 1e-6);
  assert.equal(feed.predictions_loading, false);
});

test('match detail: multi-source blend, explanation, team news availability', async () => {
  const d: any = await handleLocal('GET', '/matches/eng.1~9002', null);
  const p = d.prediction_full;
  const sources = p.sources.map((s: any) => s.source).sort();
  assert.deepEqual(sources, ['market', 'model']); // ClubElo is switched off in this release (see clubelo.ts)
  assert.ok(Math.abs(p.sources.reduce((s: number, x: any) => s + x.weight, 0) - 1) < 1e-9);
  assert.ok(p.key_factors.length >= 3 && p.key_factors.length <= 5);
  assert.ok(p.explanation.steps.some((s: any) => s.title === 'Combining sources'));
  assert.equal(d.injuries_available, false); // soccer summary had no team news -> "not available", not "none"
  assert.equal(d.standings.length, EPL.length);
  const nba: any = await handleLocal('GET', '/matches/nba~9101', null);
  assert.equal(nba.injuries_available, true);
  assert.equal(nba.injuries.home[0].importance, 1); // season leader -> treated as a star
  assert.ok(nba.prediction_full.sources.some((s: any) => s.source === 'espn'));
  assert.equal(nba.prediction_full.probabilities.draw, undefined);
  assert.equal(nba.prediction_full.call, undefined); // calls are football only
});

test('match events: scorers named from the summary, yellow cards kept from the scoreboard', async () => {
  await handleLocal('GET', '/feed?tz=UTC', null); // the scoreboard copy of the live match
  const d: any = await handleLocal('GET', '/matches/eng.1~9001', null);
  assert.deepEqual(
    d.events.map((e: any) => [e.clock, e.type, e.side, e.player]),
    [
      ["12'", 'goal', 'home', 'B. Saka'],
      ["30'", 'yellow_card', 'away', 'D. Rice'],
    ],
  );
});

test('on-device football calls: strength, a safer call that contains the pick, no draw calls', async () => {
  const d: any = await handleLocal('GET', '/matches/eng.1~9002', null);
  const c = d.prediction_full.call;
  assert.equal(c.source, 'device');
  assert.equal(c.draw_call, false);
  const pr = d.prediction_full.probabilities;
  const top = Math.max(pr.home, pr.draw, pr.away);
  assert.equal(c.tier, top >= 0.65 ? 'strong' : top >= 0.5 ? 'likely' : top >= 0.4 ? 'lean' : 'toss-up');
  assert.ok(c.safer.pair.split(' or ').includes(d.prediction.pick), `${c.safer.pair} contains ${d.prediction.pick}`);
  assert.ok(Math.abs(c.safer.probability - c.safer.pair.split(' or ').reduce((s: number, k: string) => s + pr[k], 0)) < 1e-9);
  assert.equal(c.tier_hit_rate, DEVICE_TRACK.tiers[c.tier as keyof typeof DEVICE_TRACK.tiers]); // the engine's measured hit rate for that tier
  assert.equal(Boolean(c.draw_note), pr.draw >= 0.29);
});

test('predictions list: upcoming football with calls, league counts and track records', async () => {
  const r: any = await handleLocal('GET', '/predictions?days=7', null);
  assert.ok(r.items.length > 0);
  assert.ok(r.items.every((m: any) => m.status === 'scheduled' && m.prediction && m.sport === 'football'));
  assert.ok(r.items.every((m: any, i: number) => i === 0 || r.items[i - 1].start_time <= m.start_time));
  assert.equal(r.leagues.reduce((s: number, l: any) => s + l.n, 0), r.items.length);
  const m = r.items[0].prediction;
  assert.ok(m.tier && m.safer && m.safer_p > 0.5 && m.source === 'device');
  assert.equal(r.track.device.safer, 0.771);
});

test('pick game: consent, lock, settle', async () => {
  await assert.rejects(handleLocal('PUT', '/picks/eng.1~9002', { pick: 'home' }), (e: any) => e.code === 'consent_required');
  await handleLocal('POST', '/me/consent', {});
  const r: any = await handleLocal('PUT', '/picks/eng.1~9002', { home_score: 2, away_score: 0 });
  assert.equal(r.pick, 'home');
  assert.ok(r.new_badges.includes('first-pick'));
  await assert.rejects(handleLocal('PUT', '/picks/eng.1~9001', { pick: 'home' }), (e: any) => e.code === 'locked');
  await assert.rejects(handleLocal('PUT', '/picks/nba~9101', { pick: 'draw' }), (e: any) => e.code === 'no_draws');
  // the match is played: 2-0 -> exact score = 5 points
  const ev = db['eng.1'].find((x) => x.id === '9002')!;
  Object.assign(ev, { t: NOW - 2 * 3600_000, hs: 2, as: 0, state: 'post', name: 'STATUS_FULL_TIME' });
  setFetch(fakeFetch); // clears the HTTP cache
  await handleLocal('GET', '/matches/eng.1~9002', null);
  const me: any = await handleLocal('GET', '/me', null);
  assert.equal(me.stats.total_points, 5);
  assert.equal(me.stats.exact_scores, 1);
  assert.ok(me.badges.find((b: any) => b.slug === 'sharpshooter').awarded_at);
  const hist: any = await handleLocal('GET', '/me/picks?status=settled', null);
  assert.equal(hist.items[0].pick.points, 5);
});

test('accuracy: walk-forward backtest per source', async () => {
  const acc: any = await handleLocal('GET', '/accuracy?source=backtest', null);
  assert.ok(acc.overall.n > 50);
  const market = acc.by_source.find((s: any) => s.source === 'market');
  assert.ok(market && market.n > 0);
  assert.ok(acc.sports.some((s: any) => s.sport === 'basketball'));
});

test('results come from stored history (no extra season download)', async () => {
  requests.length = 0;
  const page: any = await handleLocal('GET', '/matches?league_id=eng.1&status=finished&order=desc&limit=10', null);
  assert.equal(page.items.length, 10);
  assert.ok(page.next_cursor);
  assert.ok(requests.every((r) => !/dates=\d{8}-/.test(r)), 'no day-range queries');
});

test('forecasts saved before kick-off are scored afterwards (source evidence)', async () => {
  const { liveEvaluations } = await import('./predict');
  await handleLocal('GET', '/matches/eng.1~9003', null); // predicted while scheduled
  const ev = db['eng.1'].find((x) => x.id === '9003')!;
  Object.assign(ev, { t: NOW - 3 * 3600_000, hs: 0, as: 2, state: 'post', name: 'STATUS_FULL_TIME' });
  setFetch(fakeFetch);
  await handleLocal('GET', '/feed?tz=UTC', null);
  const rec = liveEvaluations().find((r) => r.id === 'eng.1~9003');
  assert.ok(rec, 'snapshot was scored');
  assert.equal(rec!.outcome, 'away');
  assert.ok(rec!.sources.model);
});

test('the client never sends day ranges (the real source rejects them)', () => {
  assert.ok(requests.length > 0);
  const bad = requests.find((r) => /dates=\d{8}-/.test(r));
  assert.equal(bad, undefined);
});

test('accuracy: football comes from the published tracker when available', async () => {
  const { setRemoteForTests } = await import('./remote');
  const agg = { n: 10, correct: 6, hit_rate: 0.6, log_loss: 0.95, brier: 0.56, by_confidence: { high: { n: 8, hit_rate: 0.625 } } };
  const trio = (ll: number) => ({ accuracy: 0.5, log_loss: ll, brier: 0.6 });
  setRemoteForTests(null, {
    schema: 1, generated_at: new Date().toISOString(), model_version: 'fb-test', note: 'published',
    live: { overall: agg, competitions: { 'eng.1': agg }, recent: [{ match_id: 'm1', competition: 'eng.1', kickoff: '2026-11-01T15:00:00Z', home: 'Arsenal', away: 'Chelsea', score: '2-1', pick: 'home', probability: 0.5, correct: 1, confidence_label: 'high' }] },
    backtest: { source: 'step5.json', period: 'p', competitions: { 'eng.1': { n: 760, new: trio(0.995), previous: trio(1.023), bookmaker: trio(0.99) }, all: { n: 760, new: trio(0.995), previous: trio(1.023), bookmaker: trio(0.99) } } },
  });
  const live: any = await handleLocal('GET', '/accuracy?source=live&sport=football', null);
  const epl = live.leagues.find((l: any) => l.key === 'eng.1');
  assert.equal(epl.n, 10);
  assert.equal(epl.hit_rate, 0.6);
  assert.equal(live.recent[0].home, 'Arsenal');
  const bt: any = await handleLocal('GET', '/accuracy?source=backtest&sport=football', null);
  assert.equal(bt.leagues.find((l: any) => l.key === 'eng.1').n, 760);
  assert.deepEqual(bt.football_backtest.map((r: any) => [r.key, r.previous_log_loss, r.new_log_loss]), [['eng.1', 1.023, 0.995]]);
  assert.ok(bt.by_source.some((s: any) => s.label === 'Previous engine (football)'));
  setRemoteForTests(null, null);
});

test('accuracy: one row per sport against the bookmakers on the same games, never a total across sports', async () => {
  const { setRemoteForTests } = await import('./remote');
  const agg = { n: 10, correct: 6, hit_rate: 0.6, log_loss: 0.95, brier: 0.56, by_confidence: {} };
  const comp = (n: number, acc: number, same: [number, number, number] | null) => ({
    n,
    new: { accuracy: acc, log_loss: 1, brier: 0.6, rps: 0.2, most_likely_outcome: acc },
    previous: null,
    bookmaker: same ? { accuracy: same[1], log_loss: 0.99, brier: 0.6, rps: 0.2, n: same[0] } : null,
    model_same_matches: same ? { n: same[0], accuracy: same[2], log_loss: 1, rps: 0.2 } : null,
  });
  const group = (label: string, competitions: number, n: number, model: number, bookmaker: number) => ({ label, competitions, n, model, same_games: { n, model, bookmaker } });
  const split = { definition: 'same matches', matches: 12, fresh: { hit_rate: 0.5, rps: 0.2 }, tue_fri: { hit_rate: 0.45, rps: 0.21 } };
  setRemoteForTests(null, {
    schema: 1, generated_at: new Date().toISOString(), model_version: 'fb-test', note: 'published',
    live: { overall: agg, competitions: { 'eng.1': agg }, recent: [], odds_split: split, bookmaker_same_matches: { definition: 'same', n: 495, model_hit_rate: 0.487, bookmaker_hit_rate: 0.485, model_rps: 0.2042, bookmaker_rps: 0.2042, last_30_days: null } },
    track_record: { all_matches: { n: 14423, hit_rate: 0.508 }, rps: 0.2036 },
    backtest: { source: 'step13.json', period: 'p', competitions: { 'eng.1': comp(760, 0.55, [750, 0.57, 0.54]), 'uefa.champions': comp(250, 0.6, null), all: comp(1010, 0.56, [750, 0.57, 0.54]) } },
    sports: {
      football: {
        label: 'Football', competitions: 20, period: '2024-25 and 2025-26', source: 'step13.json', graded_on: 'the call shown (draw rule included)',
        model: { n: 14423, hit_rate: 0.508 }, same_games: { n: 14205, model: 0.507, bookmaker: 0.51 }, bookmaker_label: 'the favourite in the closing odds',
        groups: { original_11: group('11', 11, 7542, 0.522, 0.528), added_9: group('9', 9, 6663, 0.491, 0.49) },
      },
      basketball: {
        label: 'NBA', period: '2025-26 season', source: 'step12.json', graded_on: 'the favourite (no draws)', model: { n: 1326, hit_rate: 0.685 },
        same_games: { n: 1322, model: 0.685, bookmaker: 0.686 }, bookmaker_label: 'the market favourite', model_note: 'the app\'s model on its own',
      },
      // NHL is not loaded on this phone, but its published row needs nothing from it
      'ice-hockey': {
        label: 'NHL', period: '2025-26 season', source: 'step12.json', graded_on: 'the favourite (no draws)', model: { n: 1394, hit_rate: 0.546 },
        same_games: { n: 1394, model: 0.546, bookmaker: 0.555 }, bookmaker_label: "ESPN's closing line",
      },
    },
  } as any);
  const all: any = await handleLocal('GET', '/accuracy', null);
  const rows = all.vs_bookmakers;
  assert.deepEqual(rows.map((r: any) => r.sport), ['football', 'basketball', 'ice-hockey']);
  const fb = rows[0];
  assert.deepEqual([fb.label, fb.n, fb.hit_rate, fb.measured], ['Football · 20 leagues', 14423, 0.508, 'published']);
  assert.deepEqual(fb.same_games, { n: 14205, model: 0.507, bookmaker: 0.51 });
  assert.deepEqual([rows[1].label, rows[1].same_games.n, rows[1].note], ['NBA', 1322, "the app's model on its own"]);
  assert.equal(all.football_groups.added_9.same_games.bookmaker, 0.49);
  // the old mixed figure is still in the data for older screens, labelled as a mix
  assert.equal(all.overall.name, 'All sports (mixed)');
  // per league: the model on all matches, model vs bookmakers on the matches with closing odds
  const bt: any = await handleLocal('GET', '/accuracy?source=backtest&sport=football', null);
  const epl = bt.football_leagues.find((l: any) => l.key === 'eng.1');
  assert.deepEqual([epl.n, epl.hit_rate, epl.same_n, epl.model_same, epl.bookmaker], [760, 0.55, 750, 0.54, 0.57]);
  const ucl = bt.football_leagues.find((l: any) => l.key === 'uefa.champions');
  assert.deepEqual([ucl.n, ucl.same_n, ucl.bookmaker], [250, null, null]);
  assert.equal(bt.football_leagues.some((l: any) => l.key === 'all'), false);
  // the fresh-odds split is a live measurement; the backtest has none
  assert.equal(all.odds_split.matches, 12);
  assert.equal(bt.odds_split, null);
  const live: any = await handleLocal('GET', '/accuracy?source=live', null);
  assert.deepEqual([live.vs_bookmakers, live.football_leagues], [[], []]);
  assert.equal(live.odds_split.fresh.hit_rate, 0.5);
  // the live record next to the bookmakers' favourite on the same matches
  assert.deepEqual([live.football_quality.live_bookmaker.n, live.football_quality.live_bookmaker.bookmaker_hit_rate], [495, 0.485]);
  assert.equal(live.football_quality.record.status, 'too_few');
  setRemoteForTests(null, null);
});

test('accuracy: a sport with no published figure is replayed on this phone against ESPN\'s line', async () => {
  const { setRemoteForTests } = await import('./remote');
  setRemoteForTests(null, null);
  const all: any = await handleLocal('GET', '/accuracy?sport=basketball', null);
  const nba = all.vs_bookmakers.find((r: any) => r.sport === 'basketball');
  assert.ok(nba && nba.n > 0);
  assert.equal(nba.measured, 'phone');
  assert.equal(nba.bookmaker_label, "ESPN's listed line");
  if (nba.same_games) assert.ok(nba.same_games.n <= nba.n && nba.same_games.model >= 0 && nba.same_games.bookmaker <= 1);
});

test('profile picture: kept on this phone, in backups, never in league cards', async () => {
  const { makeBackup } = await import('./backup');
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
  await handleLocal('PATCH', '/me', { display_name: 'Ann' });
  let me: any = await handleLocal('PATCH', '/me', { photo });
  assert.equal(me.photo, photo);
  // anything that isn't a small JPEG data URI is ignored
  for (const bad of ['https://example.com/x.jpg', 'data:image/png;base64,AAAA', 'data:image/jpeg;base64,' + 'A'.repeat(300_000), 42]) {
    me = await handleLocal('PATCH', '/me', { photo: bad });
    assert.equal(me.photo, photo);
  }
  assert.equal((await makeBackup(null)).game.profile.photo, photo);
  // league cards carry the emoji, never the picture
  await handleLocal('POST', '/pleagues', { name: 'Office' });
  const leagues = JSON.stringify(await handleLocal('GET', '/pleagues', null));
  assert.ok(leagues.includes('Office') && !leagues.includes('data:image'));
  me = await handleLocal('PATCH', '/me', { photo: null });
  assert.equal(me.photo, null);
});

test('Survivor through the app: this week\'s matches, a pick with the AI\'s, a card field, removal', async () => {
  const { weekOf } = await import('./survivor');
  const opts: any = await handleLocal('GET', '/survivor/options', null);
  assert.ok(opts.items.every((m: any) => weekOf(m.start_time) === weekOf(Date.now()) && Date.parse(m.start_time) > Date.now()), 'only this week, not kicked off');
  const m = opts.items[0];
  if (!m) return; // the fake fixtures fall in next week (late on a Sunday): nothing to pick from this week
  assert.ok(m.chance && m.chance.home > 0 && m.chance.away > 0, 'each team has the model\'s chance of winning');
  const r: any = await handleLocal('PUT', '/survivor/pick', { match_id: m.id, side: 'home' });
  assert.equal(r.pick.team.id, m.home.id);
  assert.equal(r.started, true);
  assert.ok(r.ai, 'the AI picks at the same moment');
  const s: any = await handleLocal('GET', '/survivor', null);
  assert.equal(s.alive, true);
  assert.equal(s.this_week.matchId, m.id);
  await assert.rejects(handleLocal('PUT', '/survivor/pick', { match_id: m.id, side: 'sideways' }), (e: any) => e.code === 'bad_side');
  await handleLocal('DELETE', '/survivor/pick', null);
  const after: any = await handleLocal('GET', '/survivor', null);
  assert.equal(after.run, null, 'the only pick removed: no run');
});
