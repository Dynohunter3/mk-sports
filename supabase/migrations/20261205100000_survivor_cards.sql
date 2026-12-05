-- Survivor (app 2.12): score cards also carry the Survivor run, so live league tables show it as link tables do.
-- sv: weeks survived in the run going on (0 when out or not playing); svb: the best run. Older apps send neither (0).
alter table public.cards
  add column sv integer not null default 0 check (sv between 0 and 1000),
  add column svb integer not null default 0 check (svb between 0 and 1000);

create or replace function public.put_card(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  insert into public.cards as c (user_id, card_id, name, avatar, points, week, wk, correct, settled, streak, pw, pwk, at, sv, svb, updated_at)
  values (
    uid, p ->> 'id', left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Player'), 30), left(coalesce(nullif(p ->> 'avatar', ''), '⚽'), 8),
    coalesce((p ->> 'points')::integer, 0), coalesce((p ->> 'week')::integer, 0), coalesce(p ->> 'wk', ''),
    coalesce((p ->> 'correct')::integer, 0), coalesce((p ->> 'settled')::integer, 0), coalesce((p ->> 'streak')::integer, 0),
    coalesce((p ->> 'pw')::integer, 0), coalesce(p ->> 'pwk', ''), coalesce((p ->> 'at')::bigint, 0),
    least(greatest(coalesce((p ->> 'sv')::integer, 0), 0), 1000), least(greatest(coalesce((p ->> 'svb')::integer, 0), 0), 1000), now()
  )
  on conflict (user_id) do update set
    card_id = excluded.card_id, name = excluded.name, avatar = excluded.avatar, points = excluded.points, week = excluded.week,
    wk = excluded.wk, correct = excluded.correct, settled = excluded.settled, streak = excluded.streak, pw = excluded.pw,
    pwk = excluded.pwk, at = excluded.at, sv = excluded.sv, svb = excluded.svb, updated_at = now();
end;
$$;

create or replace function public.my_leagues() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'code', l.code, 'name', l.name, 'created_at', l.created_at,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.card_id, 'name', c.name, 'avatar', c.avatar, 'points', c.points, 'week', c.week, 'wk', c.wk,
        'correct', c.correct, 'settled', c.settled, 'streak', c.streak, 'at', c.at, 'pw', c.pw, 'pwk', c.pwk,
        'sv', c.sv, 'svb', c.svb
      ) order by c.points desc), '[]'::jsonb)
      from public.league_members m join public.cards c on c.user_id = m.user_id
      where m.code = l.code
    ),
    'size', (select count(*) from public.league_members m where m.code = l.code)
  ) order by l.created_at), '[]'::jsonb)
  from public.leagues l
  where exists (select 1 from public.league_members m where m.code = l.code and m.user_id = auth.uid());
$$;
