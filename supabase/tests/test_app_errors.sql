-- Crash reports: anyone with the app's key may send, nobody but the dashboard may read, repeats are counted, bad or
-- oversized reports are refused or shortened, and a flood stops being stored.
\set ON_ERROR_STOP 1

-- the app's key (anon) sends one: stored, with no user id anywhere
set role anon;
select public.report_app_error('{"kind":"crash","message":"TypeError: undefined is not an object (evaluating ''m.home'') 12","stack":"at MatchCard (match.tsx)\nat View","screen":"/match/eng.1~740123","app_version":"2.14.2","platform":"android","os_version":"14"}');
-- the same error again (other numbers in the message): counted, not a new row
select public.report_app_error('{"kind":"crash","message":"TypeError: undefined is not an object (evaluating ''m.home'') 99","stack":"at MatchCard (match.tsx)\nat Other","screen":"/match/eng.1~740124","app_version":"2.14.2","platform":"android"}');
reset role;
do $$ declare r record; begin
  assert (select count(*) from public.app_errors) = 1, 'repeat made a new row';
  select * into r from public.app_errors;
  assert r.count = 2 and r.kind = 'crash' and r.platform = 'android' and r.os_version = '14' and r.screen = '/match/eng.1~740123', r::text;
  assert not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_errors' and column_name ~ 'user|ip|device|token');
end $$;

-- the app's key can't read, change or delete reports, or see the summary
set role anon;
do $$ begin
  perform 1 from public.app_errors;
  raise exception 'anon could read reports';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform 1 from public.app_error_summary;
  raise exception 'anon could read the summary';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  delete from public.app_errors;
  raise exception 'anon could delete reports';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  insert into public.app_errors (fingerprint, kind, message, app_version, platform) values ('x', 'crash', 'm', '1', 'web');
  raise exception 'anon could insert directly';
exception when insufficient_privilege then null;
end $$;
-- a signed-in player can't read them either
reset role;
set role authenticated;
do $$ begin
  perform 1 from public.app_errors;
  raise exception 'authenticated could read reports';
exception when insufficient_privilege then null;
end $$;
reset role;

-- refused: an unknown kind, an empty message, not an object
set role anon;
do $$ begin
  perform public.report_app_error('{"kind":"hack","message":"x"}');
  raise exception 'unknown kind stored';
exception when invalid_parameter_value then null;
end $$;
do $$ begin
  perform public.report_app_error('{"kind":"error","message":"   "}');
  raise exception 'empty message stored';
exception when invalid_parameter_value then null;
end $$;
do $$ begin
  perform public.report_app_error('[1,2]');
  raise exception 'array stored';
exception when invalid_parameter_value then null;
end $$;
-- oversized fields are shortened
select public.report_app_error(jsonb_build_object('kind', 'error', 'message', repeat('m', 2000), 'stack', repeat('s', 9000), 'screen', repeat('/x', 500), 'app_version', repeat('9', 99), 'platform', 'webwebwebweb'));
reset role;
do $$ declare r record; begin
  select * into r from public.app_errors where kind = 'error';
  assert length(r.message) = 500 and length(r.stack) = 4000 and length(r.screen) = 200 and length(r.app_version) = 20 and length(r.platform) = 10, r::text;
end $$;

-- the summary (dashboard): one line per error
do $$ declare r record; begin
  select * into r from public.app_error_summary where kind = 'crash';
  assert r.reports = 2 and r.days = 1 and r.versions = array['2.14.2'] and r.platforms = array['android'], r::text;
end $$;

-- a flood: after 300 new kinds of error in an hour, new ones aren't stored, repeats still count
set role anon;
do $$ begin
  for i in 1..400 loop
    perform public.report_app_error(jsonb_build_object('kind', 'promise', 'message', 'flood', 'stack', 'at line ' || md5(i::text)));
  end loop;
end $$;
select public.report_app_error('{"kind":"crash","message":"TypeError: undefined is not an object (evaluating ''m.home'') 7","stack":"at MatchCard (match.tsx)"}');
reset role;
do $$ begin
  assert (select count(*) from public.app_errors) = 300, (select count(*) from public.app_errors)::text;
  assert (select count from public.app_errors where kind = 'crash') = 3;
end $$;

-- reports older than 30 days are removed when the next one arrives
update public.app_errors set day = current_date - 31, first_seen = now() - interval '31 days' where kind = 'crash';
delete from public.app_errors where kind = 'promise';
set role anon;
select public.report_app_error('{"kind":"error","message":"a new one"}');
reset role;
do $$ begin
  assert not exists (select 1 from public.app_errors where kind = 'crash'), 'old report kept';
  assert exists (select 1 from public.app_errors where message = 'a new one');
end $$;

-- at most 10,000 rows in all (a full table of older errors): new kinds aren't stored, known ones still count
insert into public.app_errors (fingerprint, kind, message, app_version, platform, first_seen, last_seen)
select 'old' || g, 'error', 'old ' || g, '2.14.2', 'web', now() - interval '2 hours', now() - interval '2 hours'
from generate_series(1, 10000 - (select count(*) from public.app_errors)) g;
set role anon;
select public.report_app_error('{"kind":"error","message":"brand new when full"}');
select public.report_app_error('{"kind":"error","message":"a new one"}');
reset role;
do $$ begin
  assert (select count(*) from public.app_errors) = 10000, (select count(*) from public.app_errors)::text;
  assert not exists (select 1 from public.app_errors where message = 'brand new when full'), 'stored past the cap';
  assert (select count from public.app_errors where message = 'a new one') = 2, 'repeat not counted when full';
end $$;

\echo 'app error report tests passed'
