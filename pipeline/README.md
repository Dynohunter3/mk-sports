# mkdata: MK Sports multi-source data layer

Standard-library Python (3.10+). It fetches only from sources whose terms permit our use (see
`../docs/SOURCE_REGISTRY.md`). It gives every team and competition one internal ID, cross-checks
the sources, logs every disagreement, and stores each data point with the time it first existed
(`available_at`), so model features cannot see the future.

    python -m mkdata sync && python -m mkdata upcoming && python -m mkdata link && python -m mkdata elo
    python -m mkdata health --status var/status.json      # exit 2 on critical alerts
    python -m mkdata photos --budget 4000                 # player photos: Wikidata + Wikimedia Commons (pip install -r requirements-photos.txt)
    python -m mkdata prekick --dry-run                    # pre-kick-off odds: the planner over the stored fixtures, credits per month (nothing fetched)
    python -m mkdata prekick --plan-only                  # what a run now would call
    python -m pytest -q

**Optional keys:** `FOOTBALL_DATA_ORG_KEY`, `THE_ODDS_API_KEY` and `BALLDONTLIE_API_KEY` switch on the
matching adapters. `MK_ALERT_WEBHOOK` sends alerts to a webhook. Keys are read from the environment
only (CI secrets in production) and are redacted from logs and the cache.

**The Odds API** is called only by `python -m mkdata prekick` (`.github/workflows/prekick-odds.yml`, every 30
minutes): once per competition with a kick-off 20-65 minutes away, never more than 450 credits a month (50 of the
free plan's 500 always kept), with every call in the `odds_api_calls` ledger and credits used and left in the health
check. `upcoming` fetches football-data.co.uk's `fixtures.csv` (Tuesday/Friday odds) on every run. Rules and
measurements: `../docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md`.

**Files:**
- `registry/` holds the committed internal-ID tables (`entities.csv`, `aliases.csv`) and the review
  queue (`unresolved.csv`).
- `var/` holds the rebuildable database, HTTP cache, snapshots and status files. It is not committed.

Report for this step: `../docs/audit/STEP2_DATA_LAYER.md`.

## mkmodel: the published football model and what is built on it

    python -m mkmodel.production retrain --if-due      # monthly, or when the model code changes
    python -m mkmodel.production predict               # the next 21 days -> var/publish/football_predictions.json
    python -m mkmodel.production grade                 # grade finished matches -> var/publish/accuracy.json
    python -m mkmodel.simulate                         # season simulator -> var/publish/simulations.json
    python -m mkmodel.elo_history                      # team strength history -> var/publish/elo/<competition>.json
    python -m mkmodel.sim_backtest                     # Step 11 backtest of the simulator (about 30 minutes)

`mkmodel/proof.py` runs in the workflow after the predictions commit and writes `proof.json` (the commit that
first published each prediction). Reports: `../docs/audit/` (Steps 3 to 13).
