"""Step 4: versioned models, a fixed retrain schedule, a prediction log, grading and confidence.

Retrain schedule: one model bundle per calendar month, trained at 00:00 UTC on the 1st on everything
known before that moment. This is exactly the monthly refit the Step 3 backtest evaluated.

A bundle is identified by ``fb-YYYY-MM-<hash>``. The hash covers the code, the configuration and the
training data, so the same inputs always produce the same version and the same predictions.

Predictions: the daily job predicts every scheduled match in the next ``horizon`` days. A new row is
written to the log only when the inputs hash changes (model version, ratings or results, odds,
kick-off time), and the row records which inputs changed. The prediction graded for a match is the
last one made before kick-off.

    python -m mkmodel.production retrain [--cutoff 2026-11-01] [--if-due]
    python -m mkmodel.production predict [--now ...] [--horizon 10]
    python -m mkmodel.production grade
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sqlite3
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from . import learners as L
from .data import APP_LEAGUES, APP_LEAGUES_STEP9, LOWER, STEP10_LEAGUES, STORE, M, load
from .experiment import GROUPS
from .goals_experiment import NON_MARKET, fit_gbm_binary, logit
from .picks import DRAW_RULE, describe
from .features import FEATURES, Config, EloParams, build

PIPE = Path(__file__).resolve().parents[1]
MODELS = PIPE / "var" / "models"
PUBLISH = PIPE / "var" / "publish"
# Same as the Step 6 backtest (audit/results/step6.json): history from 2015, training rows from 2016
FEATURE_START = datetime(2015, 7, 1, tzinfo=timezone.utc).timestamp()
TRAIN_FROM = datetime(2016, 8, 1, tzinfo=timezone.utc).timestamp()
# feature groups kept by the Step 6 selection (pi-ratings were tried and dropped)
KEPT_GROUPS = ("elo+context", "dc", "xg_proxy", "form", "draw")
COL = {f: i for i, f in enumerate(FEATURES)}
# same column order as the evaluated models (feature groups in the order they were added)
GBM_NOMKT = [COL[f] for g in KEPT_GROUPS for f in GROUPS[g]]
GBM_MKT = GBM_NOMKT + [COL[f] for f in GROUPS["market_pre"]]
# Step 8: before a league match's odds are out, the no-odds model also uses market history (team strength
# implied by the odds of matches already played). Not for MLS or the Champions League, which never get
# pre-match odds from our source: there it was not better on the selection season (audit/results/step8.json).
GBM_NOMKT_MH = GBM_NOMKT + [COL[f] for f in GROUPS["market_hist"]]
NO_PRE_ODDS = {"usa.1", "uefa.champions"}
ATTRIBUTION = "Data: football-data.co.uk, openfootball (public domain)."
DAY = 86400.0


def month_start(t: float) -> float:
    d = datetime.fromtimestamp(t, timezone.utc)
    return datetime(d.year, d.month, 1, tzinfo=timezone.utc).timestamp()


def add_months(t: float, k: int) -> float:
    d = datetime.fromtimestamp(t, timezone.utc)
    m = d.month - 1 + k
    return datetime(d.year + m // 12, m % 12 + 1, 1, tzinfo=timezone.utc).timestamp()


# every module the production model depends on (experiment.py provides the feature groups); a change to any
# of them changes the fingerprint, and retrain --if-due then refits even within the month
MODEL_CODE = ("production.py", "data.py", "features.py", "learners.py", "picks.py", "goals_experiment.py", "experiment.py")


def code_hash() -> str:
    h = hashlib.sha256()
    for name in MODEL_CODE:
        h.update(name.encode() + (PIPE / "mkmodel" / name).read_bytes())
    return h.hexdigest()[:12]


def data_fingerprint(ms: list[M], cutoff: float) -> tuple[str, int]:
    h, n = hashlib.sha256(), 0
    for m in ms:
        if m.result_at is not None and m.result_at < cutoff:
            n += 1
            h.update(json.dumps([m.id, m.comp, m.t, m.h, m.a, m.hs, m.as_, m.result_at, m.pre, m.pre_at,
                                 m.stats.get("home"), m.stats.get("away")], sort_keys=True, default=str).encode())
    return h.hexdigest()[:12], n


# ----------------------------------------------------------------------------------- shared prediction core
def base_predictions(X: np.ndarray, learn: dict) -> dict[str, np.ndarray]:
    """The component models for rows of X, using fitted learners."""
    P = {
        "elo": L.predict_ordered_logit(learn["elo_ol"], X),
        "dc": X[:, [COL["dc_h"], COL["dc_d"], COL["dc_a"]]],
        "dcx": X[:, [COL["dcx_h"], COL["dcx_d"], COL["dcx_a"]]],
        "gbm_nomkt": learn["gbm_nomkt_predict"](X),
        "gbm_mkt": learn["gbm_mkt_predict"](X),
        "market": X[:, [COL["mk_h"], COL["mk_d"], COL["mk_a"]]],
        "mh": mh_predict(learn["mh_ol"], X),
        "gbm_mh": learn["gbm_mh_predict"](X),
    }
    return P


def mh_fit(X, y, kick, cutoff):
    """Ordered logit on the market-history supremacy alone (rows without it are skipped)."""
    ok = np.isfinite(X[:, COL["mr_diff"]])
    return L.fit_ordered_logit(X[ok][:, [COL["mr_diff"]]] * 100, y[ok], kick[ok], cutoff)


def mh_predict(th, X: np.ndarray) -> np.ndarray:
    out = np.full((len(X), 3), np.nan)
    ok = np.isfinite(X[:, COL["mr_diff"]])
    if ok.any():
        out[ok] = L.predict_ordered_logit(th, X[ok][:, [COL["mr_diff"]]] * 100)
    return out


def _fallback(P: dict[str, np.ndarray], name: str, chain: list[str]) -> np.ndarray:
    out = P[name].copy()
    for fb in chain:
        miss = ~np.all(np.isfinite(out), 1)
        if not miss.any():
            break
        out[miss] = P[fb][miss]
    return out


INPUTS_A = [("elo", []), ("dc", ["elo"]), ("dcx", ["dc", "elo"]), ("gbm_nomkt", [])]
INPUTS_B = INPUTS_A + [("market", ["gbm_nomkt"]), ("gbm_mkt", [])]
INPUTS_MH = [("elo", []), ("dc", ["elo"]), ("dcx", ["dc", "elo"]), ("mh", ["elo"]), ("gbm_mh", [])]


def logs(P: dict[str, np.ndarray], spec) -> np.ndarray:
    # the "dc" fallback for "dcx" must itself already be filled from "elo"
    filled = dict(P)
    filled["dc"] = _fallback(P, "dc", ["elo"])
    return np.stack([L.to_log(_fallback(filled, n, chain)) for n, chain in spec], 0)


def final_probs(P: dict[str, np.ndarray], blends: dict, comps=None) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Odds out: blend B. No odds yet: blend MH for league matches whose teams both have market history,
    otherwise blend A. `comps` (competition per row) selects where MH may be used."""
    A = L.blend_probs(blends["A"], logs(P, INPUTS_A), calibrate=True)
    B = L.blend_probs(blends["B"], logs(P, INPUTS_B), calibrate=False)
    has_odds = np.all(np.isfinite(P["market"]), 1)
    no_odds = A
    if comps is not None and "MH" in blends:
        use = np.all(np.isfinite(P["mh"]), 1) & np.array([c not in NO_PRE_ODDS for c in comps])
        if use.any():
            no_odds = np.where(use[:, None], L.blend_probs(blends["MH"], logs(P, INPUTS_MH), calibrate=True), A)
    return np.where(has_odds[:, None], B, no_odds), no_odds, B, has_odds


# ----------------------------------------------------------------------------------- retrain
@dataclass
class Bundle:
    version: str
    manifest: dict
    learn: dict

    @classmethod
    def load(cls, folder: Path) -> "Bundle":
        man = json.loads((folder / "manifest.json").read_text())
        b_no = L.gbm_from_string((folder / "gbm_nomkt.txt").read_text())
        b_mk = L.gbm_from_string((folder / "gbm_mkt.txt").read_text())
        b_ou = L.gbm_from_string((folder / "gbm_over25.txt").read_text())
        b_mh = L.gbm_from_string((folder / "gbm_mh.txt").read_text())
        learn = {"elo_ol": man["elo_ol"], "mh_ol": man["mh_ol"],
                 "gbm_nomkt_predict": lambda X, b=b_no: L.predict_booster(b, GBM_NOMKT, X),
                 "gbm_mkt_predict": lambda X, b=b_mk: L.predict_booster(b, GBM_MKT, X),
                 "gbm_mh_predict": lambda X, b=b_mh: L.predict_booster(b, GBM_NOMKT_MH, X),
                 "over25_predict": lambda X, b=b_ou: b.predict(X[:, NON_MARKET])}
        return cls(man["version"], man, learn)


def _fit_learners(X, y, kick, res_at, cutoff):
    tr = (res_at < cutoff) & (kick >= TRAIN_FROM) & (y >= 0)
    ol = L.fit_ordered_logit(X[tr], y[tr], kick[tr], cutoff)
    g0 = L.fit_gbm(GBM_NOMKT, X[tr], y[tr], kick[tr], cutoff)
    g1 = L.fit_gbm(GBM_MKT, X[tr], y[tr], kick[tr], cutoff)
    g2 = L.fit_gbm(GBM_NOMKT_MH, X[tr], y[tr], kick[tr], cutoff)
    learn = {"elo_ol": ol, "mh_ol": mh_fit(X[tr], y[tr], kick[tr], cutoff),
             "gbm_nomkt_predict": lambda Z: L.predict_gbm(g0, GBM_NOMKT, Z),
             "gbm_mkt_predict": lambda Z: L.predict_gbm(g1, GBM_MKT, Z),
             "gbm_mh_predict": lambda Z: L.predict_gbm(g2, GBM_NOMKT_MH, Z)}
    return learn, (g0, g1, g2), int(tr.sum())


def over25_probs(X: np.ndarray, gbm_p: np.ndarray) -> np.ndarray:
    """Over 2.5 goals: boosted trees averaged (in logit space) with the two goals models. Chosen on the
    selection season in mkmodel.goals_experiment ('gbm+mix')."""
    dc = X[:, COL["dc_o25"]]
    dcx = np.where(np.isfinite(X[:, COL["dcx_o25"]]), X[:, COL["dcx_o25"]], dc)
    mix = 1 / (1 + np.exp(-(logit(dc) + logit(dcx)) / 2))
    mix = np.where(np.isfinite(mix), mix, gbm_p)
    return 1 / (1 + np.exp(-(logit(gbm_p) + logit(mix)) / 2))


def retrain(cutoff: float, store: Path = STORE, out_root: Path = MODELS, app_comps=None, lower=None) -> Bundle:
    t0 = time.time()
    app_comps = app_comps or APP_LEAGUES
    ms_all = load(store, comps=app_comps + (lower if lower is not None else LOWER), as_of=cutoff)
    X, ms = build(ms_all, Config(elo=EloParams(), start=FEATURE_START, as_of=cutoff))
    y = np.array([m.outcome if m.outcome is not None else -1 for m in ms])
    kick = np.array([m.t for m in ms])
    res_at = np.array([m.result_at if m.result_at is not None else np.inf for m in ms])
    app = np.array([m.comp in app_comps for m in ms])
    # out-of-sample predictions for the previous 12 months, each month from learners refitted at its start
    P_oos = {k: np.full((len(ms), 3), np.nan) for k in ("elo", "dc", "dcx", "gbm_nomkt", "gbm_mkt", "market", "mh", "gbm_mh")}
    for k in range(12, 0, -1):
        m0, m1 = add_months(cutoff, -k), add_months(cutoff, -k + 1)
        rows = app & (kick >= m0) & (kick < m1) & (y >= 0)
        if not rows.any() or ((res_at < m0) & (kick >= TRAIN_FROM)).sum() < 300:
            continue
        lm, *_ = _fit_learners(X, y, kick, res_at, m0)
        bp = base_predictions(X[rows], lm)
        for name, v in bp.items():
            P_oos[name][rows] = v
    win = app & (y >= 0) & (res_at < cutoff) & (kick >= cutoff - 365 * DAY) & np.all(np.isfinite(P_oos["elo"]), 1)
    sub = {k: v[win] for k, v in P_oos.items()}
    blends = {"A": L.fit_blend(logs(sub, INPUTS_A), y[win], calibrate=True),
              "B": L.fit_blend(logs(sub, INPUTS_B), y[win], calibrate=False)}
    win_mh = win & np.all(np.isfinite(P_oos["mh"]), 1)
    blends["MH"] = L.fit_blend(logs({k: v[win_mh] for k, v in P_oos.items()}, INPUTS_MH), y[win_mh], calibrate=True)
    learn, (g0, g1, g2), n_train = _fit_learners(X, y, kick, res_at, cutoff)
    goals_total = np.array([(m.hs + m.as_) if m.outcome is not None else -1 for m in ms])
    tr_g = (res_at < cutoff) & (kick >= TRAIN_FROM) & (y >= 0)
    g_ou = fit_gbm_binary(X[tr_g], (goals_total[tr_g] >= 3).astype(float), kick[tr_g], cutoff)
    data_version, n_rows = data_fingerprint(ms_all, cutoff)
    cfg = {"elo": EloParams().__dict__, "xi": Config(elo=EloParams()).xi, "refit_days": 7, "feature_start": FEATURE_START,
           "train_from": TRAIN_FROM, "features": FEATURES, "gbm_params": {k: v for k, v in L.GBM_PARAMS.items()},
           "inputs_A": INPUTS_A, "inputs_B": INPUTS_B, "inputs_MH": INPUTS_MH, "no_pre_odds": sorted(NO_PRE_ODDS), "competitions": app_comps, "lower": lower if lower is not None else LOWER,
           "kept_groups": KEPT_GROUPS, "draw_rule": DRAW_RULE, "over25": "gbm+mix", "mr_k": Config(elo=EloParams()).mr_k}
    ch = code_hash()
    vh = hashlib.sha256(json.dumps([ch, cfg, data_version, cutoff], sort_keys=True, default=str).encode()).hexdigest()[:8]
    version = f"fb-{datetime.fromtimestamp(cutoff, timezone.utc):%Y-%m}-{vh}"
    folder = out_root / version
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "gbm_nomkt.txt").write_text(L.gbm_to_string(g0))
    (folder / "gbm_mkt.txt").write_text(L.gbm_to_string(g1))
    (folder / "gbm_over25.txt").write_text(L.gbm_to_string(g_ou))
    (folder / "gbm_mh.txt").write_text(L.gbm_to_string(g2))
    man = {"version": version, "cutoff": cutoff, "cutoff_iso": datetime.fromtimestamp(cutoff, timezone.utc).isoformat(),
           "code_hash": ch, "data_version": data_version, "training_results": n_rows, "training_rows": n_train,
           "blend_rows": int(win.sum()), "elo_ol": learn["elo_ol"], "mh_ol": learn["mh_ol"], "blends": blends, "config": cfg, "seed": L.SEED,
           "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "train_seconds": round(time.time() - t0)}
    (folder / "manifest.json").write_text(json.dumps(man, indent=1, sort_keys=True, default=str))
    (out_root / "current.json").write_text(json.dumps({"version": version}))
    return Bundle.load(folder)


def retrain_due(cur: "Bundle | None", cutoff: float) -> bool:
    """A refit is due for a new month, a missing or old-layout bundle, or a change to the model's code."""
    return cur is None or cur.manifest["cutoff"] != cutoff or cur.manifest.get("code_hash") != code_hash()


def current_bundle(root: Path = MODELS) -> Bundle | None:
    p = root / "current.json"
    if not p.exists():
        return None
    try:
        return Bundle.load(root / json.loads(p.read_text())["version"])
    except (FileNotFoundError, KeyError):
        return None  # a bundle from an older model layout: treated as absent, so the next retrain replaces it


# ----------------------------------------------------------------------------------- confidence
# Penalties set from the 2024-25 selection season (audit/results/step4_confidence.json): only reasons
# whose matches were measurably further from the closing odds lower the score. Measured there:
#   no odds yet: gap to closing +0.029 (all matches +0.007)    no shot data: +0.029
#   component models disagree by >25 points on P(home): +0.017, excess loss +0.064
# Not penalised (no measurable effect): milder disagreement, <15 or <5 matches played, no league model.
# Required by the brief but not measurable in the backtest: source disagreement, disputed recent
# results, unconfirmed latest results.
PENALTY = {
    "no bookmaker odds yet": 0.8,
    "no shot data for this league": 0.9,
    "component models disagree strongly": 0.75,
    "sources disagree on this fixture": 0.8,
    "recent results for a team disagree between sources": 0.9,
    "latest league results not confirmed yet": 0.85,
}


def confidence(x: np.ndarray, comps: dict[str, np.ndarray], i: int, ctx: dict) -> tuple[float, list[str]]:
    """Start at 1 and multiply by the penalty of each reason that applies."""
    why = []
    if not np.isfinite(x[COL["mk_h"]]):
        why.append("no bookmaker odds yet")
    if not np.isfinite(x[COL["dcx_h"]]):
        why.append("no shot data for this league")
    homes = [comps[k][i, 0] for k in ("elo", "dc", "gbm_nomkt") if np.isfinite(comps[k][i, 0])]
    spread = max(homes) - min(homes) if len(homes) > 1 else 0.0
    if spread > 0.25:
        why.append("component models disagree strongly")
    if ctx.get("source_conflict"):
        why.append("sources disagree on this fixture")
    if ctx.get("recent_disputed", 0) > 0:
        why.append("recent results for a team disagree between sources")
    if ctx.get("stale_league"):
        why.append("latest league results not confirmed yet")
    score = float(np.prod([PENALTY[w] for w in why])) if why else 1.0
    return score, why


def label(score: float) -> str:
    return "high" if score >= 0.85 else "medium" if score >= 0.6 else "low"


# ----------------------------------------------------------------------------------- predict / log / grade
def ensure_log_columns(db: sqlite3.Connection) -> None:
    have = {r[1] for r in db.execute("PRAGMA table_info(predictions)")}
    for col, typ in (("inputs", "TEXT"), ("confidence", "REAL"), ("confidence_label", "TEXT"), ("confidence_reasons", "TEXT"),
                     ("variant", "TEXT"), ("official", "INTEGER"), ("pick", "TEXT"), ("tier", "TEXT"), ("dc_call", "TEXT"),
                     ("p_over25", "REAL"), ("odds_source", "TEXT"), ("odds_quoted_at", "REAL"), ("odds_fetched_at", "REAL")):
        if col not in have:
            db.execute(f"ALTER TABLE predictions ADD COLUMN {col} {typ}")
    db.commit()


def _inputs(m: M, x: np.ndarray, version: str) -> dict:
    r = lambda v: None if not np.isfinite(v) else round(float(v), 6)  # noqa: E731
    return {"model": version, "kickoff": m.t, "ratings": {k: r(x[COL[k]]) for k in ("elo_h", "elo_a", "dc_lh", "dc_la", "dcx_lh", "dcx_la")},
            "form": {k: r(x[COL[k]]) for k in ("games_h", "games_a", "lg_home", "lg_draw", "lg_goals")},
            "schedule": {k: r(x[COL[k]]) for k in ("rest_h", "rest_a", "busy_h", "busy_a")},
            "odds": {k: r(x[COL[k]]) for k in ("mk_h", "mk_d", "mk_a")}}


def _reason(old: dict | None, new: dict, odds_source: str | None = None) -> str:
    if old is None:
        return "first prediction"
    out = []
    if old["model"] != new["model"]:
        out.append(f"new model version ({old['model']} -> {new['model']})")
    if old["kickoff"] != new["kickoff"]:
        out.append("kick-off time changed")
    if old["odds"] != new["odds"]:
        if (odds_source or "").startswith("the_odds_api:"):
            out.append("bookmaker odds updated just before kick-off")
        else:
            out.append("bookmaker odds published" if old["odds"]["mk_h"] is None else "bookmaker odds changed")
    if old["ratings"] != new["ratings"] or old["form"] != new["form"]:
        out.append("new results updated the ratings")
    if old["schedule"] != new["schedule"]:
        out.append("schedule changed (rest days / congestion)")
    return "; ".join(out) or "inputs changed"


def predict(now: float, store: Path = STORE, bundle: Bundle | None = None, horizon_days: float = 21.0,
            publish: Path | None = PUBLISH, app_comps=None, lower=None) -> dict:
    bundle = bundle or current_bundle()
    if bundle is None:
        raise SystemExit("no model bundle: run `python -m mkmodel.production retrain` first")
    app_comps = app_comps or APP_LEAGUES
    ms_all = load(store, comps=app_comps + (lower if lower is not None else LOWER), as_of=now)
    X, ms = build(ms_all, Config(elo=EloParams(), start=FEATURE_START, as_of=now))
    idx = [i for i, m in enumerate(ms) if m.comp in app_comps and m.outcome is None and now <= m.t < now + horizon_days * DAY]
    db = sqlite3.connect(store)
    db.row_factory = sqlite3.Row
    ensure_log_columns(db)
    summary = {"model": bundle.version, "now": now, "considered": len(idx), "new": 0, "unchanged": 0, "reasons": {}}
    if not idx:
        db.commit()
        return summary
    Xu = X[idx]
    comps = base_predictions(Xu, bundle.learn)
    Fp, A, B, has_odds = final_probs(comps, bundle.manifest["blends"], [ms[i].comp for i in idx])
    p_over = over25_probs(Xu, bundle.learn["over25_predict"](Xu))
    # source-quality context
    agreement = {r["match_id"]: r["agreement"] for r in db.execute("SELECT match_id, agreement FROM matches")}
    stale = {r[0] for r in db.execute(
        "SELECT DISTINCT competition_id FROM matches WHERE status!='final' AND kickoff_utc < ? AND kickoff_utc > ?", (now - 36 * 3600, now - 30 * DAY))}
    recent: dict[str, list[float]] = {}
    for m in ms_all:
        if m.result_at is not None and m.result_at < now:
            for t in (m.h, m.a):
                recent.setdefault(t, []).append(agreement.get(m.id, 1.0))
    published = []
    for j, i in enumerate(idx):
        m = ms[i]
        ctx = {"source_conflict": agreement.get(m.id, 1.0) < 1.0,
               "recent_disputed": sum(1 for t in (m.h, m.a) for a in recent.get(t, [])[-10:] if a < 1.0),
               "stale_league": m.comp in stale}
        score, why = confidence(Xu[j], comps, j, ctx)
        inputs = _inputs(m, Xu[j], bundle.version)
        h = hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()[:16]
        last = db.execute("SELECT inputs_hash, inputs, pick, dc_call FROM predictions WHERE match_id=? ORDER BY made_at DESC, prediction_id DESC LIMIT 1", (m.id,)).fetchone()
        p = [float(v) for v in Fp[j]]
        call = describe(Fp[j])
        over = float(p_over[j]) if np.isfinite(p_over[j]) else None
        variant = "with odds" if has_odds[j] else "no odds yet"
        # which price the model used and when (Step 13): kept with the prediction, outside the inputs hash, so a
        # re-download of the same price does not make a new version
        odds_used = (m.pre_src, m.pre_quoted, m.pre_at) if has_odds[j] and m.pre_src else (None, None, None)
        # same inputs but a different call (the draw rule changed, Step 13): a new version, so the call the app shows
        # is always the stored one, which is the one graded
        recalled = last is not None and last["inputs_hash"] == h and last["pick"] is not None and (
            (last["pick"], last["dc_call"]) != (call["pick"], call["double_chance"]["call"]))
        if last is not None and last["inputs_hash"] == h and not recalled:
            summary["unchanged"] += 1
        else:
            reason = ("the rule for calling draws changed" if recalled else
                      _reason(json.loads(last["inputs"]) if last is not None and last["inputs"] else None, inputs, odds_used[0]))
            pid = f"{m.id}@{int(now)}:{h[:8]}"
            db.execute("""INSERT INTO predictions (prediction_id, match_id, model_version, made_at, p_home, p_draw, p_away, inputs_hash, reason,
                          inputs, confidence, confidence_label, confidence_reasons, variant, official, pick, tier, dc_call, p_over25,
                          odds_source, odds_quoted_at, odds_fetched_at)
                          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?)""",
                       (pid, m.id, bundle.version, now, p[0], p[1], p[2], h, reason, json.dumps(inputs, sort_keys=True),
                        round(score, 4), label(score), json.dumps(why), variant, call["pick"], call["tier"],
                        call["double_chance"]["call"], over, *odds_used))
            summary["new"] += 1
            summary["reasons"][reason] = summary["reasons"].get(reason, 0) + 1
        rnd = lambda v: None if not np.isfinite(v) else round(float(v), 4)  # noqa: E731
        published.append({"match_id": m.id, "competition": m.comp, "kickoff": datetime.fromtimestamp(m.t, timezone.utc).isoformat(),
                          "home_id": m.h, "away_id": m.a, "p": {"home": round(p[0], 4), "draw": round(p[1], 4), "away": round(p[2], 4)},
                          "expected_goals": [rnd(Xu[j, COL["dc_lh"]]), rnd(Xu[j, COL["dc_la"]])],
                          "elo": [rnd(Xu[j, COL["elo_h"]]), rnd(Xu[j, COL["elo_a"]])],
                          "components": {k: [rnd(v) for v in comps[k][j]] for k in ("elo", "dc", "dcx", "gbm_nomkt", "market")},
                          "call": call, "goals": {"over25": None if over is None else round(over, 4), "btts": None},
                          "variant": variant, "confidence": round(score, 3), "confidence_label": label(score), "confidence_reasons": why})
    db.commit()
    # names and aliases (every source's spelling) so clients can match their own fixture lists
    names = {r["id"]: r["name"] for r in db.execute("SELECT id, name FROM entities")}
    aliases: dict[str, set] = {}
    for r in db.execute("SELECT entity_id, raw FROM aliases"):
        aliases.setdefault(r["entity_id"], set()).add(r["raw"])
    for e in published:
        hist = db.execute("""SELECT made_at, reason, p_home, p_draw, p_away, pick, odds_source, odds_quoted_at, odds_fetched_at FROM predictions
                             WHERE match_id=? ORDER BY made_at DESC, rowid DESC""", (e["match_id"],)).fetchall()
        e["made_at"] = datetime.fromtimestamp(hist[0]["made_at"], timezone.utc).isoformat(timespec="seconds")
        e["last_change"] = hist[0]["reason"]
        e["odds"] = odds_info(hist[0])
        e["versions"] = len(hist)
        if len(hist) > 1:  # the version before this one, so the app can show how the prediction moved
            q = hist[1]
            e["previous"] = {"p": {"home": round(q["p_home"], 4), "draw": round(q["p_draw"], 4), "away": round(q["p_away"], 4)},
                             "pick": q["pick"], "made_at": datetime.fromtimestamp(q["made_at"], timezone.utc).isoformat(timespec="seconds")}
        for side in ("home", "away"):
            tid = e[f"{side}_id"]
            e[side] = {"id": tid, "name": names.get(tid, tid), "aliases": sorted(aliases.get(tid, set()) | {names.get(tid, tid)})}
    # the last pre-kick-off prediction for matches started in the past 7 days (graded once results are in)
    recent = []
    for r in db.execute("""SELECT p.*, m.competition_id, m.kickoff_utc, m.home_id, m.away_id, m.status, m.home_score, m.away_score
                           FROM predictions p JOIN matches m USING (match_id)
                           WHERE m.kickoff_utc < ? AND m.kickoff_utc >= ? AND p.prediction_id = (
                             SELECT q.prediction_id FROM predictions q WHERE q.match_id=p.match_id AND q.made_at < m.kickoff_utc
                             ORDER BY q.made_at DESC, q.rowid DESC LIMIT 1)""", (now, now - 7 * DAY)):
        e = {"match_id": r["match_id"], "competition": r["competition_id"], "kickoff": datetime.fromtimestamp(r["kickoff_utc"], timezone.utc).isoformat(),
             "home_id": r["home_id"], "away_id": r["away_id"], "p": {"home": round(r["p_home"], 4), "draw": round(r["p_draw"], 4), "away": round(r["p_away"], 4)},
             "variant": r["variant"], "confidence": r["confidence"], "confidence_label": r["confidence_label"],
             "confidence_reasons": json.loads(r["confidence_reasons"] or "[]"), "model_version": r["model_version"],
             "made_at": datetime.fromtimestamp(r["made_at"], timezone.utc).isoformat(timespec="seconds"), "last_change": r["reason"],
             "result": [r["home_score"], r["away_score"]] if r["status"] == "final" else None, "log_loss": r["log_loss"],
             "call": _stored_call(r), "goals": {"over25": None if r["p_over25"] is None else round(r["p_over25"], 4), "btts": None},
             "odds": odds_info(r)}
        for side in ("home", "away"):
            tid = e[f"{side}_id"]
            e[side] = {"id": tid, "name": names.get(tid, tid), "aliases": sorted(aliases.get(tid, set()) | {names.get(tid, tid)})}
        recent.append(e)
    if publish is not None:
        publish.mkdir(parents=True, exist_ok=True)
        doc = {"schema": 1, "generated_at": datetime.fromtimestamp(now, timezone.utc).isoformat(timespec="seconds"), "model_version": bundle.version,
               "data_version": bundle.manifest["data_version"], "attribution": ATTRIBUTION, "horizon_days": horizon_days,
               "competitions": sorted(app_comps),
               "notice": "Predictions are for information and entertainment only, not betting advice.", "matches": published,
               "recent": recent}
        (publish / "football_predictions.json").write_text(json.dumps(doc, indent=1, ensure_ascii=False))
    return summary


ODDS_SOURCES = {"the_odds_api": "The Odds API (just before kick-off)", "footballdata_uk": "football-data.co.uk (Tuesday/Friday)"}


def odds_info(r) -> dict | None:
    """Which bookmaker price a prediction used and when (no prices: the files carry predictions, not odds)."""
    src = r["odds_source"] if "odds_source" in r.keys() else None
    if not src:
        return None
    source, _, book = src.partition(":")
    iso = lambda t: None if t is None else datetime.fromtimestamp(t, timezone.utc).isoformat(timespec="seconds")  # noqa: E731
    return {"source": source, "label": ODDS_SOURCES.get(source, source), "bookmaker": book, "quoted_at": iso(r["odds_quoted_at"]), "fetched_at": iso(r["odds_fetched_at"])}


def _stored_call(r) -> dict:
    """The call exactly as it was shown before kick-off (stored with the prediction); older rows: recomputed."""
    P = np.array([r["p_home"], r["p_draw"], r["p_away"]], float)
    call = describe(P)
    if r["pick"] and r["tier"] and r["dc_call"]:
        k = ["home", "draw", "away"].index(r["pick"])
        pair = [["home", "draw", "away"].index(x) for x in r["dc_call"].split(" or ")]
        call = {"pick": r["pick"], "pick_probability": round(float(P[k]), 4), "tier": r["tier"], "draw_call": r["pick"] == "draw",
                "double_chance": {"call": r["dc_call"], "probability": round(float(P[pair].sum()), 4)}}
    return call


def grade(now: float, store: Path = STORE) -> dict:
    """Grade the last prediction made before kick-off for every finished match."""
    db = sqlite3.connect(store)
    db.row_factory = sqlite3.Row
    ensure_log_columns(db)
    rows = db.execute("""SELECT p.prediction_id, p.p_home, p.p_draw, p.p_away, m.home_score, m.away_score
                         FROM predictions p JOIN matches m USING (match_id)
                         WHERE m.status='final' AND m.result_available_at <= ? AND p.graded_at IS NULL
                           AND p.prediction_id = (SELECT q.prediction_id FROM predictions q WHERE q.match_id=p.match_id
                                                  AND q.made_at < m.kickoff_utc ORDER BY q.made_at DESC, q.rowid DESC LIMIT 1)
                           AND NOT EXISTS (SELECT 1 FROM predictions g WHERE g.match_id=p.match_id AND g.official=1)""",
                      (now,)).fetchall()
    for r in rows:
        o = 0 if r["home_score"] > r["away_score"] else 1 if r["home_score"] == r["away_score"] else 2
        P = np.clip(np.array([r["p_home"], r["p_draw"], r["p_away"]]), 1e-12, 1)
        ll = float(-math.log(P[o]))
        br = float(np.sum((P - np.eye(3)[o]) ** 2))
        db.execute("UPDATE predictions SET outcome=?, log_loss=?, brier=?, graded_at=?, official=1 WHERE prediction_id=?",
                   (["home", "draw", "away"][o], ll, br, now, r["prediction_id"]))
    db.commit()
    return {"graded": len(rows)}


def _ts(s: str | None) -> float:
    """ISO date or date-time; naive values are UTC. None -> now."""
    if not s:
        return time.time()
    d = datetime.fromisoformat(s)
    return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).timestamp()


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="mkmodel.production")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("retrain")
    r.add_argument("--cutoff", help="UTC date; default: the 1st of the current month")
    r.add_argument("--if-due", action="store_true", help="skip if this month's bundle already exists")
    q = sub.add_parser("predict")
    q.add_argument("--now")
    q.add_argument("--horizon", type=float, default=21.0)
    g = sub.add_parser("grade")
    g.add_argument("--now")
    a = p.parse_args(argv)
    if a.cmd == "retrain":
        cutoff = _ts(a.cutoff) if a.cutoff else month_start(time.time())
        cur = current_bundle()
        if a.if_due and not retrain_due(cur, cutoff):
            print(json.dumps({"retrain": "not due", "current": cur.version}))
            return 0
        b = retrain(cutoff)
        print(json.dumps({k: b.manifest[k] for k in ("version", "cutoff_iso", "code_hash", "data_version", "training_rows", "blend_rows", "train_seconds")}, indent=1))
    elif a.cmd == "predict":
        print(json.dumps(predict(_ts(a.now), horizon_days=a.horizon), indent=1))
    else:
        out = grade(_ts(a.now))
        out["accuracy_file"] = publish_accuracy(now=_ts(a.now))
        print(json.dumps(out, indent=1))
    return 0



# ----------------------------------------------------------------------------------- accuracy (in-app tracker)
AUDIT = PIPE.parent / "audit" / "results"


def _agg(rows: list[dict]) -> dict:
    n = len(rows)
    out = {"n": n, "correct": sum(r["correct"] for r in rows)}
    out["hit_rate"] = out["correct"] / n if n else None
    out["log_loss"] = sum(r["log_loss"] for r in rows) / n if n else None
    out["brier"] = sum(r["brier"] for r in rows) / n if n else None
    out["by_confidence"] = {}
    for c in ("high", "medium", "low"):
        sub = [r for r in rows if r["confidence_label"] == c]
        if sub:
            out["by_confidence"][c] = {"n": len(sub), "hit_rate": sum(r["correct"] for r in sub) / len(sub)}
    return out


def _rps(p, outcome) -> float | None:
    """Ranked probability score for home < draw < away (lower is better; 0 = certain and right)."""
    if outcome not in (0, 1, 2, "home", "draw", "away") or any(v is None for v in p):
        return None
    o = {"home": 0, "draw": 1, "away": 2}.get(outcome, outcome)
    c1, c2 = p[0], p[0] + p[1]
    return ((c1 - (o <= 0)) ** 2 + (c2 - (o <= 1)) ** 2) / 2


RECORD_MIN = 100  # graded matches before the live record is compared with the backtest


def record_check(n: int, live_hit: float | None, expected: float | None) -> dict:
    """Is the live hit rate within what chance allows around the backtest's? 95% band: 1.96 x sqrt(p(1-p)/n)."""
    if not expected or not n or live_hit is None:
        return {"status": "no_data", "n": n or 0, "expected": expected, "band": None, "min_n": RECORD_MIN, "message": "No graded matches yet."}
    band = 1.96 * (expected * (1 - expected) / n) ** 0.5
    if n < RECORD_MIN:
        status = "too_few"
        msg = f"{n} graded matches: chance alone moves the hit rate by about ±{band * 100:.0f} points, so it is too early to judge."
    elif live_hit < expected - band:
        status = "below"
        msg = f"Live hit rate {live_hit * 100:.1f}% over {n} matches is below the tested range ({(expected - band) * 100:.1f}–{(expected + band) * 100:.1f}%)."
    elif live_hit > expected + band:
        status = "above"
        msg = f"Live hit rate {live_hit * 100:.1f}% over {n} matches is above the tested range ({(expected - band) * 100:.1f}–{(expected + band) * 100:.1f}%)."
    else:
        status = "within"
        msg = f"Live hit rate {live_hit * 100:.1f}% over {n} matches is within the tested range ({(expected - band) * 100:.1f}–{(expected + band) * 100:.1f}%)."
    return {"status": status, "n": n, "live": live_hit, "expected": expected, "band": band, "min_n": RECORD_MIN, "message": msg}


def _over25(out: dict) -> None:
    fg = AUDIT / "step6_goals.json"
    if fg.exists():
        g = json.loads(fg.read_text())["markets"]["over25"]
        r = g["candidates"][g["chosen"]]["both"]
        out["over25"] = {"n": r["n"], "hit_rate": r["accuracy"],
                         "confident": {"n": round(r["n"] * r["confident_share"]), "hit_rate": r["confident_accuracy"], "share": r["confident_share"]}}


def track_record() -> dict | None:
    """Backtest hit rates of each kind of call (two seasons). Since Step 13 every figure is the call shown (with the
    draw rule in use) on all 20 published competitions (audit/results/step13.json); over/under 2.5 still comes from
    Step 6. Older results files are fallbacks."""
    s13 = AUDIT / "step13.json"
    if s13.exists():
        d = json.loads(s13.read_text())["deployed"]
        f = d["figures"]["both"]["all"]
        out = dict(d["track_record"])
        out.update(source="step13.json", rule=d["rule"], rps=f["model"]["rps"], log_loss=f["model"]["log_loss"],
                   bookmaker_rps=f["same_matches"]["bookmaker"]["rps"], model_rps_same_matches=f["same_matches"]["model"]["rps"],
                   pick_calibration=d["pick_calibration"])
        _over25(out)
        return out
    fp, fg = AUDIT / "step6_picks.json", AUDIT / "step6_goals.json"
    if not fp.exists():
        return None
    s10 = AUDIT / "step10.json"
    if s10.exists():
        d = json.loads(s10.read_text()).get("deployed", {})
        if d.get("track_record"):
            out = dict(d["track_record"])
            out["source"] = "step10.json"
            out["rps"] = d["all"]["rps"]
            out["log_loss"] = d["all"]["log_loss"]
            out["bookmaker_rps"] = d["bookmaker_closing_same_matches"]["bookmaker"]["rps"]
            out["model_rps_same_matches"] = d["bookmaker_closing_same_matches"]["model"]["rps"]
            out["pick_calibration"] = d["pick_calibration"]
            both6 = json.loads(fp.read_text())["splits"]["both"]
            if "draw_note" in both6:
                dn = both6["draw_note"]
                out["draw_note"] = {"min_draw": dn["min_draw"], "n": dn["n"], "share": dn["share"], "ended_level": dn["ended_level"]}
            if fg.exists():
                g = json.loads(fg.read_text())["markets"]["over25"]
                r = g["candidates"][g["chosen"]]["both"]
                out["over25"] = {"n": r["n"], "hit_rate": r["accuracy"],
                                 "confident": {"n": round(r["n"] * r["confident_share"]), "hit_rate": r["confident_accuracy"], "share": r["confident_share"]}}
            return out
    both = json.loads(fp.read_text())["splits"]["both"]
    rule, top = both["with_draw_rule"], both["double_chance"]["tiers"][0]
    out = {"tiers": {t["tier"]: {"n": t["n"], "hit_rate": t["hit_rate"], "share": t["share"]} for t in both["tiers"]},
           "draw_calls": {"n": rule["draw_calls"], "hit_rate": rule["draw_precision"], "share": rule["draw_share"],
                          "base_rate": json.loads(fp.read_text())["draw_base_rate"]["selection"] / 2 + json.loads(fp.read_text())["draw_base_rate"]["test"] / 2},
           "all_matches": {"n": rule["n"], "hit_rate": rule["hit_rate"]},
           "bookmaker": {"n": both["bookmaker_closing_most_likely"]["n"], "hit_rate": both["bookmaker_closing_most_likely"]["hit_rate"]},
           "double_chance": {"n": rule["n"], "hit_rate": both["double_chance"]["hit_rate"],
                             "strong": {"n": top["n"], "hit_rate": top["hit_rate"], "share": top["share"]}}}
    if "draw_note" in both:
        dn = both["draw_note"]
        out["draw_note"] = {"min_draw": dn["min_draw"], "n": dn["n"], "share": dn["share"], "ended_level": dn["ended_level"]}
    if fg.exists():
        g = json.loads(fg.read_text())["markets"]["over25"]
        r = g["candidates"][g["chosen"]]["both"]
        out["over25"] = {"n": r["n"], "hit_rate": r["accuracy"],
                         "confident": {"n": round(r["n"] * r["confident_share"]), "hit_rate": r["confident_accuracy"], "share": r["confident_share"]}}
    return out


def _engine_same_matches() -> dict[str, dict]:
    """The on-device engine on exactly the matches of the Step 13 backtest: Step 6 replayed it on the 11 original
    leagues and Step 10 on the 9 added ones (same seasons, same matches). App versions before 2.11 show it as the
    "previous engine" column, so their table stays meaningful."""
    out: dict[str, dict] = {}
    f6, f10 = AUDIT / "step6.json", AUDIT / "step10.json"
    if f6.exists():
        out.update({c: v for c, v in json.loads(f6.read_text())["results"]["current engine v2"]["both"].items() if c != "all"})
    if f10.exists():
        out.update({c: v["both"]["engine_same_matches"] for c, v in json.loads(f10.read_text())["new_leagues"].items()})
    return out


def backtest_figures() -> dict | None:
    """The football backtest per competition (audit/results/step13.json): 20 leagues, both seasons, graded on the call
    shown, with the bookmakers' closing favourite on the same matches. Same shape as the Step 6 block older app versions
    read ("new".accuracy is the league's hit rate; "previous" the on-device engine on the same matches), plus fields
    they ignore."""
    f = AUDIT / "step13.json"
    if not f.exists():
        return None
    d = json.loads(f.read_text())
    engine = _engine_same_matches()
    trio = lambda v: {k: v[k] for k in ("accuracy", "log_loss", "brier")}  # noqa: E731
    figs = d["deployed"]["figures"]["both"]
    if all(c in engine and engine[c]["n"] == e["model"]["n"] for c, e in figs.items() if c != "all"):
        rows = [engine[c] for c in figs if c != "all"]
        n = sum(r["n"] for r in rows)
        engine["all"] = {"n": n, **{k: sum(r[k] * r["n"] for r in rows) / n for k in ("accuracy", "log_loss", "brier")}}
    comps = {}
    for c, e in figs.items():
        mdl, same = e["model"], e.get("same_matches")
        prev = engine.get(c)
        comps[c] = {"n": mdl["n"],
                    "new": {"accuracy": mdl["call_hit_rate"], "log_loss": mdl["log_loss"], "brier": mdl["brier"], "rps": mdl["rps"],
                            "most_likely_outcome": mdl["accuracy"]},
                    "previous": trio(prev) if prev and prev["n"] == mdl["n"] else None,
                    "bookmaker": None if not same else {"accuracy": same["bookmaker"]["accuracy"], "log_loss": same["bookmaker"]["log_loss"],
                                                        "brier": same["bookmaker"]["brier"], "rps": same["bookmaker"]["rps"], "n": same["n"]},
                    "model_same_matches": None if not same else {"n": same["n"], "accuracy": same["model"]["call_hit_rate"],
                                                                 "log_loss": same["model"]["log_loss"], "rps": same["model"]["rps"]}}
    return {"source": "step13.json", "period": d["period"], "graded_on": "the call shown (draw rule included)", "draw_rule": d["deployed"]["rule"],
            "competitions": comps}


# Step 12's shipped model per sport: NBA switched to the ratings blend; NHL and NFL kept the engine
US_SPORTS = (("basketball", "nba", "NBA", "blend", "2025-26 season"), ("ice-hockey", "nhl", "NHL", "engine", "2025-26 season"),
             ("american-football", "nfl", "NFL", "engine", "2025 season"))


def _group(figs: dict, comps: list[str], label: str) -> dict:
    """Hit rates of a group of leagues: the model on all their matches, and model vs bookmakers on the same matches."""
    rows = [figs[c] for c in comps if c in figs]
    same = [r["same_matches"] for r in rows if r.get("same_matches")]
    n, m = sum(r["model"]["n"] for r in rows), sum(s["n"] for s in same)
    return {"label": label, "competitions": len(rows), "n": n, "model": sum(r["model"]["call_hit_rate"] * r["model"]["n"] for r in rows) / n,
            "same_games": {"n": m, "model": sum(s["model"]["call_hit_rate"] * s["n"] for s in same) / m,
                           "bookmaker": sum(s["bookmaker"]["accuracy"] * s["n"] for s in same) / m}}


def sports_figures() -> dict:
    """One row per sport for the Accuracy screen: the model next to the bookmakers on the same games. No total across
    sports (a three-way football result and a two-way US game are different questions)."""
    out = {}
    f13 = AUDIT / "step13.json"
    if f13.exists():
        d = json.loads(f13.read_text())
        a = d["deployed"]["figures"]["both"]["all"]
        figs = d["deployed"]["figures"]["both"]
        out["football"] = {"label": "Football", "competitions": len(figs) - 1, "source": "step13.json",
                           "period": "2024-25 and 2025-26 seasons (MLS 2024 and 2025), each match predicted only from earlier data",
                           "graded_on": "the call shown (draw rule included)",
                           "model": {"n": a["model"]["n"], "hit_rate": a["model"]["call_hit_rate"], "rps": a["model"]["rps"]},
                           "same_games": {"n": a["same_matches"]["n"], "model": a["same_matches"]["model"]["call_hit_rate"],
                                          "bookmaker": a["same_matches"]["bookmaker"]["accuracy"], "model_rps": a["same_matches"]["model"]["rps"],
                                          "bookmaker_rps": a["same_matches"]["bookmaker"]["rps"]},
                           "bookmaker_label": "the favourite in the closing odds",
                           # why the figure fell in 2.11: the leagues published until Step 10 against the nine added then
                           "groups": {"original_11": _group(figs, APP_LEAGUES_STEP9, "the 11 leagues published until version 2.10"),
                                      "added_9": _group(figs, STEP10_LEAGUES, "the 9 leagues added in Step 10 (lower divisions, Scotland, Belgium, Greece)")}}
    f12 = AUDIT / "step12.json"
    if f12.exists():
        d = json.loads(f12.read_text())
        for sport, key, label, model, period in US_SPORTS:
            t = d[key]["test"]
            same = t["same_games_as_market"]
            out[sport] = {"label": label, "period": period, "source": "step12.json", "graded_on": "the favourite (no draws)",
                          "model": {"n": t[model]["n"], "hit_rate": t[model]["hit_rate"], "log_loss": t[model]["log_loss"]},
                          "same_games": {"n": same["n"], "model": same[model]["hit_rate"], "bookmaker": same["market"]["hit_rate"],
                                         "model_log_loss": same[model]["log_loss"], "bookmaker_log_loss": same["market"]["log_loss"]},
                          "bookmaker_label": "ESPN's closing line",
                          "model_note": "the app's model on its own; when ESPN lists a line, the forecast you see leans about 90% on it"}
    return out


def odds_split(db: sqlite3.Connection) -> dict:
    """Step 13, A2: on the same matches, the last prediction before kick-off made with The Odds API's prices fetched just
    before kick-off (at most FRESH_S before it, as the planner defines fresh) against the last earlier one made with
    football-data.co.uk's Tuesday/Friday prices (RPS and the hit rate of the call shown). The Odds API's prices fetched
    earlier (the one-off call of 4 Dec 2026, or a slot no run caught in time) are left out and counted."""
    from mkdata.prekick import FRESH_S

    fresh, tue = [], []
    by_source: dict[str, int] = {}
    older = 0
    for r in db.execute("""SELECT p.match_id, p.made_at, p.p_home, p.p_draw, p.p_away, p.pick, p.outcome, p.odds_source, p.odds_fetched_at,
                                  m.kickoff_utc
                           FROM predictions p LEFT JOIN matches m USING (match_id) WHERE p.official=1 AND p.outcome IS NOT NULL"""):
        src = (r["odds_source"] or "none").split(":")[0]
        by_source[src] = by_source.get(src, 0) + 1
        if src != "the_odds_api":
            continue
        if r["odds_fetched_at"] is None or r["kickoff_utc"] is None or r["kickoff_utc"] - r["odds_fetched_at"] > FRESH_S:
            older += 1
            continue
        q = db.execute("""SELECT p_home, p_draw, p_away, pick FROM predictions WHERE match_id=? AND made_at < ? AND odds_source LIKE 'footballdata_uk:%'
                          ORDER BY made_at DESC, rowid DESC LIMIT 1""", (r["match_id"], r["made_at"])).fetchone()
        if q is None:
            continue
        for row, bucket in ((r, fresh), (q, tue)):
            probs = {"home": row["p_home"], "draw": row["p_draw"], "away": row["p_away"]}
            pick = row["pick"] or max(probs, key=probs.get)
            bucket.append((int(pick == r["outcome"]), _rps((row["p_home"], row["p_draw"], row["p_away"]), r["outcome"])))
    agg = lambda xs: {"hit_rate": sum(x[0] for x in xs) / len(xs), "rps": sum(x[1] for x in xs) / len(xs)} if xs else None  # noqa: E731
    return {"definition": f"same matches: the last prediction before kick-off made with The Odds API's prices fetched at most {FRESH_S // 60} minutes "
                          "before kick-off vs the last earlier one made with football-data.co.uk's Tuesday/Friday prices; hit rate of the call shown, "
                          "and RPS (lower is better)",
            "matches": len(fresh), "fresh": agg(fresh), "tue_fri": agg(tue), "graded_by_odds_source": by_source,
            "odds_api_older_left_out": older}


def _market(inputs: str | None) -> tuple[float, float, float] | None:
    """The bookmaker probabilities (margin removed) a prediction was made with, from its stored inputs; None without prices."""
    try:
        odds = (json.loads(inputs) if inputs else {}).get("odds") or {}
    except (TypeError, ValueError, AttributeError):
        return None
    p = (odds.get("mk_h"), odds.get("mk_d"), odds.get("mk_a"))
    if any(not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0 for v in p) or sum(p) <= 0:
        return None
    total = sum(p)
    return (p[0] / total, p[1] / total, p[2] / total)


def bookmaker_same_matches(graded: list[dict], now: float) -> dict:
    """The live record next to the bookmakers' on the same matches: the call the app showed against the bookmakers'
    favourite, using the prices each prediction was itself made with (matches graded without prices are left out).
    When both fall short of the backtest together, the matches were harder to call, not the model worse."""
    def agg(rows: list[dict]) -> dict | None:
        if not rows:
            return None
        n = len(rows)
        fav = [("home", "draw", "away")[max(range(3), key=lambda i: g["market"][i])] for g in rows]
        return {"n": n, "model_hit_rate": sum(g["correct"] for g in rows) / n,
                "bookmaker_hit_rate": sum(int(f == g["outcome"]) for f, g in zip(fav, rows)) / n,
                "model_rps": sum(g["rps"] for g in rows) / n, "bookmaker_rps": sum(_rps(g["market"], g["outcome"]) for g in rows) / n}
    rows = [g for g in graded if g.get("market") and g.get("outcome") in ("home", "draw", "away") and g.get("rps") is not None]
    recent = [g for g in rows if datetime.fromisoformat(g["kickoff"]).timestamp() >= now - 30 * DAY]
    return {"definition": "same graded matches: the call shown against the bookmakers' favourite in the prices the prediction was made with "
                          "(margin removed); matches predicted without prices are left out. RPS: lower is better",
            **(agg(rows) or {"n": 0}), "last_30_days": agg(recent)}


def publish_accuracy(store: Path = STORE, publish: Path = PUBLISH, now: float | None = None) -> dict:
    """Every graded (official) prediction, plus the backtest before/after, for the app's accuracy screen."""
    db = sqlite3.connect(store)
    db.row_factory = sqlite3.Row
    ensure_log_columns(db)
    names = {r["id"]: r["name"] for r in db.execute("SELECT id, name FROM entities")}
    graded = []
    for r in db.execute("""SELECT p.*, m.competition_id, m.kickoff_utc, m.home_id, m.away_id, m.home_score, m.away_score
                           FROM predictions p JOIN matches m USING (match_id) WHERE p.official=1 ORDER BY m.kickoff_utc DESC"""):
        probs = {"home": r["p_home"], "draw": r["p_draw"], "away": r["p_away"]}
        pick = r["pick"] or max(probs, key=probs.get)  # the call that was shown (draw rule included)
        total = r["home_score"] + r["away_score"]
        graded.append({"match_id": r["match_id"], "competition": r["competition_id"], "kickoff": datetime.fromtimestamp(r["kickoff_utc"], timezone.utc).isoformat(),
                       "made_at": datetime.fromtimestamp(r["made_at"], timezone.utc).isoformat(timespec="seconds"),
                       "p": {"home": round(r["p_home"], 4), "draw": round(r["p_draw"], 4), "away": round(r["p_away"], 4)},
                       "home": names.get(r["home_id"], r["home_id"]), "away": names.get(r["away_id"], r["away_id"]),
                       "score": f"{r['home_score']}-{r['away_score']}", "pick": pick, "probability": round(probs[pick], 4),
                       "correct": int(pick == r["outcome"]), "log_loss": r["log_loss"], "brier": r["brier"],
                       "rps": _rps((r["p_home"], r["p_draw"], r["p_away"]), r["outcome"]),
                       "confidence_label": r["confidence_label"], "model_version": r["model_version"], "tier": r["tier"],
                       "safer_call": r["dc_call"],
                       "safer_correct": None if not r["dc_call"] else int(r["outcome"] in r["dc_call"].replace(" or ", "|").split("|")),
                       "over25_correct": None if r["p_over25"] is None else int((r["p_over25"] >= 0.5) == (total >= 3)),
                       "outcome": r["outcome"], "market": _market(r["inputs"])})
    comps = sorted({g["competition"] for g in graded})
    def rate(key, rows):
        xs = [g[key] for g in rows if g.get(key) is not None]
        return {"n": len(xs), "hit_rate": (sum(xs) / len(xs)) if xs else None}

    live = {"overall": _agg(graded), "competitions": {c: _agg([g for g in graded if g["competition"] == c]) for c in comps},
            "tiers": {t: rate("correct", [g for g in graded if g["tier"] == t]) for t in ("strong", "likely", "lean", "toss-up")},
            "draw_calls": rate("correct", [g for g in graded if g["pick"] == "draw"]),
            "safer_call": rate("safer_correct", graded), "over25": rate("over25_correct", graded),
            "recent": [{k: g[k] for k in ("match_id", "competition", "kickoff", "made_at", "p", "home", "away", "score", "pick", "probability", "correct",
                                          "confidence_label", "tier", "safer_call", "safer_correct", "over25_correct")}
                       for g in graded[:120]]}
    # rolling windows by kick-off, for the app's results review
    t_now = now if now is not None else time.time()
    for days in (7, 30):
        rows = [g for g in graded if datetime.fromisoformat(g["kickoff"]).timestamp() >= t_now - days * DAY]
        live[f"last_{days}_days"] = {"matches": rate("correct", rows), "safer_call": rate("safer_correct", rows),
                                     "strong": rate("correct", [g for g in rows if g["tier"] == "strong"])}
    rpss = [g["rps"] for g in graded if g["rps"] is not None]
    live["overall"]["rps"] = (sum(rpss) / len(rpss)) if rpss else None
    tr = track_record()
    live["record_check"] = record_check(live["overall"].get("n", 0), live["overall"].get("hit_rate"), (tr or {}).get("all_matches", {}).get("hit_rate"))
    if live["record_check"]["status"] in ("below", "above"):
        try:
            from mkdata.store import Store

            Store(store).raise_alert("model_drift", "football", "warning", live["record_check"]["message"])
        except Exception:  # an alert must never stop publishing
            pass
    backtest = backtest_figures()
    for name in () if backtest else ("step6.json", "step5.json", "step3.json"):
        f = AUDIT / name
        if f.exists():
            r = json.loads(f.read_text())
            res, final = r["results"], r["final_rule"]
            both = lambda model: res[model]["both"]  # noqa: E731
            backtest = {"source": name, "period": "2024-25 and 2025-26 seasons (MLS 2024 and 2025), every match predicted only from earlier data",
                        "competitions": {}}
            for lg, v in both(final).items():
                old = both("current engine v2").get(lg)
                close = both("bookmaker closing").get(lg)
                backtest["competitions"][lg] = {
                    "n": v["n"], "new": {k: v[k] for k in ("accuracy", "log_loss", "brier")},
                    "previous": {k: old[k] for k in ("accuracy", "log_loss", "brier")} if old else None,
                    "bookmaker": {k: close[k] for k in ("accuracy", "log_loss", "brier")} if close else None}
            break
    live["odds_split"] = odds_split(db)
    live["bookmaker_same_matches"] = bookmaker_same_matches(graded, t_now)
    doc = {"schema": 1, "generated_at": datetime.fromtimestamp(now or time.time(), timezone.utc).isoformat(timespec="seconds"),
           "model_version": (current_bundle().version if current_bundle() else None), "live": live, "backtest": backtest,
           "track_record": tr, "sports": sports_figures(),
           "note": "Live = every prediction this service published, graded on its last version before kick-off. "
                   "Backtest = the same model replayed on two past seasons of all 20 leagues, each match predicted only from earlier data. "
                   "Hit rate = share of matches where the call the app showed happened (draw calls included); "
                   "log loss, Brier score and RPS measure probability quality (lower is better)."}
    publish.mkdir(parents=True, exist_ok=True)
    (publish / "accuracy.json").write_text(json.dumps(doc, indent=1, ensure_ascii=False))
    return {"graded": len(graded), "backtest": backtest["source"] if backtest else None}


if __name__ == "__main__":
    raise SystemExit(main())
