import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describeWidget } from './describe';
import { sampleStates } from './samples';
import { teamFor, withTeam } from './teams';

const team = (id: string, name: string) => ({ id, name, short_name: name, code: name.slice(0, 3).toUpperCase(), color: '#C8102E', logo: null, sport: 'football', leagues: ['eng.1'] });

test('widget teams: a widget follows your team until it is given its own', () => {
  const liv = team('football:364', 'Liverpool');
  const lee = team('football:357', 'Leeds');
  assert.equal(teamFor(null, 7, liv), liv);
  const set = withTeam(null, 7, lee);
  assert.equal(teamFor(set, 7, liv), lee);
  // other widgets still follow your team, and so does this one once set back
  assert.equal(teamFor(set, 8, liv), liv);
  assert.deepEqual(withTeam(set, 7, null), {});
  // no team anywhere: none
  assert.equal(teamFor({}, 7, null), null);
  // the input isn't changed
  assert.deepEqual(Object.keys(set), ['7']);
});

test('widget samples: every state for the preview screen, with your team marked', () => {
  const samples = sampleStates(team('football:364', 'Liverpool'));
  assert.deepEqual(Object.keys(samples), ['next', 'live_match', 'full_time', 'no_team']);
  for (const s of Object.values(samples)) assert.ok(describeWidget(s).length > 20);
  const n = samples.next;
  assert.ok(n.kind === 'next' && n.home.fav && n.home.name === 'Liverpool' && n.away.code !== n.home.code);
  // without a team: a stand-in, still a full set
  assert.equal(sampleStates(null).live_match.kind, 'live');
});
