# Cricket predictions: win chances from Cricsheet results

- **Results:** `audit/results/cricket_backtest.json` (`python -m mkmodel.cricket backtest`, from `pipeline/`).
- **Code:** `pipeline/mkmodel/cricket.py` (tests: `pipeline/tests/test_cricket.py`). The app reads the published
  `cricket.json` through `mobile/src/data/cricketmodel.ts` (tests: `cricketmodel.test.ts`).
- **Data:** Cricsheet, 23,646 matches from 2005 to 19 Dec 2026: Tests, ODIs and T20 internationals (men and women),
  plus the leagues and domestic competitions Cricsheet covers (IPL, Big Bash, The Hundred, county cricket and
  others). Open Data Commons Attribution License (licensing page read on 21 Dec 2026; registry entry `cricsheet`).
  Nothing here comes from ESPN. The app only uses ESPN's scoreboard, which it already showed, to know which
  matches are coming up.

## Short answer

Tested on 2023-2026 with settings chosen on 2019-2022. Matches with a winner only; draws and ties are left out of
these figures, and Tests are covered separately below.

| 2023-2026 | Matches | Favourite won | Log loss | Brier |
|---|---|---|---|---|
| **Internationals: the model** | 4,451 | **69.2%** | **0.577** | 0.198 |
| Internationals: a plain Elo | 4,451 | 65.6% | 0.618 | 0.215 |
| **Club and franchise: the model** | 4,584 | **57.5%** | **0.679** | 0.243 |
| Club and franchise: a plain Elo | 4,584 | 58.1% | 0.678 | 0.242 |
| A coin toss | — | 50% | 0.693 | 0.250 |

- **Internationals:** clearly better than a plain Elo rating. When the home side was known (2,548 matches), it won
  60.7% of them, and the model's favourite won 70.5%.
- **Club and franchise cricket:** the tuning did **not** carry over. The model is no better than a plain Elo
  (57.5% against 58.1%, log loss 0.679 against 0.678), and both are only a little better than a coin toss. T20
  leagues are close to unpredictable from results alone: men's club T20 scored 56.2% (log loss 0.687). The app
  says so next to the chances.
- **Confidence means something:** when the model gave a side 70% or more, that side won 79.8% of internationals
  (2,170 matches) and 68.4% of club games (450). Under 60%, it was 54% for both.
- **Tests and first-class, three ways (win, draw, loss):** the draw chance is the pool's draw rate over the three
  previous years. On 154 men's Tests in 2023-2026 (18 drawn), log loss 0.938, against 0.991 using that draw rate
  with the rest split evenly. On 854 first-class matches (360 drawn): 1.070 against 1.085.

## The model

- **Pools:** an Elo rating per team, kept separately for men and women, for international and club teams, and for
  three families of format: Tests and first-class, one-day (ODIs and List A), and T20 (including The Hundred).
- **Home advantage:** a side counts as at home in a city (or ground, when Cricsheet gives no city) where it has
  played at least twice and at least three times as often as its opponent. Neutral venues and tournaments stay
  neutral. Worth 80 Elo points for internationals and 25 for clubs.
- **Margin of victory:** a win counts for more the bigger it was: runs as a share of the winner's total, or
  wickets in hand out of ten. The change is multiplied by 1 + 2 x that share.
- **New teams** learn fast: K is 64 for a team's first five matches (afterwards 28 for internationals and 12 for
  clubs).
- **New year:** club ratings are pulled 30% back toward average at a team's first match of a new year, because
  squads change. International ratings are not.
- **Published:** the ratings of teams with at least 10 rated matches in the pool and a match in the last three
  years: 575 teams in 11 pools (21 Dec 2026), plus each team's home places, so the phone can apply the same home
  rule. The phone matches ESPN's names ("New Zealand Women" is New Zealand in the women's pool; "Hyderabad (India)"
  is Hyderabad), and works out the chance. A match where either team has no published rating gets none.

## Protocol

- **Validation 2019-2022, test 2023-2026.** Ratings run through every match in date order, so each prediction
  uses only earlier results.
- **Searched on validation log loss:** K (12 to 40), home advantage (0 to 120), margin weight (0 to 2), K for new
  teams (off or 64) and for how many matches (5, 10 or 20), and the new-year pull (0 to 0.3).
- **One step was taken after a look at the test years:** a first search chose one setting for all teams. The
  test figures by kind showed it doing worse than a plain Elo on club T20. International and club teams were then
  given separate settings, each again chosen on 2019-2022 only. The separate settings were not chosen by their
  test results, but the decision to split was. On the test years the international model improved (log loss 0.592
  and 68.2% with the shared setting, 0.577 and 69.2% split), and the club model barely changed (0.683 shared, 0.679
  split, plain Elo 0.678).

## Limits

- **Coverage is Cricsheet's:** international cricket and the main leagues. Many domestic competitions ESPN shows
  (the Vijay Hazare Trophy, Pakistan's National T20 Cup, the Australian women's one-day league) have too little in
  Cricsheet, so those matches get no chances.
- **Names must match:** a team that ESPN names differently from Cricsheet (a sponsor's name, a renamed state)
  gets no chances until the names line up.
- **Players aren't modelled:** a side resting its stars, a new squad or an injury is invisible to the ratings.
  Nor are the toss, the pitch or the weather.
- **Home detection depends on ESPN's ground name** containing a city or ground the team often plays at. When it
  doesn't, the match is treated as neutral, which understates the home side.
- **New matches arrive with Cricsheet's updates,** usually within a couple of days, and the pipeline reads them at
  most every 12 hours.
