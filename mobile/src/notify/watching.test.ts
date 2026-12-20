import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { FavouriteTeam } from '@/state/prefs';

import { alertTeams, followsTeam, MAX_FOLLOWED_TEAMS, toggleTeam, watchKey, watchList } from './watching';

const team = (id: string, leagues: string[]): FavouriteTeam => ({ id: `football:${id}`, name: `Team ${id}`, short_name: id, code: id, color: '#123456', logo: null, sport: 'football', leagues });
const ev = (id: string, home: string, away: string) => ({ id, home: { id: `football:${home}` }, away: { id: `football:${away}` } });

const ARSENAL = team('359', ['eng.1', 'uefa.champions']);
const BARCA = team('83', ['esp.1', 'uefa.champions']);
const NAPOLI = team('114', ['ita.1']);

test('every match of a followed team is watched, not only My team', () => {
  const { watched, leagues } = watchList({ favoriteTeam: ARSENAL, followedTeams: [BARCA, NAPOLI], followed: [] });
  assert.ok(watched(ev('eng.1~1', '359', '360'))); // My team
  assert.ok(watched(ev('esp.1~2', '86', '83'))); // followed team, away
  assert.ok(watched(ev('ita.1~3', '114', '111'))); // followed team, home
  assert.ok(!watched(ev('eng.1~4', '361', '362'))); // nobody's
  // the competitions of all of them, once each
  assert.deepEqual([...leagues].sort(), ['eng.1', 'esp.1', 'ita.1', 'uefa.champions']);
});

test('single matches with the bell on and picked matches are still watched', () => {
  const { watched, leagues } = watchList({ favoriteTeam: null, followedTeams: [], followed: ['fra.1~9'] }, ['ger.1~7'], ['ger.1']);
  assert.ok(watched(ev('fra.1~9', '1', '2')));
  assert.ok(watched(ev('ger.1~7', '3', '4')));
  assert.ok(!watched(ev('fra.1~10', '1', '2')));
  assert.deepEqual([...leagues].sort(), ['fra.1', 'ger.1']);
});

test('settings saved before followed teams existed still work', () => {
  const { watched } = watchList({ favoriteTeam: ARSENAL, followed: [] } as never);
  assert.ok(watched(ev('eng.1~1', '360', '359')));
  assert.deepEqual(alertTeams({ favoriteTeam: null, followedTeams: undefined }), []);
});

test('My team is listed once even when it is also followed', () => {
  assert.deepEqual(alertTeams({ favoriteTeam: ARSENAL, followedTeams: [ARSENAL, BARCA] }).map((t) => t.id), ['football:359', 'football:83']);
  assert.ok(followsTeam({ favoriteTeam: ARSENAL, followedTeams: [] }, 'football:359'));
  assert.ok(!followsTeam({ favoriteTeam: ARSENAL, followedTeams: [] }, 'football:83'));
});

test('follow and unfollow, newest first, capped', () => {
  let list = toggleTeam(undefined, BARCA);
  list = toggleTeam(list, NAPOLI);
  assert.deepEqual(list.map((t) => t.short_name), ['114', '83']);
  assert.deepEqual(toggleTeam(list, BARCA).map((t) => t.short_name), ['114']);
  let many: FavouriteTeam[] = [];
  for (let i = 0; i < MAX_FOLLOWED_TEAMS + 5; i++) many = toggleTeam(many, team(String(i), ['eng.1']));
  assert.equal(many.length, MAX_FOLLOWED_TEAMS);
  assert.equal(many[0].short_name, String(MAX_FOLLOWED_TEAMS + 4)); // the newest stays
});

test('the watch key changes when teams or their competitions change', () => {
  const a = watchKey({ favoriteTeam: ARSENAL, followedTeams: [], followed: [] });
  const b = watchKey({ favoriteTeam: ARSENAL, followedTeams: [BARCA], followed: [] });
  const c = watchKey({ favoriteTeam: ARSENAL, followedTeams: [{ ...BARCA, leagues: ['esp.1'] }], followed: [] });
  const d = watchKey({ favoriteTeam: ARSENAL, followedTeams: [BARCA], followed: ['eng.1~1'] });
  assert.equal(new Set([a, b, c, d]).size, 4);
});
