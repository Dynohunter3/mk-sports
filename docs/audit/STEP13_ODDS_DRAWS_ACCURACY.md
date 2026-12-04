# Step 13: odds just before kick-off, the draw rule on all 20 leagues, and an honest Accuracy screen

Results: `audit/results/step13.json` (the experiments) and `audit/results/step13_dryrun.json` (the odds planner over real fixtures). Code: `pipeline/mkmodel/step13.py`, `pipeline/mkdata/prekick.py`.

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

(Added after the runs.)
