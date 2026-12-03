-- MK Sports: live private leagues and free alerts.
--
-- Who can do what:
--  * The app signs in with a silent anonymous account (no email, no phone). Anonymous users get the
--    `authenticated` role; `anon` (no session) gets nothing here.
--  * Every table has row level security. A user sees and changes only their own rows, plus the score
--    cards of people they share a league with. Leagues and memberships change only through the
--    functions below, which check the limits (40 members a league, 30 leagues a user, join attempts).
--  * The alerts function runs with the secret key (service_role) and uses the alert_* functions,
--    which nobody else may call.
-- Points come from each phone, as with league links: these are friendly leagues, not a contest.

-- ------------------------------------------------------------------ tables
create table public.leagues (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  name text not null check (char_length(name) between 1 and 40),
  owner uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.league_members (
  code text not null references public.leagues (code) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (code, user_id)
);
create index league_members_user on public.league_members (user_id);

-- one score card per user: the same fields as the cards in league links (src/data/pleagues.ts)
create table public.cards (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  card_id text not null check (card_id ~ '^[A-Za-z0-9_-]{6,24}$'),
  name text not null check (char_length(name) between 1 and 30),
  avatar text not null check (char_length(avatar) between 1 and 8),
  points integer not null default 0 check (points between 0 and 10000000),
  week integer not null default 0 check (week between 0 and 10000000),
  wk text not null default '' check (wk ~ '^([0-9]{4}-W[0-9]{2})?$'),
  correct integer not null default 0 check (correct between 0 and 1000000),
  settled integer not null default 0 check (settled between 0 and 1000000),
  streak integer not null default 0 check (streak between 0 and 1000000),
  pw integer not null default 0 check (pw between 0 and 10000000),
  pwk text not null default '' check (pwk ~ '^([0-9]{4}-W[0-9]{2})?$'),
  at bigint not null check (at >= 0),
  updated_at timestamptz not null default now()
);

-- where to send alerts: an Android phone (FCM token) or a browser / iPhone home-screen app (Web Push)
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('android', 'web')),
  token text not null unique check (char_length(token) between 10 and 1000),
  subscription jsonb,
  kinds jsonb not null default '{"kickoff": false, "results": false, "league": true}',
  updated_at timestamptz not null default now(),
  check ((platform = 'web') = (subscription is not null))
);
create index devices_user on public.devices (user_id);

-- the matches a user wants alerts for (their picks, favourite team, followed matches): uploaded by the app
create table public.watch (
  user_id uuid not null references auth.users (id) on delete cascade,
  match_id text not null check (char_length(match_id) between 1 and 40),
  league text not null check (char_length(league) between 1 and 40),
  kickoff timestamptz not null,
  home text not null check (char_length(home) between 1 and 60),
  away text not null check (char_length(away) between 1 and 60),
  pick text check (pick in ('home', 'draw', 'away')),
  primary key (user_id, match_id)
);
create index watch_kickoff on public.watch (kickoff);

-- alerts already sent (or claimed by a run), so nothing is sent twice
create table public.alerts_sent (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  at timestamptz not null default now(),
  primary key (user_id, key)
);

-- league-wide jobs already done (weekly awards)
create table public.league_jobs (
  key text primary key,
  at timestamptz not null default now()
);

-- each member's place in each league at the last run (to spot overtakes)
create table public.league_ranks (
  code text not null references public.leagues (code) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rank integer not null,
  points integer not null,
  primary key (code, user_id)
);

-- failed join attempts (unknown codes), to stop guessing
create table public.join_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index join_attempts_user on public.join_attempts (user_id, at);

-- when football-data.org first reported a watched match as finished (to measure its delay honestly)
create table public.result_lag (
  match_key text primary key,
  competition text not null,
  kickoff timestamptz not null,
  first_final_at timestamptz not null default now()
);

-- public settings the app may read (the Web Push public key)
create table public.app_config (
  key text primary key,
  value text not null
);

-- ------------------------------------------------------------------ privileges
-- Supabase grants everything on new tables to anon and authenticated by default; start from nothing.
revoke all on all tables in schema public from anon, authenticated;
alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
alter table public.cards enable row level security;
alter table public.devices enable row level security;
alter table public.watch enable row level security;
alter table public.alerts_sent enable row level security;
alter table public.league_jobs enable row level security;
alter table public.league_ranks enable row level security;
alter table public.join_attempts enable row level security;
alter table public.result_lag enable row level security;
alter table public.app_config enable row level security;

grant select on public.leagues, public.league_members to authenticated;
grant select, insert, update, delete on public.cards to authenticated;
grant select, delete on public.devices to authenticated;
grant select, delete on public.watch to authenticated;
grant select on public.app_config to anon, authenticated;

-- helpers for the policies (security definer, so a policy can read memberships without recursion)
create function public.is_member(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.league_members m where m.code = p_code and m.user_id = auth.uid());
$$;

create function public.shares_league(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.league_members a join public.league_members b on a.code = b.code
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

create policy "members see their leagues" on public.leagues for select to authenticated using (public.is_member(code));
create policy "members see who is in their leagues" on public.league_members for select to authenticated using (public.is_member(code));
create policy "see own and league-mates' cards" on public.cards for select to authenticated using (user_id = auth.uid() or public.shares_league(user_id));
create policy "write own card" on public.cards for insert to authenticated with check (user_id = auth.uid());
create policy "update own card" on public.cards for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own card" on public.cards for delete to authenticated using (user_id = auth.uid());
create policy "own devices" on public.devices for select to authenticated using (user_id = auth.uid());
create policy "remove own devices" on public.devices for delete to authenticated using (user_id = auth.uid());
create policy "own watch list" on public.watch for select to authenticated using (user_id = auth.uid());
create policy "clear own watch list" on public.watch for delete to authenticated using (user_id = auth.uid());
create policy "public settings" on public.app_config for select to anon, authenticated using (key in ('vapid_public_key'));

-- ------------------------------------------------------------------ functions the app calls
create function public.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  return auth.uid();
end;
$$;

-- the leagues I'm in, each with its members' cards (one request for the whole Private leagues screen)
create function public.my_leagues() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'code', l.code, 'name', l.name, 'created_at', l.created_at,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.card_id, 'name', c.name, 'avatar', c.avatar, 'points', c.points, 'week', c.week, 'wk', c.wk,
        'correct', c.correct, 'settled', c.settled, 'streak', c.streak, 'at', c.at, 'pw', c.pw, 'pwk', c.pwk
      ) order by c.points desc), '[]'::jsonb)
      from public.league_members m join public.cards c on c.user_id = m.user_id
      where m.code = l.code
    ),
    'size', (select count(*) from public.league_members m where m.code = l.code)
  ) order by l.created_at), '[]'::jsonb)
  from public.leagues l
  where exists (select 1 from public.league_members m where m.code = l.code and m.user_id = auth.uid());
$$;

-- which of these league codes are live (so a league that went live on a friend's phone goes live here too)
create function public.live_codes(p_codes text[]) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_user();
  if coalesce(array_length(p_codes, 1), 0) > 30 then
    raise exception 'too many codes' using errcode = '22023';
  end if;
  return coalesce((select array_agg(code order by code) from public.leagues where code = any (p_codes)), '{}');
end;
$$;

create function public.create_league(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  nm text := left(btrim(coalesce(p_name, '')), 40);
begin
  if p_code !~ '^[A-Z0-9]{6}$' then
    raise exception 'League codes have 6 letters and numbers' using errcode = '22023';
  end if;
  if nm = '' then
    nm := 'My league';
  end if;
  if (select count(*) from public.league_members where user_id = uid) >= 30 then
    raise exception 'You are in 30 live leagues already' using errcode = '54000';
  end if;
  begin
    insert into public.leagues (code, name, owner) values (p_code, nm, uid);
  exception when unique_violation then
    -- the code is live already: only its members may "create" it again (a retry); others must pick a new code
    if exists (select 1 from public.league_members where code = p_code and user_id = uid) then
      return jsonb_build_object('code', p_code, 'name', (select name from public.leagues where code = p_code), 'created', false);
    end if;
    raise exception 'code_taken' using errcode = '23505';
  end;
  insert into public.league_members (code, user_id) values (p_code, uid);
  return jsonb_build_object('code', p_code, 'name', nm, 'created', true);
end;
$$;

-- join with a code; null when there is no live league with that code
create function public.join_league(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  lg public.leagues;
  n integer;
begin
  if (select count(*) from public.join_attempts where user_id = uid and at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many codes tried. Try again in an hour.' using errcode = '54000';
  end if;
  select * into lg from public.leagues where code = upper(p_code);
  if lg.code is null then
    insert into public.join_attempts (user_id) values (uid);
    return null;
  end if;
  if exists (select 1 from public.league_members where code = lg.code and user_id = uid) then
    return jsonb_build_object('code', lg.code, 'name', lg.name, 'joined', false);
  end if;
  -- lock the league row so two people joining at once can't take it past 40
  perform 1 from public.leagues where code = lg.code for update;
  select count(*) into n from public.league_members where code = lg.code;
  if n >= 40 then
    raise exception 'This league is full (40 members)' using errcode = '54000';
  end if;
  if (select count(*) from public.league_members where user_id = uid) >= 30 then
    raise exception 'You are in 30 live leagues already' using errcode = '54000';
  end if;
  insert into public.league_members (code, user_id) values (lg.code, uid);
  return jsonb_build_object('code', lg.code, 'name', lg.name, 'joined', true);
end;
$$;

create function public.leave_league(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  delete from public.league_members where code = p_code and user_id = uid;
  delete from public.league_ranks where code = p_code and user_id = uid;
  -- the last one out turns off the lights
  delete from public.leagues l where l.code = p_code and not exists (select 1 from public.league_members m where m.code = p_code);
end;
$$;

-- my card: insert or update (a plain upsert through the table works too; this keeps the app to one call)
create function public.put_card(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  insert into public.cards as c (user_id, card_id, name, avatar, points, week, wk, correct, settled, streak, pw, pwk, at, updated_at)
  values (
    uid, p ->> 'id', left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Player'), 30), left(coalesce(nullif(p ->> 'avatar', ''), '⚽'), 8),
    coalesce((p ->> 'points')::integer, 0), coalesce((p ->> 'week')::integer, 0), coalesce(p ->> 'wk', ''),
    coalesce((p ->> 'correct')::integer, 0), coalesce((p ->> 'settled')::integer, 0), coalesce((p ->> 'streak')::integer, 0),
    coalesce((p ->> 'pw')::integer, 0), coalesce(p ->> 'pwk', ''), coalesce((p ->> 'at')::bigint, 0), now()
  )
  on conflict (user_id) do update set
    card_id = excluded.card_id, name = excluded.name, avatar = excluded.avatar, points = excluded.points, week = excluded.week,
    wk = excluded.wk, correct = excluded.correct, settled = excluded.settled, streak = excluded.streak, pw = excluded.pw,
    pwk = excluded.pwk, at = excluded.at, updated_at = now();
end;
$$;

-- replace my upcoming watched matches (at most 80); finished ones stay until the alerts are done
create function public.set_watch(p_items jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  n integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'expected a list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 80 then
    raise exception 'too many matches' using errcode = '22023';
  end if;
  delete from public.watch where user_id = uid and kickoff > now();
  insert into public.watch (user_id, match_id, league, kickoff, home, away, pick)
  select uid, left(x ->> 'id', 40), left(x ->> 'league', 40), (x ->> 'kickoff')::timestamptz, left(x ->> 'home', 60), left(x ->> 'away', 60),
    case when x ->> 'pick' in ('home', 'draw', 'away') then x ->> 'pick' end
  from jsonb_array_elements(p_items) x
  where (x ->> 'kickoff')::timestamptz > now()
  on conflict (user_id, match_id) do update set
    league = excluded.league, kickoff = excluded.kickoff, home = excluded.home, away = excluded.away, pick = excluded.pick;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- register this phone or browser for alerts (a token that moves to a new account follows it)
create function public.register_device(p_platform text, p_token text, p_subscription jsonb, p_kinds jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  k jsonb := jsonb_build_object(
    'kickoff', coalesce((p_kinds ->> 'kickoff')::boolean, false),
    'results', coalesce((p_kinds ->> 'results')::boolean, false),
    'league', coalesce((p_kinds ->> 'league')::boolean, false));
begin
  if p_platform = 'web' and (p_subscription ->> 'endpoint' is null or p_subscription #>> '{keys,p256dh}' is null or p_subscription #>> '{keys,auth}' is null) then
    raise exception 'incomplete push subscription' using errcode = '22023';
  end if;
  if p_platform = 'web' and p_subscription ->> 'endpoint' !~ '^https://' then
    raise exception 'push endpoints must use https' using errcode = '22023';
  end if;
  insert into public.devices as d (user_id, platform, token, subscription, kinds, updated_at)
  values (uid, p_platform, p_token, case when p_platform = 'web' then p_subscription end, k, clock_timestamp())
  on conflict (token) do update set user_id = uid, platform = excluded.platform, subscription = excluded.subscription, kinds = k, updated_at = clock_timestamp();
  -- at most 5 devices per user: drop the oldest
  delete from public.devices where id in (
    select id from public.devices where user_id = uid order by updated_at desc offset 5
  );
end;
$$;

create function public.unregister_device(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.devices where token = p_token and user_id = auth.uid();
$$;

-- delete everything stored for me (Settings > Delete my data)
create function public.delete_my_data() returns void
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
  begin
    delete from auth.users where id = uid; -- the anonymous account itself, where the database role may do it
  exception when others then
    null;
  end;
end;
$$;

-- ------------------------------------------------------------------ functions for the alerts job (secret key only)
-- Everything one run needs, in one call. Overtakes are worked out here, and the rank snapshot is updated in
-- the same transaction, so each overtake is seen once.
create function public.alert_work(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  kick jsonb;
  results jsonb;
  overtakes jsonb;
  awards jsonb := '[]';
  reminders jsonb := '[]';
  last_wk text := to_char((p_now at time zone 'UTC') - interval '7 days', 'IYYY-"W"IW');
  this_wk text := to_char(p_now at time zone 'UTC', 'IYYY-"W"IW');
  dow integer := extract(isodow from p_now at time zone 'UTC');
  hr integer := extract(hour from p_now at time zone 'UTC');
  users uuid[];
begin
  -- housekeeping
  delete from public.watch where kickoff < p_now - interval '1 day';
  delete from public.alerts_sent where at < p_now - interval '30 days';
  delete from public.league_jobs where at < p_now - interval '60 days';
  delete from public.join_attempts where at < p_now - interval '1 day';
  delete from public.devices where updated_at < p_now - interval '120 days';
  delete from public.result_lag where first_final_at < p_now - interval '120 days';

  -- kick-off reminders: matches starting in 5 to 31 minutes, to users with a device that wants them
  select coalesce(jsonb_agg(jsonb_build_object('user_id', w.user_id, 'match_id', w.match_id, 'league', w.league, 'kickoff', w.kickoff,
    'home', w.home, 'away', w.away, 'pick', w.pick)), '[]') into kick
  from public.watch w
  where w.kickoff > p_now + interval '5 minutes' and w.kickoff <= p_now + interval '31 minutes'
    and exists (select 1 from public.devices d where d.user_id = w.user_id and (d.kinds ->> 'kickoff')::boolean)
    and not exists (select 1 from public.alerts_sent s where s.user_id = w.user_id and s.key = 'ko:' || w.match_id);

  -- full-time candidates: kicked off 100 minutes to 8 hours ago, no result alert yet
  select coalesce(jsonb_agg(jsonb_build_object('user_id', w.user_id, 'match_id', w.match_id, 'league', w.league, 'kickoff', w.kickoff,
    'home', w.home, 'away', w.away, 'pick', w.pick)), '[]') into results
  from public.watch w
  where w.kickoff < p_now - interval '100 minutes' and w.kickoff > p_now - interval '8 hours'
    and exists (select 1 from public.devices d where d.user_id = w.user_id and (d.kinds ->> 'results')::boolean)
    and not exists (select 1 from public.alerts_sent s where s.user_id = w.user_id and s.key = 'ft:' || w.match_id);

  -- overtakes since the last run: Y was below X, now Y is above X
  with now_ranks as (
    select m.code, m.user_id, c.points,
      rank() over (partition by m.code order by c.points desc, c.correct desc) as rank
    from public.league_members m join public.cards c on c.user_id = m.user_id
  ),
  sizes as (select code, count(*) as n from now_ranks group by code),
  pairs as (
    select x.code, x.user_id as victim, y.user_id as by_user, x.rank as victim_rank
    from now_ranks x
    join public.league_ranks xo on xo.code = x.code and xo.user_id = x.user_id
    join now_ranks y on y.code = x.code and y.user_id <> x.user_id
    join public.league_ranks yo on yo.code = y.code and yo.user_id = y.user_id
    where yo.rank > xo.rank and y.rank < x.rank and y.points > x.points
  )
  select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'league', l.name, 'victim', p.victim, 'rank', p.victim_rank, 'size', s.n,
    'by', jsonb_build_object('name', c.name, 'avatar', c.avatar, 'points', c.points))), '[]') into overtakes
  from pairs p join public.leagues l on l.code = p.code join sizes s on s.code = p.code join public.cards c on c.user_id = p.by_user
  where exists (select 1 from public.devices d where d.user_id = p.victim and (d.kinds ->> 'league')::boolean);

  -- new snapshot
  delete from public.league_ranks r where not exists (select 1 from public.league_members m where m.code = r.code and m.user_id = r.user_id);
  insert into public.league_ranks (code, user_id, rank, points)
  select m.code, m.user_id, rank() over (partition by m.code order by c.points desc, c.correct desc), c.points
  from public.league_members m join public.cards c on c.user_id = m.user_id
  on conflict (code, user_id) do update set rank = excluded.rank, points = excluded.points;

  -- weekly awards: Mondays from 07:00 UTC, for last week, once per league
  if dow = 1 and hr >= 7 then
    select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'league', l.name, 'week', last_wk, 'job', 'aw:' || l.code || ':' || last_wk,
      'members', (select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'id', c.card_id, 'name', c.name, 'avatar', c.avatar, 'points', c.points,
        'week', c.week, 'wk', c.wk, 'correct', c.correct, 'settled', c.settled, 'streak', c.streak, 'at', c.at, 'pw', c.pw, 'pwk', c.pwk))
        from public.league_members m join public.cards c on c.user_id = m.user_id where m.code = l.code))), '[]') into awards
    from public.leagues l
    where (select count(*) from public.league_members m join public.cards c on c.user_id = m.user_id where m.code = l.code) >= 2
      and not exists (select 1 from public.league_jobs j where j.key = 'aw:' || l.code || ':' || last_wk);
  end if;

  -- pick reminders: Fridays 15:00-20:59 UTC, to members with no picks for the next 3 days while league-mates have some
  if dow = 5 and hr between 15 and 20 then
    with pickers as (
      select w.user_id, count(*) as n from public.watch w
      where w.pick is not null and w.kickoff > p_now and w.kickoff < p_now + interval '3 days' group by w.user_id
    ),
    candidates as (
      select m.user_id, m.code, l.name as league,
        (select jsonb_agg(c.name order by p.n desc) from public.league_members o join pickers p on p.user_id = o.user_id
           join public.cards c on c.user_id = o.user_id where o.code = m.code and o.user_id <> m.user_id) as names
      from public.league_members m join public.leagues l on l.code = m.code
      where not exists (select 1 from pickers p where p.user_id = m.user_id)
        and exists (select 1 from public.devices d where d.user_id = m.user_id and (d.kinds ->> 'league')::boolean)
        and not exists (select 1 from public.alerts_sent s where s.user_id = m.user_id and s.key = 'pr:' || this_wk)
    )
    select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'code', code, 'league', league, 'names', names, 'week', this_wk)), '[]') into reminders
    from candidates where names is not null;
  end if;

  -- the devices of everyone who might get something this run
  select array_agg(distinct u) into users from (
    select (x ->> 'user_id')::uuid from jsonb_array_elements(kick) x
    union select (x ->> 'user_id')::uuid from jsonb_array_elements(results) x
    union select (x ->> 'victim')::uuid from jsonb_array_elements(overtakes) x
    union select (y ->> 'user_id')::uuid from jsonb_array_elements(awards) x, jsonb_array_elements(x -> 'members') y
    union select (x ->> 'user_id')::uuid from jsonb_array_elements(reminders) x
  ) t(u);

  return jsonb_build_object(
    'now', p_now, 'kickoffs', kick, 'results', results, 'overtakes', overtakes, 'awards', awards, 'reminders', reminders,
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'user_id', d.user_id, 'platform', d.platform, 'token', d.token,
      'subscription', d.subscription, 'kinds', d.kinds)), '[]') from public.devices d where d.user_id = any (coalesce(users, '{}')))
  );
end;
$$;

-- claim alerts before sending: returns the keys that were not sent before (so two runs never both send)
create function public.alert_claim(p_items jsonb, p_jobs text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  claimed jsonb;
begin
  insert into public.league_jobs (key) select unnest(coalesce(p_jobs, '{}')) on conflict do nothing;
  with ins as (
    insert into public.alerts_sent (user_id, key)
    select (x ->> 'user_id')::uuid, x ->> 'key' from jsonb_array_elements(p_items) x
    on conflict do nothing
    returning user_id, key
  )
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'key', key)), '[]') into claimed from ins;
  return claimed;
end;
$$;

-- after sending: forget devices the push services said are gone, note when results first arrived
create function public.alert_done(p_dead_tokens text[], p_results jsonb default '[]') returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.devices where token = any (coalesce(p_dead_tokens, '{}'));
  insert into public.result_lag (match_key, competition, kickoff, first_final_at)
  select x ->> 'key', x ->> 'competition', (x ->> 'kickoff')::timestamptz, coalesce((x ->> 'seen')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_results, '[]')) x
  on conflict (match_key) do nothing;
end;
$$;

-- the Web Push key pair, made once by the deploy workflow: public half in app_config, private half in Vault
create function public.alert_vapid() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  begin
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v using 'vapid_private_key';
  exception when others then
    v := null;
  end;
  return jsonb_build_object('public', (select value from public.app_config where key = 'vapid_public_key'), 'private', v);
end;
$$;

-- how late football-data.org's free results were (minutes after kick-off), for the README
create function public.alert_result_lag() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'matches', count(*),
    'median_minutes_after_kickoff', percentile_cont(0.5) within group (order by extract(epoch from first_final_at - kickoff) / 60),
    'p90_minutes_after_kickoff', percentile_cont(0.9) within group (order by extract(epoch from first_final_at - kickoff) / 60)
  ) from public.result_lag;
$$;

-- ------------------------------------------------------------------ who may call what
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_member(text), public.shares_league(uuid), public.require_user() to authenticated;
grant execute on function public.my_leagues(), public.live_codes(text[]), public.create_league(text, text), public.join_league(text),
  public.leave_league(text), public.put_card(jsonb), public.set_watch(jsonb), public.register_device(text, text, jsonb, jsonb),
  public.unregister_device(text), public.delete_my_data() to authenticated;
grant execute on function public.alert_work(timestamptz), public.alert_claim(jsonb, text[]), public.alert_done(text[], jsonb),
  public.alert_vapid(), public.alert_result_lag() to service_role;
-- functions made later in this schema are not callable by the app unless granted on purpose
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
