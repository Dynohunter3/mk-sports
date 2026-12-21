# Formula 1 predictions: win and podium chances

- **Results:** `audit/results/f1_backtest.json` (`python -m mkmodel.f1 backtest`, from `pipeline/`).
- **Code:** `pipeline/mkmodel/f1.py` (with tests in `pipeline/tests/test_f1.py`); the app reads the published
  `f1.json` through `mobile/src/data/f1model.ts`.
- **Data:** Jolpica-F1 race and qualifying results, 2014 to the 2026 Abu Dhabi Grand Prix. Jolpica's data is
  CC BY-NC-SA 4.0 and its API is free for non-commercial use (terms read on 21 Dec 2026; registry entry `jolpica`).
  Nothing here comes from ESPN.

## Short answer

- **After qualifying** (the version most people will see on race day), on the 115 races of 2022-2026:
  - the AI's favourite won **57.4%** of races. Simply backing the pole-sitter won **58.3%**. The model does
    **not** pick winners better than the grid; the difference is one race.
  - Its win chances are clearly better than the grid's alone: win log loss **1.25** against **1.39** for a model of
    the grid alone fitted the same way (equal chances for every car: 3.01). Lower is better.
  - Its podium names **1.95** of the three podium drivers on average; the top three in qualifying name **1.92**.
- **Before qualifying:** the favourite won **45.2%** of races, against **43.5%** for "the championship leader wins"
  and 38.3% for "last race's winner wins". It names 1.52 of the three podium drivers.
- **Season to season it swings a lot**, because one car can dominate (2023: the favourite won 82% before
  qualifying) or the field can be close (2026: 22%).

| 2022-2026, 115 races | Favourite won | Podium drivers named (of 3) | Win log loss |
|---|---|---|---|
| After qualifying | 57.4% | 1.95 | 1.25 |
| Pole-sitter / top three in qualifying | 58.3% | 1.92 | — |
| The grid alone, fitted (log loss only) | — | — | 1.39 |
| Before qualifying | 45.2% | 1.52 | 1.71 |
| Championship leader | 43.5% | — | — |
| Last race's winner | 38.3% | — | — |
| Equal chances (a random pick) | about 5% | — | 3.01 |

By season (favourite won, before / after qualifying): 2022 68% / 41%, 2023 82% / 77%, 2024 29% / 54%,
2025 29% / 54%, 2026 22% / 61%.

## The model

- **Form, before each race, from earlier races only:** four exponentially weighted averages (half-life 8 races):
  - driver qualifying and team qualifying (a session scores 1 for first down to 0 for last);
  - driver race finish and team race finish (retirements left out, since most aren't the driver's doing).

  At each new season only 20% of the weight carries over (cars change). A driver with little history is pulled
  toward the team's numbers.
- **After qualifying, two more numbers:** minus the log of the qualifying position (pole matters much more than
  P2 versus P3, which a straight line missed: an earlier version with a linear grid term had its favourite win only
  53% of races), and 1 for pole.
- **Combining them:** a Plackett-Luce model, in which each driver's chance to finish ahead of everyone still
  racing is proportional to exp(strength), with the strength a weighted sum of the numbers above. The weights are
  fitted by maximum likelihood on the top three of every race from 2016 up to the season before the one predicted
  (refitted each season, as the pipeline does). Podium chances come from 20,000 simulated races.

## Protocol

- **Settings chosen on 2020-21 only** (fitted on 2016-19): half-life 2, 3, 4, 6 or 8 races; 20%, 40% or 60% of
  the weight kept at a new season. The best win log loss on 2020-21 was half-life 8 with 20% kept, and that was
  used unchanged for the test. Differences between settings were small (log loss 1.64 to 1.68).
- **Test: 2022-2026**, races the settings never saw; the weights are refitted before each test season on all
  earlier seasons from 2016.
- **The grid term** (log rather than straight line) was changed after the first test run, so the "after
  qualifying" figures are not fully untouched by the test seasons. Before qualifying they are.

## Limits

- Grid penalties are not known from qualifying results: the model uses the qualifying position, not the
  starting grid.
- Weather, safety cars, strategy and reliability are not modelled; they are a large part of why F1 is hard to call.
- Round 1 of a season is only predicted after qualifying, because last season's line-ups may not hold.
- Sprint races are not used.
- Predictions update when the pipeline runs (every 6 hours), so the after-qualifying version can arrive up to
  about 6 hours after qualifying ends.
