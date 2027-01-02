# Live football accuracy since the pipeline timer, 19 December 2026 – 1 January 2027

Follow-up to [LIVE_ACCURACY_2026_12.md](LIVE_ACCURACY_2026_12.md), which left the timer's effect unmeasured.
Measured on 2 January 2027 from every version of `football_predictions.json` on the `predictions` branch (249
versions), `accuracy.json` of 00:26 UTC (846 graded matches) and the logs of the 691 prekick-odds runs since the timer
came on. The 846 matches rebuilt from the history give the published hit rate and RPS exactly.

"Before" and "after" mean kick-off before or after the timer's first start, 18:41 UTC on 19 December. "Fresh" means The
Odds API's prices, fetched at most 90 minutes before kick-off. The last graded match was on 30 December.

## Summary

- **The timer delivers fresh odds.** 159 of 197 graded matches (81%) had fresh prices, against 29 of 649 (4%) before.
  In the 15 leagues the job covers it is 159 of 174 (91%), against 29 of 508 (6%).
- **Every start was on time.** All 638 half-hourly slots had a timer start, at most 3 seconds late.
- **Whether accuracy improved can't be told yet.** The hit rate was 51.8% after and 48.2% before, but 197 matches put
  ±7 points of chance on the first figure. The difference, +3.5 points, has a 95% range of −4.2 to +11.6.
- **Two faults cost 11 of the 15 missed matches.** Rescheduled matches are stored twice and the stale copy is graded (6).
  Site rebuilds blocked the odds job on one afternoon (5). Both are now fixed (see the end).

Nothing in the model was changed or recalibrated.

## Does the job start on schedule?

| prekick-odds, 19 Dec 18:41 – 2 Jan 01:11 UTC | |
|---|---|
| Half-hourly slots | 638 |
| Started by the timer | 638 |
| Latest start after its slot | 3 seconds |
| Extra starts by GitHub's own schedule | 53 |
| Runs that found a covered match due | 78 |
| … and called The Odds API | 54 (84 calls) |
| … and found the prices already fresh | 19 |
| … and were skipped or cancelled | 5 |

In the two weeks before the timer, GitHub's schedule made 37 starts for about 700 slots. No call failed and none was
refused for budget. December's credits were at 97 of the 450 cap when the last December run planned its call. The timer
also started data-pipeline in all 53 of its six-hourly slots.

## Freshness

| | Before | After |
|---|---|---|
| Graded matches | 649 | 197 |
| Fresh prices, all leagues | 29 (4%) | 159 (81%) |
| Fresh prices, the 15 covered leagues | 29 of 508 (6%) | 159 of 174 (91%) |
| Prediction age at kick-off, median | 16.2 hours | 0.8 hours |
| Prediction age, 90% were under | 44.8 hours | 26.5 hours |
| Same, covered leagues only | 42.0 hours | 1.2 hours |

- The fresh prices were a median 47 minutes old at kick-off. Every graded prediction after the change was published
  before kick-off, though one by only a minute.
- The other 23 matches after the change were in LaLiga 2, Serie B and 2. Bundesliga. The Odds API job doesn't cover
  these, so their predictions were still a median 29 hours old.
- 18 of the 29 fresh matches before the timer kicked off on 19 December itself, when GitHub happened to run the job
  more often.
- The December audit's "9 of 571" counted only fresh matches that also had an earlier Tuesday/Friday prediction. The
  full count at that time was 11. This changes nothing in its conclusion.

### The 15 covered matches without fresh prices

| Matches | Why |
|---|---|
| 6 | **Stored twice after a reschedule.** Chelsea–Aston Villa and five Portuguese matches. The original entry kept its old kick-off, so its prediction stopped updating once that time passed. A second entry (`…#2`) had the right time and got fresh prices 46–61 minutes before kick-off. The result was graded on the original: no prices, 53–146 hours old. |
| 5 | **The odds job was held up on 20 December.** Releases and web app rebuilds start data-pipeline, which shares a queue with the odds job. While one was waiting, the job skipped its turn by design (3 runs) or was pushed out of the queue (2). Arsenal–Manchester United was one of the five. |
| 2 | **Called in time, but no new version.** Westerlo–Gent and Southampton–West Ham had prices 91 and 180 minutes old. A later call was made, and a version is only written when something changes, so the price had probably not moved. |
| 2 | **Called in time, but no price reached the match.** Olympiakos–Panetolikos and Mechelen–Waregem kept their Tuesday/Friday prices. The logs don't say why. |

In all six duplicated matches both entries made the same call, so the hit rate is not affected. Nine pairings are still
listed twice in the current file, for example Sporting–Santa Clara on 2 January.

## Accuracy

Ranges are 95%. RPS: lower is better.

| | Before (649) | After (197) | Difference |
|---|---|---|---|
| Hit rate, the call shown | 48.2% (±3.8) | 51.8% (±7.0) | +3.5 points (−4.2 to +11.6) |
| RPS | 0.2054 | 0.1899 | −0.015 (−0.034 to +0.004) |
| Hit rate, covered leagues only | 48.2% of 508 | 52.3% of 174 | |

Both ranges include no change. These are also different matches, and the model was refitted on 19 December, so even a
clear difference could not be credited to the timer alone. With groups this size, only a true change of about 11 points
would be detected reliably. Step 13 put the most that fresh odds can add at about half a point.

### Against the bookmakers, same matches

The prices are the margin-free ones each prediction was made with. Matches without them in the published history are left
out, so the total (764) is lower than the 808 in `accuracy.json`, which reads the pipeline's store.

| | Matches | Our calls | Bookmakers' favourite | Our RPS | Bookmakers' RPS |
|---|---|---|---|---|---|
| Before | 573 | 48.9% | 48.3% | 0.2027 | 0.2027 |
| After | 191 | 51.8% | 49.2% | 0.1917 | 0.1926 |

The bookmakers' favourite did better after the change too, so part of the rise is easier matches. Our lead after it is 99
right against 94. It comes from the 10 matches where the two differed: 6 went our way, 1 went theirs and 3 went to
neither. That is too few to call an edge.

### Fresh prices against Tuesday/Friday prices, same matches

This is the fairest test of the timer: each match's graded prediction against its own last one made with
football-data.co.uk's prices.

| Kick-offs | Matches | Fresh: right | Tue/Fri: right | Fresh RPS | Tue/Fri RPS |
|---|---|---|---|---|---|
| After the timer | 154 | 81 (52.6%) | 76 (49.4%) | 0.1892 | 0.1898 |
| All (`odds_split`) | 181 | 97 (53.6%) | 93 (51.4%) | 0.1869 | 0.1876 |

It leans towards fresh prices but doesn't settle it. After the timer, the RPS difference is −0.0006 (−0.0029 to
+0.0018), and only 10 of the 154 calls changed.

## What this leaves open

- **Look at accuracy again when more is graded, using the same-match comparison.** Pinning a half-point gain down to
  ±0.5 points would take roughly 6,000 matches, more than a year at this rate. Freshness can be checked at any time.
- **33 matches on 19 December were graded on a version published 7 minutes after their 15:00 kick-off.** It was computed
  at 14:57, and grading goes by that time. They are in "before"; none has happened since.

The ranges for differences and RPS come from resampling matches (4,000 draws). They treat matches as independent, so the
true uncertainty is, if anything, a little wider.

## Fixed afterwards: rescheduled matches stored twice

The sources don't move a match at the same time. openfootball often keeps the weekend date when football-data.org
already has the real one, and `mkdata/linker.py` only joined listings at most one day apart. It now treats unfinished
listings of the same pairing as one match when they are up to 30 days apart, or up to 120 once the older date has
passed. An exact time beats a bare date, and a passed or postponed date gives way to the new one. If one source lists
both dates, they are two real meetings (Scotland, Belgium, Greece) and stay apart.

Checked on a store rebuilt from openfootball and football-data.co.uk for seven leagues, 2023-24 to now. None of the 8,484
stored matches changed, including 666 real repeat meetings. football-data.org needs a key, so its fixtures were put back
from the published file: the old code then made 11 duplicates and the new code none, each at the right kick-off.

The next pipeline run rebuilds the match list, so the copies go then. The results already graded are left as they were
published.

## Fixed afterwards: the odds job held up

One queue keeps the jobs that publish from running at the same time. Timings of all 92 full pipeline runs and 77 odds
jobs, 19 December to 2 January, showed three causes:

| Cause | Measured | Fix |
|---|---|---|
| Only one job could wait, and a newcomer replaced it | 5 odds jobs skipped or thrown out on 20 December | GitHub's `queue: max`: every job waits its turn |
| Web app rebuilds and releases ran the whole pipeline to publish a page | 35 of the 92 runs; the median run held the queue for 14 minutes | A short job of their own, `publish-site` |
| The daily photo refresh often fell in the 18:17 run | 12 runs longer than 29 minutes, the longest 47; an odds job waited 19 minutes on 26 December | Photos wait for a run with no covered kick-off in the next 2¼ hours |

An odds job for a 15:00 or 15:30 kick-off can wait about 25 minutes before it is too late. Without photos, the longest of
the 92 runs took 20. The queue setting was tried on GitHub first: with the default, 2 of 4 waiting jobs were thrown out;
with `queue: max`, all 5 ran, one at a time, including one from another workflow.

## Update, 2 January 2027, 10:24 UTC

The two-week check planned on 19 December. Rebuilt separately from the `predictions` branch, with 13 more matches graded
(kick-offs on 1 January). "Before" comes out the same as above.

| | Before (649) | After (210) | Difference (95% range) |
|---|---|---|---|
| Hit rate, the call shown | 48.2% (±3.8) | 52.9% (±6.8) | +4.6 points (−3.1 to +12.4) |
| RPS | 0.2054 | 0.1889 | −0.017 |
| Fresh prices, all leagues | 29 (4%) | 172 (82%) | |
| Fresh prices, the 15 covered leagues | 29 of 508 (6%) | 172 of 187 (92%) | |

- **Accuracy is still not settled.** The range includes no change, and these are different matches.
- **Same matches, fresh against Tuesday/Friday prices** (183): 53.6% against 51.4% right, RPS 0.1874 against 0.1882. Also
  too close to call.
- **Against the bookmakers' favourite** (821 matches, all since November): 50.2% against 49.2%, RPS 0.1996 against 0.1998.
- **Timer:** all 656 half-hourly slots started on time, at most 3 seconds late. None of the 122 data-pipeline runs failed or
  warned that the timer had stopped.
- **The Odds API credits:** 6 used in January, 444 left under the cap of 450.

All 13 new matches had fresh prices. They were played before the fixes described above, so they say nothing about those.
