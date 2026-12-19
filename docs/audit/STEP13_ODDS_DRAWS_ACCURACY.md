# Step 13: odds just before kick-off, the draw rule on all 20 leagues, and an honest Accuracy screen

Results: `audit/results/step13.json` (the experiments), `audit/results/step13_price_choice.json` (A1: no backtest changes), and two dry runs of the odds planner where the protocol named one: `audit/results/step13_dryrun_current.json` (the fixtures published today) and `audit/results/step13_dryrun_replay_2025_26.json` (a full year of real kick-off times).
Code: `pipeline/mkmodel/step13.py`, `pipeline/mkdata/prekick.py`, `.github/workflows/prekick-odds.yml`.

## Protocol (written before any result was seen)

This section was committed before any of the experiments below were run.

### A. Bookmaker odds just before kick-off (The Odds API, free plan)

- **What changes:**
  - The 6-hourly data job stops calling The Odds API.
  - football-data.co.uk's `fixtures.csv` (Tuesday/Friday odds, every league it covers) is fetched on every full run again.
  - A light pre-kick-off job, every 30 minutes, calls The Odds API only for competitions with a kick-off about 20–65 minutes away. It predicts and publishes as usual and downloads nothing else.
- **A1. Which price the model uses (`mkmodel/data.py`).**
  - Every pre-kick-off price has a quote time:
    - football-data.co.uk: when it collected the prices. That is 17:00 UK time on the last Tuesday or Friday before kick-off, as in Steps 3–12, and never later than our download.
    - The Odds API: the time of our request.
  - **Rule:** set aside prices quoted more than **N = 6 hours** before the newest pre-kick-off quote for the match. Among the rest, pick Pinnacle first, then the market average, then Bet365, then any other bookmaker; then the newest.
  - A response from The Odds API also gives a market average: the mean decimal price of each outcome across its bookmakers. It needs at least 3 bookmakers quoting all three outcomes, and it ranks as the market average.
  - Why 6 hours:
    - A weekend match's Tuesday/Friday price is at least 19 hours old by kick-off, so a snapshot taken just before kick-off always replaces it.
    - Two snapshots taken a few hours apart on match day still compete on the bookmaker, not the clock.
  - **Evidence check:**
    - Historical data has only two prices per match: Tuesday/Friday and closing. Use football-data.co.uk history for the matches whose Tuesday/Friday price was collected more than 6 hours before kick-off.
    - Compare Pinnacle's Tuesday/Friday price with two closing prices, each standing in for a fresh snapshot that has no Pinnacle price: (a) the market-average closing price and (b) Bet365's closing price.
    - Measure ranked probability score (RPS) and log loss, on 2024-25 (selection) and 2025-26 (test), over the 20 published leagues that have these prices.
  - **Adoption:** adopt the rule if (a) has lower RPS than Pinnacle's Tuesday/Friday price on both seasons. Otherwise keep the bookmaker-first order, and fresh snapshots win only when they include Pinnacle.
  - The rule cannot change any backtest: in historical data every match has one quote time for its pre-kick-off prices.
- **A2. Live measurement.**
  - Each prediction records the odds it used: source, bookmaker, quote time and download time.
  - `accuracy.json` gets a split on the same matches: the last prediction before kick-off made with The Odds API's prices, against the last earlier prediction made with football-data.co.uk's Tuesday/Friday prices. Each is scored by RPS and by the hit rate of the call shown.
  - It is a measurement, with no decision attached. Historical Odds API data is a paid feature, so this cannot be backtested.
- **A3. MLS and the Champions League** have never had pre-match prices in training. Neither is called before this check passes.
  - **MLS:** replay the deployed with-odds model on MLS with its closing prices standing in for pre-kick-off prices (MLS has closing prices only):
    - the blend weights are fitted each month exactly as deployed, on data with no MLS prices;
    - the boosted trees with odds are trained without MLS prices and applied to MLS matches with prices.
  - **MLS inclusion rule:** include MLS only if, on both 2024 (selection) and 2025 (test):
    - this has lower log loss than the no-odds prediction MLS gets today;
    - and it is no more than 0.01 worse than the closing prices on their own.
  - **Champions League:** our data has no prices at all for it, so it cannot be checked. It stays out.
- **A4. Budget.**
  - The free plan has 500 credits a month, and one call (one competition, `regions=eu`, `markets=h2h`) costs 1.
  - Cap: 450 a month, keeping a 50-credit reserve. No call is made if the month's recorded use would pass 450, or if The Odds API reports 50 or fewer credits left.
  - Pacing:
    - The coming 7 days may use at most (450 − used this month) × min(1, 7 / days left in the month), counting slots in this calendar month.
    - When the known slots need more than that, the slots covering the most matches are kept; ties go to the earlier kick-off.
  - A competition is called in a run when one of its matches kicks off 20–65 minutes later and none of its snapshots was taken in the 90 minutes before that kick-off. Each competition is called at most once per run.

### B. The draw rule on all 20 leagues

- **Predictions:** the deployed model's at-kick-off predictions from Step 10's extended run (20 leagues, monthly walk-forward), reproduced here from the data store.
  - Reproduction check: the same 14,423 matches, and hit rates within 0.2 points of `step10.json`.
  - If they differ, the difference is reported and both rules are scored on the reproduced run.
- **Grid** (as in `mkmodel/picks_experiment.py`): min_draw 0.27–0.33 in steps of 0.01, and max_gap 0.02, 0.04, 0.06, 0.08, 0.10, 0.12, 0.15, 0.20.
- **Choice:** on 2024-25 only (MLS 2024), among settings that call a draw in at least 5% of matches:
  - the highest hit rate of the call shown (rounded to 4 decimals);
  - then the highest draw precision.
- **Adoption:** the chosen setting replaces today's rule (min_draw 0.31, max_gap 0.12) only if its hit rate on 2025-26 (MLS 2025) is not lower than today's rule's on the same matches. Otherwise the rule stays as it is.
- **The phone:** the on-device engine never calls a draw (Step 6: its draw calls had no skill on the test season). For the 20 published leagues, the phone shows the call published with each prediction. So the pipeline's rule is the only draw rule, and the two cannot drift apart.

### C. An honest Accuracy screen

- **No total across sports:** football's 1X2 with draws and two-way US sports are different questions, so one row per sport.
- **Football:**
  - this step's reproduction of the Step 10 backtest (20 leagues, both seasons), graded on the call the app shows, with the rule adopted in B;
  - next to the bookmakers' closing favourite on the same matches;
  - the same per league, exported in `accuracy.json` in a form older app versions can still read.
- **NBA, NHL, NFL:** Step 12's 2025-26 test season, the model on its own against ESPN's closing line on the same games.
- **MLB:** there is no bookmaker comparison, so the phone's own replay is shown, labelled as such.
- **Live record:** the published live record stays separate (graded on the call shown since Step 9).
- **The headline falls:** football falls from about 52.5% (the 11 original leagues, most likely outcome) to about 50.4% (20 leagues, the call shown). The lower leagues are now counted. The model did not get worse. The app, the README and the release notes say so.

## Results

Re-run with `cd pipeline && MK_RUN=step6 python -m mkmodel.step13` (about 15 minutes), `python -m mkmodel.step13 --price-choice`, and `python -m mkdata prekick --dry-run` (add `--fixtures <football_predictions.json>` for published fixtures).

### Reproduction of Step 10's run

| | Step 10 | Reproduced here |
|---|---|---|
| Matches | 14,423 | 14,423 |
| Most likely outcome right | 50.79% | 50.83% |
| Call shown right (rule 0.31 / 0.12) | 50.40% | 50.47% |
| Log loss | 0.9992 | 0.9995 |

- Within the protocol's 0.2 points, so everything below is scored on this run.
- Per league the most-likely hit rates differ by up to 0.6 points (Belgium 50.1% here against 50.7%, League Two 47.6% against 46.9%). The protocol's check is on the totals, which agree within 0.1 points.

### B. The draw rule: changed to min_draw 0.30, max_gap 0.06

| Season | Matches | Rule before (0.31 / 0.12) | **Chosen (0.30 / 0.06)** | Most likely outcome, no rule |
|---|---|---|---|---|
| 2024-25 (selection) | 7,311 | 50.34% · draws called 8.2%, 32.5% right | **50.91%** · draws called 5.7%, 32.3% right | 50.95% |
| 2025-26 (test) | 7,112 | 50.60% · draws called 5.1%, 34.2% right | **50.70%** · draws called 3.9%, 34.5% right | 50.70% |
| Both | 14,423 | 50.47% · 6.7%, 33.2% right | **50.81%** · 4.8%, 33.2% right | 50.83% |

- **Choice (2024-25 only):** 0.30 / 0.06 had the highest hit rate among settings that call a draw in at least 5% of matches. Next: 0.27–0.29 with 0.06 (50.90%), then 0.30 / 0.08 (50.70%).
- **Adoption:** on 2025-26 it got 50.70% against 50.60% for the rule before, so it is adopted (`DRAW_RULE` in `pipeline/mkmodel/picks.py`).
- **What it does:** a draw is called when the model gives it at least 30% and the favourite is at most 6 points ahead of it (before: 31% and 12 points). So fewer draws are called: about one match in 21 (4.8%). Those calls come true 33.2% of the time, against 26.0% of all matches ending level.
- **Honest notes:**
  - Calling draws still does not raise the hit rate. Over both seasons the call shown is 0.02 points below always taking the most likely outcome (50.81% against 50.83%), and equal on the test season. The rule before cost 0.36 points. Draw calls are kept because they are right more often than draws happen, not because they lift the headline.
  - By group of leagues:
    - On the 11 original leagues it helped on both seasons: 52.55% → 52.76% and 51.58% → 51.90%.
    - On the 9 leagues added in Step 10 it helped on 2024-25 (47.69% → 48.71%) but was slightly worse on 2025-26 (49.51% → 49.36%, 3,345 matches).
    - The protocol's test was all 20 leagues together, and that passed.
- **The phone:** nothing to keep in step.
  - The on-device engine never calls a draw (Step 6), and for the 20 published leagues the phone shows the call published with each prediction. So the pipeline's rule is the only draw rule.
  - The app's fallback for the "a draw is a real possibility" note (when the downloaded track record is missing) now uses this run's figure: matches rated 29%+ draw but not called one (18% of matches) ended level 31.1% of the time (was 28.8%, Step 6, 11 leagues).
- **Published calls move once:** predict re-versions an upcoming prediction when only the rule changed its call, with the reason "the rule for calling draws changed" (tested). Calls made before kick-off are never rewritten.

### A1. Which price the model uses: the freshness rule is adopted

RPS (lower is better) of three prices on the same matches. The closing prices stand in for a fresh snapshot that has no Pinnacle price:

| Matches whose Tue/Fri price was quoted | Season | Matches | Median age at kick-off | Pinnacle Tue/Fri | Market average, closing | Bet365, closing |
|---|---|---|---|---|---|---|
| over 6 hours before kick-off | 2024-25 | 5,549 | 26.5 h | 0.20057 | **0.19941** | 0.19974 |
| | 2025-26 | 2,275 | 26.5 h | 0.20287 | **0.20239** | 0.20255 |
| within 6 hours (evening kick-offs) | 2024-25 | 1,035 | 2.75 h | 0.20522 | 0.20525 | 0.20556 |
| | 2025-26 | 324 | 2.75 h | 0.20362 | 0.20326 | 0.20308 |

- **Adopted:** the market-average closing price beat Pinnacle's Tuesday/Friday price on both seasons, so a fresh snapshot without Pinnacle now beats a Pinnacle price quoted more than 6 hours earlier.
- Within 6 hours the three are about equal. That supports the rule's other half: prices a few hours apart compete on the bookmaker, not the clock.
- **No backtest changes** (`step13_price_choice.json`): the store holds 82,063 matches with a pre-kick-off price. For every one of them the new rule picks exactly the price the rule before picked (0 differences). None has quotes more than 6 hours apart, because all of them come from football-data.co.uk's Tuesday/Friday collection.
- **Each prediction records its odds:** `odds_source` (source and bookmaker), `odds_quoted_at` and `odds_fetched_at` in the store. The published files carry the same as `odds` on every prediction, without prices.

### A2. Live measurement

- `accuracy.json` → `live.odds_split`: on the same matches, the last prediction made with The Odds API's prices against the last earlier one made with Tuesday/Friday prices, by hit rate of the call shown and RPS. `graded_by_odds_source` counts graded predictions by the source of their odds.
- `accuracy.json` → `live.bookmaker_same_matches` (added December 2026, docs/audit/LIVE_ACCURACY_2026_12.md): the call shown against the bookmakers' favourite on the same graded matches, from the prices each prediction was made with; whole live record and last 30 days.
- **Nothing to report yet:** the key isn't set, so no prediction has used The Odds API. The app shows the split once matches are graded, with a warning that a few hundred are needed before it means anything.
- **What to expect:** the most fresher odds can give at kick-off is about +0.5 points of hit rate. That is the closing odds on their own (53.6%) against our model with Tuesday/Friday odds (53.1%) in Step 8. It is an upper bound, not a measured gain: no model has been fed closing odds (the Step 8 report said one had, and is now corrected).

### A3. MLS and the Champions League

Log loss on MLS (lower is better):

| Season | Matches | Today (no odds) | With-odds blend fed closing prices | Closing prices alone |
|---|---|---|---|---|
| 2024 (selection) | 522 | 1.0454 | 1.0302 | 1.0296 |
| 2025 (test) | 540 | 1.0443 | 1.0269 | 1.0252 |

- **MLS is included:** the blend beat today's no-odds prediction on both seasons and stayed within 0.002 of the closing prices (the limit was 0.01). The blend behaves sensibly on a league it never saw prices for.
- **The Champions League stays out:** the data has no prices for it, so it can't be checked.

### A4. Credits

- **Cap:** 450 credits a month of the free plan's 500, with 50 kept; no call if The Odds API reports 50 or fewer left.
- The health check shows credits used this month, credits left (as The Odds API last reported), the cap and the calls per competition.
  - It warns when the cap is reached or The Odds API reports 50 or fewer credits left, and notes a failed last call.
  - Three failed calls in a row raise the usual source alert. A source called only on demand is never flagged as stale for being quiet.
- **Dry run on the fixtures published today** (21 days from 4 December 2026 21:30 UTC, 15 competitions):
  - 150 calls, which projects to **214 credits per 30 days**;
  - all 288 matches get fresh odds;
  - odds are a median 41 minutes old at kick-off (90% within 56, at most 71).
  - Fixtures more than about a week ahead can still carry a placeholder time (12:00 UTC when only the date is known). They merge into fewer slots than they will have, so weeks 2–3 undercount.
- **Replay of a full season** (every match with an exact kick-off time, 1 July 2025 – 30 June 2026):
  - 3,252 calls, or **267 credits per 30 days** on average;
  - by month: Jul 37, Aug 295, Sep 291, Oct 295, Nov 340, Dec 315, Jan 340, Feb 377, Mar 332, **Apr 392** (the busiest), May 238, Jun 0;
  - every month is under the cap, so the pacing never had to drop a slot;
  - all 5,585 matches got fresh odds, a median 41 minutes old at kick-off (90% within 56, at most 86).
- Both runs assume every scheduled run starts 8 minutes late. GitHub can delay scheduled runs further or skip them, and in this repository it does (see "What could not be done"). A run that starts too late for a slot leaves those matches on their Tuesday/Friday odds; nothing is charged for it.
- **Calls by competition over the season:**
  - LaLiga 347, Serie A 330, Portugal 261, Belgium 259, Eredivisie 250, MLS 241, Süper Lig 226, Ligue 1 225, Premier League 219, Greece 188, Bundesliga 181;
  - Championship 166, League One 124, Scotland 122, League Two 113.
  - Leagues that spread kick-offs over many slots cost most.
  - LaLiga 2, Serie B, 2. Bundesliga and Ligue 2 have no Odds API code and keep football-data.co.uk's Tuesday/Friday odds, which the 6-hourly run now fetches every time again.

### C. The Accuracy screen

- **Before (version 2.10):** one headline mixing sports.
  - On a development run it showed 54.4% over 9,258 predictions (football and NBA), or 55.0% over 13,590 with every sport opened. The 9,680 quoted in the request depends on what a phone has loaded, and couldn't be reproduced exactly.
  - Football inside it: 52.4% over 7,959 (Step 6's backtest of the 11 original leagues, graded on the most likely outcome, plus the live record).
- **Now:** one row per sport. The model and the bookmakers are graded on the same games, and there is no total across sports.

| Sport | Games | Model | Bookmakers | Source |
|---|---|---|---|---|
| Football, 20 leagues | 14,205 | **50.7%** | 51.0% (closing favourite) | this run, both seasons; all 14,423 matches: 50.8% |
| NBA | 1,322 | **68.5%** | 68.6% (ESPN's closing line) | Step 12, 2025-26 |
| NHL | 1,394 | **54.6%** | 55.5% | Step 12, 2025-26 |
| NFL | 284 | **64.1%** | 64.8% | Step 12, 2025 |
| MLB | phone's replay | | – | the last 12 months replayed on the phone; no bookmaker figure |

- **Football is graded on the call the app shows** (the new draw rule included), as decided in Step 9.
- **Why football fell from 52.4% to 50.8%:** the leagues counted changed, not the model.
  - On the 11 original leagues the model gets 52.3% (7,740 matches), or 52.2% against the bookmakers' 52.8% on the same 7,542.
  - The 9 leagues added in Step 10 (lower divisions, Scotland, Belgium, Greece) are harder for everyone: model 49.1%, bookmakers 49.0% on the same 6,663 matches.
  - The request expected about 50.4%. It is 50.8% because the new draw rule (B) adds 0.34 points; with the rule before it would be 50.5%.
- **Per league:** `accuracy.json` → `backtest.competitions` now holds every league's model hit rate (the call shown) and, on the same matches, the model's and the bookmakers' (`model_same_matches`, `bookmaker`).
  - The fields versions before 2.11 read are unchanged (`new.accuracy`, `log_loss`, `brier`; `previous` = the on-device engine on the same matches). Those versions show the new football figures too.
  - `sports` holds the per-sport rows, with the original 11 / added 9 split.
- **The app:**
  - A "Model vs bookmakers, by sport" card at the top, with a note under it explaining why football is lower than before.
  - A per-league table of model vs bookmakers.
  - The fresh-odds split, once there are graded matches.
  - The mixed headline tiles and the "By source" table are gone. The mixed figure stays in the data, labelled "All sports (mixed)", but is not shown.

### After merging: the key was already set

- **The secret was added before this change reached main.** The 6-hourly run, still on the old code, called The Odds API at 20:51–20:52 UTC on 4 December 2026: 16 calls (1 credit each), one per competition with a code, the Champions League included. That run's `fixtures.csv` was skipped, as the request predicted. The run at 20:58 took the same responses from its 3-hour cache and made no calls.
- **Since this change,** the 6-hourly run no longer receives the key (the 22:19 run made no call and fetched `fixtures.csv` again), and only `prekick-odds.yml` calls The Odds API.
- **Credits:** the planner's ledger starts empty, so it doesn't count those 16. The Odds API's own balance, recorded with every call and checked before each one, still stops calls at 50 left, so the plan's limit holds.
- **The Champions League:** those calls left prices for 18 of its matches in the store, and the model would have used them, against A3. `mkmodel/data.py` now takes The Odds API's prices only for the 15 competitions in `mkdata/prekick.py` (tested), so the Champions League stays on its no-odds prediction.

### What could not be done

- **Nothing in this step called The Odds API before merging.**
  - The adapter and the planner are tested with recorded responses and fakes.
  - The workflows are checked with actionlint and by tests that read them (only the one step that calls The Odds API gets the key; the 6-hourly run never calls it).
  - The key is set (see above), so the first pre-kick-off calls come with the first covered kick-off after the merge. They should be watched.
- **The key stays out of logs:** every new path that could carry the request URL goes through `redact()`. That covers errors, the call ledger, run logs and the health check, and tests check that no key appears anywhere after successful and failed calls.
- **GitHub's schedule runs much later here than the dry runs assume** (checked at 03:05 UTC on 5 Dec 2026):
  - From 25 Nov to 5 Dec, 16 of data-pipeline's 41 six-hourly slots ran at all, and those started 83–213 minutes late (median 144). The other 25 never started.
  - The pre-kick-off workflow (merged 22:17 UTC on 4 Dec, cron `11,41 * * * *`) had not started once in its first 9 slots.
  - The planner works from the time a run actually starts, so a late run still catches whatever kick-off is 20–65 minutes away then. A skipped run, or one whose delay carries it past a slot, leaves those matches on their Tuesday/Friday odds and charges nothing. So fewer pre-kick-off matches than planned may get fresh odds, and fewer credits get used.
  - Not changed in this step. The live split (A2) and the call ledger will show how many slots are caught.
- **Fresh odds can't be backtested** (historical Odds API data is paid). A2 measures them live; until a few hundred matches are graded, there is no result to report.
- **The pre-kick-off workflow's store cache:** GitHub's cache API is blocked from this development environment, so how the two workflows' caches interleave was checked by reading the workflows, not by watching real runs. The first real runs should be watched once the key is set.

## Follow-up, 5 December 2026: the first weekend

### What the first runs showed (checked at 14:00 UTC)

- **One slot caught so far.** The pre-kick-off workflow ran at 03:48 (nothing due) and 13:14. The 13:14 run found the 14:00 Serie A slot due, made one call (1 credit, 19 events) and republished: Monza v Como was priced 45 minutes before kick-off. No run came in time for the 10:30, 12:30 or 13:00 slots, so those 8 matches kept The Odds API's prices from the one-off call at 20:51–20:52 on 4 December, 14–16 hours before kick-off.
- **Some matches were published twice.** Frosinone v Inter (5 Dec) and Inter v Torino (13 Dec) appeared as both "Inter" and "Inter Milan", and Erzurumspor v Kocaelispor (6 Dec) also as "Erzurum BB". The Champions League's Dortmund v Inter used a team with no history. These are in the file bundled with app 2.11.0 too; the app replaces it with the published file when it is online.
  - **Cause.** On 4 December the old code also fetched the Champions League. No fixture source lists that season's games there yet (football-data.org answers 403), so the linker let The Odds API create its teams, "Inter Milan" among them. A team name learned in an international competition also counts inside a domestic one, so The Odds API's Serie A rows went to that new team. "Erzurum BB" matched football-data.co.uk's record of the club from 2018–21, not today's Erzurumspor. Finally, every source's row could start a match of its own, so each such row became a second fixture. Most of the 18 Champions League fixtures existed only because of those rows.
  - **Fix (`mkdata/linker.py`, `ODDS_ONLY`).** An odds-only source never creates a team or a match. Its names count only for teams another source lists in that competition and season; a stored name pointing anywhere else is matched again by kick-off time. Its rows only join a fixture another source lists; the rest are left out and counted (`odds_only_left_out`). Teams it created earlier are deleted with their aliases, and every run clears a competition's row-to-match links before rebuilding them, so nothing keeps pointing at a removed match. Its rows for competitions it is no longer fetched for (the Champions League prices of 4 December, which no prediction may use) are deleted with their prices and review-queue entries, so they don't keep the health check's "names need review" warning up.
  - **Checked.** Four new tests replay the incident, and all four fail on the old linker. On a copy of the local store, without odds-only rows, the old and new linker give identical results (91,273 matches, every row linked the same way). With the 4 December state added, "Inter Milan" joins the real Frosinone v Inter and is learned as Inter, "Erzurum BB" joins Erzurumspor v Kocaelispor, and the Champions League row makes no match.
  - **Effect.** Champions League fixtures go back to what fixture sources list, as before 4 December: almost none, until football-data.org answers again.
- **The live split counted stale prices as fresh.** A2's "fresh" side took any prediction made with The Odds API's prices, so this weekend's matches priced by the 4 December call (14–23 hours before kick-off) would have counted. It now takes only prices fetched at most 90 minutes before kick-off (the planner's own definition, `FRESH_S`), and counts the others as `odds_api_older_left_out`. No match had been graded with The Odds API's prices when this changed.

### Why football-data.org answered 403 (the Champions League's fixture source)

- **Cause.** Each run first backfills missing seasons. The Champions League has no stored results, so it asked football-data.org for 2020-21, 2021-22 and so on. The free plan serves only the current season (at most the one before) and refuses older ones with 403. Each refusal counted as a source failure, and after three in a row the circuit breaker (`mkdata/fallback.py`) skipped football-data.org for six hours. The current season was fetched after the backfill, so it was always skipped: every Champions League season showed `used=[] failed={}` in the run of 08:00 on 5 December, and the health check reported "5 failed runs in a row".
- **Fix (`mkdata/adapters/football_data_org.py`).** No request for seasons more than one behind the current one. A 403 for the season before is treated as coverage, not a failure. A 403 for the current season is still a failure (key or terms). Tested: the backfill's refusals no longer open the breaker, and the current season is fetched after them.
- **When it shows.** The breaker stays open until six hours after the last refusal, so the Champions League's fixtures should come back with the first run after that, now with team names a fixture source gives.

### Starting the workflows on time: the pipeline timer

- **The problem, measured.** GitHub started the pre-kick-off check twice in its first 40 half-hourly slots (22:17 UTC on 4 December to 18:15 on 5 December), and data-pipeline in 16 of 41 six-hourly slots (25 November to 5 December), 83–213 minutes late. A start requested through the API (`workflow_dispatch`) begins within about a minute.
- **The timer (optional).** The live server's pg_cron, which already runs the alerts every 5 minutes, asks GitHub to start `prekick-odds.yml` at :11 and :41 and `data-pipeline.yml` at 00:17, 06:17, 12:17 and 18:17 UTC: the workflows' own cron lines, which a test checks. `supabase/migrations/20261205000000_pipeline_timer.sql` holds the one function that does it. Only the database owner may call it, and it can start only those two workflows, on `main`. It does nothing until a GitHub token is stored: a fine-grained token for this repository with only "Actions: read and write" (`PIPELINE_DISPATCH_TOKEN`, docs/LIVE_SETUP.md step 7). The deploy checks the token and reports it in its summary.
- **No double downloads.** GitHub's own schedule stays on as a fallback. A late scheduled start of data-pipeline whose 6-hour slot a successful run already covered now does nothing (the `slot` job). Two starts of the pre-kick-off check for one slot can't spend two credits: the second plans after the first has saved the store, sees the fresh snapshot, and calls nothing.
- **When the token expires:** each data-pipeline run warns if the timer hasn't started the pre-kick-off check in 3 hours.
- **Not done here:** making the token. It needs the repository owner's GitHub account, so the timer is off until then, and nothing changes from today's behaviour.
