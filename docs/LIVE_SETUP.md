# Live leagues and server alerts: setting up the server

Live leagues and server alerts need a small server. MK Sports uses a free Supabase project in your own account,
set up and updated by GitHub Actions. Until it's set up, the app works exactly as before (link leagues, on-phone
alerts) and none of the live features appear.

Everything below uses free plans. Nothing here needs a payment card, and nothing should be upgraded.

## What it gives you

| Feature | Android | iPhone web app and browsers |
|---|---|---|
| **Live league tables** (no more Share & update) | ✓ | ✓ |
| **Friends' league alerts:** someone overtakes you, last week's awards on Monday, a Friday reminder when your mates have picked and you haven't | ✓ (needs the Firebase step) | ✓ |
| **Kick-off reminders** (about 30 minutes before) | already on the phone | ✓ from the server |
| **Full-time results** for your picks | already on the phone | ✓ from the server, for the 10 football-data.org competitions below |

The server also receives the app's **crash reports** (anonymous, on unless a player turns them off in Settings ›
Privacy; README › Crash reports). Read them in the dashboard: Table editor › `app_errors`, or in the SQL editor
`select * from app_error_summary;`.

On iPhone, alerts need the web app added to the Home Screen (iOS 16.4 or newer); Safari asks for permission when
you switch them on in Settings.

Full-time results come from football-data.org's free tier, whose scores are delayed. How late they arrive is
measured once the server runs (see [Checking it works](#checking-it-works)); there is no number yet.
Competitions: Premier League, Championship, LaLiga, Serie A, Bundesliga, Ligue 1, Eredivisie, Primeira Liga,
Champions League and the World Cup. Goal alerts are not sent by the server: free data is too late for them.

## What's public and what's secret

- **Public, built into the app:** the project URL and the **publishable** key (`sb_publishable_…`). They're meant
  to be public. The database only lets each phone read and change what its own rules allow (its own card, the
  leagues it's in), and the tests in `supabase/tests/` check those rules.
- **Secret, only in GitHub secrets and the Supabase project:** the access token, the secret keys, the Web Push
  private key (made by the deploy and kept in the project's Vault), the Firebase service account, the
  football-data.org key and the pipeline timer's GitHub token (step 7). The workflows never print them.

## 1. Create the Supabase project (5 minutes)

1. Sign in at [supabase.com](https://supabase.com/dashboard) (a GitHub sign-in works) and create a **new project**
   on the **Free** plan. Any name (for example `mk-sports`). Pick the region closest to most of your players.
   Supabase asks for a database password: let it generate one and keep it somewhere safe. The workflows don't
   need it.
2. Copy the **project ref**: the 20 letters in the project's address, `https://<ref>.supabase.co` (also under
   Project Settings › General › Project ID).
3. Make a **personal access token** at [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens)
   ("Generate new token", name it `mk-sports GitHub`). The deploy changes the database, so the token must be
   allowed to **write**: a read-only token stops the deploy at its first step ("read-only transaction"). If
   Supabase lets you choose, either give it full access, or make a fine-grained token for this project with these
   permissions: `database_write`, `auth_config_write`, `project_admin_read`, `project_admin_write`,
   `api_gateway_keys_read`, `api_gateway_keys_secret_read`, `api_gateway_keys_write`, `edge_functions_read`,
   `edge_functions_write` and `edge_functions_secrets_write`. Keep it only in GitHub; you can revoke it on the same
   page at any time.

The Free plan allows two active projects per account. If you already have two, this needs one of those slots.

## 2. Add them to GitHub (2 minutes)

In the repository: **Settings › Secrets and variables › Actions**.

| Where | Name | Value |
|---|---|---|
| Secrets tab › New repository secret | `SUPABASE_ACCESS_TOKEN` | the token from step 1.3 |
| Variables tab › New repository variable | `SUPABASE_PROJECT_REF` | the 20-letter project ref |

For full-time results, also get a free key at [football-data.org](https://www.football-data.org/client/register)
and add it as the secret `FOOTBALL_DATA_ORG_KEY` (optional). The data pipeline reads the same secret and starts
using football-data.org too: their terms allow one key per application, and the pipeline and the server count as
one. Without it, everything works except full-time results from the server.

## 3. Run the deploy (3 minutes)

**Actions › supabase-deploy › Run workflow** (branch `main`).

It runs the server tests, then sets up the project: the database, anonymous sign-ins (no email or password for
players), the Web Push keys, the alerts function and its 5-minute schedule. Then it checks every part. Running it
again is safe: it only applies what's new, and the Web Push keys are made only once (browsers' subscriptions
depend on them).

At the end, the run's **Summary** shows two values:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`

## 4. Give the app the two public values (2 minutes)

Add both as repository **variables** (Variables tab, not secrets), with exactly those names and values.

Then **Actions › app-checks › Run workflow**. It rebuilds the iPhone web app with live features, commits it and
starts the data pipeline, which publishes it (about 10 minutes in all).

Live leagues then work in the web app. Android gets them in the next release (step 6).

## 5. Android alerts from the server (optional, 10 minutes)

Without this step, Android still gets live tables and keeps its on-phone kick-off and result alerts; it just
doesn't get friends' league alerts.

1. At [console.firebase.google.com](https://console.firebase.google.com), **create a project** (Google Analytics
   can be off). It stays on the free Spark plan; Cloud Messaging is free.
2. **Project settings › General › Your apps › Add app › Android.** Package name: `app.predictpro.mobile`.
   Register it, **download `google-services.json`** and skip the remaining steps.
3. **Project settings › Service accounts › Generate new private key.** This downloads a JSON file that lets its
   holder send notifications for the project: treat it like a password.
4. Under **Project settings › Cloud Messaging**, check that "Firebase Cloud Messaging API (V1)" says Enabled.
5. Add two GitHub secrets, pasting each file's whole content:

   | Secret | Content |
   |---|---|
   | `GOOGLE_SERVICES_JSON` | `google-services.json` (it ends up inside the APK, so it isn't truly secret, but a secret keeps it out of the repository) |
   | `FCM_SERVICE_ACCOUNT` | the service account JSON from step 3 |

6. Run **supabase-deploy** again, so the function gets `FCM_SERVICE_ACCOUNT`. The check should say
   `"android": "ok"`. Then delete the downloaded service account file from your computer.

## 6. Release Android

Live settings and Firebase are built into the APK, so Android needs a new release after steps 4 and 5: bump the
version and run the **release** workflow as usual. Phones then pick up the update notice.

## 7. The pipeline timer (optional, 5 minutes)

GitHub starts this repository's scheduled workflows hours late, and skips more than half of them: from 25 November
to 5 December 2026, 16 of the data pipeline's 41 six-hourly slots ran, 83 to 213 minutes late, and the
pre-kick-off odds check ran twice in its first 40 half-hourly slots (22:17 UTC on 4 December to 18:15 on 5 December). A workflow started with "Run workflow" starts within
about a minute. The pipeline timer has the server's scheduler (pg_cron, which already runs the alerts) start
**prekick-odds** at :11 and :41 every hour and **data-pipeline** at 00:17, 06:17, 12:17 and 18:17 UTC, which are
the times those workflows are meant to run. GitHub's own schedule stays on as a fallback. A late scheduled start of
data-pipeline does nothing if its slot was already covered, so nothing is downloaded twice.

It needs a GitHub token that may start this repository's workflows, and nothing more:

1. On GitHub: your picture › **Settings › Developer settings › Personal access tokens › Fine-grained tokens ›
   Generate new token.**
   - Name: `MK Sports pipeline timer`. Expiration: your choice (GitHub suggests a limit; a year is fine).
   - Repository access: **Only select repositories** › `mk-sports`.
   - Permissions › Repository permissions › **Actions: Read and write.** Leave everything else at No access
     (GitHub adds Metadata: Read-only itself).
   - Generate, and copy the token (`github_pat_…`).
2. In this repository: **Settings › Secrets and variables › Actions › Secrets tab › New repository secret.**
   Name `PIPELINE_DISPATCH_TOKEN`, value: the token.
3. **Actions › supabase-deploy › Run workflow.** Its Summary should say `Pipeline timer (…): ok`.

Within half an hour, **Actions › prekick-odds** shows runs started by "workflow_dispatch" at :11 and :41.

- **Where the token lives:** in this repository's secrets and in the Supabase project's Vault. pg_cron reads it
  there to call GitHub; it is never printed, and no app or phone can reach it (only the database owner may run the
  function that uses it, which can start only those two workflows, on `main`).
- **What it can do if it leaks:** start, cancel or re-run this repository's workflows and delete their runs and
  caches. It can't read or change code, secrets or settings. Revoke it on the same GitHub page.
- **When it expires:** the workflows fall back to GitHub's schedule, and each data-pipeline run warns "The pipeline
  timer hasn't started prekick-odds in 3 hours". Make a new token, replace the secret, run supabase-deploy.
- **Turning it off:** delete the `PIPELINE_DISPATCH_TOKEN` secret and run supabase-deploy (the summary says
  `off`), then revoke the token on GitHub.

## If the deploy fails

Open the failed run and the step with the red cross. The last lines say what Supabase refused and what to do.

- **"read-only transaction"** (with `database role: supabase_read_only_user` in the Diagnosis lines above it) or
  **HTTP 401/403:** the access token can't make changes. Make a new token as in
  step 1.3, put it in the `SUPABASE_ACCESS_TOKEN` secret (Secrets tab › the secret's pencil icon), and run the
  workflow again.
- **"read-only mode":** the project itself is read-only, which Supabase does when the database disk is full.
- A failed run leaves nothing half-done that matters: each database change is applied together with its record,
  so the next run carries on from where this one stopped.

## Checking it works

The **supabase-deploy** Summary shows the check:

```json
{ "database": "ok", "web_push": "ok", "android": "ok", "results": "ok",
  "result_lag": { "matches": 0, "median_minutes_after_kickoff": null, "p90_minutes_after_kickoff": null } }
```

- `android: "FCM_SERVICE_ACCOUNT not set"` and `results: "FOOTBALL_DATA_ORG_KEY not set"` are expected until those
  secrets exist.
- `result_lag` measures football-data.org's delay: for every match a result alert was due for, how many minutes
  after kick-off the final score first appeared. It fills up once people use full-time alerts. Two limits: the
  server looks every 5 minutes, and only from 100 minutes after kick-off, so the figures are rounded up to the
  next look and can't show anything earlier than 100 minutes. Run supabase-deploy again any time to see the latest
  numbers.

In the Supabase dashboard: **Edge Functions › alerts › Logs** shows each 5-minute run (what was due and sent),
and the dashboard's Cron page (under Integrations) lists the `mk-alerts` job, and the pipeline timer's
`mk-prekick-odds` and `mk-data-pipeline` (they do nothing until step 7's token is stored).

In the app: **Settings › Live leagues & server alerts** appears, and Private leagues offers "Live table" when you
create a league. With an alert switched on, **Send me a test alert** there should bring "MK Sports test alert ✅"
within about 5 minutes, even with the app closed.

## Free plan limits

- **Edge Function calls:** the schedule uses about 8,640 a month (every 5 minutes); the Free plan includes
  500,000.
- **Pausing:** Supabase pauses a Free project after a week with too little activity. The 5-minute job uses the
  database, and the data pipeline also reads from it every 6 hours, which should keep it awake. If it ever pauses,
  restore it from the dashboard; phones keep their leagues meanwhile and catch up afterwards.
- **The pipeline timer:** 52 small requests a day from the database to GitHub (no Edge Function calls). GitHub
  Actions minutes are free for public repositories; the pre-kick-off check takes about 20 seconds when nothing is
  due.
- **Crash reports:** at most 10,000 rows (and 300 new kinds of error an hour), kept 30 days. That is about 50 MB
  if every row had the longest message and stack allowed (the Free plan's database holds 500 MB); real reports
  are a fraction of that.
- **football-data.org:** 10 calls a minute on the free tier, shared with the data pipeline. The server makes at
  most one call per 5-minute run, and only when a result is due. A refused call is retried at the next run.

## Turning it off

- **A player:** Settings › Live leagues & server alerts › **Delete my data from the server.** Their leagues stay
  on the phone as link leagues.
- **Everyone:** delete the two repository variables and rebuild (app-checks for the web app, a release for
  Android). The live features disappear from new builds. To remove the data too, delete the Supabase project.

## For developers

- Database: `supabase/migrations/` (tables, row-level security, the app's functions and the alerts job's
  functions). Tests: `supabase/tests/run.sh` and the
  alerts rehearsal, `npm run rehearse` in `supabase/` (both need a PostgreSQL server; see the files).
- Alerts function: `supabase/functions/alerts/` and `supabase/functions/_shared/`. Tests:
  `cd supabase && npm ci && npm test`.
- Deploy: `supabase/deploy/deploy.mjs` (Management API, no database password), tested against a fake API in
  `supabase/tests/deploy.test.mjs`.
- Pipeline timer: `supabase/migrations/20261205000000_pipeline_timer.sql` (`pipeline_dispatch`), scheduled by
  `deploy.mjs finish` with the workflows' own cron lines (a test checks they match); the guard against a late
  duplicate start is the `slot` job in `.github/workflows/data-pipeline.yml`.
- App: `mobile/src/live/` (client, sync, push, watch list), with tests against a fake Supabase.
