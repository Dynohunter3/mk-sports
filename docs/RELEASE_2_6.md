# MK Sports 2.6: iPhone

Full details of both iPhone routes and the owner's steps: [IOS.md](IOS.md).

## The iPhone web app (free, live now)

- **Where:** https://dynohunter3.github.io/mk-sports/app/. The download page has an **Open on iPhone** button, shown first on iPhones.
- **Install:** in Safari, Share › Add to Home Screen. It then opens full screen from its own icon, like an app.
- **Same app:** built from the same code as the Android app, so it has the same screens, data, game, leagues, opening animation and light and dark mode.
- **Not yet:** no match alerts and no home-screen widget. A web app can't send alerts without a push server.

**What was needed to make it work properly on iPhone:**
- **Storage:** the web build keeps its data in **IndexedDB**.
  - Safari's localStorage holds about 5 MB, and the app's data reached 4.5 MB after a couple of minutes of use, so saving would have started failing.
  - Measured in Safari's engine (WebKit 26.6): after a minute of use, 42 entries and about 4.4 MB sit in IndexedDB, and nothing in localStorage.
- **Offline start:** a service worker caches every file of the app (59 files).
  - The first version cached only the page, so an offline start stuck on the splash. Found in testing and fixed.
  - Measured in Chromium: offline, the app opens with its saved data and shows "You're offline". WebKit's test driver can't reload while offline, so that check ran in Chromium.
- **Installs properly:**
  - a web manifest and iPhone home-screen icons;
  - the status bar takes the light or dark theme's colour;
  - while the app loads, the page shows the first frame of the opening animation.
- **Links to any screen work:**
  - GitHub Pages sends unknown paths to a new `404.html`, which hands the path back to the app;
  - tested: `/mk-sports/app/predictions` opens Predictions;
  - an unknown match shows "Match unavailable".
- **League invites:**
  - on iPhone, `l.html` opens the league in the web app, and also shows the league code;
  - the code matters because a home-screen web app keeps its data apart from Safari;
  - tested: an invite link joined "Lusaka Legends" in the web app.
- **Smaller download:** 5.2 MB instead of 7.6 MB. Unused icon fonts are left out.

## The native iPhone app (ready to build)

- **Configured:**
  - iPhone-only;
  - iOS 16.4 or newer;
  - background refresh;
  - the `mksports://` link scheme;
  - no export-compliance prompt;
  - the same launch screen the opening animation starts from.
- **Generates cleanly:** `expo prebuild --platform ios` builds the Xcode project here without errors.
- **Builds in the cloud:** `eas.json` is set up for Expo's cloud builds, so no Mac is needed.
- **iOS alert limit:** iOS keeps only 64 scheduled notifications, so the app schedules at most 60, the soonest of each kind, with a test.
- **Settings wording:** it says that on iPhone, goals and full time are checked while the app is open and when iOS allows in the background.
- **Blocked on the owner:**
  - the Apple Developer Program ($99 a year);
  - a free Expo account.

  IOS.md has the steps.

## For both

- **Privacy policy** at https://dynohunter3.github.io/mk-sports/privacy.html (the App Store needs one). It says, accurately:
  - no accounts, ads or tracking;
  - data stays on the phone;
  - the only services contacted are ESPN and GitHub.

  It's linked from Settings › Privacy and from the download page.
- **Wording for Android and iPhone:**
  - "Share MK Sports" and the share cards now say "Free on Android and iPhone";
  - the notification and backup texts match each platform (Google backup, iCloud Backup, or "kept in this browser").

## Checks

- **App tests:** 108 passed (one new: the iOS alert limit); type check passes; lint 0 errors.
- **Safari's engine (WebKit 26.6, iPhone size):**
  - the opening animation;
  - Home with live data;
  - the deep link;
  - IndexedDB storage;
  - the service worker;
  - the theme colour;
  - the download page;
  - a league invite;
  - Settings;
  - the privacy page.
- **Chromium:** the offline start.
- **On the live site** (dynohunter3.github.io/mk-sports/app), after a fix:
  - **The problem:** the first publish left out the app's fonts. The repository ignores folders named `node_modules` and `build`, and the web build puts its fonts in such folders. Icons showed as empty boxes, and the offline cache couldn't install.
  - **Fixed:**
    - those files are committed now;
    - the build script refuses to finish if git would leave any file out;
    - the offline cache now installs even if a single file is missing.
  - **Re-checked live:** all 23 asset files load. In WebKit, all four fonts load, the service worker is active with 60 files cached, and the app opens offline (Chromium).
- **Not tested:** on a real iPhone, including Add to Home Screen, which can't be automated. Worth a try in Safari on your phone.
