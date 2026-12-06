-- Crash and error reports from the app (Settings › Privacy › Send crash reports; on unless turned off).
--
-- Anonymous: no account is needed and none is made, and no user id or IP address is stored. A report says what broke
-- (the error message and where in the app's code), on which screen, in which version of the app and on which kind
-- of system (Android, iPhone or web, and its version). Identical reports on the same day are counted in one row.
-- Kept 30 days. Read them in the Supabase dashboard: Table editor › app_errors, or SQL: select * from
-- app_error_summary. Nobody else can read them: the app's key may only send.
--
-- The app's key is public (it's in the app), so the sending function limits what one call can do: fields are
-- shortened, at most 300 new kinds of error an hour are stored and at most 10,000 rows in all (about 50 MB if every
-- row had the longest message and stack; real ones are far smaller), and repeats of a known error only add one to
-- its count.

create table public.app_errors (
  id bigint generated always as identity primary key,
  -- the same error (message with numbers taken out, plus the first line of the stack) on the same day: one row
  fingerprint text not null,
  day date not null default current_date,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  count integer not null default 1,
  -- crash: the app stopped; error: a screen failed and showed its error page; promise: a background task failed
  kind text not null check (kind in ('crash', 'error', 'promise')),
  message text not null,
  stack text,
  screen text,
  app_version text not null,
  platform text not null,
  os_version text,
  unique (fingerprint, day)
);
create index app_errors_day on public.app_errors (day);
create index app_errors_last_seen on public.app_errors (last_seen);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from public, anon, authenticated;
revoke all on sequence public.app_errors_id_seq from public, anon, authenticated;

create function public.report_app_error(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text := p ->> 'kind';
  v_message text := left(btrim(coalesce(p ->> 'message', '')), 500);
  v_stack text := nullif(left(p ->> 'stack', 4000), '');
  v_fp text;
begin
  if jsonb_typeof(p) is distinct from 'object' or v_kind is null or v_kind not in ('crash', 'error', 'promise') or v_message = '' then
    raise exception 'bad_report' using errcode = '22023';
  end if;
  v_fp := md5(v_kind || '|' || regexp_replace(v_message, '[0-9]+', 'N', 'g') || '|' || coalesce(split_part(v_stack, E'\n', 1), ''));
  -- a repeat of a known error: one more on its count
  update public.app_errors set count = count + 1, last_seen = now() where fingerprint = v_fp and day = current_date;
  if found then
    return;
  end if;
  -- a new one, unless there have been too many new ones lately (a flood, or misuse of the public key)
  if (select count(*) from public.app_errors where first_seen > now() - interval '1 hour') >= 300
     or (select count(*) from public.app_errors) >= 10000 then
    return;
  end if;
  insert into public.app_errors as e (fingerprint, kind, message, stack, screen, app_version, platform, os_version)
  values (v_fp, v_kind, v_message, v_stack, nullif(left(p ->> 'screen', 200), ''), left(coalesce(nullif(p ->> 'app_version', ''), '?'), 20),
          left(coalesce(nullif(p ->> 'platform', ''), '?'), 10), nullif(left(p ->> 'os_version', 40), ''))
  on conflict (fingerprint, day) do update set count = e.count + 1, last_seen = now();
  delete from public.app_errors where day < current_date - 30;
end;
$$;
revoke all on function public.report_app_error(jsonb) from public;
grant execute on function public.report_app_error(jsonb) to anon, authenticated;

-- one line per error across days and versions, newest first (dashboard and SQL editor only)
create view public.app_error_summary with (security_invoker = true) as
select fingerprint, kind, message, sum(count)::integer as reports, count(*)::integer as days, max(last_seen) as last_seen,
       array_agg(distinct app_version order by app_version) as versions, array_agg(distinct platform order by platform) as platforms,
       (array_agg(screen order by last_seen desc))[1] as screen, (array_agg(stack order by last_seen desc))[1] as stack
from public.app_errors
group by fingerprint, kind, message
order by max(last_seen) desc;
revoke all on public.app_error_summary from public, anon, authenticated;

-- the API sees the new function straight away (Supabase also does this by itself after a schema change)
notify pgrst, 'reload schema';
