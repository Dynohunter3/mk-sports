-- Test alerts: a player taps "Send me a test alert" in Settings, and the next 5-minute run of the alerts job sends
-- one to every device they turned server alerts on for. It proves alerts reach the phone without waiting for a
-- real one.

create table public.test_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table public.test_requests enable row level security;
revoke all on public.test_requests from public, anon, authenticated;

-- the app's call: at most one a minute, and only with a device to send to
create function public.request_test_alert() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  n integer;
  last timestamptz;
begin
  select count(*) into n from public.devices where user_id = uid;
  if n = 0 then
    raise exception 'no_device' using hint = 'Turn on a server alert in Settings first';
  end if;
  select requested_at into last from public.test_requests where user_id = uid;
  if last is not null and last > clock_timestamp() - interval '1 minute' then
    raise exception 'too_soon' using errcode = '54000';
  end if;
  insert into public.test_requests (user_id, requested_at) values (uid, clock_timestamp())
  on conflict (user_id) do update set requested_at = excluded.requested_at;
  return jsonb_build_object('devices', n);
end;
$$;

-- the alerts job's call (secret key only): requests from the last hour that weren't sent yet, and their devices.
-- Each request's key goes through alert_claim like every other alert, so it is sent once.
create function public.alert_tests(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  due jsonb;
begin
  delete from public.test_requests where requested_at < p_now - interval '1 day';
  select coalesce(jsonb_agg(jsonb_build_object('user_id', r.user_id, 'key', k.key)), '[]') into due
  from public.test_requests r
  cross join lateral (select 'test:' || floor(extract(epoch from r.requested_at) * 1000)::bigint as key) k
  where r.requested_at > p_now - interval '1 hour' and r.requested_at <= p_now
    and not exists (select 1 from public.alerts_sent s where s.user_id = r.user_id and s.key = k.key);
  return jsonb_build_object(
    'tests', due,
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'user_id', d.user_id, 'platform', d.platform, 'token', d.token,
      'subscription', d.subscription, 'kinds', d.kinds)), '[]')
      from public.devices d where d.user_id in (select (x ->> 'user_id')::uuid from jsonb_array_elements(due) x))
  );
end;
$$;

-- "Delete my data" removes a pending test request too
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  codes text[];
begin
  select array_agg(code) into codes from public.league_members where user_id = uid;
  delete from public.league_members where user_id = uid;
  delete from public.leagues l where l.code = any (coalesce(codes, '{}')) and not exists (select 1 from public.league_members m where m.code = l.code);
  delete from public.cards where user_id = uid;
  delete from public.devices where user_id = uid;
  delete from public.watch where user_id = uid;
  delete from public.alerts_sent where user_id = uid;
  delete from public.league_ranks where user_id = uid;
  delete from public.join_attempts where user_id = uid;
  delete from public.test_requests where user_id = uid;
  begin
    delete from auth.users where id = uid; -- the anonymous account itself, where the database role may do it
  exception when others then
    null;
  end;
end;
$$;

revoke execute on function public.request_test_alert(), public.alert_tests(timestamptz) from public, anon, authenticated;
grant execute on function public.request_test_alert() to authenticated;
grant execute on function public.alert_tests(timestamptz) to service_role;
