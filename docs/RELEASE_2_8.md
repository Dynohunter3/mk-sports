# MK Sports 2.8: tables, fixtures and line-ups

Inspired by the layout of the official Premier League app: zone bars, arrows, Short/Full/Form views, day-by-day fixtures and a clean line-up pitch. Nothing was taken from that app (no artwork or logos). Every competition gets these in its own MK Sports colours.

## Tables

- **Each competition's places, as a coloured bar beside the position.** They come from ESPN's own note on each row, so every league has its real rules:
  - **Premier League:** Champions League 1–4, Europa 5, relegation 18–20.
  - **Bundesliga:** adds a relegation-playoff place.
  - **Championship:** promotion, promotion play-offs and relegation.
  - **LaLiga:** five Champions League places this season.
  - **One colour set throughout:** Champions League blue, Europa orange, Conference green, promotion green, play-offs light green, relegation red. A legend sits under the table.
  - **NBA:** ESPN gives no notes, but the lines are fixed: play-offs 1–6 and play-in 7–10 in each conference.
  - **NFL and NHL:** no bars, because their play-off seeding isn't a simple cut-off.
- **Places gained or lost in the last 7 days** (▲ ▼).
  - ESPN's own "rank change" field was 0 for every team in all eight leagues checked, so the app works it out from the season's results stored on the phone.
- **Short, Full and Form views:**
  - **Short:** P W GD Pts;
  - **Full:** P W D L GF GA GD Pts, with three-letter codes so nothing is cut off;
  - **Form:** points and the last five league results.
- **Home and away tables,** from the season's results.
- **Points deductions** are marked with \* and explained, for example "Southampton: 4 points deducted" in the Championship.
- **Never shown wrong:** movement, home/away and form appear only when the results on the phone agree with ESPN's official table (played and points for every team, after deductions). If anything is missing, they're left out.
- **Code:** `src/data/tables.ts` and `src/data/tableextras.ts` with tests (zones, tables, home/away, deductions, movement, form, seasons); `src/components/leaguetable.tsx`; `StandingsTable` in `src/components/match.tsx`.

## Fixtures and results

- **Grouped by day:** "Today", "Yesterday", "Sat 6 Dec".
- **One centred line per match:** home team, score or kick-off time, away team.
- **Under each match:**
  - finished: FT, and whether the AI's call was right;
  - live: the minute, in red;
  - not started: the AI's call, such as "AI: Liverpool 43%".
- On the Stats tab and on each competition's page.

## Competition banners

- **What's in it:** the competition's colours, soft diagonal bands of our own design, its name and the season ("2026/27", or "2026" for calendar-year competitions).
- **Tabs:** sit underneath the banner.

## Line-ups

- **Before:** a green striped pitch, thick coloured rings, number badges, an xG box under every player, and team bars across the middle.
- **Now:**
  - **Pitch:** flat, in the competition's colour, with thin markings. Deep in dark mode, a pale tint in light mode.
  - **Each player:** the photo, or a shirt in the kit actually worn, then "number Name" on one line.
  - **Markers:** the minute he went off, a card, goals and assists, all small around the picture.
  - **Clubs:** each club's name, kit colour and formation above and below the pitch.
  - **Player xG:** a switch, off by default. When on, it shows a small "0.27 xG" line under each name.
  - **Substitutes:** use the same lighter styling.

## Checks

- **App tests:** 122 passed (6 new); type check passes; lint 0 errors.
- **Seen in a browser** (web build, phone size, live data):
  - **Tables:** Premier League in all views and home/away; LaLiga, Bundesliga, Championship and NBA tables; in both themes.
  - **Fixtures and results.**
  - **A real match's line-ups:** Brentford 1–1 Arsenal, in both themes, with and without xG.
- **Not tested on a phone:** long names in a row of four shrink to fit on phones. The web preview cuts them instead.
