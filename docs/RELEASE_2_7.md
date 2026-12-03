# MK Sports 2.7: updates, data checks, automation

## Update notice (Android)

- **Why:** the Android app is installed from the download page, so until now nobody heard about new versions unless told.
- **How it works:** the app asks GitHub for the latest published release, at most every 12 hours.
  - When that release is newer, Home shows "MK Sports 2.8.0 is out".
  - **Update** downloads the release's `MKSports.apk`, to install over the current version. Picks, points and leagues stay.
  - **Later** hides that version, and the next one shows again.
- **Settings:** shows the app version, and a tap checks again.
- **Safe behaviour:**
  - drafts and pre-releases never count;
  - an older release never shows (GitHub's latest is still 2.3.0);
  - a release without the APK attached sends people to the download page instead;
  - if GitHub can't be reached, the app keeps what it knew.
- **Only from 2.7 on:** people on 2.6 or earlier need this one update by hand first.
- **Elsewhere:** the iPhone web app updates itself, and store versions are updated by the stores.
- **Code:** `src/data/update.ts`, `src/components/update.tsx`, with 4 tests.

## A warning when ESPN's data changes shape

- **The risk:** ESPN's feeds are unofficial and could change any day. The app would then quietly show empty lists.
- **On every phone:** each response for the team sports is now checked as it arrives: scoreboards, match summaries, league tables and team lists. Tennis and F1 have their own readers.
  - If a feed arrives in a shape the app can't read, Home and Scores say so.
  - **Report it** opens an email the user can read before sending. It holds only the app version, the platform and the failed checks.
  - Nothing is sent automatically, and the privacy policy says so.
- **For developers:** `npm run espn-check` runs the same checks on about a dozen live responses, and exits with an error if a feed changed.
  - It is run by hand before releases, and is deliberately not scheduled.
  - A scheduled server check would be the project fetching ESPN automatically, which ESPN's terms (and the project's rule) rule out.
  - First run, 30 Nov 2026: all 12 responses read as expected.
- **Tests:** saved real responses from four sports (football, NBA, NFL, NHL) must be read in full. Deliberately broken copies must be flagged and must clear once the normal shape returns.
- **No false alarms (checked):** with live data, the warning stayed hidden on Home, on the Scores tab for all five team sports, and on the league table.
- **Code:** `src/data/feedhealth.ts`, `src/components/feedhealth.tsx`, `scripts/espn-check.ts`.

## GitHub Actions

- **`app-checks`:** on every change to the app, the pipeline or the engine, GitHub runs:
  - the app's tests (116), type check and lint;
  - the pipeline and engine tests.

  After a change to the app on `main`, it also rebuilds the iPhone web app and commits it, so the site never runs old code.
- **`release`:** one click (Actions › release › Run workflow), or a `v*` tag.
  - It builds the APK for the version in `app.json` and checks its version and its certificate.
  - It checks that the certificate is the release key's, the same key as every earlier version, so phones accept it as an update.
  - It publishes the release with `docs/github-release/<version>.md` and the APK's SHA-256.
  - It needs the signing key as four repository secrets, which the owner adds.
  - **Dry run** builds and checks everything with a throwaway key and publishes nothing.

## Checks

- **App tests:** 116 passed (8 new); type check passes; lint 0 errors.
- **On GitHub, first runs (30 Nov 2026):**
  - `app-checks` passed, all three jobs: app, Python and the web app rebuild.
  - GitHub's web app build matched the local build exactly (build `1fa3e486de0f`), so it had nothing to commit. Builds are reproducible.
  - A `release` **dry run** built the 2.7.0 APK on GitHub in 18 minutes, and the version check passed.
    - It was signed with the throwaway debug key, as a dry run should be, and nothing was published.
    - **After the owner added the signing-key secrets (3 Dec 2026):** a second dry run built 2.7.0 on GitHub and signed it with the release key. The certificate matched (`560728f4…`); nothing was published, and no copy was kept.
    - **Still to come:** the first real publish, with the next version.
- **In a browser:**
  - the update card, with a stand-in newer release;
  - the Settings row;
  - the data warning, with a deliberately broken ESPN scoreboard;
  - no warning and no card with live data.

  For the preview only, the update card was switched on in the web build; it's Android-only in the app.
