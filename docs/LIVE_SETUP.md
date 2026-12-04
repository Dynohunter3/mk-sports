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
  private key (made by the deploy and kept in the project's Vault), the Firebase service account and the
  football-data.org key. The workflows never print them.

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
and the dashboard's Cron page (under Integrations) lists the `mk-alerts` job.

In the app: **Settings › Live leagues & server alerts** appears, and Private leagues offers "Live table" when you
create a league. With an alert switched on, **Send me a test alert** there should bring "MK Sports test alert ✅"
within about 5 minutes, even with the app closed.

## Free plan limits

- **Edge Function calls:** the schedule uses about 8,640 a month (every 5 minutes); the Free plan includes
  500,000.
- **Pausing:** Supabase pauses a Free project after a week with too little activity. The 5-minute job uses the
  database, and the data pipeline also reads from it every 6 hours, which should keep it awake. If it ever pauses,
  restore it from the dashboard; phones keep their leagues meanwhile and catch up afterwards.
- **football-data.org:** 10 calls a minute on the free tier, shared with the data pipeline. The server makes at
  most one call per 5-minute run, and only when a result is due. A refused call is retried at the next run.

## Turning it off

- **A player:** Settings › Live leagues & server alerts › **Delete my data from the server.** Their leagues stay
  on the phone as link leagues.
- **Everyone:** delete the two repository variables and rebuild (app-checks for the web app, a release for
  Android). The live features disappear from new builds. To remove the data too, delete the Supabase project.

## For developers

- Database: `supabase/migrations/` (tables, row-level security, the app's functions and the alerts job's
  functions). Tests: `supabase/tests/run.sh` (needs a PostgreSQL server; see the file).
- Alerts function: `supabase/functions/alerts/` and `supabase/functions/_shared/`. Tests:
  `cd supabase && npm ci && npm test`.
- Deploy: `supabase/deploy/deploy.mjs` (Management API, no database password), tested against a fake API in
  `supabase/tests/deploy.test.mjs`.
- App: `mobile/src/live/` (client, sync, push, watch list), with tests against a fake Supabase.
