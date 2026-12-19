# Live football accuracy, 22 November – 18 December 2026

Prompted by "the prediction model has been very inaccurate of late". Everything below was measured on 19 December 2026
from what this service published: every version of `football_predictions.json` on the `predictions` branch (104
prediction runs) and the graded matches in `accuracy.json`. Results were spot-checked against TheSportsDB.

## Summary

- **Nothing in the model is broken.** On the 495 graded matches that had bookmaker prices when they were predicted,
  the calls the app showed were right 49.1% of the time and the bookmakers' favourite 48.5%. The probability quality
  was identical: RPS 0.2042 for both (lower is better).
- **The dip is these weeks' matches, not a decline.** The live hit rate is 48.3% over 571 matches against 50.8% in
  the backtest. That is inside the range chance allows (46.7–54.9%). Week by week it has been flat at about 48%. Only
  the first 25 graded matches (22–23 November) came in high: 64% on the most likely outcome.
- **More draws and fewer away wins than usual.** Results were 43.6% home wins, 27.1% draws and 29.2% away wins. The
  forecasts averaged 44.2%, 24.3% and 31.5%. The bookmakers' prices on the same matches averaged a 24.3% draw too,
  and on 14,423 backtest matches the model's draw chances came true as often as they said (25.9% predicted, 26.0%
  happened). So nothing was recalibrated: fitting four weeks of results would make the model worse, not better.
- **The one real gap is fresh odds.** The pre-kick-off odds job should start every 30 minutes, but GitHub starts it a
  few times a day and the pipeline timer that fixes this (docs/LIVE_SETUP.md, step 7) is off. Only 9 of the 571
  graded matches had prices fetched within 90 minutes of kick-off. Step 13 put the most this can add at about half a
  point of hit rate. That is an upper bound, not a measured gain.

## Week by week (the call the app showed)

| Week (kick-offs from) | Graded | Right | Hit rate |
|---|---|---|---|
| 23 Nov | 148 | 71 | 48.0% |
| 30 Nov | 152 | 73 | 48.0% |
| 7 Dec | 209 | 100 | 47.8% |
| 14 Dec (to the 18th) | 18 | 8 | 44.4% |

These are the 527 graded matches whose last pre-kick-off version is in the published history. The other 44 were
predicted before that history starts.

## Against the bookmakers, same matches

The bookmakers' probabilities are the margin-free prices each prediction was itself made with. Matches predicted
without prices are left out.

| | Matches | Hit rate | RPS |
|---|---|---|---|
| Our calls | 495 | 49.1% | 0.2042 |
| Bookmakers' favourite | 495 | 48.5% | 0.2042 |

The pipeline's own figure, published at 15:02 UTC on 19 December from its store, finds the prices for 546 graded
matches: our calls 49.5%, the bookmakers' favourite 48.9%, RPS 0.2044 for both.

The call shown differed from the bookmakers' favourite in only 7 of the 495, mostly draw calls. Where prices exist,
the published forecast stays very close to them, as it was designed to.

## Matches predicted without prices

There were 32 such matches: 9 right (28%).

- **18 were in the Champions League.** It gets no prices by design: there were no historical Champions League prices
  to test the with-odds blend on (Step 13). 6 were right, against 9.3 expected from the forecasts' own
  probabilities. The upsets included Bayern 3–5 Slavia Prague, Arsenal 2–4 Real Madrid and Liverpool 1–2 Porto. On
  188 backtest matches the Champions League model was right 60% of the time.
- **14 were league matches** that kicked off on a Friday or Monday night. Football-data.co.uk's Tuesday/Friday
  prices didn't reach them in time, and no pre-kick-off run happened 20–65 minutes before kick-off. 3 were right,
  against 7.0 expected.

Both groups are small. Their shortfall is within what chance produces at these sizes.

## Goals

| | Matches | Predicted | Happened |
|---|---|---|---|
| Goals per match (expected goals) | 527 | 2.87 | 3.01 |
| Over 2.5 goals | 571 | 54.5% | 57.6% |

Over 2.5 Brier score: 0.2389, against 0.2442 for always saying the actual rate. The three 10-point bands that hold
509 of the 571 forecasts came true within a few points of what they said (0.4–0.5: 46% said, 47% happened; 0.5–0.6:
55% and 57%; 0.6–0.7: 64% and 68%). The 31 forecasts at 0.3–0.4 said 38% and 55% happened. A high expected-goals
total such as Bournemouth 2.6 – 1.0 Coventry goes with the bookmakers' own 68% for a Bournemouth win, not a fault.

## Freshness

- **Pre-kick-off odds:** 36 runs between 5 and 19 December, all started by GitHub's own schedule. None was started by
  the pipeline timer, and every data-pipeline log says "Pipeline timer: off (no PIPELINE_DISPATCH_TOKEN secret)".
- **Prediction age:** the prediction graded for a match was a median 17.0 hours old at kick-off. 90% were under 45.1
  hours old.

## What changed

- **`accuracy.json` → `live.bookmaker_same_matches`** (mkmodel/production.py). This puts the live record next to the
  bookmakers' favourite on the same graded matches, using the prices each prediction was made with. It covers the
  whole live record and the last 30 days. It also gives the hit rate of the call shown and RPS for both.
- **Accuracy screen, "Football: live record vs testing".** A new line under the band reads, for example: "Same 495
  matches: the bookmakers' favourite won 48%, our calls 49%." It appears once 30 or more such matches are graded, so a
  dip anyone can see is put next to how the bookmakers did on the same matches.

## What would help, and costs nothing

The pipeline timer (docs/LIVE_SETUP.md, step 7) needs a fine-grained GitHub token, about 5 minutes to set up. With
it, the pre-kick-off odds job runs at :11 and :41 as designed. Most league matches then get prices from 20–65 minutes
before kick-off, within the free plan's 450 credits a month. The Friday and Monday night matches above get prices at
all.

**Update, 19 December 2026: the timer is on.** supabase-deploy (18:38 UTC) stored the token and reported "pipeline
timer: ok". The timer's first start of prekick-odds was at 18:41:00 UTC, on its slot. It found Belgian and Italian
league matches due and updated the bookmaker odds of 14 predictions just before kick-off. The Odds API had then used
19 credits this month, with 431 left under the cap. What this does to the live record is not measured yet: the
freshness figures above are from before the timer, and should be measured again once a few weeks of matches are
graded with it.

## Side effect: a mid-month refit

`production.py` is part of the model's code fingerprint (`MODEL_CODE`), so adding the accuracy field to it made the
next run refit the December bundle. The cutoff was the same (1 December), but the data before it had been corrected
since the 1 December refit: data version efa58d0641cd became b625f23c2e09. The model version went from
fb-2026-12-cbfa4a1f to fb-2026-12-7e33852c, and every upcoming forecast got a new version.

The forecasts moved by 0.8 points on average and at most 2.4. 8 of 261 calls changed, all of them on near toss-ups
(no outcome above 37%). This is the same procedure the 1 January refit will run anyway. Its effect on accuracy is not
measured. Moving the accuracy code to a module outside the fingerprint would avoid this next time, but that move
would itself trigger one more refit.

