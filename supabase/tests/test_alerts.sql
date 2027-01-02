-- The alerts job's queries: kick-off reminders, full-time candidates, overtakes, weekly awards, pick reminders.
\set ON_ERROR_STOP 1
\set a '00000000-0000-0000-0000-0000000000a1'
\set b '00000000-0000-0000-0000-0000000000b1'
\set c '00000000-0000-0000-0000-0000000000c1'
\set d '00000000-0000-0000-0000-0000000000d1'
insert into auth.users (id) values (:'a'), (:'b'), (:'c'), (:'d');
insert into public.cards (user_id, card_id, name, avatar, points, correct, at) values
  (:'a', 'cardaaaa01', 'Alice', '🦁', 30, 6, 1), (:'b', 'cardbbbb01', 'Bob', '🐐', 20, 4, 1), (:'c', 'cardcccc01', 'Cleo', '⚽', 10, 2, 1);
insert into public.leagues (code, name, owner) values ('XYZ789', 'Office League', :'a');
-- joined well before the fixed dates used below, whenever this test runs
insert into public.league_members (code, user_id, joined_at) values ('XYZ789', :'a', '2026-12-01'), ('XYZ789', :'b', '2026-12-01'), ('XYZ789', :'c', '2026-12-01');
insert into public.devices (user_id, platform, token, subscription, kinds) values
  (:'a', 'web', 'https://push.example/a', '{"endpoint":"https://push.example/a","keys":{"p256dh":"K","auth":"A"}}', '{"kickoff":true,"results":true,"league":true}'),
  (:'b', 'android', 'fcm-token-bbbbbb', null, '{"kickoff":false,"results":false,"league":true}'),
  (:'c', 'web', 'https://push.example/c', '{"endpoint":"https://push.example/c","keys":{"p256dh":"K","auth":"A"}}', '{"kickoff":false,"results":false,"league":true}');
insert into public.watch (user_id, match_id, league, kickoff, home, away, pick) values
  (:'a', 'm1', 'eng.1', now() + interval '20 minutes', 'Arsenal', 'Chelsea', 'home'),
  (:'a', 'm2', 'eng.1', now() + interval '2 hours', 'Everton', 'Fulham', null),
  (:'a', 'm3', 'esp.1', now() - interval '2 hours', 'Sevilla', 'Real Betis', 'away'),
  (:'a', 'm4', 'esp.1', now() - interval '30 minutes', 'Girona', 'Osasuna', 'draw'),
  (:'c', 'm1', 'eng.1', now() + interval '20 minutes', 'Arsenal', 'Chelsea', 'away');

set role service_role;
do $$ declare w jsonb; c jsonb; begin
  w := public.alert_work(now());
  assert jsonb_array_length(w -> 'kickoffs') = 1 and w -> 'kickoffs' -> 0 ->> 'match_id' = 'm1' and w -> 'kickoffs' -> 0 ->> 'pick' = 'home',
    'only Alice wants kick-off reminders, and only m1 is due: ' || (w -> 'kickoffs')::text;
  assert jsonb_array_length(w -> 'results') = 1 and w -> 'results' -> 0 ->> 'match_id' = 'm3', 'm3 is old enough for a result, m4 not yet';
  assert jsonb_array_length(w -> 'overtakes') = 0, 'the first run only takes a snapshot';
  assert jsonb_array_length(w -> 'awards') = 0 and jsonb_array_length(w -> 'reminders') = 0;
  assert jsonb_array_length(w -> 'devices') = 1 and w -> 'devices' -> 0 ->> 'token' = 'https://push.example/a', 'devices of Alice only';

  c := public.alert_claim(jsonb_build_array(jsonb_build_object('user_id', '00000000-0000-0000-0000-0000000000a1', 'key', 'ko:m1')));
  assert jsonb_array_length(c) = 1;
  c := public.alert_claim(jsonb_build_array(jsonb_build_object('user_id', '00000000-0000-0000-0000-0000000000a1', 'key', 'ko:m1')));
  assert jsonb_array_length(c) = 0, 'a second claim gets nothing, so nothing is sent twice';
  w := public.alert_work(now());
  assert jsonb_array_length(w -> 'kickoffs') = 0, 'claimed reminders are not offered again';
end $$;

-- Bob scores: he passes Alice
reset role;
update public.cards set points = 100, correct = 9 where user_id = :'b';
set role service_role;
do $$ declare w jsonb; begin
  w := public.alert_work(now());
  assert jsonb_array_length(w -> 'overtakes') = 1, (w -> 'overtakes')::text;
  assert w -> 'overtakes' -> 0 ->> 'victim' = '00000000-0000-0000-0000-0000000000a1' and w -> 'overtakes' -> 0 -> 'by' ->> 'name' = 'Bob';
  assert (w -> 'overtakes' -> 0 ->> 'rank')::int = 2 and (w -> 'overtakes' -> 0 ->> 'size')::int = 3 and w -> 'overtakes' -> 0 ->> 'league' = 'Office League';
  w := public.alert_work(now());
  assert jsonb_array_length(w -> 'overtakes') = 0, 'each overtake is reported once';
end $$;

-- a newcomer with more points is not an overtake; a tie is not one either
reset role;
insert into public.cards (user_id, card_id, name, avatar, points, at) values (:'d', 'carddddd01', 'Dan', '🔥', 500, 1);
insert into public.league_members (code, user_id) values ('XYZ789', :'d');
update public.cards set points = 30 where user_id = :'c';
set role service_role;
do $$ declare w jsonb; begin
  w := public.alert_work(now());
  assert jsonb_array_length(w -> 'overtakes') = 0, 'newcomers and ties: ' || (w -> 'overtakes')::text;
end $$;

-- weekly awards: Mondays from 07:00 UTC, once per league
do $$ declare w jsonb; begin
  w := public.alert_work('2027-01-04 06:30+00');
  assert jsonb_array_length(w -> 'awards') = 0, 'not before 07:00';
  w := public.alert_work('2027-01-04 08:00+00');
  assert jsonb_array_length(w -> 'awards') = 1 and w -> 'awards' -> 0 ->> 'week' = '2026-W53' and w -> 'awards' -> 0 ->> 'job' = 'aw:XYZ789:2026-W53', (w -> 'awards')::text;
  assert jsonb_array_length(w -> 'awards' -> 0 -> 'members') = 4;
  assert jsonb_array_length(w -> 'devices') = 3, 'the devices of every member';
  perform public.alert_claim('[]', array['aw:XYZ789:2026-W53']);
  w := public.alert_work('2027-01-04 09:00+00');
  assert jsonb_array_length(w -> 'awards') = 0, 'done for this week';
  w := public.alert_work('2027-01-05 08:00+00');
  assert jsonb_array_length(w -> 'awards') = 0, 'only on Mondays';
end $$;

-- pick reminders: Friday afternoon, to members with no picks while league-mates have some
reset role;
insert into public.watch (user_id, match_id, league, kickoff, home, away, pick) values
  (:'a', 'w1', 'eng.1', '2027-01-09 15:00+00', 'Leeds United', 'Burnley', 'home'),
  (:'d', 'w2', 'eng.1', '2027-01-09 15:00+00', 'Leeds United', 'Burnley', 'away'),
  (:'d', 'w3', 'eng.1', '2027-01-10 15:00+00', 'Spurs', 'Wolves', 'home'),
  (:'b', 'w4', 'eng.1', '2027-01-09 15:00+00', 'Leeds United', 'Burnley', null);
set role service_role;
do $$ declare w jsonb; begin
  w := public.alert_work('2027-01-08 12:00+00');
  assert jsonb_array_length(w -> 'reminders') = 0, 'not before 15:00';
  w := public.alert_work('2027-01-08 16:00+00');
  -- Bob (no picks, a followed match does not count) and Cleo; Dan has no device
  assert jsonb_array_length(w -> 'reminders') = 2, (w -> 'reminders')::text;
  assert (select bool_and(x -> 'names' = '["Dan", "Alice"]'::jsonb and x ->> 'week' = '2027-W01') from jsonb_array_elements(w -> 'reminders') x),
    'names of league-mates who picked, most picks first: ' || (w -> 'reminders')::text;
  perform public.alert_claim(jsonb_build_array(jsonb_build_object('user_id', '00000000-0000-0000-0000-0000000000c1', 'key', 'pr:2027-W01')));
  -- this test runs a month ahead of the real clock: date the claim then too, or the 30-day clean-up removes it
  update public.alerts_sent set at = '2027-01-08 16:00+00' where key = 'pr:2027-W01';
  w := public.alert_work('2027-01-08 17:00+00');
  assert jsonb_array_length(w -> 'reminders') = 1 and w -> 'reminders' -> 0 ->> 'user_id' = '00000000-0000-0000-0000-0000000000b1';
end $$;

-- after sending: dead tokens go, result timing is noted once
do $$ declare r jsonb; begin
  perform public.alert_done(array['fcm-token-bbbbbb'],
    '[{"key":"PL:1001","competition":"PL","kickoff":"2026-12-01T15:00:00Z","seen":"2026-12-01T17:05:00Z"}]');
  perform public.alert_done('{}', '[{"key":"PL:1001","competition":"PL","kickoff":"2026-12-01T15:00:00Z","seen":"2026-12-01T19:00:00Z"}]');
  assert not exists (select 1 from public.devices where token = 'fcm-token-bbbbbb');
  r := public.alert_result_lag();
  assert (r ->> 'matches')::int = 1 and (r ->> 'median_minutes_after_kickoff')::numeric = 125, r::text;
  assert public.alert_vapid() ->> 'private' is null, 'no Vault here: no key, and no error';
end $$;
reset role;
\echo alert tests passed
