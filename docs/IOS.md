# MK Sports on iPhone

There are two routes, and both are set up:

| | Web app (live now) | iPhone app (ready to build) |
|---|---|---|
| **How people get it** | Safari: dynohunter3.github.io/mk-sports/app, then Share › Add to Home Screen | TestFlight link, then the App Store |
| **Cost** | Free | Apple Developer Program, $99 a year. Expo's cloud builds are free for up to 15 iPhone builds a month. |
| **Match alerts** | No | Yes: kick-off alerts and reminders at the exact time; goals when iOS lets the app check in the background |
| **Home-screen widget** | No | Not yet (an iOS widget needs a separate Swift extension) |
| **Works offline** | Yes, with the last data | Yes |
| **App Store review** | None | Yes (see the risks below) |

## The web app

- **Address:** https://dynohunter3.github.io/mk-sports/app/ (the download page has an "Open on iPhone" button).
- **Built from the same code as the Android app** with `mobile/scripts/build-web.sh`, which writes into `pages/app/`. The data pipeline publishes `pages/` on GitHub Pages with every run, so a rebuilt web app goes live with the next run after it is pushed.
- **What makes it work on iPhone:**
  - **Storage:** IndexedDB (`src/lib/asyncstore.web.ts`). Safari's localStorage holds about 5 MB, and the app's data reached 4.5 MB in a couple of minutes.
  - **Offline:** a service worker (`public/sw.js`) keeps every file of the app, so it opens without a connection.
  - **Installing:** a web manifest and iPhone icons, so it installs to the home screen and runs full screen.
  - **Status bar:** it follows the light or dark theme.
  - **Opening frame:** the same as the opening animation.
  - **Links:** a link to any screen works, through `pages/404.html`. League invite links (`l.html`) open the web app on iPhone and show the league code.
- **iPhone quirk:** a home-screen web app keeps its data apart from Safari. Someone who added it to the home screen should use it from there; the league page tells them to join with the code.

## The iPhone app: what you need to do

1. **Join the Apple Developer Program** ($99 a year) at developer.apple.com/programs. You need an Apple ID with two-factor authentication. Approval can take up to 48 hours.
2. **Create a free Expo account** at expo.dev. Its cloud computers build the iPhone app, so no Mac is needed.
3. **In App Store Connect** (appstoreconnect.apple.com):
   - **Create the app:** My Apps › + › New App, with:
     - name **MK Sports** (it must be free on the App Store; if not, try "MK Sports: Scores & Picks");
     - platform iOS;
     - bundle ID **app.predictpro.mobile**, the same as the Android app (register it under Certificates, Identifiers & Profiles if it isn't offered);
     - any SKU, for example `mksports`.
   - **Create an API key:** Users and Access › Integrations › App Store Connect API › Team Keys › +, with the role **App Manager**.
   - **Note** the Issuer ID and Key ID, and download the `.p8` file. It can be downloaded only once.
4. **On expo.dev:**
   - create an access token: Account settings › Access tokens;
   - after I've linked the project, upload the API key under the project's Credentials › iOS. Your Apple password is never needed.
5. **Tell me when that's done.** I'll then do three things:
   - ask for the Expo token through the secure form (never paste it in chat);
   - ask to allow Expo's servers in this environment's network settings;
   - run the build and the upload to TestFlight.

## After the first build

- **TestFlight:**
  - **Internal testers:** Apple processes each build in about 15–30 minutes. Then up to 100 people you add in App Store Connect can install it.
  - **Public link:** for up to 10,000 people, after a short beta review (usually about a day).
- **App Store listing:**
  - screenshots for the 6.9-inch iPhone size (I can make these);
  - a description and keywords;
  - support URL: the download page;
  - privacy policy: https://dynohunter3.github.io/mk-sports/privacy.html;
  - privacy details: **Data Not Collected**;
  - the age-rating questionnaire.

## App Store review: the honest risks

- **Data and logos (guideline 5.2):**
  - **The risk:** the app shows ESPN's scores, news and team logos without a licence. Apple can reject apps that use other companies' content or trademarks without permission. Android sideloading never faced this check.
  - **If that happens:**
    - hide ESPN's team logos in the iPhone build and show the initials crests the app already has;
    - credit the data sources;
    - in the end, a licensed data provider would be needed, which costs money (I'd ask first).
- **Gambling (5.3):** this should be fine. No real money, no odds and no prizes, and the disclaimers stay.
- **Sign in with Apple:** not needed. The released app has no sign-in at all.

## iPhone-specific behaviour already in the code

- **Alerts:**
  - kick-off alerts and reminders are scheduled at the exact time;
  - at most 60 alerts are scheduled at once, the soonest first (`IOS_SCHEDULE_BUDGET`), because iOS keeps only 64;
  - goals and full time are checked while the app is open, and in the background when iOS allows, so they can arrive late. Settings says so.
- **Android-only features are hidden:** live tracking, exact alarms, the battery helper and the widget.
- **Backups:** Settings explains that iCloud Backup covers the app, and that a backup file is the sure way.
- **iPhone only:** `supportsTablet: false`, so the app runs on iPad in iPhone mode. Proper iPad layouts and iPad screenshots can come later.
- **Export compliance:** `usesNonExemptEncryption: false`, so App Store Connect won't ask about it for each build.
- **Checked:** `npx expo prebuild --platform ios` generates the Xcode project here without errors. It sets:
  - iPhone only, iOS 16.4 or newer;
  - background refresh;
  - the `mksports://` link scheme;
  - the same navy launch screen the opening animation starts from.

  Compiling it needs Expo's cloud build, or a Mac.
