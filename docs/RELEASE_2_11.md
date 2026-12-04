# MK Sports 2.11: an honest Accuracy screen

2.11 changes how the app reports its own accuracy, calls draws a little more carefully, and is ready for bookmaker
odds taken just before kick-off. It also brings three changes the iPhone web app has had since 4 December 2026:
named goal scorers in match events, a crisper light mode, and long team names that fit.

Measured figures and how they were chosen: [docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md](audit/STEP13_ODDS_DRAWS_ACCURACY.md).

## The Accuracy screen

Until 2.10 the screen led with one hit rate, about 55%. It mixed football (about 52%) with NBA games (about 66%) and
any other sport the phone had opened. A football match has three possible results and a US game two, so that figure
mostly showed which sports were counted.

**Now, one row per sport.** Each row shows the model's hit rate next to the bookmakers' favourite on the same games,
and the number of games. There is no total across sports.

| Sport | Games | Model | Bookmakers |
|---|---|---|---|
| Football, 20 competitions (2024-25 and 2025-26) | 14,205 | 50.7% | 51.0% |
| NBA (2025-26) | 1,322 | 68.5% | 68.6% |
| NHL (2025-26) | 1,394 | 54.6% | 55.5% |
| NFL (2025) | 284 | 64.1% | 64.8% |

- **MLB:** there is no bookmaker comparison. Once you've opened baseball, the app shows its own replay of the last 12
  months, labelled as measured on this phone.
- **Football by league:** a new table lists every league, the model against the bookmakers on the same matches.
- **Gone:** the mixed headline tiles, the "By source" table, and the table of the new model against the previous
  engine (the league table replaces it). The rest of the screen is unchanged.

### Why football is lower than before

The football figure falls from 52.4% to 50.8% (all 14,423 matches). The model didn't get worse; the figure now counts
more, and harder, leagues:
- **Before:** the 11 original competitions only, graded on the most likely outcome.
- **Now:** all 20 competitions in the app, graded on the call the app shows, draws included.
- **The 9 leagues added in 2.2** (lower divisions, Scotland, Belgium, Greece) are harder to call for everyone: the
  model got 49.1% right and the bookmakers 49.0% on the same 6,663 matches.
- **On the 11 original competitions** the model gets 52.3% (52.2% against the bookmakers' 52.8% on the same 7,542
  matches).

The screen explains this under the football row. Older versions of the app also show the new football figures once
they download the new file, without the explanation.

## Draw calls

A draw is now called when the model gives it at least 30% and the favourite is at most 6 points ahead of it. It
was 31% and 12 points, chosen when the app had 11 competitions.
- **Chosen** on the 2024-25 season of all 20 competitions, and **kept** because the 2025-26 season was not worse
  (50.70% of calls right against 50.60%).
- **Fewer draw calls:** about 1 match in 21 instead of 1 in 15. They come true just as often as before, 33% of the
  time, while 26% of all matches end level.
- **Over both seasons,** calls shown went from 50.5% to 50.8% right.
- **Upcoming matches** whose call changes get a new version of their prediction, marked "the rule for calling draws
  changed". Predictions made before kick-off are never rewritten.

## Bookmaker odds just before kick-off (off until a key is added)

The model uses bookmaker odds when they're out. Until now they came from football-data.co.uk on Tuesdays and Fridays,
so they were often a day or more old by kick-off.
- **What's ready:** a light job that takes odds from The Odds API about 40 minutes before kick-off, for 15 of the 20
  competitions, and republishes the predictions.
- **What it costs:** nothing. The Odds API's free plan gives 500 credits a month. The job stops at 450 and always keeps
  50; replayed over last season it would have used about 270 a month.
- **Off for now:** it starts when the free key is added to the project's settings. Until then nothing changes.
- **Expected gain:** at most about half a point of hit rate. That is a ceiling, not a measured gain, and it can't be
  backtested (historical odds from The Odds API are paid). The Accuracy screen will compare predictions made with these
  odds and with the Tuesday/Friday odds on the same matches once matches are graded.

The app still never shows odds.

## Also new (in the iPhone web app since 4 December)

- **Match events name the scorers.** Each goal shows who scored, and the players booked are listed again, yellow cards
  included.
- **Light mode is crisper and more colourful:**
  - a clean off-white page with solid highlights;
  - clean pastels instead of greyed tints;
  - white header buttons and tiles with soft shadows;
  - your team's card on Home in the team's colours.
  - Dark mode is unchanged.
- **Long team names fit.** Names such as Bournemouth and Galatasaray shrink to fit on match cards, the match header and
  Quick Picks, instead of being cut off or split mid-word.
