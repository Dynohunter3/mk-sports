-- Who can see and change what. Each block acts as one user, the way PostgREST does: role authenticated
-- (anonymous accounts included) with the user's id in request.jwt.claims.
\set ON_ERROR_STOP 1
\set alice '00000000-0000-0000-0000-00000000000a'
\set bob '00000000-0000-0000-0000-00000000000b'
\set carol '00000000-0000-0000-0000-00000000000c'
\set dave '00000000-0000-0000-0000-00000000000d'
insert into auth.users (id) values (:'alice'), (:'bob'), (:'carol'), (:'dave');

-- ---------------------------------------------------------------- no session at all
set role anon;
do $$ begin
  begin perform 1 from public.cards; raise exception 'anon read cards'; exception when insufficient_privilege then null; end;
  begin perform public.create_league('ABC123', 'x'); raise exception 'anon created a league'; exception when insufficient_privilege then null; end;
  begin perform public.my_leagues(); raise exception 'anon listed leagues'; exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.app_config values ('vapid_public_key', 'BPUBLIC'), ('something_private', 'x');
set role anon;
do $$ begin
  assert (select count(*) from public.app_config) = 1, 'anon sees only the public settings';
  assert (select value from public.app_config) = 'BPUBLIC';
end $$;
reset role;

-- ---------------------------------------------------------------- Alice creates a league
select set_config('request.jwt.claims', json_build_object('sub', :'alice')::text, false);
set role authenticated;
select public.put_card('{"id":"alicecard01","name":"Alice","avatar":"🦁","points":30,"week":5,"wk":"2026-W49","correct":6,"settled":10,"streak":2,"at":1764700000,"pw":7,"pwk":"2026-W48","sv":3,"svb":5}');
do $$ declare r jsonb; begin
  r := public.create_league('ABC123', '  Office League  ');
  assert r ->> 'name' = 'Office League' and (r ->> 'created')::boolean, r::text;
  r := public.create_league('ABC123', 'Office League');
  assert not (r ->> 'created')::boolean, 'a retry by a member is fine';
  begin perform public.create_league('abc12', 'x'); raise exception 'bad code accepted'; exception when invalid_parameter_value then null; end;
  r := public.my_leagues();
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'code' = 'ABC123' and (r -> 0 ->> 'size')::int = 1, r::text;
  assert r -> 0 -> 'members' -> 0 ->> 'id' = 'alicecard01' and (r -> 0 -> 'members' -> 0 ->> 'points')::int = 30, r::text;
  -- Survivor (2.12): the run travels with the card; a card from an older app has none (0)
  assert (r -> 0 -> 'members' -> 0 ->> 'sv')::int = 3 and (r -> 0 -> 'members' -> 0 ->> 'svb')::int = 5, r::text;
end $$;
-- an absurd Survivor run is clamped, not stored
select public.put_card('{"id":"alicecard01","name":"Alice","avatar":"🦁","points":30,"at":1764700001,"sv":99999,"svb":-4}');
do $$ begin
  assert (select sv from public.cards where user_id = auth.uid()) = 1000 and (select svb from public.cards where user_id = auth.uid()) = 0;
end $$;
select public.put_card('{"id":"alicecard01","name":"Alice","avatar":"🦁","points":30,"week":5,"wk":"2026-W49","correct":6,"settled":10,"streak":2,"at":1764700002,"pw":7,"pwk":"2026-W48","sv":3,"svb":5}');
-- the card can also be changed through the table, but only one's own
update public.cards set name = 'Alice B' where user_id = auth.uid();
do $$ begin assert (select name from public.cards where user_id = auth.uid()) = 'Alice B'; end $$;
-- nobody writes memberships or leagues directly
do $$ begin
  begin insert into public.league_members (code, user_id) values ('ABC123', auth.uid()); raise exception 'direct insert'; exception when insufficient_privilege then null; end;
  begin insert into public.leagues (code, name) values ('QQQ111', 'x'); raise exception 'direct insert'; exception when insufficient_privilege then null; end;
  begin perform public.alert_work(); raise exception 'app called the alerts job'; exception when insufficient_privilege then null; end;
  begin perform public.alert_claim('[]'); raise exception 'app called alert_claim'; exception when insufficient_privilege then null; end;
  begin perform public.alert_vapid(); raise exception 'app read the vapid key'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ---------------------------------------------------------------- Bob joins with the code
select set_config('request.jwt.claims', json_build_object('sub', :'bob')::text, false);
set role authenticated;
select public.put_card('{"id":"bobcard0001","name":"Bob","avatar":"🐐","points":20,"week":9,"wk":"2026-W49","correct":4,"settled":8,"streak":0,"at":1764700100}');
do $$ declare r jsonb; begin
  r := public.join_league('abc123');
  assert r ->> 'code' = 'ABC123' and r ->> 'name' = 'Office League' and (r ->> 'joined')::boolean, r::text;
  r := public.join_league('ABC123');
  assert not (r ->> 'joined')::boolean, 'joining twice is harmless';
  assert public.join_league('ZZZ999') is null, 'unknown code';
  assert (select count(*) from public.cards) = 2, 'Bob sees his card and Alice''s';
  assert public.live_codes(array['ABC123', 'ZZZ999']) = array['ABC123'];
end $$;
reset role;

-- ---------------------------------------------------------------- Dave, an outsider
select set_config('request.jwt.claims', json_build_object('sub', :'dave')::text, false);
set role authenticated;
select public.put_card('{"id":"davecard001","name":"Dave","avatar":"⚽","points":1,"at":1764700200}');
do $$ declare n int; begin
  assert (select count(*) from public.cards) = 1, 'Dave sees only his own card';
  assert (select count(*) from public.leagues) = 0 and (select count(*) from public.league_members) = 0, 'and no leagues';
  assert jsonb_array_length(public.my_leagues()) = 0;
  update public.cards set points = 999 where card_id = 'bobcard0001';
  get diagnostics n = row_count;
  assert n = 0, 'Dave cannot change Bob''s card';
  begin
    insert into public.cards (user_id, card_id, name, avatar, at) values ('00000000-0000-0000-0000-00000000000b', 'fakecard01', 'Bob', 'x', 1);
    raise exception 'wrote a card for someone else';
  exception when insufficient_privilege or unique_violation then null; end;
  begin perform public.create_league('ABC123', 'Mine now'); raise exception 'took a live code'; exception when unique_violation then null; end;
  begin perform public.put_card('{"id":"x","name":"Dave","avatar":"⚽","at":1}'); raise exception 'short card id'; exception when check_violation then null; end;
end $$;
reset role;
do $$ begin assert (select points from public.cards where card_id = 'bobcard0001') = 20; end $$;

-- ---------------------------------------------------------------- limits: guessing codes, full leagues, many leagues
select set_config('request.jwt.claims', json_build_object('sub', :'dave')::text, false);
set role authenticated;
do $$ begin
  for i in 1..20 loop perform public.join_league('NOPE' || lpad(i::text, 2, '0')); end loop;
  begin perform public.join_league('NOPE99'); raise exception 'unlimited guessing'; exception when program_limit_exceeded then null; end;
end $$;
reset role;
delete from public.join_attempts;
insert into auth.users (id) select ('00000000-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 38) i;
insert into public.league_members (code, user_id) select 'ABC123', ('00000000-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 38) i;
set role authenticated;
do $$ begin
  begin perform public.join_league('ABC123'); raise exception 'joined a full league'; exception when program_limit_exceeded then null; end;
end $$;
reset role;
delete from public.league_members where user_id::text like '00000000-0000-0000-0001-%';
insert into public.leagues (code, name) select 'L' || lpad(i::text, 5, '0'), 'x' from generate_series(1, 30) i;
insert into public.league_members (code, user_id) select 'L' || lpad(i::text, 5, '0'), :'dave' from generate_series(1, 30) i;
set role authenticated;
do $$ begin
  begin perform public.create_league('NEW111', 'x'); raise exception 'too many leagues'; exception when program_limit_exceeded then null; end;
  begin perform public.join_league('ABC123'); raise exception 'too many leagues'; exception when program_limit_exceeded then null; end;
end $$;
reset role;
delete from public.leagues where code like 'L%';

-- ---------------------------------------------------------------- watch list and devices
select set_config('request.jwt.claims', json_build_object('sub', :'alice')::text, false);
set role authenticated;
do $$ declare n int; begin
  n := public.set_watch(jsonb_build_array(
    jsonb_build_object('id', '740001', 'league', 'eng.1', 'kickoff', now() + interval '2 days', 'home', 'Arsenal', 'away', 'Chelsea', 'pick', 'home'),
    jsonb_build_object('id', '740002', 'league', 'esp.1', 'kickoff', now() + interval '3 days', 'home', 'Real Madrid', 'away', 'Getafe', 'pick', 'nonsense'),
    jsonb_build_object('id', '740003', 'league', 'eng.1', 'kickoff', now() - interval '1 day', 'home', 'Old', 'away', 'Match', 'pick', 'draw')));
  assert n = 2, 'past matches are not stored: ' || n;
  assert (select pick from public.watch where match_id = '740002') is null, 'unknown picks become null';
  n := public.set_watch(jsonb_build_array(jsonb_build_object('id', '740004', 'league', 'eng.1', 'kickoff', now() + interval '1 day', 'home', 'A', 'away', 'B')));
  assert (select count(*) from public.watch) = 1, 'the list is replaced';
  begin perform public.set_watch((select jsonb_agg(jsonb_build_object('id', i::text, 'league', 'eng.1', 'kickoff', now() + interval '1 day', 'home', 'A', 'away', 'B')) from generate_series(1, 81) i));
    raise exception 'took 81 matches'; exception when invalid_parameter_value then null; end;

  perform public.register_device('android', 'fcm-token-alice-0001', null, '{"league": true}');
  perform public.register_device('web', 'https://push.example/abc', '{"endpoint":"https://push.example/abc","keys":{"p256dh":"BKEY","auth":"AUTH"}}', '{"kickoff": true, "results": true, "league": true}');
  assert (select count(*) from public.devices) = 2;
  assert (select kinds from public.devices where platform = 'android') = '{"kickoff": false, "results": false, "league": true}'::jsonb;
  begin perform public.register_device('web', 'https://push.example/x', '{"endpoint":"https://push.example/x"}', '{}'); raise exception 'incomplete subscription'; exception when invalid_parameter_value then null; end;
  begin perform public.register_device('web', 'http://push.example/y', '{"endpoint":"http://push.example/y","keys":{"p256dh":"B","auth":"A"}}', '{}'); raise exception 'plain http endpoint'; exception when invalid_parameter_value then null; end;
  for i in 1..6 loop perform public.register_device('android', 'fcm-token-alice-extra' || i, null, '{"league": true}'); end loop;
  assert (select count(*) from public.devices) = 5, 'at most 5 devices';
  assert exists (select 1 from public.devices where token = 'fcm-token-alice-extra6');
end $$;
reset role;
-- a reinstalled phone signs in as a new anonymous user: its token moves with it
select set_config('request.jwt.claims', json_build_object('sub', :'bob')::text, false);
set role authenticated;
select public.register_device('android', 'fcm-token-alice-extra6', null, '{"league": true}');
do $$ begin
  assert (select count(*) from public.devices) = 1 and (select count(*) from public.watch) = 0, 'Bob sees only his own';
end $$;
reset role;
do $$ begin assert (select user_id from public.devices where token = 'fcm-token-alice-extra6') = '00000000-0000-0000-0000-00000000000b'; end $$;

-- ---------------------------------------------------------------- leaving and deleting
select set_config('request.jwt.claims', json_build_object('sub', :'bob')::text, false);
set role authenticated;
select public.leave_league('ABC123');
do $$ begin assert (select count(*) from public.cards) = 1, 'after leaving, Bob no longer sees Alice''s card'; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'alice')::text, false);
set role authenticated;
select public.delete_my_data();
do $$ begin
  assert (select count(*) from public.cards) = 0 and (select count(*) from public.devices) = 0 and (select count(*) from public.watch) = 0;
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.leagues where code = 'ABC123'), 'the last member out removes the league';
  assert not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a'), 'and the anonymous account';
  assert exists (select 1 from public.cards where card_id = 'bobcard0001'), 'Bob''s data is untouched';
end $$;
\echo access tests passed
