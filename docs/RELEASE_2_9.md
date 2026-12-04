# MK Sports 2.9: live leagues and server alerts

Private leagues used to update only when members shared a link. In 2.9 a league can be **live**: its table is kept
on MK Sports' server and updates by itself. The same server sends alerts that arrive with the app closed. It runs
on a free Supabase project in the owner's account, set up and updated by a GitHub workflow
([LIVE_SETUP.md](LIVE_SETUP.md)). No paid service is used.

## Live leagues

- **Creating:** the **Live table** switch is on by default when you create a league. **Make it live** turns an
  existing link league into a live one (same code).
- **Turning it on:** the first time, the app explains what the server keeps and asks. Nothing is sent before that.
- **No sign-in:** the phone gets a random, anonymous account. No email, phone number or password.
- **Joining:** with the link or the 6-character code.
- **Older versions:** friends on 2.8 or earlier join with the link as before. Their points appear when they share it.
  A live league's link says "the table updates by itself".
- **Syncing:** cards sync when the app opens and every few minutes while it's open. The table shows when it last
  updated.
- **Limits:** 40 members per league, 30 leagues per player.
- **Fair play:** points come from each phone, so a determined person could still fake them. It's a friendly game
  with no prizes.

## Server alerts

Settings › **Live leagues & server alerts**:

| Alert | Android | iPhone web app and browsers |
|---|---|---|
| **Friends' league alerts:** someone overtakes you; last week's awards on Monday morning; a Friday nudge when friends have made weekend picks and you haven't | ✓ (Firebase Cloud Messaging) | ✓ (Web Push) |
| **Kick-off reminders** (about 30 minutes before) | from the app itself, as before | ✓ from the server |
| **Full-time results** for your picks | from the app itself, as before | ✓ from the server |

- **Send me a test alert:** the server sends "MK Sports test alert ✅" to every device you turned server alerts on
  for, within about 5 minutes. At most one request a minute.
- **iPhone:** alerts need the web app on the Home Screen (iOS 16.4 or newer). Safari asks for permission when you
  switch an alert on.
- **Full-time results** come from football-data.org's free tier: the Premier League, Championship, LaLiga, Serie A,
  Bundesliga, Ligue 1, Eredivisie, Primeira Liga, Champions League and World Cup. Its scores are delayed. The server
  records how long after kick-off each final score appeared; there aren't enough matches yet to report a figure.
- **No goal alerts from the server:** free data is too late for them.

## Your data

- **Kept on the server:** the random ID, your score card (name, avatar, points, correct picks, streak), the live
  leagues you're in, your picks for the next 8 days (and the matches you follow, with match alerts on), your push
  address and alert choices, and a short record of alerts sent.
- **Removed automatically:** past matches after a day, the alert record after 30 days, push addresses unused for
  120 days, test alert requests after a day.
- **Delete my data from the server** (in the same Settings section) removes all of it. Your leagues stay on the
  phone as link leagues. **Settings › Privacy › Delete my data** removes it too.
- The [privacy policy](https://dynohunter3.github.io/mk-sports/privacy.html) has the details.

## iPhone web app fixes (already live)

- **Creating a live league no longer says "Could not create the league".** Safari opens the share sheet only
  straight after a tap, and creating a live league waits for the server. The new league now gets a card with its own
  **Invite friends** button.
- **Closing the share sheet** no longer shows "Could not create the link".
- **A share sheet that won't open** is no longer reported as a failure: the invite is copied where the browser
  allows it, or the app gives the code.

## For the owner

- **Set-up:** [LIVE_SETUP.md](LIVE_SETUP.md). A Supabase project, an access token with write access, the
  supabase-deploy workflow, two public values for the app builds, and optionally Firebase (Android alerts) and a
  football-data.org key (results).
- **supabase-deploy** runs the server tests on every change, and updates the project from `main`. Its log shows
  each part's check (database, Web Push, Android, results).
- **app-checks** now starts the data pipeline after it rebuilds the web app, so the new build is published straight
  away.
- **Free plan use:** the alerts job runs every 5 minutes, about 8,640 calls a month (the plan includes 500,000). The
  data pipeline reads from the server every 6 hours so a quiet week doesn't pause the project.

## Checks

- **App:** 136 tests (new: live leagues against a fake Supabase with two phones, sessions, delete my data, test
  alerts); type check passes; lint 0 errors.
- **Server:**
  - **Database tests on a real PostgreSQL:** who may read and change what, every alert query, and test alerts.
  - **19 alerts-function tests:** Web Push encryption checked against another library, football-data.org matching,
    whole runs with fake services, test alerts, and the weekly awards matching the app's on 2,000 random leagues.
  - **3 deploy-script tests.**
- **On the real project** (4 Dec 2026): both database changes applied; the function deployed; the check reports the
  database, Web Push, Android (Firebase token) and results (football-data.org) all ok.
- **In a browser:** the iPhone share-sheet problem reproduced and fixed; Settings: turning on friends' league alerts
  and sending a test alert, with stand-ins for the push service and the server.
- **On phones** (4 Dec 2026):
  - live league creation worked on an iPhone (before the share fix);
  - after the release, **Send me a test alert** arrived on an Android phone (2.9.0, Firebase) and on an iPhone (the
    Home Screen web app, Web Push).
- **Not confirmed yet:**
  - the real alerts (overtakes, Monday awards, Friday nudges, kick-off and full-time alerts) in use;
  - how late football-data.org's free scores are.

## 2.9.1 (4 Dec 2026)

- **Player photos:** names with letters that have no plain-letter form (ı, ø, æ, œ, ð, đ, þ, ł, ß, ħ) are now
  spelt out before matching, so Bayındır matches Bayindir and Mæhle matches Maehle. Before, those letters were
  dropped and the two spellings never matched. Measured on the squads of 14 leagues (8,597 players): 8 more players
  match (2,349 to 2,357), each the right person; no existing match changed. The pipeline's copy of the matcher
  changed the same way, and both give the same result for all 18,791 names in the squads and the photo index.
- **Checks:** 137 app tests and 88 pipeline tests (new: the same name cases on both sides); type check passes; lint
  0 errors.
- The iPhone web app got this fix straight away; Android gets it with 2.9.1.
