# MK Sports

**Live scores, AI football predictions that show their working, and a free game where your calls take on the AI.**

MK Sports is an Android app for football fans, with basketball, American football, ice hockey, baseball, tennis, Formula 1 and cricket as well. It has:
- live scores and a full match centre;
- league tables, stats and news;
- AI predictions with a measured track record;
- a free pick game with levels, badges and private leagues for friends.

Every competition appears in its own colours and every team with its real crest.

> **Responsible use.** Predictions are for information and entertainment only and are **not betting advice**. No outcome is guaranteed.
> - The game is free to play: no real-money stakes, entry fees or prizes.
> - MK Sports never shows bookmaker odds.
> - If gambling is affecting you or someone you know, seek support from a local responsible-gambling organisation.

| | |
|---|---|
| **Download page** | https://dynohunter3.github.io/mk-sports/ |
| **Current version** | 2.25.0 (Android 7.0 or newer; iPhone web app at dynohunter3.github.io/mk-sports/app) |
| **Privacy policy** | https://dynohunter3.github.io/mk-sports/privacy.html |
| **Contact** | [Mksportz26@gmail.com](mailto:Mksportz26@gmail.com) · call +260 97 322 0276 · WhatsApp +260 76 050 8803 |

---

## Contents

1. [Get the app](#1-get-the-app)
2. [What's in the app](#2-whats-in-the-app)
3. [The game: Quick Picks, points, levels and badges](#3-the-game-quick-picks-points-levels-and-badges)
4. [Private leagues](#4-private-leagues)
5. [Your profile and your data](#5-your-profile-and-your-data)
6. [Notifications](#6-notifications)
7. [AI predictions](#7-ai-predictions)
8. [How accurate the predictions are](#8-how-accurate-the-predictions-are)
9. [Match data, expected goals and player photos](#9-match-data-expected-goals-and-player-photos)
10. [Competitions covered](#10-competitions-covered)
11. [The data pipeline](#11-the-data-pipeline)
12. [Data sources and their terms](#12-data-sources-and-their-terms)
13. [For developers](#13-for-developers)
14. [Version history](#14-version-history)
15. [Known limitations](#15-known-limitations)
16. [Documentation](#16-documentation)

---

## 1. Get the app

**iPhone (web app, since 2.6):**
1. In Safari, open https://dynohunter3.github.io/mk-sports/app/ (or tap **Open on iPhone** on the download page).
2. Tap **Share**, then **Add to Home Screen**, and open MK Sports from there.

It's the same app, built for the browser:
- **Same:** live scores, predictions, Quick Picks, leagues, light and dark mode;
- **Offline:** it opens with your last data;
- **Missing for now:** match alerts and the widget.

A native iPhone app is ready to build once the owner joins the Apple Developer Program: see [docs/IOS.md](docs/IOS.md).

**Android, install:**
1. Open the [download page](https://dynohunter3.github.io/mk-sports/) on an Android phone and tap **Download for Android**.
2. Open the downloaded file. If Android asks, allow your browser to **install unknown apps**. This is how apps from outside the Play Store are installed.
3. Tap **Install**, then open MK Sports.

**Update:** install the new file over the old one. Every version since 1.0 uses the same package id (`app.predictpro.mobile`) and the same signing key, so it installs as an update: your picks, points, profile and leagues are kept.

**Requirements:**
- Android 7.0 or newer.
- A 32- or 64-bit ARM phone, which covers practically every real phone.
- iPhone: the web app above (iOS 16.4 or newer recommended).

**Sharing with friends:**
- Send them the download page, which has both Android and iPhone. In the app, use Settings > Contact us > **Share MK Sports**.
- Each phone has its own profile, picks and leagues. No account is needed.

**Publishing a new version (owner).** The download button points to `releases/latest/download/MKSports.apk` on GitHub, so it works only once a release with that file is published. Since 2.7 the app's update notice also reads the latest release.
- **Automatic (since 2.7):** GitHub › Actions › **release** › Run workflow.
  - It builds the APK for the version in `mobile/app.json` and checks that it carries the release key's certificate.
  - It publishes the release with the notes in `docs/github-release/<version>.md`, and adds the APK's SHA-256.
  - It needs the signing key as four repository secrets, listed at the top of `.github/workflows/release.yml`. They were set up on 2 Dec 2026.
  - **Dry run** builds and checks everything and publishes nothing. With the secrets it signs with the release key, as a test that they work.
- **By hand:**
  1. On GitHub, open the repository, then **Releases** > **Draft a new release**.
  2. Create a tag such as `v2.7.0` and add the release notes.
  3. Attach the APK, named exactly `MKSports.apk`, and click **Publish**.

---

## 2. What's in the app

### The five tabs

| Tab | What it does |
|---|---|
| **Home** | Search (teams, players, competitions). Your team's live, next and last match. Quick Picks, then three tiles: **My game** (your points), **Leagues** and **Survivor** (your run, marked when this week's team is still needed). The model's record. "Results are in" celebrations. The live strip, trending headlines, top predictions, coming up and latest results. League chips filter the feed and switch the screen to that competition's colours. |
| **Scores** | Any day, any sport: football, basketball, American football, ice hockey and baseball. Tennis (ATP and WTA draws with set scores), Formula 1 (race weekends with session results) and cricket (live, results and upcoming). |
| **My Team** | The favourite-team hub. A header in the team's colours with its table position, points (the win-loss record in basketball), rating and form. Then the next match with prediction, results, the table, top players, squad and team news. |
| **News** | Live matches across the top, then the latest headlines from your competitions and your team: the newest story with a picture as a large top story, the rest with a thumbnail, competition and time. Articles open in the in-app browser. |
| **Stats** | Pick a competition: a banner in its colours with the competition's emblem (from ESPN, since 2.19.0) and the season, then tabs. **Past seasons (since 2.19.0):** tap the season to pick an earlier one (football league and cup competitions, up to 20 seasons back, as far as ESPN has them) and see its final table, its results and its player stats; *Back to* returns to the current season. Where ESPN has no table for that season, the table is worked out from the season's results (3 points a win, 1 a draw) and says so, without points deductions or play-offs. Past matches are shown without predictions. **Tables (since 2.8):** each competition's own places, shown by a thin bar in the place's colour down the row's left edge next to a plain position number (since 2.20.0; a coloured position badge from 2.13, bars before that) (Champions League, Europa, Conference, promotion, play-offs, relegation, from ESPN's notes; NBA play-off and play-in lines), places gained or lost in the last 7 days, **Short / Full / Form** views, **home and away** tables, and points deductions explained. Movement, home/away and form are worked out from the season's results on the phone and shown only when they agree with the official table. **Fixtures and results** grouped by day, one centred line per match with the AI's call. **Football:** also **Forecast** (the season simulator: title, top four, promotion and relegation chances), **xG table** (who deserved what), fixtures, results and player stats (goals, assists, shots, cards, fouls, passes, saves, plus team clean sheets). **US sports:** standings and leaders. **F1:** drivers' and constructors' standings. **Tennis:** rankings. |

### Match centre

- **Header:** the score in a split of both teams' colours, with expected goals (xG) for football. The score always fits, even with large text sizes. During a live football match, a line under the score shows how far the match has gone (kick-off, half-time, 90'). The large faint "VS" behind the teams is decoration, and screen readers skip it (since 20 Dec 2026; TalkBack used to read it out).
- **Overview:**
  - the AI prediction and its call (see [section 7](#7-ai-predictions)), the goals outlook, form, head-to-head and the table;
  - **Recent form** (redesigned in 2.20.0): each team's last five matches as columns, oldest on the left, each with the date, the opponent's crest and code with (H) or (A), and the score from that team's side in a pill coloured by the result (green win, red loss, grey draw), plus the points taken from the five. **Upcoming** switches to each team's next five matches in the same competition (date, crest, kick-off time; tap one to open it). Cup and European ties in other competitions aren't included there.
  - **Team comparison** (since 2.21.0; football league matches): both teams' league season so far, side by side: league position (before kick-off only, from the table), points per game with won, drawn and lost, goals scored and conceded per game, clean sheets, xG for and against per game, and points per game at home for the home side and away for the away side. The better number in each line is bold, with a green bar. Only matches played before this one kicked off count, so a finished match shows how the teams went into it. It is worked out on the phone from the results the app already keeps and, for xG, from the match reports the xG table uses (each downloaded once and kept; with data saver on, only when you tap **Add xG**). It needs three league matches each, and isn't shown for cup ties, where the two teams' seasons are in different competitions.
  - **Team news** (injuries and suspensions) appears only where ESPN publishes them, which is the US sports. ESPN has none for football, so football matches have no Team news section (since 2.22.0; before, it only ever said nothing had been published), and the AI prediction says it doesn't account for injuries or suspensions.
  - **Match events:** each goal with its scorer ("(pen)", "(og)") and each yellow and red card with the player, home on the left and away on the right, in match order with added time (45'+2').
    - ESPN describes each match twice. The scoreboard lists goals and cards. The match summary lists goals and red cards in one place, naming the player in a different field, and yellow cards in another. The phone reads both and merges them: goals from the summary (the newer copy), cards from both, each shown once.
    - **Fixed (Dec 2026):** goals from the summary used to show only the minute, with no scorer, and the yellow cards went missing.
  - a link to the prediction's entry in the public record on GitHub;
  - a share button that makes a 9:16 card of the prediction.
- **Deserved result** (football with shot positions), for example "Arsenal won the xG 2.1–0.7 but lost 0–1":
  - Each shot is a chance to score with probability equal to its xG, which gives the chance of each result on the shots both sides had.
  - After a missed call the review says whether the chances favoured the call or the result.
- **Win probability** (football, live and finished matches): home / draw / away through the match, with goal and red-card markers and the biggest swing.
  - Worked out on the phone from the model's pre-match expected goals, scaled to the minutes left, adjusted for red cards (×0.70 for the side down to ten players, ×1.25 for its opponent) and started from the score.
  - It is a transparent estimate: tactics and injuries are not modelled.
- **Line-ups:**
  - Both teams on one pitch (redesigned in 2.8):
    - **Pitch:** a clean, flat surface in the competition's colour with thin markings.
    - **Clubs:** the home club and its formation above the pitch, the away club below.
  - **Each player:** a shirt in the colours actually worn in that match, then "number Name".
    - Small markers show the minute he went off, a card, goals and assists.
    - **Player xG** switches on each player's xG from his shots.
  - Substitutes for both sides, with who each one replaced, and the referee.
  - Tap any player for their match, season and last five games.
  - **Before kick-off** the line-ups tab says when they're due. From 90 minutes before kick-off the match page checks for them every minute until they arrive (not in Data saver mode, where pulling down checks). **Fixed in 2.22.0 (20 Dec 2026):** the page didn't refresh itself before kick-off at all, and a copy of the match data saved for another screen could be reused for up to 15 minutes, so line-ups could appear long after ESPN had them. Within two hours of kick-off the match data is now never more than a minute old. The app can still only show line-ups once ESPN has them.
  - Before kick-off nobody shows a goal, a card or a substitution, whatever numbers come with the line-up.
  - There are no 0-10 player ratings: the free data has none, and the app doesn't invent them.
- **Players** (football, live and finished matches; since 2.19.0): everyone who has been on the pitch, ranked by one number at a time: goals and assists, shots, xG, fouls won, fouls, saves or minutes. Each row shows the club, the minutes played and context such as shots on target or goals conceded; ties share a place. Players on 0 are counted under the list, not listed. Tap a player for their match.
  - The numbers are ESPN's per-player match stats (goals, assists, shots, shots on target, fouls, fouls won, offsides, saves, goals conceded, cards) and MK Sports' xG from each player's shots. Minutes come from the line-up, the substitutions, red cards and the match clock (stoppage time not counted).
  - ESPN's free data has no per-player passes, duels, touches, distance or heatmaps, so the app doesn't show them.
- **Stats:** possession, xG, shots, shots on target, corners, fouls, passes, pass accuracy, offsides, saves, cards and tackles. Also a shot map.
- **Timeline and commentary.**

### Other screens

| Screen | What it does |
|---|---|
| **Team page** (and My Team) | Next match, last result, the table, the **season forecast** ("Arsenal: 79% title chance, ▲2 since last week", every finishing place's chance, projected points) and **team strength**: the model's own rating since 2016-17 against the league average. |
| **Player page** | A shirt in the team's colours with the number, position, number, club, age, height, nation and place of birth; opened from a match, **This match** (minutes, highlights and the shot map since 2.19.0): started or came on, minutes played ("so far" while live), ESPN's numbers for the match (a keeper's saves and goals conceded first), xG, and where the player did the most of anyone in the match ("Most shots in the match: 7", "Joint" for a tie), then a **shot map** of their attempts, numbered and sized by xG, with a list of each shot's minute, outcome (goal, saved, off target, blocked, hit the woodwork) and xG; season stats in plain words, goals and assists first; recent matches; for football, **season xG** (xG, non-penalty xG, xG per 90 and goals minus xG, MK Sports' own estimate); **career** (senior clubs with loans, and the current national team, from Wikidata, see [section 9](#player-facts-from-wikidata)); and a table of every competition this season. |
| **Search** | Teams, players and competitions; opens their pages. |
| **Predictions** | Every published football prediction for the coming days, with its call, strength and safer call. Filters for draw calls, strong calls, the safest calls and recent results. It works offline from the last saved copy. |
| **How accurate is the model?** | The live record against the tested range; RPS and a calibration chart; the backtested record by call strength, competition and confidence. |
| **Quick Picks** | A swipeable deck of upcoming matches (see [section 3](#3-the-game-quick-picks-points-levels-and-badges)). |
| **Survivor** (since 2.12) | One team a week to win, never the same team twice, against the AI (see [section 3](#3-the-game-quick-picks-points-levels-and-badges)). |
| **My game** | Level ring, you vs the AI, Survivor, share my week, probability picks (Brier score against the AI), the season recap, this week's banker, F1 and tennis picks, streak, accuracy, exact scores, the badge cabinet, recent results, points by week and the season archive. |
| **Season recap** | Best pick, longest streak, the team you call best, and your season against the AI, with a share card. |
| **F1 podium / tennis pick** | Pick the top three for a race, or a tennis winner and the number of sets. |
| **Private leagues** | Create, join and share leagues with friends (see [section 4](#4-private-leagues)). |
| **Settings** | Profile (name, avatar and your own picture), favourite team, sports and competitions; notifications; dark or light theme; animations and vibration; data saver; data sources (three short lines with every credit, and the full text under **Show details**); the My team widget (add it, or preview every layout and size on Android); contact us; privacy (send crash reports, on unless turned off; back up, restore or delete your data; privacy policy); the app version, with a tap to check for a new one (Android). |
| **Update notice** (Android, since 2.7) | When a newer version is published on GitHub, Home shows "MK Sports 2.9.0 is out" with **Update** (downloads the APK) and **Later** (hides that version). **Since 2.13.1** the phone also sends one notification per new version, from its background check (about every 2 hours when no match alert is on; Android decides the exact timing), so nobody has to look in Settings. Tapping it opens Home. It needs notifications allowed; Settings › Notifications › **New version of MK Sports** turns it off. The app checks at most every 3 hours (a small file on GitHub Pages, refreshed when a release is published). **From 2.17.0** a pop-up also offers the new version each time the app opens (checking again if the last check is over 10 minutes old; 30 minutes up to 2.22.1). **Since 2.22.2:** coming back to the app after a minute or more away counts as opening it, because Android often keeps the app open in the background for hours, so a new version no longer waits for the app to be closed and reopened (shorter trips, such as to the photo picker or a permission dialog, don't count). The pop-up shows: the version change ("v2.16.0 → v2.17.0"), the first lines of the release notes, the download size, **Download update** and **Not now** (put off for a day; 6 hours after **Download**, time to install it). On mobile data it asks first ("Download the update over mobile data?") with **Wait for Wi-Fi**, which brings it back once the phone is on Wi-Fi; it switches to the Wi-Fi form by itself if Wi-Fi connects while it's open. The Home card's **Later** still puts off that version for good. Telling Wi-Fi from mobile data uses Android's `ACCESS_WIFI_STATE` permission (granted without asking; nothing about the connection leaves the phone). |
| **Live data check** (since 2.7) | If ESPN's data arrives in a shape the app can't read, Home and Scores say so, with **Report it**, which writes an email the user can send. A team list is only reported if it still fails 10 minutes later. An odd reply for something kept for days (team lists, past results, old tables) is asked for again and never kept longer than a minute (after 2.25.0). |
| **Home-screen widget** | "My team": your team's live score, or its next match and last result. Updated every 30 minutes, and every 30 seconds while live tracking runs during your matches. **Redesigned in 2.14:** a card in your team's colour with soft glows, both crests, the score or kick-off time in the display face, your team marked; before a match the AI's call (from the predictions the app last saved, so the widget downloads nothing extra) and the last result as W, D or L; during it a line that fills as the match goes on; after it the result. Tap the clock to refresh. **Since 2.14.1** it can be resized, from the full width down to 2 columns by 1 row, and the widget picker offers it in three starting sizes: the card (4×2), a strip (4×1) and a small square (2×2). It lays itself out for its size: the card (with the AI's call, last result and refresh from 140 dp tall, larger crests and type from 180 dp), a strip on one row (crests, names or codes, the time or score), or a square when narrow (both crests, the time or score). Names are shown in full when they fit and as the team code when they don't. Your team's colour comes from the app (ESPN's team schedule leaves colours out, which left the card grey in 2.14.0). **Since 2.15.0** each widget can show its own team (hold the widget, then Configure, and pick a team or "Show my team"; on Android 11 and older the choice is offered when the widget is added), so two clubs can sit side by side; TalkBack reads the whole widget as one sentence ("Next match: Liverpool v Leeds, Saturday 12 December at 17:00. Premier League. The AI picks Liverpool to win, 57%…") and the refresh button on its own; layouts allow for a larger system font size; and **Settings › Preview the widget** draws the real widget in every state (next match, live, full time, no team) and size, plus the widgets on your home screen with their teams. |

### Design

**A calmer design (2.21.0, 20 Dec 2026).** Modelled on the feel of big official football apps (inspiration only: its own font, colours and layout):
- **Type:** one face, [Figtree](https://github.com/erikdkennedy/figtree) (SIL Open Font License), for all of the app's text, in sentence case. Headings were condensed extra-bold capitals (Barlow Condensed) and shouted; now size and weight carry the hierarchy: 800 only for the biggest numbers and names, 700 for titles, 600 for labels and team names, 400 for reading text. Each weight is its own font file, so no fake bold. Barlow Condensed stays for the MK SPORTS wordmark, the opening animation, shirt numbers and the home-screen widget.
- **One accent:** the MK green, on every screen and in both themes, for the chosen tab, chip, switch, link and the AI's pick. Competitions and teams keep their colours only in their own headers (a Premier League page's header is purple; its tabs and buttons are still green).
  - Gone: the orange, pink and teal tiles on Home, the violet AI predictions and My game banners, the pink and gold level and streak pills, team-colour stripes and glows on match cards, coloured section-header tiles, coloured stat-tile glows, competition dots on chips, and the green and violet glows behind the top of dark-mode screens.
  - One gradient is left, deep green to teal with white text, for the two cards that invite you to play: Quick Picks and *Call it*.
  - Probability bars show the likeliest outcome in green and the others in grey; call strength is one grey pill with green bars; a live match is a thin red edge down its card.
  - Colours that mean something stay: red for live and losses, green for wins, the table's zone bars, result pills.
- **Room to breathe:** section titles are plain text with an optional "See all"-style link and more space above them; cards have 16-point padding and more space between them; table rows are taller; page sections (league, team) are underlined tabs, with grey segmented switches for the choices inside them.
- **Messages and questions** (since 2.22.1): drawn in the app's own style instead of the phone's plain grey dialog: a card on the app's surface, the team's crest or an icon on top, centred text and the app's buttons (green, or red for deleting). Back or a tap outside cancels. Code: `mobile/src/components/dialog-host.tsx`; every message in the app goes through `mobile/src/lib/dialogs.ts`.
- **Motion:** cards dip and spring back with a light haptic tap; lists rise into place; skeleton loaders instead of spinners; confetti for wins.
- **Less text** (after 2.23.0): explanations the screen already makes clear are gone, so rows and cards read at a glance.
  - **Settings:** no intro paragraphs or footnotes; row subtitles only where they carry a value (your team, counts, contact details, "Up to date") or a warning ("Notifications are off for MK Sports"). The data credits are one short line each, with the full text under "Show details"; the responsible-use note is one line, with the full text behind "Responsible use".
  - **Elsewhere:** Home's cards and tiles lose their taglines; Predictions loses its intro and the strength note (the filters keep a one-line figure); the match page drops the summary sentence that repeated the headline and the key factors, the goals outlook captions and the long data footnote; badges show their name, and what each is for on tap.
  - Kept: the entertainment-only disclaimer, the data credits and licences, the free-to-play consent text and anything that says what to do when something fails.
- **The dock** (the tab bar, redone after 2.23.0): a floating glass pill with Home, Scores, News and Stats, and My Team as its own round button beside it showing your club's crest and short name. The chosen tab sits in a solid capsule of the brand colour that grows in when it's picked.
  - **Shrinks as you read:** scrolling down a tab's list shrinks the dock to 84% and fades its labels, leaving the icons; scrolling up, reaching the top of the list or switching tabs brings it back to full size. It only changes after a steady 14 points of scrolling one way, so small jitters don't make it flicker (`lib/dock.ts`, with tests). With Reduce motion on (the phone's setting or the app's), it stays full size.
  - **Room around it** (2.25.0): the dock keeps 8 points above Android's three-button bar and sits over the see-through gesture strip, and every tab's list can scroll its last line clear of it. Other pages keep their last line above the phone's own bar.
  - **On Android** (2.25.0): the dock's fill is solid, because Android has no blur behind it and text showed through, and the three-button bar takes the app's theme instead of the phone's (native part: `mobile/modules/system-bars/`).
  - **Checked** in the web build at a 390-point phone size in dark and light mode, and on an Android 14 emulator by `android-screens` (see [Automatic checks](#automatic-checks-github-actions)): full size, shrunk to 84% and back, in both themes, with gestures and with the three-button bar.
- **League tables:** your team's row pulses in its own colours.
- **Opening animation ("kick-off", redone in 2.18):** a 1.3-second intro picks up from the system splash screen, which shows the MK mark without its ball. A football rolls in along the swoosh, flicks up off its tip and drops onto the K to become the logo's ball; as it lands the floodlights come on, the logo flashes and sparks fly, and "MK SPORTS" comes in letter by letter. Every moving part runs off one native clock (src/lib/introTimeline.ts, with tests), so it stays in step while the app loads. It plays once per launch; with animations off or reduce motion on, the ball simply appears and the intro fades. On the web the static logo now stays up until the animation has drawn, so there is no blank moment.
- **Light mode (2.5, made crisper in Dec 2026):**
  - White cards with soft shadows on a clean, neutral off-white, with no tinted wash behind the top of the page.
  - Highlights are solid: the chosen chip, segment and "AI" tag are filled in the brand or competition colour; the level pill is bright gold with dark text.
  - Your team's card on Home has a header in the team's colour, as on the team hub.
  - Soft fills (status pills, icon circles, the tab bar's pill) are clean pastels of the same hue. A see-through tint over white, or a mix with white, keeps the greyness of the darker text colours, which is what made gold look khaki and red dusty pink (`soft()` and `pastel()` in `theme/`).
  - Headers with white text (team, match, player, competition) stay deep in the team's or competition's colour.
  - Every text colour reaches WCAG AA contrast (4.5:1), including pill text on its pastel; tests check it.
  - **2.20.0 (20 Dec 2026):** one green (taken further by the calmer design above). The neon green with dark text on Quick Picks and *Call it* is now a deep MK green to blue with white text; the bright sport green on the chosen Football chip is the brand green; the faint coloured glows behind the top of each page are gone, so the page and the cards stay neutral white.
  - Dark mode is unchanged, apart from the shared changes below.
- **Calmer sizes (2.20.0):** headings, section titles, tabs, scores, kick-off times, stat tiles, match-card crests, chips and the date strip are about 10–15% smaller, with slightly less padding in cards and table rows, so screens feel less crowded. Result pills (form, tables) use the same deep green, red and grey in both themes so their white text reads; small grey text in dark mode is a little brighter (4.5:1); the trailing team's name on a match card is dimmed by colour rather than see-through.
- **Accessibility:**
  - Settings has **Animations** and **Vibration** switches, and the phone's reduce-motion setting is respected.
  - Text on team colours is black or white by WCAG contrast ratio, so yellow and light kits get dark text, and white headlines sit on colours darkened just enough to stay readable.
  - Quick Picks works with TalkBack: labelled buttons, a described card and the AI's call read out.

Details: [docs/DESIGN_2_0.md](docs/DESIGN_2_0.md).

---

## 3. The game: Quick Picks, points, levels and badges

**Making picks:**
- **Quick Picks:** swipe left for the home team, right for the away team, up for a draw, down to skip; buttons do the same.
  - The deck keeps each card in its place while the match list refreshes; new matches join at the back, and a card that kicks off drops out. **Deal more matches** appears at the end when there are more.
  - Without the live fixtures it says it can't load matches, with **Try again**.
- **Since 2.16.0** each card shows the AI's call and its chances ("AI: Liverpool 65%" and a bar) while **Settings › Show AI prediction when picking** is on (**Show** and **Hide** on a pick screen switch it too). It is off for new installs since 2.20.0 (and on the web app since 19 Dec 2026), so you make your own call first; it was on by default before, and phones set up before then keep the setting they had. After each call a note says whether you went with the AI or against it, with a 5-second undo.
- Picks can also be made, with an optional exact score, from any match page.
- Picks lock at kick-off and are settled automatically after the final whistle. Cancelled matches void the pick.

**Points:**

| Sport | Correct result | Exact score | Close margin |
|---|---|---|---|
| Football, ice hockey, baseball | 3 | +2 | — |
| Basketball, American football (no draws) | 3 | +5 | +1 if your margin is within 3 points |

**Levels:** Rookie (0 points), Amateur (10), Semi-pro (25), Pro (50), Star (90), Captain (140), Legend (210), Icon (300), GOAT (420).

**Badges:** including Sharpshooter (an exact score), Hat-trick (3 correct results in a row), On Fire (5) and Unstoppable (10).

**Banker:** once a week (by kick-off date) make one pick your banker for **double points**. Switch it on from the pick screen; it can move to another match until its current match kicks off.

**Season archive:** My game lists every season (July to June) with points, accuracy, exact scores, best streak and bankers won.

**Probability picks:** on any match, switch the pick screen to **Probability pick** and give your own home, draw and away chances.
- **How you set them:** in 5-point steps; they always add up to 100%, and you can start from the AI's numbers.
- **Points:** your most likely outcome is your call and earns the usual points.
- **The Brier score:** each probability pick is also scored against the AI's chances from the same moment, on the same matches.
  - 0 is perfect, and a third on each result always scores 0.67; lower is better.
  - My game shows your average against the AI's, and how many matches each of you scored better on.
- **Quick Picks** stays the simple mode.

**F1 and tennis:**
- **F1:** predict the podium during a race weekend (Scores > Formula 1, or My game). 5 points for each driver in the right place, 2 for a driver on the podium in another place, 5 more for all three (up to 20).
- **Tennis:** tap an upcoming match in Scores > Tennis and pick the winner (3 points) and the number of sets (2 more). Men's Grand Slam singles are best of five sets.
- **Settling:** from ESPN's results. A pick still unresolved 10 days after the start is void.
- **Points:** they count towards your level. There are no AI predictions for these sports, so they are not part of you vs the AI.

**Survivor (since 2.12):** a free weekly game against the AI (My game, or the Survivor tile on Home).
- **The rules:** each week (Monday to Sunday) pick one football team to win. A win and you survive to the next week; a draw, a defeat or a week with no pick ends your run. You can't pick the same team twice in a run.
- **Called off:** a match that is postponed, cancelled or moved to another week doesn't count. Pick again if there's time; if not, you survive that week.
- **The AI plays too:** when you make a week's pick, the AI makes its own from that week's matches that haven't kicked off, taking the team the model rates most likely to win among those it hasn't used. Whoever lasts longer wins the run.
- **The picker** lists this week's matches from every competition with predictions, with each team's chance of winning from the model; teams already used in the run are greyed out with the week they were used.
- **Badges:** Survivor (3 weeks), Last One Standing (10 weeks) and Outlasted the AI.
- **The run, week by week:** the card at the top of Survivor shows your team for each week of the run above the AI's, lined up by week, each marked won, lost, still to play or called off (the latest weeks that fit the screen).
- **Friends:** private-league tables show each member's run (🛡️ and the weeks survived), and the matchweek awards add "Last one standing" for the longest run going on (from 2 weeks). Live leagues carry it too.
- **Reminder:** with alerts on, a run that's still in without this week's team gets one reminder: Friday 16:00 UTC, or the next weekend morning (09:00 UTC) if that has passed.
- Survivor gives no points towards levels; it has its own record (best run, runs, and runs won against the AI). Code: `mobile/src/data/survivor.ts` (with tests), `mobile/src/app/survivor.tsx`.

**Season recap:** best pick (the least likely call that came off, by the AI's own numbers when you picked), longest streak, the team you call best (most right on its matches, from at least three picks), and your season against the AI.

**Share cards:** 9:16 images (1080 × 1920) for WhatsApp Status, each with the download QR code:
- your week against the AI (My game);
- a match prediction (match page);
- a private league table;
- the season recap.

**You vs the AI:** for every settled pick where the AI made a call, My game counts how often each of you was right, and how often one was right when the other was wrong.

**Results are in:** settled picks you haven't seen yet are celebrated once on Home, with confetti when any were right.

It is always free: no money, no prizes.

---

## 4. Private leagues

Play against friends without an account. A league works through shared links, or, from 2.9, as a **live league**
whose table updates by itself (see [Live leagues](#live-leagues-optional) below).

**How it works:**
1. **Create** a league with a name. You get a 6-character code.
2. **Share & update** sends a link, for example to a WhatsApp group. The link carries:
   - the league;
   - every member's score card: name, avatar, season points, this week's points, correct picks, streak and when the card was made.
3. **Opening the link** joins the league or updates its table. The newest card for each member wins. Joining with the code alone also works; names arrive with the first link from a member.
4. **Tables:** season or this week, medals for the top three, streaks, and "updated 2h ago". Up to 40 members per league.

**Where the data lives:** in the part of the link after `#`, which browsers never send to the web server. Nothing is uploaded. The page `pages/l.html` forwards the link to the app (`mksports://pl?d=…`), or offers the download.

**Matchweek awards:** worked out from members' cards each week:
- **Sharpshooter of the week:** most points;
- **Biggest climber:** most places gained;
- **On fire:** the longest current run of correct picks.

From 2.3, cards also carry the previous week's points, so last week's awards still work after members share again. Links from older versions still open.

**Share the table as an image** with the picture button next to Share & update.

**Reminder:** with "Pick results" alerts on, league members get a reminder to Share & update about two and a half hours after the kick-off of their last pick of the week.

**Limits:**
- **Tables update only when members share,** so tap **Share & update** after each matchday.
- **A determined person could edit a link.** It's meant for friendly leagues with no prizes.
- **Automatic live tables** (no sharing step) are what live leagues add, below.

### Live leagues (optional)

New in 2.9 (Android) and in the iPhone web app. They run on a free Supabase project in the owner's account
([docs/LIVE_SETUP.md](docs/LIVE_SETUP.md)). Link leagues keep working exactly as above.

- **Turning it on:** the app explains what the server keeps and asks first. No sign-in: the phone gets a random,
  anonymous account (no email or phone number).
- **Tables update by themselves:** members' cards sync when the app opens and every few minutes while it's open.
  **Invite** still sends a link or the code; opening it joins the live league.
- **Link leagues still work,** and can be made live with **Make it live**. Someone opening a live league's link on
  a phone without live leagues joins it as a link league and is offered the live table.
- **Friends' league alerts** (with server alerts on): someone overtakes you, last week's awards on Monday morning,
  and a Friday reminder when your mates have made weekend picks and you haven't.
- **Limits:** 40 members per league, 30 leagues per player. A friendly game: points come from each phone, so a
  determined person could still fake them.
- **Your data:** Settings › Live leagues & server alerts › **Delete my data from the server.** Your leagues stay
  on the phone as link leagues.

Code: `mobile/src/data/pleagues.ts` (with tests), `mobile/src/app/private-leagues.tsx`, `mobile/src/app/pl.tsx`;
live leagues in `mobile/src/live/` and `supabase/`.

---

## 5. Your profile and your data

- **Profile:** each phone has its own name, avatar (12 to choose from), picks, points, badges and leagues. No account is needed.
  - **Your own picture** (Profile, or Settings › Profile): chosen from your photos, cut to a square and kept small (256 px) on the phone and in your backups. It is never uploaded: friends see your emoji in league tables.
- **Storage:** everything is kept on the phone.
- **Private leagues:** a score card leaves the phone only when you share a league link yourself, or when you turn on live leagues (then it's kept on MK Sports' server until you delete it; see the [privacy policy](https://dynohunter3.github.io/mk-sports/privacy.html)).
- **Settings > Privacy:**
  - **Back up my data:** saves a file with your profile, picks, points, badges, private leagues and settings, anywhere you like (Drive, email, a chat).
  - **Restore from a backup:** loads that file on a new phone or after reinstalling. Files exported by 2.1 also work.
  - **Delete my data.**
  - **Send crash reports** (on unless turned off): see [Crash reports](#crash-reports) below.
- **Android Auto Backup:** includes the app's data from 2.2. Tested on an Android 10 emulator: back up, wipe and restore brought the database back intact. In 2.1 the rules left the data out, so a restore brought back nothing.
- **Accounts (optional):** only in [server mode](#server-mode-optional), which adds sign-in and global leaderboards. The app runs without it.

---

## 6. Notifications

Switch them on in Settings, or with the bell on any match or team page. They cover:
- **your team's** matches;
- every match of the **teams you follow** (the bell on a team's page): no need to follow each match before it starts. Settings › Notifications › **Teams you follow** is one row with the count and a few crests; tap it to open the list, with a button to stop each (up to 20 teams; before 2.22.1 the list was always open);
- single **matches you follow** with the bell on the match page;
- matches you've **picked**.

| Alert | How it's delivered |
|---|---|
| **Kick-off reminder** (30 minutes before) | An exact alarm scheduled on the phone, so it arrives on time even with the app closed. |
| **Kick-off** | Scheduled for the exact kick-off time. Since 2.23 as an alarm-clock alarm, which Android never holds back to save battery (see below). |
| **Goals and full time** | **Live tracking:** while one of your matches is live or within 15 minutes of kick-off, a small live-score notification ("LIVE · ARS 1–0 CHE (63')") checks every 30 seconds, even after you close the app. It stops by itself after your last match. **On Android it starts by itself** two minutes before each kick-off (a "kick-off wake-up", below), so you don't need to open the app. |
| **Pick results** | Won or lost, with the points earned. |
| **New version** (Android, since 2.13.1) | One notification when a new version is published, from the phone's background check. On by default (it needs notifications allowed); turn it off in Settings. See the update notice under [Other screens](#other-screens). |

**Helpers in Settings:**
- **Test my alerts:** one alert now, and one scheduled a minute later.
- **Alerts late or missing?** (Android; a check screen since 2.23, `mobile/src/app/alerts-check.tsx`):
  - **Test with the app closed:** sets a kick-off-style alert and a test wake-up a minute ahead. You close MK Sports and lock the phone; "Kick-off alerts work" and "Live tracking works" should arrive by themselves. The screen then says how far it got: passed, held back until the app was opened (with how long), live tracking refused by Android, or the alarm never went off.
  - **This phone:** notifications allowed, battery Unrestricted, alarms on time allowed, battery saver, live tracking on, the next kick-off wake-up and the last background check.
  - **Steps for the phone's maker** (Tecno, Infinix and itel; Xiaomi; Samsung; Huawei and Honor; OPPO, realme and OnePlus; vivo), with a button that tries the maker's auto-start screen and falls back to MK Sports' app settings. Menu names differ between phone versions, and the auto-start shortcuts haven't been tried on those phones.
  - **What happened on this phone:** the last 15 entries of a log kept on the phone (40 kept): wake-ups set and gone off, live tracking started or refused (with Android's reason), background checks.

**Kick-off wake-ups (Android, since 2.22.0):** before this, goal and full-time alerts often
arrived only when you opened the app. Android lets an app start live tracking only while it is open, so with the app
closed the alerts waited for Android's background check, which runs about every 15 minutes at best and much less
often in battery saver. Now the app sets an exact alarm two minutes before each watched kick-off (one per kick-off
time, up to 24 ahead, within the next 8 days). Android lets an app start a foreground service when one of its
exact alarms goes off, so the alarm starts live tracking even if the app hasn't been opened. The alarms are set
again after the phone restarts or the app is updated. Code: `mobile/modules/kickoff-wakeup/` (native, Kotlin)
and `mobile/src/notify/wakeup.ts`.
- **Alarm-clock alarms (since 2.23):** the wake-ups and kick-off alerts use `setAlarmClock`, which Android never
  delays for Doze or battery saving and which phone makers' battery managers usually leave alone. Before 2.23 they
  were ordinary exact alarms, and alerts were reported arriving only when the app was opened, with the battery set
  to Unrestricted. The status bar may show an alarm icon, and the lock screen the next alarm time, until the match;
  tapping it opens MK Sports.
- **When a competition doesn't load,** the wake-ups already set are kept and the new ones added (before 2.23 no
  wake-up changed until every competition loaded).
- **A second way in (since 2.23):** if the background check finds one of your matches on and live tracking not
  running, it starts it. Android allows that from the background when battery optimisation is off for MK Sports.
- **Checked on an emulator** (process killed, both test alerts on time): see "Closed-app check on an emulator"
  below. **On a real phone:** after the 2.23.0 release the closed-app test passed on a Samsung Galaxy phone (battery
  Unrestricted, app closed). Not yet checked during a real match.
- Phones that limit MK Sports' battery use (Tecno, Infinix, itel and Xiaomi often do) can still refuse to start
  it. Then the kick-off alert still arrives, and goals and full time fall back to the background check (late)
  or to opening the app. Settings › **Alerts late or missing?** explains how to lift the limit.

**Closed-app check on an emulator** (`.github/workflows/android-alerts-e2e.yml`, run by hand): builds a test APK
(x86_64, debug key) whose check screen can start the closed-app test from a link, then on an Android 14 emulator
starts the test, kills the app's process the way Android does when it needs memory (not a force-stop, which cancels
an app's alarms), turns the screen off and forces Doze. It passes when both test alerts arrive. It fetches no match
data. A stock emulator can't show what phone makers' own battery managers do; the check screen tests that on a
real phone.
- **Result (21 Dec 2026, Android 14 emulator, two runs):** both alerts arrived on time with the app's process gone.
  Android logged the live-tracking start as allowed because of the alarm clock (`ALARM_MANAGER_ALARM_CLOCK`), with
  battery optimisation still on for the app. Reopened, the check screen showed "Passed: alerts work with MK Sports
  closed".
- **Not covered:** the emulator wouldn't enter deep Doze while the alarm-clock alarm was pending (Android keeps a
  phone out of deep Doze shortly before an alarm clock goes off), so Doze itself wasn't part of the test; nor was a
  real match (the test path fetches no match data).

**Limits:**
- When a wake-up can't start it (or in versions before the wake-ups), live tracking starts only when you open the
  app during or just before a match. The kick-off alert is a handy way in.
- No goal alerts come from a server: the free data a server could use is too late for them.

**Server alerts (optional, from 2.9):** Settings › **Live leagues & server alerts** ([docs/LIVE_SETUP.md](docs/LIVE_SETUP.md)
for the server):
- **Friends' league alerts** on Android and the web app.
- **Kick-off reminders** and **full-time results** for the web app (on iPhone: added to the Home Screen, iOS 16.4
  or newer), which can't schedule alerts on the phone. Results cover the 10 competitions on football-data.org's free
  tier, whose scores are delayed; the server measures the delay as people use the alerts (not enough yet to
  report). Android keeps its on-phone alerts for these.
- **Send me a test alert:** the server sends one within about 5 minutes, to check alerts reach the phone.
- No goal alerts from the server: free data is too late for them.

Code: `mobile/src/notify/`, `mobile/src/live/push.ts`, `supabase/functions/alerts/`.

---

## 7. AI predictions

### Where they come from

- **The MK Sports data pipeline** ([section 11](#11-the-data-pipeline)) publishes the football predictions for 20 competitions:
  - Premier League, Championship, League One, League Two;
  - LaLiga, LaLiga 2, Serie A, Serie B, Bundesliga, 2. Bundesliga, Ligue 1, Ligue 2;
  - Eredivisie, Liga Portugal, Süper Lig, Scottish Premiership, Belgian Pro League, Greek Super League;
  - MLS and the Champions League.

  The nine added in 2.2 each beat the on-device engine on the same matches in two test seasons ([Step 10](docs/audit/STEP10_MORE_LEAGUES.md)). Their fixtures arrive only 2–4 days ahead, so further out the app shows its on-device estimate for them.

  The app downloads them, keeps the last good copy, and ships a built-in copy so predictions show before the first download.
- **On the phone:** every other competition and sport gets its prediction computed on the phone, and the phone also stands in if the published file is unavailable.
- **Formula 1 (since 2.22.2):** the pipeline also publishes win and podium chances for the next Grand Prix (`f1.json`), from Jolpica-F1 race and qualifying results (CC BY-NC-SA 4.0). Before qualifying they come from form (driver and team, qualifying and race, recent races weighted more); after qualifying the grid is added. They show on the F1 page in the week of a race and on the Predict the podium screen, which also lists each driver's win chance. Nothing for F1 comes from ESPN except the race weekend's schedule and results the app already shows. Round 1 of a season is predicted only after qualifying. [How it was built and tested](docs/audit/F1_MODEL.md).
- **Cricket (since 2.22.2):** the pipeline publishes team ratings (`cricket.json`) built from every match Cricsheet has since 2005 (Open Data Commons Attribution License): men and women, internationals and clubs, Tests and first-class, one-day and T20, with home advantage and margin of victory. The app turns them into each side's chance (and the draw's, for Tests) on upcoming matches in Scores › Cricket › Upcoming. A match where either team has no rating (many domestic competitions) shows none. [How it was built and tested](docs/audit/CRICKET_MODEL.md). The Predictions screen links to the F1 and cricket chances under **Other sports**, and says where the other sports' predictions are (each match page).
- **Tennis:** no predictions yet. No free source whose terms allow this use has been found (see section 15).

### What a prediction tells you

- **The call:** home, draw or away, with the probabilities of each.
- **Call strength:** Strong, Likely, Lean or Toss-up, each with its measured hit rate ([section 8](#8-how-accurate-the-predictions-are)).
- **A safer call:** two outcomes, such as "Arsenal or draw", with its own track record.
- **Over/under 2.5 goals.** Both teams to score isn't shown: the model chosen for it on the 2024-25 season did no better than simply using each league's rate over the previous year, on 2025-26 (log loss 0.6854 against 0.6853; `audit/results/step6_goals.json`), so the app would only be guessing.
- **Draw calls:** made only when the model really sees a draw. Close matches are marked "a draw is a real possibility".
- **Goals outlook:**
  - each team's expected goals;
  - the five most likely scores;
  - over or under 2.5 goals, whichever is likelier;
  - each side's clean-sheet chance;
  - the chance of 0, 1, 2, 3, 4 and 5+ goals in the match (since 2.12).

  It comes from a Poisson score grid with the Dixon-Coles low-score adjustment.
  - **Matched to the call (since 2.12):** for a match with a published prediction, the grid is rescaled until its home/draw/away and over/under 2.5 chances equal the published ones (iterative proportional fitting, `matchGrid` in `mobile/src/engine/scorelines.ts`). Before, the scores came from the expected goals alone and the over/under from the goals model, so they could disagree: Napoli v Lecce on 5 Dec 2026 showed "Over 2.5 goals 51%" beside four likely scores of two goals or fewer (the grid alone put over 2.5 at 42%).
  - **Measured** on the Step 13 replay (`pipeline/mkmodel/scoreline_experiment.py`, results in `audit/results/scoreline_experiment.json`), chosen on 2024-25 and checked on 2025-26 (5,779 matches): exact-score log loss 2.924 → 2.881, the top score right 12.4% → 12.7% of the time, the actual score among the five likeliest 50.0% → 51.4%.
  - **Low scores stay the likeliest single scores,** even when over 2.5 is near 50%: three or more goals are spread over many scores. On average 1.45 of the five likeliest scores have three or more goals, matched or not. The total-goals row shows the in-between.
- **The reasons:** key factors (ratings, the goals model, the betting market) and a step-by-step breakdown of each model's view.
- **Movement:** if the prediction changed, from what, when and why (for example, when bookmaker odds were published).
- **After the match:** the result is graded, and the call is marked right or wrong.

### Proof: a public record before kick-off

- **The record:** every pipeline run adds a commit to the repository's [`predictions` branch](https://github.com/Dynohunter3/mk-sports/commits/predictions) with that run's `football_predictions.json`.
  - From 26 Nov 2026 the branch is added to and never force-pushed, so every published version stays in its history.
  - Before that, each run replaced the last one, so earlier predictions have no commit.
- **The proof index:** `proof.json` records the first commit that published each version of each prediction.
- **In the app:** the match page links each published prediction to that commit ("In the public record since 25 Nov, 14:25, before kick-off").
- **The public track record page** (`record.html` on the site) grades every prediction against the result, with the same links.
- **What it proves:**
  - A commit's own date is written by whoever makes it. The stronger evidence is the GitHub Actions run linked from each entry, whose time GitHub records.
  - The repository owner could still rewrite the branch. A repository rule that blocks force pushes to `predictions` and its deletion closes that gap. It isn't switched on yet: the owner switches it on in Settings › Rules › Rulesets (a branch ruleset for `predictions` with **Restrict deletions** and **Block force pushes**), and until then every pipeline run shows a warning saying so.

### How the football model works

- **Models:**
  - Elo ratings;
  - a Dixon-Coles goals model;
  - a shots-based goals model;
  - gradient-boosted trees.
- **Blend:** the models are blended and calibrated. Bookmaker prices join the blend once they are published (they are never shown in the app). Before odds are out, a market-history rating fills in.
- **Testing:** every change was tested walk-forward, each match predicted only from earlier data, and adopted only if it improved results on seasons it had not seen.
- **Versions:** the model is versioned, and retrained on the 1st of each month or when its code changes. Every prediction records the version that made it.

How the model was audited, rebuilt and measured, step by step: [docs/audit](docs/audit/).

### On the phone (other competitions and sports)

1. **Ratings** are rebuilt on the phone from 12 months of results (24 for the NFL). Football uses Elo plus Poisson; basketball, NFL, NHL and MLB use Elo plus a net-rating margin model.
2. **Every source's forecast** is collected: the MK Sports model, the ESPN Analytics matchup predictor (NBA, and NFL where published) and the market consensus (prices converted to probabilities with the margin removed; never shown, and can be switched off in Settings).
3. **Blend:** the forecasts are combined, each weighted by its accuracy on the same past matches.
4. **Score and confidence:** the predicted score is made consistent with the blend. Confidence drops when data is thin or strong sources disagree.

---

## 8. How accurate the predictions are

All figures are measured, not estimated. Football's three outcomes mean a random pick is right 33% of the time, and always picking the home team about 45%.

### Published football model: backtest

- **Period:** the 2024-25 and 2025-26 seasons (MLS 2024 and 2025), all 20 published competitions.
- **Method:** every match predicted only from earlier data, graded on the call the app shows (draw calls included).
- **Source:** `audit/results/step13.json` ([Step 13](docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md)), shown in the app.

| | Matches | Right |
|---|---|---|
| **All calls** | 14,423 | **50.8%** |
| Bookmakers' favourite in the closing odds, for comparison (the model on the same matches: 50.7%) | 14,205 | 51.0% |
| **Strong** calls (12% of matches) | 1,670 | **75.7%** |
| Likely (30%) | 4,277 | 57.5% |
| Lean (38%) | 5,534 | 44.6% |
| Toss-up (20%) | 2,942 | 38.5% |
| **Safer calls** (two outcomes) | 14,423 | **78.2%** |
| Draw calls (4.8% of matches; draws happen 26.0% of the time) | 693 | 33.2% |
| Over/under 2.5 goals (11 competitions, Step 6) | 7,614 | 57.2% |

**Why this is lower than the 52.4% the app showed until 2.10:** more leagues are counted, not a worse model.
- **Until 2.10:** the Accuracy screen counted the 11 original competitions, graded on the most likely outcome.
- **Now:** all 20 published competitions, graded on the call the app shows.
- **The 9 leagues added in 2.2** (lower divisions, Scotland, Belgium, Greece) are harder for everyone: the model gets 49.1% and the bookmakers 49.0% on the same 6,663 matches.
- **On the 11 original competitions** the model gets 52.3%, or 52.2% against the bookmakers' 52.8% on the same 7,542 matches.

**The draw rule (Step 13):** a draw is called when the model gives it at least 30% and the favourite is at most 6 points ahead of it (it was 31% and 12 points, chosen on the 11 original competitions).
- It was re-chosen on 2024-25 across all 20 competitions and kept because 2025-26 was not worse: 50.70% against 50.60%.
- Over both seasons the call shown went from 50.5% to 50.8% right. Fewer draws are called (4.8% of matches instead of 6.7%), and they come true just as often (33.2%).
- Calling draws still doesn't raise the hit rate: always taking the most likely outcome scores 50.83%, against 50.81%. Draw calls stay because they come true more often than draws happen.

**How good the probabilities are:**
- **Ranked probability score (RPS):** 0.2035, against 0.2023 for the bookmakers' closing odds on the same matches (lower is better).
- **Calibration:** calls given 70–80% won 76.9% of the time (average given 74.3%); calls given 80% or more won 86.8% (average given 83.9%).

### Model vs bookmakers, by sport (the Accuracy screen)

The Accuracy screen shows one row per sport: the model's hit rate next to the bookmakers' favourite on the same games. There is no total across sports. A football match has three possible results and a US game two, so a combined figure would mostly show which sports were counted. Until 2.10 the screen's headline did mix them: about 55%, football's 52% mixed with NBA's 66% and any other sport the phone had opened.

| Sport | Games | Model | Bookmakers | Measured on |
|---|---|---|---|---|
| Football (20 competitions) | 14,205 | **50.7%** | 51.0% | 2024-25 and 2025-26, the call shown (above) |
| NBA | 1,322 | **68.5%** | 68.6% | 2025-26, against ESPN's closing line ([Step 12](docs/audit/STEP12_US_SPORTS.md)) |
| NHL | 1,394 | **54.6%** | 55.5% | 2025-26 |
| NFL | 284 | **64.1%** | 64.8% | 2025 |
| MLB | — | — | — | no bookmaker comparison; the app shows its own replay of the last 12 months |

- **The US sports' figures are the model on its own.** When ESPN lists a line, the forecast you see in the app leans about 90% on it.
- **Per league:** `accuracy.json` also has every football league's model and bookmakers' hit rates on the same matches; the app lists them under "Football by league".

### Odds just before kick-off

- **What changes:** since 4 Dec 2026 (when the `THE_ODDS_API_KEY` secret was set), a light job fetches bookmaker odds from The Odds API about 40 minutes before kick-off (36–56 in a replay of last season) and republishes.
- **Which competitions:** 15 of the 20.
  - Not the Champions League: our data has no prices for it, so the model couldn't be checked with odds there.
  - Not LaLiga 2, Serie B, 2. Bundesliga and Ligue 2: they have no Odds API code in our competition list and keep football-data.co.uk's Tuesday/Friday odds.
- **Expected gain:** at most about half a point of hit rate at kick-off. That is the closing odds on their own against our model with Tuesday/Friday odds, not a measured model gain.
- **Live measurement:** historical Odds API data is paid, so it can't be backtested. `accuracy.json` compares the same matches predicted with the fresh odds (fetched at most 90 minutes before kick-off) and with the Tuesday/Friday odds (hit rate and RPS), and the app shows it once matches are graded.
- **First weekend (5 Dec 2026):** GitHub started the check in time for one slot of four by 14:00 UTC (Monza v Como, priced 45 minutes before kick-off). The pipeline timer ([section 11](#11-the-data-pipeline)) is the fix; until it's set up, most slots keep the Tuesday/Friday odds.

### Published football model: live record

Every prediction published since the pipeline went live, graded on its last version before kick-off: **219 matches** as of 4 Dec 2026.
- calls 50.7% right (111 of 219), inside the range chance allows around the tested 50.8% (44.2–57.4%);
- safer calls 77.6%;
- over/under 2.5 goals 60.7%;
- live RPS 0.206.

How to read it:
- **The band:** the app draws the 95% range chance allows around the tested hit rate, about ±7 points at 219 matches.
- **Too early under 100 matches:** until then it says it is too early to judge.
- **From 100 matches:** a record outside the range is flagged in the app and raised as a warning in the pipeline's health check.

### Season forecasts (the simulator)

- **The backtest:** run from 1 December and 1 March of 2024-25 and 2025-26, with the model retrained each time on earlier data only. It covered 52 league tables and 1,036 team forecasts ([Step 11](docs/audit/STEP11_SEASON_SIMULATOR.md)).
- **Result:** the simulator's chances beat "the table as it stands" for every zone (Brier score, lower is better):
  - title 0.018 against 0.031;
  - top four 0.041 against 0.071;
  - relegation 0.051 against 0.100;
  - play-off places 0.095 against 0.182.
- **Calibration:** close. Chances given 10–25% happened 16.4% of the time (average given 16.5%); 75–90% happened 82.6% (82.5%).
- **Slightly too sure:** long shots (2–10%) happened a little more often than given, the expected effect of keeping each fixture's chances fixed. So the app never shows 0% or 100%, only "<1%" and ">99%".

### On-device models (other competitions and sports)

Earlier walk-forward backtests. NFL, NHL and MLB settings were tuned on older games and scored on the most recent 30%, which the tuning never saw.

| | Games | Hit rate | Log loss | Hit rate by confidence (high / medium / low) |
|---|---|---|---|---|
| Football (10 competitions) | 1,805 | 50% | 1.016 | 72% / 53% / 43% |
| NBA | 1,301 | 67% | 0.607 | 81% / 69% / 57% |
| NFL (held out) | 256 | 62.1% | 0.636 | 80% / 61% / 50% |
| NHL (held out) | 512 | 58.0% | 0.669 | 76% / 61% / 52% |
| MLB (held out) | 1,383 | 57.0% | 0.682 | 66% / 60% / 54% |

For the two-outcome sports a coin flip scores 50% (log loss 0.693), and always picking the home side scores 52–54%.

**Step 12 (2.3.1), NBA, NHL and NFL** ([report](docs/audit/STEP12_US_SPORTS.md)): settings chosen on 2024-25 and tested on 2025-26.
- **NBA:** a new model blends opponent-adjusted ratings (who you beat counts, recent games weighted) 70/30 with the old one. On 1,326 test games, log loss went from 0.602 to 0.598 and the hit rate from 67.9% to 68.5%.
- **NHL and NFL:** none of the candidates beat the current models on the test season, so they are unchanged.
- **Bookmaker lines:** when ESPN lists one, the app now puts 90% of the weight on it for these three sports instead of two-thirds. That was better on both seasons.
- **Still behind the bookmakers:** test-season log loss NBA 0.598 against 0.577, NHL 0.686 against 0.681, NFL 0.626 against 0.609.

**NFL check on independent data (21 Dec 2026):** the app's NFL engine was replayed on nflverse's results (CC BY 4.0, 1999-2026, not ESPN; `scripts/audit/nfl-nflverse.ts`). On the 2,175 games of 2019-2026 the current settings scored 64.4% (log loss 0.635). Settings re-tuned on 2006-2018 did no better on those games (63.4%, 0.636), so nothing was changed. The closing spread scored 66.4% (0.610), which is why the app leans 90% on a bookmaker line when ESPN lists one.

### Cricket (published model)

Settings chosen on 2019-2022; tested on 2023-2026, with each prediction made from earlier results only ([report](docs/audit/CRICKET_MODEL.md), [figures](audit/results/cricket_backtest.json)). Matches with a winner:

| 2023-2026 | Matches | Favourite won | Log loss |
|---|---|---|---|
| Internationals | 4,451 | 69.2% | 0.577 |
| Internationals, plain Elo | 4,451 | 65.6% | 0.618 |
| Club and franchise | 4,584 | 57.5% | 0.679 |
| Club and franchise, plain Elo | 4,584 | 58.1% | 0.678 |

For internationals the model clearly beats a plain Elo; for club and franchise cricket it doesn't, and both are only a little better than a coin toss (50%, log loss 0.693). When it gave a side 70% or more, that side won 79.8% of internationals. On men's Tests (win, draw or loss) its log loss was 0.938 against 0.991 for the draw rate alone. The decision to give clubs and internationals separate settings was taken after a first look at the test years (the settings themselves were chosen on 2019-2022); the report says what that changed.

### Formula 1 (published model)

Settings chosen on 2020-21; tested on the 115 races of 2022-2026, with the model refitted before each test season on earlier seasons only ([report](docs/audit/F1_MODEL.md), [figures](audit/results/f1_backtest.json)).

| 2022-2026, 115 races | Favourite won | Podium drivers named (of 3) | Win log loss |
|---|---|---|---|
| After qualifying | 57.4% | 1.95 | 1.25 |
| Pole-sitter / top three in qualifying | 58.3% | 1.92 | — |
| The grid alone, fitted | — | — | 1.39 |
| Before qualifying | 45.2% | 1.52 | 1.71 |
| Championship leader / last race's winner | 43.5% / 38.3% | — | — |

After qualifying its favourite wins no more often than the pole-sitter (one race fewer in 115); its chances are better than the grid's alone (lower log loss is better). The grid term was changed once after a first look at the test seasons, so the after-qualifying figures are not fully untouched; the before-qualifying ones are. Seasons differ a lot: before qualifying the favourite won 82% of 2023's races and 22% of 2026's.

---

## 9. Match data, expected goals and player photos

### Live match data

The phone fetches fixtures, live scores, tables, line-ups, match stats, timelines, commentary, player stats and news from ESPN's public sports feeds:
- live matches refresh every 20–30 seconds while the screen is open;
- **Data saver** turns automatic refresh off;
- team crests and competition emblems are requested at the size they are drawn at the screen's real pixel density (up to 4x since 2.20.0; it was capped at 3x, which left them soft on large Android phones) and cached.

ESPN's feed is public but unofficial: undocumented, with no service guarantee, and not licensed for commercial redistribution. It suits a free, sideloaded app. A commercial launch should switch to a licensed provider through server mode. The data pipeline never fetches ESPN, because ESPN's terms forbid automated extraction ([section 12](#12-data-sources-and-their-terms)).

### Expected goals (xG)

xG is the probability that a shot is scored, given where it was taken from.

- **Model:** MK Sports' own logistic regression on distance to goal and the angle of the goal mouth, fitted on 22,711 real non-penalty shots from 910 matches (top five leagues, Championship and Champions League). Penalties use the observed 77% conversion rate.
- **Validation:** on held-out matches, 361 goals against 368.0 xG, log loss 0.262 (0.278 for a constant rate), and well calibrated by decile.
- **xG table:** Stats > xG table ranks a league by expected points, so you can see who has been lucky and who is due to improve.
  - Expected points come from each match's shots: the exact chance of each result if every shot scores with probability equal to its xG.
  - It is worked out on the phone; each finished match is downloaded once and kept.
- **Team comparison:** the match page's xG for and against per game comes from the same saved match reports.
  - With data saver on, the app asks before downloading.
  - Matches without shot positions are left out for both teams, and the table says how many.
- **Player xG:** the player page adds up each player's shots over their team's league matches this season. Minutes come from the line-ups. Matches without shot positions are left out, and the page says how many.
- **Free-kick goals:** since 2.2 they count as shots; they come as subtypes such as `goal---free-kick`, which were skipped before. The model itself was fitted on the narrower list (a small effect).
- **Limits:** it is the app's own estimate. The feed doesn't record the body part, so a header and a shot from the same spot get the same value.

Code: `engine/scripts/collect_shots.py`, `fit_xg.py`.

### Player photos

**Not shown in the app any more (web app from 4 Dec 2026, Android from 2.10.0):** only some players had a photo, which made line-ups and squads look unfinished next to the shirts of the rest. Every player is now a shirt in their team's colours. The pipeline still builds the photo index below, because it links each player to Wikidata for the [player facts](#player-facts-from-wikidata).

**Why not ESPN's:** ESPN has photos for very few current players: 38 of the 605 players in Premier League squads (6%), measured on 24 Nov 2026.

**Where they come from:** player photos come from **Wikimedia Commons**, found through **Wikidata**. Both are free to reuse with credit, and neither needs a key.

**How the photos are made:**
1. The data pipeline finds footballers born in 1986 or later who have played for a club in one of 22 leagues. These are the app's 20 leagues plus Egypt's and Zambia's; cup players are covered through their clubs.
2. It downloads each player's newest freely licensed photo and finds the face with YuNet, a small face-detection network (MIT licence) run by OpenCV.
   - If the face is too small in the 500 px thumbnail, it tries the 960 px one.
3. It saves a 160 px square crop and hosts it on GitHub Pages.
4. The face must be found again in the finished crop, or the next photo is tried.
5. The phone matches players by date of birth and name, or by ESPN ID where Wikidata has one.

**The detector change (Dec 2026):** the first detector (OpenCV's Haar cascade) found no usable face in 4,334 of 11,514 candidates' photos. YuNet was tried on a random sample of 320 of those photos, and every crop was checked by eye:
- **Crops:** YuNet cropped 281. The two checks above reject 10 of them, including all 6 that weren't usable faces (a torso, blurs, the back of a head). None of the other 271 was wrong.
- **The production job on the same sample:** 268 of the 320 players got a photo, all real faces.
  - About 5 are poor: dark, pixelated or blurred in the original.
  - 48 were cut from the 960 px thumbnail.
  - The rest were refused: 32 group photos, 8 with no face found, 6 faces too small, 5 not freely licensed and 1 failed check.
- **Rollout:** photos the old detector rejected are tried again once. A player with a crop can get a newer photo this way, because the newest usable photo always wins. Finished by 4 Dec 2026, with 1 player left to try.

**How the phone uses the index:** it matches each player with the squad data it already loads, to find their Wikidata entry for the player facts. (Until Dec 2026 it also showed the photo, credited on the player page and on the [credits page](https://dynohunter3.github.io/mk-sports/photo-credits.html); only CC0, public domain, CC BY and CC BY-SA photos were used.)

**Coverage (measured 4 Dec 2026):**
- **Scope:** the current squads of 14 leagues, 8,597 players, matched the way the phone matches them. Both columns use the same squads, saved on 3 Dec, so only the photos differ. The 4 Dec column includes the name-matching fix below.

| Squad players with a Wikimedia photo | 3 Dec, before the detector change | 4 Dec, after it |
|---|---|---|
| Premier League | 45% | 62% |
| LaLiga, Serie A, Bundesliga, Ligue 1 | 26%, 27%, 28%, 20% | 34%, 37%, 39%, 32% |
| Championship, Scottish Premiership | 22%, 13% | 38%, 19% |
| Greece | 11% | 28% |
| Other lower divisions (League One, League Two, 2. Bundesliga, Serie B, LaLiga 2, Ligue 2) | 5 to 12% | 11 to 24% |
| **All 14 leagues** | **17% (1,474 players)** | **27% (2,357 players)** |

- **With ESPN's photos as well:** 28% of squad players have a photo of some kind. ESPN has one for 3%, mostly the same players. (The ESPN figure comes from the saved squads, so it is from 3 Dec.)
- **Published:** 12,422 players, up from 7,406; the pipeline found 13,245 candidates. Players it couldn't make a photo for, by why their last photo was refused: a group photo 553, no face found 253, the face too small for a sharp crop 157, not freely licensed 118, the finished crop failed its check 76. 1 player is still to be tried.
- **What's left:** 6,240 squad players have no Wikimedia photo.
  - 853 of them have no birth date in ESPN's squad data, so the phone can match them only by ESPN ID.
  - Most of the rest aren't in the photo index at all, and the pipeline has tried every candidate it found, so further gains depend on Wikidata and Wikimedia Commons (an entry for the player, and a freely licensed photo). Which of those is missing for each player wasn't measured.
  - **Name matching fix (4 Dec 2026):** letters that have no plain-letter form (ı, ø, æ, œ, ð, đ, þ, ł, ß, ħ) used to be dropped, so Bayındır never matched Bayindir. They are now spelt out (i, o, ae, oe, d, d, th, l, ss, h), on the phone and in the pipeline alike, which give the same result for all 18,791 names in the squads and the index. This matched 8 more squad players (2,349 to 2,357), each the right person, such as Altay Bayındır, Joakim Mæhle and Tom Krauß; no existing match in these squads changed. The web app has it now, and Android from 2.9.1.
  - Some players are still missed. Of the players who share a birth date with someone in the index, a check for a shared name word flags 23. Most look like the same person: spellings a letter or two apart (Diop and Dioo, Vásquez and Vázquez) and Spanish names with two surnames or a nickname (Dani Barcia and Daniel Barcia Rama). A few are different people. The matcher leaves these alone: accepting near spellings, or a surname that isn't the last word, risks giving a player someone else's photo, and it refuses such pairs on purpose (Keane Lewis-Potter and Luca Lewis).
- **Correction:** the 64% figure for Premier League squads given here before could not be reproduced with this method.

**How current they are (measured on all 12,422, 4 Dec 2026):**
- 20% were taken in 2024 or later, and 30% in 2022 or later;
- more than half (55%) were taken in 2018 or earlier;
- 255 photos are undated.

Photos are only as current as Wikimedia's, so many are years old even though the newest photo of each player is always chosen.

**Paid providers don't solve photos:** sports data APIs don't license their player pictures for publishing:
- Sportmonks' terms (read 3 Dec 2026) say the rights to profile pictures must be arranged with the rights holders.
- TheSportsDB's free key does not allow published apps; its paid plan is $9 a month.

See `docs/SOURCE_REGISTRY.md`.

Code: `pipeline/mkdata/photos.py`, `mobile/src/data/photos.ts`.

### Player facts from Wikidata

ESPN's player feed has no height for most footballers, and no place of birth or career. Since 2.4 these come from **Wikidata** (CC0, no key) for every player with a published photo, since those players are already linked to Wikidata.

- **What:** height, place of birth, senior clubs (loans marked) and the current national team.
- **How:** a few queries each pipeline run, one a minute, under the same robot policy as the photos. Each player is refreshed every two weeks. Published as `photos/f/<wikidata id>.json`.
- **Cleaning** (Wikidata is edited by volunteers):
  - youth sides are left out;
  - a club spell that runs past the next permanent club's start is cut there;
  - an open spell followed by another club shows "?" as its end;
  - the national team is shown only while its spell is open;
  - implausible heights and conflicting birthplaces are dropped.
- **Coverage, measured on the first 250 players in the photo map (27 Nov 2026):** height 244, place of birth 247, club career 241, current national team 102.
- **Rejected:** captains, because Wikidata's captain statements are missing or years out of date (details in [docs/RELEASE_2_4.md](docs/RELEASE_2_4.md)).

Code: `pipeline/mkdata/wikifacts.py`, `usePlayerFacts` in `mobile/src/data/photos.ts`.

---

## 10. Competitions covered

**Football:**
- **Leagues:** Premier League, EFL Championship, League One, League Two, LaLiga, LaLiga 2, Serie A, Serie B, Bundesliga, 2. Bundesliga, Ligue 1, Ligue 2, Eredivisie, Liga Portugal, Süper Lig, Scottish Premiership, Belgian Pro League, Greek Super League, Saudi Pro League, MLS.
- **English cups:** FA Cup, EFL Cup (Carabao Cup).
- **Club competitions:** UEFA Champions League, Europa League, Conference League, CAF Champions League.
- **International:** Africa Cup of Nations, FIFA World Cup, World Cup Qualifying (Africa).
- **Published pipeline predictions** cover 20 of these (listed in [section 7](#7-ai-predictions)); the others are predicted on the phone.

**Other sports:**
- **Team sports:** NBA, NFL, NHL, MLB.
- **Tennis:** ATP and WTA.
- **Motorsport:** Formula 1.
- **Cricket:** every competition ESPN covers.

**Not included, and why:**
- **Zambia Super League:** ESPN's coverage stopped in September 2025, and TheSportsDB's free tier is too incomplete to show. Full coverage needs a paid data provider.
- **Player match ratings** (the 6.6-style numbers some apps show): the free data has no ratings, and the app doesn't invent them.
- **Tipster sites:** they forbid scraping and publish no accuracy record.

---

## 11. The data pipeline

A GitHub Actions workflow (`.github/workflows/data-pipeline.yml`) runs **every 6 hours** (00:17, 06:17, 12:17 and 18:17 UTC), or on demand. It runs on GitHub's free minutes, so no server is needed.

**Starting on time.** GitHub starts this repository's scheduled workflows 1.5–3.5 hours late and skips more than half of them (16 of 41 six-hourly slots ran from 25 Nov to 5 Dec 2026). The optional **pipeline timer** has the live server's scheduler start data-pipeline and the pre-kick-off check on time, with GitHub's schedule kept as a fallback; a late scheduled start whose slot was already covered does nothing. It needs a GitHub token that may only start workflows ([docs/LIVE_SETUP.md, step 7](docs/LIVE_SETUP.md#7-the-pipeline-timer-optional-5-minutes)). Until that token is added, the workflows run whenever GitHub starts them.

1. **Install and test:** the pipeline's own test suite must pass first.
2. **Fetch:** the current season from every permitted source, plus upcoming fixtures and football-data.co.uk's Tuesday/Friday odds (`fixtures.csv`, every run). Full history is fetched once for any competition added since the store was built (`sync --backfill --missing`), and skipped after that. football-data.org's free plan has only the current season (at most the one before), so older seasons aren't asked for there.
3. **Link:** give every team and match one internal ID, cross-check sources and log every disagreement. The Odds API only adds prices: it never creates a team or a match, and its rows join only fixtures another source lists.
4. **Ratings:** MK Sports' own Elo.
5. **Retrain** the model on the 1st of the month, or when the model code changes.
6. **Predict** the next 21 days. Only predictions whose inputs changed are rewritten, and each keeps its history.
7. **Grade** finished matches.
8. **Season simulator:** every remaining league fixture, 10,000 times, published as `simulations.json` ([Step 11](docs/audit/STEP11_SEASON_SIMULATOR.md)).
9. **Team strength history:** each team's rating over the seasons, published as `elo/<competition>.json`.
10. **Formula 1 chances:** win and podium chances for the next Grand Prix from Jolpica-F1 results, published as `f1.json` ([report](docs/audit/F1_MODEL.md)). Older seasons are cached for 30 days and requests are spaced 1 second apart, well inside Jolpica's limits. A failure here never fails the job; the app then simply shows no F1 chances.
11. **Cricket ratings:** every team's rating from Cricsheet results, published as `cricket.json` ([report](docs/audit/CRICKET_MODEL.md)). The full archive (about 150 MB) is downloaded once and reduced to a 0.5 MB list of results; after that only Cricsheet's "added in the last 7 days" file (under 1 MB) is read, at most every 12 hours. A failure here never fails the job.
12. **Player photos and facts:** the incremental Wikidata and Wikimedia step ([section 9](#player-photos)), then player facts ([section 9](#player-facts-from-wikidata)). It can take 30 minutes, so since 2 Jan 2027 a run skips it when a match covered by the pre-kick-off odds starts within 2¼ hours, and a later run does it. It follows Wikimedia's robot policy: a User-Agent with contact details, one request at a time, standard thumbnail sizes, and Retry-After honoured. A failure in this step never fails the job.
13. **Publish to GitHub Pages:**
   - `football_predictions.json`, `accuracy.json`, `simulations.json`, `elo/`, `f1.json`, `cricket.json` and `model.json`;
   - the player photos;
   - the download page (`pages/index.html`), the public track record (`pages/record.html`), the league-link page (`pages/l.html`) and the photo credits page (`pages/photo-credits.html`).

   The `predictions` branch keeps the same files, without photos, so the app always has a second source.
   - **One commit per run:** each run's files are added on top of the last, never force-pushed, so the branch is the public record of every prediction.
   - **The proof index:** a second commit adds `proof.json`, mapping each prediction to the commit that first published it.
14. **Health check:** a critical problem, such as stale results or failing sources, fails the job, and GitHub emails the repository owner.

**Odds just before kick-off** (`.github/workflows/prekick-odds.yml`, [Step 13](docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md)): on since 4 Dec 2026, when the `THE_ODDS_API_KEY` secret was set.
- **Every 30 minutes (:11 and :41), a light check** (started on time by the pipeline timer once it's set up, otherwise whenever GitHub gets to it): it reads only the published fixtures. Is a match of a covered competition kicking off 20–65 minutes later? Usually not, and the run ends there: no store, no key, no credit.
- **When one is due:**
  - The job joins the data pipeline's queue (one job at a time), restores its store and calls The Odds API once per competition with a match in that slot.
  - **Nothing in the queue is dropped** (since 2 Jan 2027, GitHub's `queue: max`). Before, only one job could wait: on 20 Dec 2026, five odds jobs were skipped or thrown out because web app rebuilds and releases were waiting.
  - Nothing else is downloaded. It then links, predicts and publishes as the 6-hourly run does.
  - The 6-hourly run never calls The Odds API.
- **Credits:** the free plan has 500 a month. The job stops at 450 and always keeps 50, and paces the month so busy weekends can't use it up.
  - The health check shows credits used and left.
  - Replayed over the 2025-26 season it would have used 267 credits per 30 days on average, 392 in the busiest month.
- **Which price the model uses:** a price quoted more than 6 hours before the newest one for the match is set aside, then Pinnacle, the market average and Bet365 are preferred in that order. So a fresh snapshot beats a days-old Pinnacle price. Each prediction records which odds it used and when they were taken.
- **The key stays secret:** only the step that calls The Odds API receives it, and it is removed from every URL, error and log line.

**Keys:** optional keys (`FOOTBALL_DATA_ORG_KEY`, `THE_ODDS_API_KEY`, `BALLDONTLIE_API_KEY`) live only in the repository's Actions secrets and reach the jobs as environment variables. A source without its key is skipped automatically. `THE_ODDS_API_KEY` is set (since 4 Dec 2026). The pipeline timer's `PIPELINE_DISPATCH_TOKEN` is a GitHub token, not a data key; it goes from the Actions secrets to the live server's Vault ([docs/LIVE_SETUP.md, step 7](docs/LIVE_SETUP.md#7-the-pipeline-timer-optional-5-minutes)).

Run it locally from `pipeline/`:

```bash
python -m pip install -r requirements-model.txt -r requirements-photos.txt pytest
python -m mkdata sync --current && python -m mkdata upcoming && python -m mkdata link && python -m mkdata elo
python -m mkmodel.production predict
python -m mkmodel.simulate && python -m mkmodel.elo_history
python -m mkmodel.f1 publish     # F1 chances (python -m mkmodel.f1 backtest re-measures them)
python -m mkmodel.cricket publish  # cricket ratings (python -m mkmodel.cricket backtest re-measures them)
python -m mkdata photos --budget 4000
python -m pytest -q
```

More in [pipeline/README.md](pipeline/README.md).

---

## 12. Data sources and their terms

The terms and robots.txt of every candidate source were read before use. A source is used only if its terms allow it. Full details: [docs/SOURCE_REGISTRY.md](docs/SOURCE_REGISTRY.md).

| Source | Used for | Status |
|---|---|---|
| football-data.co.uk | Results, shots, odds (history and current) | **On** |
| openfootball (GitHub) | Fixtures and results | **On** |
| MK Sports Elo | Ratings | **On** |
| Wikidata | Player dates of birth, photos, ESPN IDs; height, place of birth, clubs, national team | **On** (CC0) |
| Wikimedia Commons | Player photos | **On** (each photo's free licence, credited) |
| football-data.org (free tier) | Fixtures, results, standings; full-time scores for server alerts | Off until a key is added (the pipeline and the alerts server share the one key) |
| The Odds API (free plan) | Odds just before kick-off, 15 competitions, at most 450 of the 500 monthly credits | **On** (since 4 Dec 2026) |
| BALLDONTLIE (free tier) | NBA results | Off until a key is added |
| Jolpica-F1 | F1 race and qualifying results, calendar (F1 chances) | **On** (CC BY-NC-SA 4.0, non-commercial; credited in the app) |
| Cricsheet | Cricket results since 2005 (cricket ratings) | **On** (Open Data Commons Attribution License; credited in the app) |
| Tennis sources (Jeff Sackmann's results on GitHub, tennis-data.co.uk) | — | Not used: the GitHub repositories answered "not found" and tennis-data.co.uk refused automated requests (21 Dec 2026) |
| ESPN APIs | — | **Not used by the pipeline:** the terms forbid automated extraction. The app reads ESPN on each phone. |
| ClubElo, API-Football | — | Not used: terms could not be confirmed |
| NBA.com, Understat, FBref | — | Not used: terms forbid it, or excluded |

---

## 13. For developers

### Repository layout

```
.
├── mobile/      The app: React Native 0.88, Expo SDK 58, Expo Router; on-device data layer, game, leagues, notifications
├── pipeline/    Data pipeline: mkdata (sources, IDs, store, health, photos) and mkmodel (training, predictions, grading)
├── pages/       Public site: download page, league-link page, photo credits
├── engine/      Reference prediction engine (Python) and the xG fitting scripts
├── backend/     Optional server mode: FastAPI API, provider adapters, jobs
├── db/          schema.sql for the server database
├── audit/       Measured results of the engine audit and rebuild
├── docs/        Architecture, API, prediction engine, design, release notes, audit reports, source registry
└── docker-compose.yml
```

### Run the app

```bash
cd mobile
npm install
npx expo start                      # a: Android, w: web
npx expo export --platform web      # a web build, handy for previews at phone size
```

By default the app runs in **device mode**: no server, account or key.

### Automatic checks (GitHub Actions)

- **`app-checks`** runs on every change to `mobile/`, `pipeline/` or `engine/`:
  - the app's tests, type check and lint;
  - **screen checks** (since 20 Dec 2026): the web build opens every main screen in Chromium, 360 points wide, in dark and light mode, over a made-up season (`mobile/screens/season.js`: 16 played rounds of the Premier League built from saved ESPN responses, so no network is used and every run is the same). The job fails when a screen doesn't render (the error screen, a JavaScript error, or its expected text missing after 30 seconds), when text is cut off or shortened where it shouldn't be (a number or short label with an ellipsis), sticks out of its box, is wider than its box or runs off the screen, or when a page is wider than the screen. Icon glyphs and decoration hidden from screen readers are skipped, and a problem counts only if it is still there when the screen is looked at again, once a second for up to 12 seconds (a slow machine can catch a long team name in the frame before it is shrunk to fit). Each problem is listed in the job's log, with the text's font and size and its box's width. **First catch (20 Dec 2026):** on GitHub's machine, a long team name on Home and Scores in the web app could settle on a size too big for its match card ("Bournemouth" 14px over), because on the web the name's box grew with its own text and the shrink-to-fit then measured that box. Fixed the same day (the box now keeps its share of the row); Android's layout wasn't affected. The screenshots and a report are kept for a week as the run's `screens` artifact. A broken screen also stops the iPhone web app from being rebuilt. Run it locally with `cd mobile && npm run screens` (Playwright's Chromium needed: `npx playwright install chromium`);
  - the pipeline and engine tests.

  After a change to the app on `main` (or from Run workflow), it also rebuilds the iPhone web app into `pages/app`, commits it and starts `publish-site`.
- **`android-screens`** (run by hand from Run workflow, since 2 Jan 2027) builds the app and takes screenshots of it on an Android 14 emulator with a Pixel 6 screen. It opens Home, Scores and Settings in dark and light mode, with gesture navigation and with the three-button bar, and captures the dock at full size, shrunk after scrolling down and back after scrolling up, then the Android-only Settings rows, 1.3x text on a 360-point screen and reduced motion.
  - **It fails when** the dock doesn't shrink or come back, when the end of a list stays under the dock, when anything ends up under Android's navigation bar, or when the three-button bar's colour doesn't match the app's theme.
  - **Results:** the screenshots and a report for each part are kept for two weeks as the run's artifacts. The screens show that day's live data, so two runs don't show the same matches.
  - **For changes to the script** (`.github/scripts/android_screens.py`): the emulator needs the `lavapipe` renderer (the usual one crashed while drawing Home) and animations left on (with them off Android reports reduced motion, and the dock keeps its full size).
- **`release`** builds, checks and publishes the Android APK (see [Get the app](#1-get-the-app)). Before publishing, `.github/scripts/check_apk.py` checks the finished APK: its signature and certificate, that its permissions, components, SDK levels and home-screen widgets match `mobile/apk-manifest.json`, that every widget can be resized (the 2.14.0 bug), and that its `versionCode` is higher than the last release's. Any difference stops the release; the job summary lists what changed since the last release. First run on a real release-signed build on 6 Dec 2026 (a dry run): all checks passed, with the one expected change since 2.14.1 (the widget's Configure screen).
- **`publish-site`** (since 2 Jan 2027) publishes `pages/` and the update notice after a web app rebuild or a release, with the predictions exactly as they were last published. It replaces a full data-pipeline run, which held up the pre-kick-off odds.
- **`data-pipeline`** runs every 6 hours and publishes `pages/`. Once the live server is set up, it also reads from it, so a quiet week doesn't pause the free project.
- **`supabase-deploy`** runs the server tests on every change to `supabase/`, and sets up or updates the live leagues server from `main` once it's configured ([docs/LIVE_SETUP.md](docs/LIVE_SETUP.md)).
- The web and Android builds take the server's two public values from the repository variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`; without them the live features stay hidden.

### Crash reports

When the app hits an error, it sends a short anonymous report to the live server (`supabase/migrations/20261206000000_app_errors.sql`, `mobile/src/lib/crash.ts`). Players can turn it off in Settings › Privacy; the [privacy policy](https://dynohunter3.github.io/mk-sports/privacy.html#crash-reports) says what a report holds.

- **What's caught:** uncaught errors and promise failures in the app's JavaScript, and screens that show their error page. On Android also the widget's background task. Connection failures and the server's own faults are not reported.
- **What a report holds:** the error message, the stack trace (file names only), the screen's route pattern (`/match/[id]`, never the id), the app version and the system. No user id, device id or IP address is stored. Links lose their query strings, and email addresses and long codes are removed before sending.
- **Limits:** each error at most once a day from a phone, 20 reports a day; on the server at most 300 new kinds of error an hour and 10,000 rows (about 50 MB at the very most), kept 30 days. Identical reports on one day are one row with a count.
- **Reading them:** Supabase dashboard › Table editor › `app_errors`, or in the SQL editor `select * from app_error_summary;` (one line per error, newest first, with the versions and platforms it was seen on). The app's public key can only send: nobody else can read them.
- **Where:** the web app since 6 Dec 2026; Android since 2.15.0. Release builds only, and only with the server set up (the same `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` variables as live leagues).
- **Tested:** the reporter's rules in the app tests, the server function on PostgreSQL (`supabase/tests/test_app_errors.sql`), and the web app's release build in a browser, with the server's address pointed at an intercepted fake: an uncaught error and an unhandled promise were sent with the link and email removed and the screen as `/settings`, a "Failed to fetch" wasn't sent, the same error from the same place went once (also after a reload), and nothing was sent with the setting off.

### Check ESPN's feeds before a release

```bash
cd mobile && npm run espn-check   # about a dozen requests; exits with an error if a feed changed shape
```

It runs the app's own parsers and format checks on live responses (scoreboards for seven competitions, tables, team lists, a match summary).
- **Run it by hand only:** a scheduled server check would mean the project fetching ESPN automatically, which ESPN's terms rule out.
- **On phones:** the same checks run on what each user's app receives.
- **In this cloud environment:** run it as `NODE_USE_ENV_PROXY=1 npm run espn-check`.

### Build the iPhone web app

```bash
cd mobile && ./scripts/build-web.sh   # writes pages/app (app-checks also does this on main)
```

### Build the Android APK

```bash
cd mobile
./scripts/build-apk.sh
```

- **Requirements:** JDK 17 and Node 20+.
- **What it does:** installs the Android SDK on first run, generates the native project with `expo prebuild`, and runs `gradlew assembleRelease`.
- **Output:** `mobile/dist-apk/MKSports-<version>.apk`.

**Signing with the release key:** put these in `~/.gradle/gradle.properties`:

```
PREDICTPRO_UPLOAD_STORE_FILE=/path/to/predictpro-upload.keystore
PREDICTPRO_UPLOAD_STORE_PASSWORD=...
PREDICTPRO_UPLOAD_KEY_ALIAS=predictpro
PREDICTPRO_UPLOAD_KEY_PASSWORD=...
```

- **Keep the keystore private and backed up.** It is not in the repository, and every future update must be signed with the same key, or phones won't accept it as an update.
- Without these settings the APK is signed with the debug key: it installs, but can't update a release-signed copy.
- Build settings live in `mobile/plugins/` (`withAndroidRelease.js`, `withLiveTracking.js`). The `android/` folder is generated and not committed.
- The version is set in `mobile/app.json`: `version`, and `android.versionCode`, which must go up with every release.
- **A new permission, component or widget** (usually from a library update or a new plugin) stops the release until `mobile/apk-manifest.json` is updated in the same commit, so the change shows in review: `python3 .github/scripts/check_apk.py expected MKSports.apk > mobile/apk-manifest.json` (needs `pip install cryptography`). `check_apk.py show A.apk B.apk` lists the differences between two APKs.

### Tests

Counts measured on 30 Nov 2026; the pipeline count on 3 Dec, the server function count on 4 Dec, the deploy script count on 6 Dec, the app and screen counts on 20 Dec 2026 (they also run on GitHub with every change):

```bash
cd mobile   && npm test && npx tsc --noEmit   # 290 tests
cd mobile   && npm run lint                   # ESLint (Expo rules): 0 errors
cd mobile   && npm run screens                # 26 screens (13 screens, dark and light) and the checker's own test
cd pipeline && python -m pytest -q            # 88 tests
cd engine   && python -m pytest -q            # 37 tests
cd backend  && python -m pytest -q            # 71 passed, 2 skipped (Redis tests skip without a local Redis)
cd supabase && npm ci && npm test             # 20 tests: the alerts function (Web Push encryption, results matching, the job, test alerts)
PGHOST=… PGUSER=… supabase/tests/run.sh       # database rules, alert queries and crash reports on a real PostgreSQL
cd supabase && PGHOST=… PGUSER=… npm run rehearse   # 20 tests: league alerts and results end to end, with made-up leagues and pretend phones
PGHOST=… PGUSER=… node --test supabase/tests/deploy.test.mjs   # 5 tests: the deploy script against a fake Supabase
```

- **App tests:** engine parity with Python, the data layer, the game (including bankers and the season archive), Survivor (the rules, the AI's pick, called-off matches, league cards and backups), the Quick Picks deck, the profile picture, match events (goals and cards from ESPN's two copies of a match), private leagues, player photo matching, notifications, scorelines (including matching the grid to the published chances), published predictions, win probability, player xG, search, backup and restore, colour contrast (and the light-mode pastels and solid fills), fitting long team names, the widget (layouts for every size and font size, a team per widget, what TalkBack reads), crash reports (what's removed before sending, what isn't sent, the daily limits, waiting while offline, the setting), probability picks, F1 and tennis picks, the season recap, matchweek awards, the xG table, the team comparison (which matches count, records at home and away, clean sheets, xG from usable matches only), the season forecast, the update notice and pop-up (when it shows, what puts it off, mobile data, what's new from the release notes), and the ESPN format checks against saved real responses from four sports.
- **Live leagues tests:** two phones against a fake Supabase (consent, create, join, sync, sessions, delete my data); on the server, who may read and change what, every alert query, crash reports (only the app's key may send, nobody may read, repeats counted, oversized reports shortened, the flood limit, removal after 30 days), and the weekly awards matching the app's on 2,000 random leagues.
- **Pipeline tests:** adapters, the HTTP client's politeness rules, linking, models, picks, production (including RPS and the live record check), the season simulator, the Elo history and the proof index, photos, and player facts (Wikidata cleaning).

### Server mode (optional)

The backend adds accounts (email, Google and phone through Supabase Auth), global, friends and private leaderboards, and server-side provider keys. In development it uses a simulated data provider, so it runs without keys. The app talks to it when `EXPO_PUBLIC_API_URL` is set.

```bash
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -e ../engine -e ".[dev]"
cp .env.example .env
python -m app.cli migrate && python -m app.cli seed
uvicorn app.main:app --host 0.0.0.0 --port 8000      # API docs at http://localhost:8000/docs
```

- **Docker:** `docker compose up -d --build`, then `docker compose run --rm api python -m app.cli seed`.
- **Real data:** set `PROVIDER_FOOTBALL`, `FOOTBALL_DATA_API_KEY`, `PROVIDER_BASKETBALL` and `API_SPORTS_KEY` in `backend/.env`. Keys live only on the server.
- **Not yet proven:** the provider adapters and the Supabase sign-in flows are written against the providers' documentation and tested with sample data, but have not been run against live accounts.

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/API.md](docs/API.md).

---

## 14. Version history

| Version | Date | Highlights |
|---|---|---|
| 1.0–1.4 | before Nov 2026 | Live scores and match centre on ESPN data; on-device predictions; glass design with competition colours and real crests; Stats, News and My Team; NFL, NHL, MLB, tennis, F1 and cricket; xG model |
| 1.5.0 | 6 Nov 2026 | Football predictions from the new data pipeline (terms-checked sources, walk-forward tested models); in-app accuracy tracker |
| 1.6.0 | 10 Nov 2026 | Draw calls, call strength, safer calls, over/under, more history |
| 1.7.0 | 22 Nov 2026 | Draw calls on the phone, Predictions screen, post-match review |
| 1.8.0 | 24 Nov 2026 | Results review, prediction movement, the record on Home; pipeline every 6 hours |
| 2.0.0 "Matchday" | 24 Nov 2026 | New design; Quick Picks; you vs the AI; levels, badges, celebrations; My game |
| 2.1.0 | 24–25 Nov 2026 | Private leagues; profiles with avatars; reliable alerts (exact alarms, live tracking); line-ups on a full pitch; goals outlook; player photos from Wikimedia Commons; pulsing favourite-team row; Contact us; download page; fixes (match score cut-off, finished matches failing to open) |
| 2.2.0 | 25 Nov 2026 | Live win probability; player xG; search; My team home-screen widget; back up and restore, and Android Auto Backup that actually includes the data; weekly banker and season archive; league share reminder; contrast-aware text and TalkBack in Quick Picks; RPS, calibration and the live record band on the accuracy page; nine more leagues on the published model |
| 2.17.0 | 8 Dec 2026 | New versions pop up as soon as the app opens: the version change, what's new and the download size, with Download update and Not now; on mobile data it asks first and offers Wait for Wi-Fi |
| 2.18.0 | 9 Dec 2026 | New "kick-off" opening animation: a football rolls along the swoosh, flicks up and drops onto the K, the floodlights come on and the name comes in letter by letter; no blank moment on the web and no logo left over the app when it ends |
| 2.18.1 | 19 Dec 2026 | Android: kick-off times, date-strip days, likely-score chips and other short numbers no longer lose their last digit; the Accuracy screen shows the bookmakers' favourite on the same matches next to the live record; section headers wrap instead of ending in "…" on narrow phones; scorer lines keep the minute and the own-goal or penalty mark |
| 2.20.0 | 20 Dec 2026 | Recent form as columns (date, opponent crest and code, the score in a result-coloured pill) with an Upcoming view of the next five matches; tables mark places with a thin coloured bar beside a plain position number; light mode has one green and plain white pages; calmer sizes throughout; sharper crests and emblems on high-density phones; the AI's call in Quick Picks starts hidden on new installs |
| 2.24.0 | 22 Dec 2026 | A new dock: Home, Scores, News and Stats in a floating pill, the chosen tab in a solid green capsule, and My Team as its own round button with your club's crest; it shrinks as you scroll down and comes back when you scroll up. Less text: explanations the screens already make clear are gone from Settings, Home, Predictions, the match page and badges |
| 2.25.0 | 2 Jan 2027 | The new dock and Settings tidied up on Android, after a check on an emulator: a solid dock with a gap above the three-button bar, which follows the app's theme; no last lines hidden under either; visible switches; the refresh circle only when you pull; Scores keeps long days whole while it updates. League alerts: Friday reminders know about last-minute picks, and alerts turned off while offline stay off |
| 2.23.0 | 21 Dec 2026 | Alerts with the app closed: kick-off wake-ups and kick-off alerts use alarm-clock alarms, which Android never holds back to save battery (an alarm icon may show before a match); the background check starts live tracking if a wake-up was missed; wake-ups are kept when a competition doesn't load; Settings › Alerts late or missing? tests alerts with the app closed, shows what the phone allows and a log of what the alerts did, with steps for each phone maker |
| 2.22.2 | 21 Dec 2026 | Formula 1 win and podium chances (Jolpica-F1 data) on the F1 page and the podium pick; cricket win and draw chances on upcoming matches (Cricsheet data); an Other sports note on Predictions linking to both; the update pop-up also checks when you come back to the app after a minute away; Settings lists all 20 football competitions and the new data credits; the F1 calendar no longer repeats the current race weekend |
| 2.22.1 | 21 Dec 2026 | Messages and questions in the app's own style (a card with the team's crest or an icon, the app's green or red buttons) instead of the phone's plain grey dialog; Teams you follow in Settings folds into one row with the count and a few crests |
| 2.22.0 | 20 Dec 2026 | Follow teams (a bell on each team page: alerts for all their matches); kick-off wake-ups start live tracking with the app closed, so goal and full-time alerts no longer wait for the app to be opened; line-ups checked every minute from 90 minutes before kick-off; no football Team news section (ESPN has no football injury data); offline checks no longer cancel scheduled alerts |
| 2.21.0 | 20 Dec 2026 | A calmer design: one font (Figtree) in sentence case and lighter weights instead of bold capitals; the MK green as the only accent in both themes, with competition colours only in headers; more room between sections, cards and rows; underlined tabs on match, league and team pages; a team comparison card on the match page |
| 2.19.0 | 19 Dec 2026 | Past seasons in Stats and on competition pages (table, results, player stats); the competition's emblem in its banner; a Players tab in the match centre; minutes, highlights and a shot map on the player page for a match |
| 2.16.0 | 6 Dec 2026 | Quick Picks cards show the AI's call when Show AI prediction when picking is on; line-ups no longer mark starters "off" and the bench "on" before kick-off; the level badge on Home always shows its name; text written in pieces can no longer be cut off on Android; "just now" instead of "0s ago"; the match page and Stats fade the tab row's edge when more tabs are hidden; shorter Data sources in Settings; the Season recap top bar matches the other screens |
| 2.15.0 | 6 Dec 2026 | A team for each widget (hold it, then Configure); Settings › Preview the widget, with every state and size; TalkBack reads the widget as one sentence, and layouts allow for large text; anonymous crash reports, on unless turned off in Settings › Privacy; each release is checked automatically before it's published |
| 2.14.1 | 6 Dec 2026 | The widget can be resized (2.14.0 couldn't be made smaller than 4×2), with layouts for one row and for two columns, and three sizes to choose from in the widget picker; the card is in your team's colour again (2.14.0 showed it grey); larger crests and type on big widgets |
| 2.14.0 | 6 Dec 2026 | The My team home-screen widget redesigned: a card in your team's colour, both crests, the score or kick-off time in the display face, your team marked; before a match the AI's call and the last result as W, D or L; a progress line during it; tap the clock to refresh; adapts to its size |
| 2.13.1 | 6 Dec 2026 | Badges no longer grow too tall and cover Pick history on Profile (Android); one notification when a new version is published, from the phone's background check (Settings switch to turn it off); update checks every 3 hours instead of 12 |
| 2.13.0 | 6 Dec 2026 | A new look on every main screen, in dark and light: three bright tiles on Home (My game, Leagues, Survivor), match cards and strips in both teams' colours with a live line that fills as the clock runs, a calendar strip on Scores, a face-off on Predictions, a live progress line and a violet AI prediction card on the match page, position, points and rating in the team header, a large top story in News, coloured position numbers in tables, badges as medals and a You vs the AI face-off; one top bar everywhere, a Survivor run timeline and loading placeholders. Predictions and game rules unchanged |
| 2.12.1 | 5 Dec 2026 | No false live data warning when a cup (the FA Cup, the League Cup) has no table; the warning names the league and the data that couldn't be read (for example "Premier League scores: only 3 of 10 matches could be read") |
| 2.12.0 | 5 Dec 2026 | Survivor: one team a week to win, never the same team twice, against the AI, with badges, a reminder and runs in private leagues (live leagues included); the goals outlook's likeliest scores now agree with the over/under and the call (measured first: the actual score among the five likeliest 51.4% of the time on 2025-26, against 50.0%), with a new total-goals row and the over/under shown on its likelier side |
| 2.11.0 | 4 Dec 2026 | An honest Accuracy screen: one row per sport, the model next to the bookmakers on the same games, no total across sports; football counts all 20 competitions on the call the app shows (50.8%, against 52.4% for the 11 original ones before), with the reason on screen and a per-league table; draws called only when the favourite is at most 6 points ahead (slightly more calls right); bookmaker odds just before kick-off (The Odds API's free plan); match events name each goal's scorer and the players booked, with the yellow cards back; light mode crisper and more colourful (clean off-white page, solid highlights, clean pastels instead of greyed tints, your team's card in its colours); long team names (Bournemouth, Galatasaray) shrink to fit on match cards, the match header and Quick Picks instead of being cut off or split mid-word |
| 2.10.0 | 4 Dec 2026 | Players shown as shirts in their team's colours (no photos); your own profile picture; match Overview in separate, roomier cards, and the tab bar clear of the Android status bar; Quick Picks no longer jumps or repeats cards when the list refreshes, and says when it can't load matches; Private leagues buttons and Predictions calls no longer cut off; pages no longer wider than the screen in the iPhone web app |
| 2.9.1 | 4 Dec 2026 | Player photos: names with letters such as ı, ø, æ, ð, ł or ß now match their photos (8 more players in the 14 leagues measured) |
| 2.9.0 | 4 Dec 2026 | Live leagues: tables that update by themselves, no sign-up; friends' league alerts from the server (overtakes, Monday awards, Friday nudge) with a test button; kick-off and full-time alerts for the iPhone web app; delete my data from the server. Runs on a free Supabase project, set up by a GitHub workflow |
| 2.8.0 | 3 Dec 2026 | Tables with each competition's places, weekly movement, Short/Full/Form and home/away views; fixtures and results grouped by day; competition banners with the season; line-ups redesigned on a clean pitch in the competition's colours. First release published by the release workflow |
| 2.7.0 | 30 Nov 2026 | Update notice in the Android app; a warning (with a report button) when ESPN's data changes shape, plus `npm run espn-check`; GitHub Actions for tests on every change, web app rebuilds and one-click signed releases |
| 2.6.0 | 29 Nov 2026 | iPhone web app on GitHub Pages: installable from Safari, IndexedDB storage, works offline, deep links, league invites; native iOS app configured and ready to build (EAS); privacy policy page; Android and iPhone wording throughout |
| 2.5.0 | 27 Nov 2026 | Opening animation; light mode redone (white cards with soft shadows, deep headers that keep white text readable, AA contrast for all text, crisp tinted backdrops); a visible line at the bottom of screen backdrops removed in both themes |
| 2.4.0 | 27 Nov 2026 | Player pages redesigned, with height, place of birth, career and national team from Wikidata; stats in plain words; news images that fail to load show the competition's colours, and repeated headline prefixes are removed; error screens so one broken screen can't crash the app; ESLint |
| 2.3.2 | 27 Nov 2026 | Line-ups redesigned: both teams on one pitch with full markings; player cards with photo or kit shirt in the colours actually worn, number, goals, assists, cards, substitution minute, saves and each player's xG; substitutes side by side with who they replaced |
| 2.3.1 | 27 Nov 2026 | NBA predictions: opponent-adjusted ratings (Step 12); 90% weight on bookmaker lines when listed for NBA, NHL and NFL |
| 2.3.0 | 26 Nov 2026 | Season simulator (title, top four, promotion, relegation chances, with the weekly change); xG table and deserved results; team strength history; public record of every prediction with commit links and a track record page; probability picks (Brier score); F1 podium and tennis picks; share cards with QR code; season recap; matchweek awards in private leagues |

Release notes: [docs/RELEASE_2_12.md](docs/RELEASE_2_12.md), [docs/RELEASE_2_11.md](docs/RELEASE_2_11.md), [docs/RELEASE_2_10.md](docs/RELEASE_2_10.md), [docs/RELEASE_2_9.md](docs/RELEASE_2_9.md), [docs/RELEASE_2_8.md](docs/RELEASE_2_8.md), [docs/RELEASE_2_7.md](docs/RELEASE_2_7.md), [docs/RELEASE_2_6.md](docs/RELEASE_2_6.md), [docs/RELEASE_2_5.md](docs/RELEASE_2_5.md), [docs/RELEASE_2_4.md](docs/RELEASE_2_4.md), [docs/RELEASE_2_3.md](docs/RELEASE_2_3.md), [docs/RELEASE_2_2.md](docs/RELEASE_2_2.md), [docs/RELEASE_2_1.md](docs/RELEASE_2_1.md), [docs/DESIGN_2_0.md](docs/DESIGN_2_0.md), and the Step reports in [docs/audit](docs/audit/).

---

## 15. Known limitations

- **iPhone is a web app for now:** no match alerts or widget. A native iPhone app needs the Apple Developer Program ($99 a year); everything else for it is ready ([docs/IOS.md](docs/IOS.md)).
- **Not on the Play Store.** The app is installed from the download page.
- **Live data comes from ESPN's unofficial feed.** It is fine for a free app; a commercial launch needs a licensed provider.
- **Alerts:** goal alerts for matches during which the app was never opened would need a paid live-data feed.
- **Live leagues and server alerts are new** (2.9): test alerts arrived on an Android phone and an iPhone (4 Dec 2026), but the real alerts (overtakes, Monday awards, Friday nudges, results) haven't been seen in use yet. They were rehearsed with made-up leagues on a real database (January 2027, `supabase/tests/rehearsal.test.ts`): right people, once, at the right time, after fixing the faults it found. Overtakes and Monday awards are only as fresh as members' cards: points reach the server when each phone opens the app, so someone who hasn't opened it since the weekend can be missing points at 07:00 UTC on Monday. An alert whose send fails is not tried again. Points come from each phone, so a determined person could still fake them.
- **Survivor is new** (2.12): runs settle from the results each phone sees, like the rest of the game, so a run shown in a league table could be faked. The AI makes its week's pick only when you make yours, so it plays only the weeks you play.
- **Full-time results from the server are delayed** (football-data.org's free tier); how late is not measured yet.
- **GitHub's schedule runs hours late** in this repository, so without the pipeline timer (section 11) the 6-hourly run is late and most pre-kick-off odds slots are missed.
- **Champions League predictions** depend on football-data.org's free plan for their fixtures. When that source is paused or refuses requests, they drop out until it's back. This happened from late November 2026 until a fix on 5 December; they were published again by 8 December.
- **Fixtures for the nine leagues added in 2.2** reach the published model only 2–4 days ahead; further out the app uses its on-device estimate.
- **The widget** refreshes every 30 minutes (or when you tap its clock), and about every 30 seconds while live tracking runs for your matches; otherwise a live score can lag.
- **Crash reports** cover errors in the app's JavaScript, not faults in Android's own code or in native libraries, which still close the app without a report. In the release APK the stack trace points into the packed app code (positions in one large file), so the message, the screen and the version are the main clues.
- **Football injuries and suspensions** aren't shown or used by the predictions: ESPN publishes them for the US sports only, and no free source with terms that allow this use has been confirmed. The one free candidate found, API-Football, couldn't be checked: its terms, pricing and documentation pages answer automated requests with a bot check (20 Dec 2026). Using it needs those terms read by hand and the owner's OK before any sign-up; its key would stay server-side.
- **Win probability** ignores tactics, injuries and substitutions, and assumes goals are equally likely in every minute.
- **Season forecasts** cover the 15 leagues decided by a plain table, not the Scottish Premiership, Belgium, Greece, MLS or the Champions League. They ignore point deductions and head-to-head tie-breakers.
- **The xG table** downloads every league match report once (cached afterwards), which is a lot of data the first time. The team comparison downloads the two teams' match reports the same way, once each (32 after 16 rounds).
- **Kick-off wake-ups (2.22.0)** were checked by building the APK (it compiles, and its contents and signature passed the release checks) and by unit tests of the timing rules, but not on a phone before release: nobody had yet watched a match with the app closed. Phones that restrict MK Sports' battery use can refuse them.
- **The dock and the shorter text (2.24.0)** were checked in the web build before release, and on an Android 14 emulator with a Pixel 6 screen on 2 Jan 2027: Home, Scores and Settings in dark and light mode, with gestures and with the three-button bar, the Android-only Settings rows, 1.3x text on a 360-point screen and reduced motion. The problems found there are fixed in 2.25.0 (News and Stats ending under the dock, Settings ending under the three-button bar, that bar staying white under the dark app, switches without a visible track, the refresh circle on automatic updates, and Scores dropping the matches after the 40th at each update, which made the end of a long day's list jump back up). Still not checked: a real phone, so how smooth the dock's animation feels, the navigation bars phone makers draw themselves, other Android versions and other screen shapes. The other pages that got the same room at their end (match, league, player, profile and others) share the code but were not looked at one by one, except Predictions and Model accuracy.
- **The closed-app alert changes (2.23.0)** were checked on an Android 14 emulator (the app's process killed, both test alerts on time, the check screen showing the result; not in deep Doze and not during a real match) and by unit tests of the test's rules, but not on a real phone before release. The auto-start shortcuts for each phone maker haven't been tried on those phones.
- **The F1 and cricket chances and the update check on coming back (2.22.2)** were checked in the web app (screen checks, and screenshots with sample race and match data in both themes) and by unit tests of the chance and timing rules, but not on an Android phone before release. Coming back to the app is detected through Android's app-state events, which the code handles but no test on a phone has covered.
- **The in-app messages and the folding Teams you follow row (2.22.1)** were checked in the web app (by the screen checks and by screenshots of the follow message, a delete question and the row, in both themes) but not on an Android phone before release. Android's back button closing a message as Cancel is covered by the code, not by a test on a phone.
- **The calmer design (2.21.0)** was checked in the web app (every main screen, both themes, by eye and by the screen checks) but not on an Android phone before release, where text is drawn by Android itself.
- **The screen checks** run the web build in Chromium, so they don't see problems that only Android's own text rendering causes (such as the digit clipping fixed in 2.18.1); the Android build is still checked by eye. They check one screen width (360 points), at the default text size.
- **F1 chances** don't know about grid penalties (they use the qualifying order), weather, safety cars or reliability, and update with the pipeline, so the after-qualifying version can arrive up to about 6 hours after qualifying. Between seasons there is nothing to show until the new calendar is published. Jolpica's data is for non-commercial use only: a paid version of MK Sports would need a commercial licence for it.
- **Cricket chances** cover only teams Cricsheet has enough matches for (international cricket and the main leagues); many domestic matches ESPN lists get none, and a team ESPN names differently from Cricsheet gets none. Players, the toss, the pitch and the weather aren't modelled. For club and franchise cricket the chances are only a little better than a coin toss (57.5% in testing).
- **No tennis predictions:** no free tennis results source whose terms allow this use could be found (21 Dec 2026). An on-phone model from ESPN's scoreboards, like the other sports', would carry the same terms question as the rest of the ESPN data; a paid data plan is the other route.
- **F1 and tennis picks** settle from ESPN's current scoreboards. A match that drops off the scoreboard before the app sees its result is void after 10 days.
- **The public record starts on 26 Nov 2026.** Force pushes to the `predictions` branch are not blocked by a repository rule yet (every pipeline run warns until they are).
- **Player facts** (height, birthplace, career) exist only for players with a photo, and come from volunteer-edited Wikidata: cleaned, but a recent transfer can take a while to appear.
- **The Zambia Super League isn't covered,** because no free source has complete data.
- **Past seasons** depend on what ESPN keeps: a season's table and player stats are ESPN's, and when ESPN has no table the app works one out from the results, without deductions, play-offs or the league's own tie-breakers. Loading a past season's results downloads a month of matches at a time (kept for a week afterwards).
- **Player match stats** are only what ESPN's free feed has per player. Passes, duels, touches, distance, speed and heatmaps aren't in it, and there are no ratings. A shot is matched to a player by name when ESPN gives no id, so two players with exactly the same name in one match could be mixed up.
- **Predictions are probabilities, not certainties.** Even the strongest calls were wrong about a quarter of the time in testing.

---

## 16. Documentation

| Document | What's in it |
|---|---|
| [docs/LIVE_SETUP.md](docs/LIVE_SETUP.md) | Live leagues and server alerts: setting up the free server |
| [docs/IOS.md](docs/IOS.md) | iPhone: the web app, and the steps to the App Store |
| [docs/RELEASE_2_9.md](docs/RELEASE_2_9.md) | 2.9: live leagues and server alerts |
| [docs/RELEASE_2_8.md](docs/RELEASE_2_8.md) | 2.8: tables, fixtures and line-ups redesigned |
| [docs/RELEASE_2_7.md](docs/RELEASE_2_7.md) | 2.7: update notice, ESPN format checks, GitHub Actions |
| [docs/RELEASE_2_6.md](docs/RELEASE_2_6.md) | 2.6: the iPhone web app and the native iOS set-up |
| [docs/RELEASE_2_5.md](docs/RELEASE_2_5.md) | 2.5: the opening animation and the light mode redesign |
| [docs/RELEASE_2_4.md](docs/RELEASE_2_4.md) | Everything new in 2.4: player pages with Wikidata facts, news fixes, error screens, lint; also 2.3.1 and 2.3.2 |
| [docs/RELEASE_2_3.md](docs/RELEASE_2_3.md) | Everything new in 2.3: season simulator, xG table, team strength, public record, probability picks, F1 and tennis, share cards, recap, awards |
| [docs/RELEASE_2_2.md](docs/RELEASE_2_2.md) | Everything new in 2.2: win probability, player xG, search, widget, backup, banker, accuracy measures, nine more leagues |
| [docs/RELEASE_2_1.md](docs/RELEASE_2_1.md) | Everything new in 2.1: sharing, leagues, notifications, line-ups, photos |
| [docs/DESIGN_2_0.md](docs/DESIGN_2_0.md) | The 2.0 design system and the game |
| [docs/SOURCE_REGISTRY.md](docs/SOURCE_REGISTRY.md) | Every data source, its terms as read, and whether it is used |
| [docs/audit/](docs/audit/) | Steps 1–12: how the prediction model was audited, rebuilt, measured and extended to 20 competitions, and how the season simulator was tested |
| [docs/PREDICTION_ENGINE.md](docs/PREDICTION_ENGINE.md) | The original prediction engine (server mode and the phone): models, explanations, versioning, backtests |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, data flow, jobs and caching (server mode) |
| [docs/API.md](docs/API.md) | Server API endpoints |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Future plans |
| [pipeline/README.md](pipeline/README.md) | Running the data pipeline |
