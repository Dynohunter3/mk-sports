-- Test alerts: who may ask, how often, what the alerts job gets, and that each request is sent once.
\set ON_ERROR_STOP 1
\set ann '00000000-0000-0000-0000-0000000000e1'
\set ben '00000000-0000-0000-0000-0000000000f1'
insert into auth.users (id) values (:'ann'), (:'ben');
insert into public.devices (user_id, platform, token, subscription, kinds) values
  (:'ann', 'web', 'https://push.example/ann', '{"endpoint":"https://push.example/ann","keys":{"p256dh":"K","auth":"A"}}', '{"kickoff":false,"results":false,"league":true}'),
  (:'ann', 'android', 'fcm-token-ann', null, '{"kickoff":false,"results":false,"league":true}');

-- the job sees nothing before anyone asks
set role service_role;
do $$ begin
  assert jsonb_array_length(public.alert_tests(now()) -> 'tests') = 0;
end $$;
reset role;

-- not signed in: refused
set role anon;
do $$ begin
  perform public.request_test_alert();
  raise exception 'anon could ask';
exception when insufficient_privilege then null;
end $$;
reset role;

-- Ben has no device yet: told to turn an alert on first
select set_config('request.jwt.claims', json_build_object('sub', :'ben')::text, false);
set role authenticated;
do $$ begin
  perform public.request_test_alert();
  raise exception 'no device, yet queued';
exception when raise_exception then
  assert sqlerrm = 'no_device', sqlerrm;
end $$;
reset role;

-- Ann asks: queued for both her devices; asking again at once is refused
select set_config('request.jwt.claims', json_build_object('sub', :'ann')::text, false);
set role authenticated;
do $$ declare r jsonb; begin
  r := public.request_test_alert();
  assert (r ->> 'devices')::int = 2, r::text;
  begin
    perform public.request_test_alert();
    raise exception 'asked twice in a minute';
  exception when program_limit_exceeded then
    assert sqlerrm = 'too_soon';
  end;
end $$;
-- players can't read the requests, or call the job's function
do $$ begin
  perform 1 from public.test_requests;
  raise exception 'test_requests readable';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform public.alert_tests(now());
  raise exception 'alert_tests callable by a player';
exception when insufficient_privilege then null;
end $$;
reset role;

-- the job: one test for Ann with both devices; once claimed it is not offered again
set role service_role;
do $$ declare w jsonb; c jsonb; begin
  w := public.alert_tests(now());
  assert jsonb_array_length(w -> 'tests') = 1 and w -> 'tests' -> 0 ->> 'user_id' = '00000000-0000-0000-0000-0000000000e1', w::text;
  assert w -> 'tests' -> 0 ->> 'key' like 'test:%';
  assert jsonb_array_length(w -> 'devices') = 2, 'both of Ann''s devices';
  c := public.alert_claim(w -> 'tests');
  assert jsonb_array_length(c) = 1;
  w := public.alert_tests(now());
  assert jsonb_array_length(w -> 'tests') = 0 and jsonb_array_length(w -> 'devices') = 0, 'sent once';
  -- a request older than an hour isn't sent (the phone has moved on); after a day it is removed
  assert jsonb_array_length(public.alert_tests(now() + interval '2 days') -> 'tests') = 0;
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.test_requests where user_id = '00000000-0000-0000-0000-0000000000e1'), 'old requests are cleared';
end $$;

-- a new request after a minute is a new test; "Delete my data" removes a pending one
update public.test_requests set requested_at = now() - interval '5 minutes';
select set_config('request.jwt.claims', json_build_object('sub', :'ann')::text, false);
set role authenticated;
do $$ begin
  perform public.request_test_alert();
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.test_requests) = 1;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :'ann')::text, false);
set role authenticated;
do $$ begin
  perform public.delete_my_data();
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.test_requests) = 0, 'removed with the rest of the data';
end $$;

\echo 'test alert tests passed'
