/** Matching our matches to football-data.org's, and the words of each alert. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { awardAlerts, kickoffAlert, listNames, overtakeAlerts, reminderAlerts, resultAlert } from '../_shared/compose.ts';
import { fdRequest, type FdMatch, finalScore, findMatch, nameScore, tokens, type Watched } from '../_shared/fd.ts';

const w = (p: Partial<Watched>): Watched => ({ user_id: 'u1', match_id: '740001', league: 'eng.1', kickoff: '2026-12-06T15:00:00Z', home: 'Arsenal', away: 'Chelsea', pick: 'home', ...p });
const fd = (id: number, home: string, away: string, p: Partial<FdMatch> = {}): FdMatch => ({
  id, utcDate: '2026-12-06T15:00:00Z', status: 'FINISHED', competition: { code: 'PL' }, homeTeam: { name: home }, awayTeam: { name: away },
  score: { duration: 'REGULAR', fullTime: { home: 2, away: 1 } }, ...p,
});

test('ESPN and football-data.org names for the same clubs match', () => {
  const pairs: [string, { name: string; shortName?: string; tla?: string }][] = [
    ['Bayern Munich', { name: 'FC Bayern München', shortName: 'Bayern' }],
    ['Inter Milan', { name: 'FC Internazionale Milano', shortName: 'Inter' }],
    ['Manchester United', { name: 'Manchester United FC', shortName: 'Man United' }],
    ['Wolverhampton Wanderers', { name: 'Wolverhampton Wanderers FC', shortName: 'Wolverhampton' }],
    ['Atlético Madrid', { name: 'Club Atlético de Madrid', shortName: 'Atleti' }],
    ['Paris Saint-Germain', { name: 'Paris Saint-Germain FC', shortName: 'PSG' }],
    ['Sporting CP', { name: 'Sporting Clube de Portugal', shortName: 'Sporting CP' }],
    ['AZ Alkmaar', { name: 'AZ', shortName: 'AZ' }],
    ['Brighton & Hove Albion', { name: 'Brighton & Hove Albion FC', shortName: 'Brighton Hove' }],
    ['Borussia Mönchengladbach', { name: 'Borussia Mönchengladbach', shortName: "M'gladbach" }],
    ['Tottenham Hotspur', { name: 'Tottenham Hotspur FC', shortName: 'Tottenham' }],
  ];
  for (const [espn, team] of pairs) assert.ok(nameScore(espn, team) > 0, `${espn} ~ ${team.name}`);
  assert.equal(nameScore('Chelsea', { name: 'Arsenal FC' }), 0);
  assert.deepEqual(tokens('FC Bayern München'), ['bayern', 'munchen']);
});

test('the right match among five at the same kick-off; nothing when it is unclear', () => {
  const games = [fd(1, 'Everton FC', 'Fulham FC'), fd(2, 'Arsenal FC', 'Chelsea FC'), fd(3, 'Brentford FC', 'Burnley FC'), fd(4, 'Leeds United FC', 'Wolverhampton Wanderers FC'), fd(5, 'Newcastle United FC', 'West Ham United FC')];
  assert.equal(findMatch(w({}), games)?.id, 2);
  assert.equal(findMatch(w({ home: 'Leeds United', away: 'Wolverhampton Wanderers' }), games)?.id, 4);
  assert.equal(findMatch(w({ kickoff: '2026-12-06T17:30:00Z' }), games), null, 'a different kick-off time');
  assert.equal(findMatch(w({ league: 'esp.1' }), games), null, 'a different competition');
  assert.equal(findMatch(w({ league: 'sco.1' }), games), null, 'not on the free plan');
  assert.equal(findMatch(w({ home: 'Liverpool', away: 'Chelsea' }), games), null, 'one side only is not enough');
  // two equally good candidates: no guess
  const twins = [fd(6, 'Real Madrid CF', 'Real Sociedad de Fútbol'), fd(7, 'Real Sociedad de Fútbol', 'Real Madrid CF')];
  assert.equal(findMatch(w({ league: 'esp.1', home: 'Real', away: 'Real' }), twins.map((m) => ({ ...m, competition: { code: 'PD' } }))), null);
});

test('final scores: league games, extra time, unfinished', () => {
  assert.deepEqual(finalScore(fd(1, 'a', 'b'))?.home, 2);
  assert.equal(finalScore(fd(1, 'a', 'b', { status: 'IN_PLAY' })), null);
  assert.equal(finalScore(fd(1, 'a', 'b', { status: 'FINISHED', score: { duration: 'REGULAR', fullTime: { home: null, away: null } } })), null);
  const et = finalScore(fd(1, 'a', 'b', { score: { duration: 'PENALTY_SHOOTOUT', regularTime: { home: 1, away: 1 }, fullTime: { home: 5, away: 4 } } }))!;
  assert.deepEqual([et.home, et.away, et.extraTime], [1, 1, true]);
});

test('a match that was moved is not mistaken for another one at its old time', () => {
  const w1 = w({ home: 'Man City', away: 'West Ham United' });
  const united = fd(9, 'Manchester United FC', 'Leeds United FC');
  assert.equal(findMatch(w1, [united]), null);
  assert.equal(findMatch(w1, [united, fd(10, 'Manchester City FC', 'West Ham United FC')])?.id, 10);
  // the same clubs under quite different names still match
  const cl = { competition: { code: 'CL' } };
  assert.equal(findMatch(w({ league: 'uefa.champions', home: 'Slavia Prague', away: 'RB Salzburg' }), [fd(11, 'SK Slavia Praha', 'FC Red Bull Salzburg', cl)])?.id, 11);
});

test('one request covers every candidate, from the first kick-off day to the day after the last', () => {
  assert.equal(
    fdRequest([w({}), w({ league: 'uefa.champions', kickoff: '2026-12-09T20:00:00Z' }), w({ league: 'sco.1' })]),
    'https://api.football-data.org/v4/matches?competitions=CL,PL&dateFrom=2026-12-06&dateTo=2026-12-10',
  );
  assert.equal(fdRequest([w({ league: 'nba' })]), null);
});

test('alert words', () => {
  const now = Date.parse('2026-12-06T14:32:00Z');
  assert.deepEqual(kickoffAlert(w({}), now), { user_id: 'u1', key: 'ko:740001', kind: 'kickoff', channel: 'reminders', url: '/match/740001', title: 'Kick-off in 28 min ⏱️', body: 'Arsenal v Chelsea · your pick: Arsenal' });
  assert.equal(kickoffAlert(w({ pick: null }), now).body, 'Arsenal v Chelsea');
  const f = finalScore(fd(2, 'Arsenal FC', 'Chelsea FC'))!;
  assert.equal(resultAlert(w({}), f).title, 'Full time: Arsenal 2–1 Chelsea');
  assert.equal(resultAlert(w({}), f).body, 'Your pick: Arsenal ✅');
  assert.equal(resultAlert(w({ pick: 'draw' }), f).body, 'Your pick: Draw ❌');
  const et = finalScore(fd(1, 'a', 'b', { score: { duration: 'EXTRA_TIME', regularTime: { home: 0, away: 0 }, fullTime: { home: 1, away: 0 } } }))!;
  assert.equal(resultAlert(w({}), et).title, 'Arsenal v Chelsea went to extra time', 'no verdict when the app may score it differently');

  const ot = overtakeAlerts([
    { code: 'ABC123', league: 'Office League', victim: 'u1', rank: 3, size: 6, by: { name: 'Bob', avatar: '🐐', points: 40 } },
    { code: 'ABC123', league: 'Office League', victim: 'u1', rank: 3, size: 6, by: { name: 'Dan', avatar: '🔥', points: 41 } },
    { code: 'ABC123', league: 'Office League', victim: 'u2', rank: 2, size: 6, by: { name: 'Dan', avatar: '🔥', points: 41 } },
  ], now);
  assert.equal(ot.length, 2);
  assert.equal(ot[0].title, 'Bob 🐐 and Dan 🔥 overtook you');
  assert.equal(ot[0].body, "Office League: you're now 3rd of 6.");
  assert.equal(ot[1].body, "Office League: you're now 2nd of 6.");
  assert.equal(listNames(['A', 'B', 'C']), 'A, B and 1 other');
  assert.equal(listNames(['A', 'B', 'C', 'D']), 'A, B and 2 others');
  assert.equal(listNames(['A', 'B', 'C'], 3), 'A, B and C');
  assert.equal(listNames(['Tom and Jerry', 'Bob']), 'Tom and Jerry and Bob', 'a name with "and" in it stays whole');

  const card = (user_id: string, name: string, pw: number, points: number) => ({ user_id, id: `card${user_id}xx`, name, avatar: '⚽', points, week: 0, wk: '2026-W49', correct: 0, settled: 0, streak: 0, at: 1, pw, pwk: '2026-W48' });
  const aw = awardAlerts({ code: 'ABC123', league: 'Office League', week: '2026-W48', job: 'aw:ABC123:2026-W48', members: [card('u1', 'Ann', 12, 30), card('u2', 'Bob', 3, 28), card('u3', 'Cy', 0, 29)] });
  assert.equal(aw.length, 3, 'to every member');
  assert.equal(aw[0].title, "Office League: last week's awards 🏆");
  assert.equal(aw[0].body, '🎯 Sharpshooter: Ann ⚽ (12 points) · 📈 Biggest climber: Ann ⚽ (up 2 places)');
  assert.equal(awardAlerts({ code: 'X', league: 'Quiet', week: '2026-W48', job: 'j', members: [card('u1', 'Ann', 0, 0), card('u2', 'Bob', 0, 0)] }).length, 0, 'no points, no awards');

  const pr = reminderAlerts([
    { user_id: 'u1', code: 'A', league: 'Office League', names: ['Dan'], week: '2026-W49' },
    { user_id: 'u1', code: 'B', league: 'Family', names: ['Mum', 'Dad', 'Sis'], week: '2026-W49' },
  ]);
  assert.equal(pr.length, 1, 'once per person');
  assert.equal(pr[0].body, 'Mum, Dad and 1 other in Family have made picks for the next few days. Yours?');
  assert.equal(pr[0].key, 'pr:2026-W49');
});
