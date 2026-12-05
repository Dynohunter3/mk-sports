-- The pipeline timer: on-time starts for the data pipeline's two GitHub workflows (docs/LIVE_SETUP.md, step 7).
--
-- GitHub starts this repository's scheduled workflows 1.5 to 3.5 hours late and skips more than half of them
-- (docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md, follow-up), so most pre-kick-off odds slots are missed. A "run workflow"
-- request (workflow_dispatch) starts within about a minute. pg_cron, which already runs the alerts job, sends those
-- requests on the workflows' own schedules (deploy.mjs, finish).
--
-- It does nothing until the deploy workflow stores a GitHub token in Vault as mk_github_dispatch_token (from the
-- PIPELINE_DISPATCH_TOKEN Actions secret; 'off' once the secret is removed): a fine-grained token for this one
-- repository with only "Actions: read and write". The token stays in Vault; only the database owner (pg_cron's jobs)
-- may call this function, and it can start only these two workflows, on main.
create function public.pipeline_dispatch(p_workflow text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  tok text;
  repo text;
  req bigint;
begin
  if p_workflow is null or p_workflow not in ('prekick-odds.yml', 'data-pipeline.yml') then
    raise exception 'unknown workflow: %', p_workflow;
  end if;
  begin
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into tok using 'mk_github_dispatch_token';
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into repo using 'mk_github_repo';
  exception when others then
    tok := null;
  end;
  if coalesce(tok, '') in ('', 'off') or coalesce(repo, '') !~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' then
    return null; -- off: no token stored, or the secret was removed
  end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 15000)' into req
    using 'https://api.github.com/repos/' || repo || '/actions/workflows/' || p_workflow || '/dispatches',
          jsonb_build_object('ref', 'main'),
          jsonb_build_object('Authorization', 'Bearer ' || tok, 'Accept', 'application/vnd.github+json',
                             'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'mk-sports-pipeline-timer',
                             'Content-Type', 'application/json');
  return req;
end;
$$;

revoke execute on function public.pipeline_dispatch(text) from public, anon, authenticated, service_role;
