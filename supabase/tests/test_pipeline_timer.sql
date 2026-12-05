-- The pipeline timer: off without a token, only two workflows, only the database owner, and the request it sends.
\set ON_ERROR_STOP 1

-- no Vault (or no token in it): off, nothing sent
do $$ begin
  assert public.pipeline_dispatch('prekick-odds.yml') is null, 'sent without a token';
end $$;

-- only the two pipeline workflows
do $$ begin
  perform public.pipeline_dispatch('release.yml');
  raise exception 'release.yml was accepted';
exception when raise_exception then
  assert sqlerrm like 'unknown workflow%', sqlerrm;
end $$;

-- nobody but the database owner (pg_cron's jobs) may call it
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    assert not has_function_privilege(r, 'public.pipeline_dispatch(text)', 'execute'), r || ' may call pipeline_dispatch';
  end loop;
end $$;

-- with stand-ins for Vault and pg_net: the request GitHub's "run workflow" endpoint expects
create schema vault;
create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
create schema net;
create table net.sent (id bigserial primary key, url text, body jsonb, headers jsonb, timeout_milliseconds int);
create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint
language sql as $$ insert into net.sent (url, body, headers, timeout_milliseconds) values (url, body, headers, timeout_milliseconds) returning id $$;

insert into vault.decrypted_secrets values ('mk_github_dispatch_token', 'off'), ('mk_github_repo', 'owner/repo');
do $$ begin
  assert public.pipeline_dispatch('prekick-odds.yml') is null, '''off'' (the secret was removed) must turn it off';
end $$;

update vault.decrypted_secrets set decrypted_secret = 'github_pat_test' where name = 'mk_github_dispatch_token';
update vault.decrypted_secrets set decrypted_secret = 'owner/repo/../../x' where name = 'mk_github_repo';
do $$ begin
  assert public.pipeline_dispatch('prekick-odds.yml') is null, 'a malformed repository name must not be used in the URL';
end $$;

update vault.decrypted_secrets set decrypted_secret = 'owner/repo' where name = 'mk_github_repo';
do $$
declare s record;
begin
  assert public.pipeline_dispatch('data-pipeline.yml') is not null;
  select * into s from net.sent order by id desc limit 1;
  assert s.url = 'https://api.github.com/repos/owner/repo/actions/workflows/data-pipeline.yml/dispatches', s.url;
  assert s.body = '{"ref": "main"}'::jsonb, s.body::text;
  assert s.headers ->> 'Authorization' = 'Bearer github_pat_test';
  assert s.headers ->> 'Accept' = 'application/vnd.github+json' and s.headers ? 'User-Agent' and s.headers ? 'X-GitHub-Api-Version';
  assert (select count(*) from net.sent) = 1, 'sent more than once';
end $$;

set client_min_messages = warning;
drop schema net cascade;
drop schema vault cascade;
\echo pipeline timer tests passed
