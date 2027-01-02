-- Fixes from the rehearsal of the league alerts (tests/rehearsal.test.ts). Only alert_work changes:
--  * an overtake that went through being level was never reported: the run that saw the two level saved them as equal
--    (or already swapped, when the other was ahead on correct picks), so going ahead afterwards looked like no change.
--    Members who are level now keep the order they were in, and being passed on correct picks counts, as in the table.
--  * a player whose own points dropped (game data deleted on the phone) was told that everyone overtook them. Now
--    only someone who has scored since the last run overtakes.
--  * "once per 6 hours" was per fixed 6-hour block, so two alerts could come minutes apart around 00, 06, 12 and
--    18:00 UTC. Now it is any 6 hours.
--  * a league made (or joined by its second member) on a Monday got "last week's awards" straight away.
comment on column public.league_ranks.rank is
  'Place at the last run. Members level on points and correct picks keep the order they were in before; they share a place only if neither was ever ahead.';

create or replace function public.alert_work(p_now timestamptz default now()) returns jsonb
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

  -- overtakes since the last run: Y was below X, has scored, and is now above X. `rank` is the place the table shows;
  -- `place` also keeps members who are level in the order they were in before (see league_ranks)
  with now_ranks as (
    select m.code, m.user_id, c.points,
      rank() over (partition by m.code order by c.points desc, c.correct desc) as rank,
      rank() over (partition by m.code order by c.points desc, c.correct desc, r.rank nulls last) as place
    from public.league_members m join public.cards c on c.user_id = m.user_id
    left join public.league_ranks r on r.code = m.code and r.user_id = m.user_id
  ),
  sizes as (select code, count(*) as n from now_ranks group by code),
  pairs as (
    select x.code, x.user_id as victim, y.user_id as by_user, x.rank as victim_rank
    from now_ranks x
    join public.league_ranks xo on xo.code = x.code and xo.user_id = x.user_id
    join now_ranks y on y.code = x.code and y.user_id <> x.user_id
    join public.league_ranks yo on yo.code = y.code and yo.user_id = y.user_id
    where yo.rank > xo.rank and y.place < x.place and y.points > yo.points
  )
  select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'league', l.name, 'victim', p.victim, 'rank', p.victim_rank, 'size', s.n,
    'by', jsonb_build_object('name', c.name, 'avatar', c.avatar, 'points', c.points))), '[]') into overtakes
  from pairs p join public.leagues l on l.code = p.code join sizes s on s.code = p.code join public.cards c on c.user_id = p.by_user
  where exists (select 1 from public.devices d where d.user_id = p.victim and (d.kinds ->> 'league')::boolean)
    -- at most one per person and league in any 6 hours
    and not exists (select 1 from public.alerts_sent s where s.user_id = p.victim and s.key like 'ot:' || p.code || ':%'
      and s.at > p_now - interval '6 hours');

  -- new snapshot
  delete from public.league_ranks r where not exists (select 1 from public.league_members m where m.code = r.code and m.user_id = r.user_id);
  insert into public.league_ranks (code, user_id, rank, points)
  select m.code, m.user_id, rank() over (partition by m.code order by c.points desc, c.correct desc, r.rank nulls last), c.points
  from public.league_members m join public.cards c on c.user_id = m.user_id
  left join public.league_ranks r on r.code = m.code and r.user_id = m.user_id
  on conflict (code, user_id) do update set rank = excluded.rank, points = excluded.points;

  -- weekly awards: Mondays from 07:00 UTC, for last week, once per league, where at least two members were in the
  -- league before this week began (a league made on Monday morning had no last week)
  if dow = 1 and hr >= 7 then
    select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'league', l.name, 'week', last_wk, 'job', 'aw:' || l.code || ':' || last_wk,
      'members', (select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'id', c.card_id, 'name', c.name, 'avatar', c.avatar, 'points', c.points,
        'week', c.week, 'wk', c.wk, 'correct', c.correct, 'settled', c.settled, 'streak', c.streak, 'at', c.at, 'pw', c.pw, 'pwk', c.pwk))
        from public.league_members m join public.cards c on c.user_id = m.user_id where m.code = l.code))), '[]') into awards
    from public.leagues l
    where (select count(*) from public.league_members m join public.cards c on c.user_id = m.user_id where m.code = l.code
        and m.joined_at < date_trunc('week', p_now at time zone 'UTC') at time zone 'UTC') >= 2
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
