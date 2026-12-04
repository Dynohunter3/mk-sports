"""Step 13 (docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md; its protocol was committed before this ran).

    MK_RUN=step6 python -m mkmodel.step13 [--fresh]     (writes audit/results/step13.json; predictions cached in
                                                         var/step13_preds.npz, --fresh recomputes them)
    python -m mkmodel.step13 --price-choice              (writes audit/results/step13_price_choice.json)

  B   Step 10's extended run (the deployed model on all 20 leagues), reproduced from the store, and the draw rule
      re-chosen on it: picks_experiment.py's grid and criterion, on the 2024-25 season of all 20 leagues.
  A1  Evidence for the odds-choice freshness rule: Pinnacle's Tuesday/Friday price against two closing prices
      (market average, Bet365) standing in for a fresh snapshot without Pinnacle.
  A3  MLS with prices: the deployed with-odds blend (fitted on data with no MLS prices) fed MLS's closing prices,
      against the no-odds prediction MLS gets today.
  C   The Accuracy screen's football figures: 20 leagues, the call shown, bookmakers on the same matches.
"""

from __future__ import annotations

import os

os.environ.setdefault("MK_RUN", "step6")  # the settings of Steps 6-12: history from 2015, training rows from 2016

import dataclasses  # noqa: E402
import itertools  # noqa: E402
import json  # noqa: E402
import sqlite3  # noqa: E402
import sys  # noqa: E402
import time  # noqa: E402
from datetime import datetime, timezone  # noqa: E402

import numpy as np  # noqa: E402

from mkdata.resolve import devig  # noqa: E402

from . import experiment as ex  # noqa: E402
from . import step8 as s8  # noqa: E402
from .data import APP_LEAGUES, APP_LEAGUES_STEP9, EU, EVAL, STORE, load  # noqa: E402
from .features import FEATURES, Config, EloParams, build  # noqa: E402
from .learners import blend_probs, fit_blend, to_log  # noqa: E402
from .picks import DRAW_RULE, PAIRS, TIERS, double_chance, picks, tier_of  # noqa: E402

assert not ex.LEGACY, "run with MK_RUN=step6 (the settings of Steps 6-12)"

OUT = ex.RESULTS / "step13.json"
CACHE = ex.ROOT / "pipeline" / "var" / "step13_preds.npz"
STEP10 = ex.RESULTS / "step10.json"
NO_PRE_ODDS = {"usa.1", "uefa.champions"}
MLS = "usa.1"
PRE_START = datetime(2023, 7, 1, tzinfo=timezone.utc).timestamp()
# B: the grid and criterion of mkmodel/picks_experiment.py
GRID_MIN_DRAW = (0.27, 0.28, 0.29, 0.30, 0.31, 0.32, 0.33)
GRID_MAX_GAP = (0.02, 0.04, 0.06, 0.08, 0.10, 0.12, 0.15, 0.20)
MIN_SHARE = 0.05
DRAW_NOTE = 0.29  # the app's "a draw is a real possibility" note on matches not called a draw
# A1
FRESH_N_S = 6 * 3600
# A3
MLS_STANDIN_LEAD_S = 45 * 60  # closing prices stand in for prices taken 45 minutes before kick-off
MLS_MAX_GAP_TO_CLOSING = 0.01
SPLITS = ("selection", "test", "both")


def window(comp: str) -> tuple[float, float]:
    return EVAL.get(comp, EU)


def rps(P: np.ndarray, y: np.ndarray) -> float:
    """Ranked probability score for home < draw < away (lower is better)."""
    P = np.clip(P, 1e-12, 1)
    P = P / P.sum(1, keepdims=True)
    c = np.cumsum(P, 1)[:, :2] - np.cumsum(np.eye(3)[y], 1)[:, :2]
    return float(np.mean(np.sum(c ** 2, 1) / 2))


def score(P: np.ndarray, y: np.ndarray, rule: dict | None = None) -> dict:
    """Probability quality plus two hit rates: the most likely outcome and the call shown (draw rule)."""
    r = ex.metrics(P, y)
    r["rps"] = rps(P, y)
    if rule is not None:
        r["call_hit_rate"] = float(np.mean(picks(P, rule) == y))
    return r


# ----------------------------------------------------------------------------------- the run (Step 10, extended)
def walk_forward_apply(Xfit, Xapply, y, ms, pred_mask, fit_predict, min_train=2000):
    """experiment.walk_forward, but each month's model is trained on Xfit and applied to Xapply's rows (A3: the
    trees are trained without MLS prices, as deployed, and applied to MLS matches that have prices)."""
    P = np.full((len(ms), 3), np.nan)
    res_at = np.array([m.result_at or np.inf for m in ms])
    kick = np.array([m.t for m in ms])
    for yy, mm in sorted({ex.month_key(m.t) for m, p in zip(ms, pred_mask) if p}):
        start = datetime(yy, mm, 1, tzinfo=timezone.utc).timestamp()
        end = datetime(yy + (mm == 12), mm % 12 + 1, 1, tzinfo=timezone.utc).timestamp()
        tr = (res_at < start) & (kick >= ex.TRAIN_FROM) & (y >= 0)
        te = pred_mask & (kick >= start) & (kick < end)
        if tr.sum() < min_train or not te.any():
            continue
        P[te] = fit_predict(Xfit[tr], y[tr], Xapply[te], kick[tr], start)
    return P


def blend_fit_apply(base_fit, base_apply, y, ms, pred_mask, names, calibrate, extra_fb):
    """experiment.calibrate_and_blend with each month's weights fitted on base_fit (as deployed) and applied to
    base_apply's rows."""
    kick = np.array([m.t for m in ms])
    res_at = np.array([m.result_at or np.inf for m in ms])
    out = np.full((len(ms), 3), np.nan)
    Lf = np.stack([to_log(ex.with_fallback(base_fit, n, extra_fb)) for n in names], 0)
    La = np.stack([to_log(ex.with_fallback(base_apply, n, extra_fb)) for n in names], 0)
    av_f, av_a = np.all(np.isfinite(Lf), axis=(0, 2)), np.all(np.isfinite(La), axis=(0, 2))
    for yy, mm in sorted({ex.month_key(m.t) for m, p in zip(ms, pred_mask) if p}):
        start = datetime(yy, mm, 1, tzinfo=timezone.utc).timestamp()
        end = datetime(yy + (mm == 12), mm % 12 + 1, 1, tzinfo=timezone.utc).timestamp()
        tr = av_f & (res_at < start) & (kick >= start - 365 * 86400) & (y >= 0)
        te = pred_mask & av_a & (kick >= start) & (kick < end)
        if not te.any():
            continue
        theta = fit_blend(Lf[:, tr], y[tr], calibrate)
        out[te] = blend_probs(theta, La[:, te], calibrate)
    return out


def run() -> dict:
    """mkmodel.step10.run for the extended competitions (what is deployed), plus the A3 replay for MLS."""
    t0 = time.time()
    col = {f: i for i, f in enumerate(FEATURES)}
    cols = lambda groups: [col[f] for g in groups for f in ex.GROUPS[g]]  # noqa: E731
    mk = [col["mk_h"], col["mk_d"], col["mk_a"]]
    ms_all = load(comps=APP_LEAGUES)
    cfg = Config(elo=EloParams(), start=ex.FEATURE_START, mr_k=0.35)
    X, ms = build(ms_all, cfg)
    y = np.array([m.outcome if m.outcome is not None else -1 for m in ms])
    comps = np.array([m.comp for m in ms])
    kick = np.array([m.t for m in ms])
    known = y >= 0
    mask = known & np.array([window(m.comp)[0] <= m.t < window(m.comp)[1] for m in ms])
    ext = mask | (known & (kick >= PRE_START))
    M: dict[str, np.ndarray] = {}
    M["pre"] = X[:, mk]
    M["close"] = np.array([m.close if m.close is not None else (np.nan,) * 3 for m in ms], float)
    M["elo (ordered logit)"] = ex.walk_forward(X, y, ms, ext, ex.ordered_logit)
    M["dixon-coles"] = X[:, [col["dc_h"], col["dc_d"], col["dc_a"]]]
    M["dixon-coles xg-proxy"] = X[:, [col["dcx_h"], col["dcx_d"], col["dcx_a"]]]
    M["market history (ordered logit)"] = ex.walk_forward(X, y, ms, ext, s8.mr_logit(col["mr_diff"]))
    print(f"  ratings models done ({time.time() - t0:.0f}s)", flush=True)
    gbm_odds = ex.gbm_factory(cols(s8.BASE + ["market_pre"]))
    M["gbm base"] = ex.walk_forward(X, y, ms, ext, ex.gbm_factory(cols(s8.BASE)))
    M["gbm base + odds"] = ex.walk_forward(X, y, ms, ext, gbm_odds)
    M["gbm new"] = ex.walk_forward(X, y, ms, ext, ex.gbm_factory(cols(s8.BASE + ["market_hist"])))
    print(f"  boosted trees done ({time.time() - t0:.0f}s)", flush=True)
    fb = {"market history (ordered logit)": ["elo (ordered logit)"]}
    no_old = ex.calibrate_and_blend(M, y, ms, ext, ["elo (ordered logit)", "dixon-coles", "dixon-coles xg-proxy", "gbm base"], True, fb)
    no_mh = ex.calibrate_and_blend(M, y, ms, ext, ["elo (ordered logit)", "dixon-coles", "dixon-coles xg-proxy", "market history (ordered logit)", "gbm new"], True, fb)
    M["bookmaker pre-closing (Tue/Fri)"] = M["pre"]
    odds_names = ["elo (ordered logit)", "dixon-coles", "dixon-coles xg-proxy", "gbm base", "bookmaker pre-closing (Tue/Fri)", "gbm base + odds"]
    odds_fb = {**fb, "bookmaker pre-closing (Tue/Fri)": ["gbm base"]}
    odds = ex.calibrate_and_blend(M, y, ms, ext, odds_names, False, odds_fb)
    use = np.all(np.isfinite(M["market history (ordered logit)"]), 1) & ~np.isin(comps, list(NO_PRE_ODDS))
    days_ahead = np.where(use[:, None], no_mh, no_old)
    has = np.all(np.isfinite(M["pre"]), 1)
    at_ko = np.where(has[:, None], odds, days_ahead)
    print(f"  deployed model done ({time.time() - t0:.0f}s)", flush=True)

    # A3: MLS closing prices as if they had been taken 45 minutes before kick-off
    ms_mod = [dataclasses.replace(m, pre=m.close, pre_at=m.t - MLS_STANDIN_LEAD_S) if m.comp == MLS and m.close is not None else m for m in ms_all]
    X2, ms2 = build(ms_mod, cfg)
    assert [m.id for m in ms2] == [m.id for m in ms], "feature rows must line up"
    other = np.ones(X.shape[1], bool)
    other[mk] = False
    same = (X[:, other] == X2[:, other]) | (np.isnan(X[:, other]) & np.isnan(X2[:, other]))
    assert same.all(), "the stand-in may change the odds columns only"
    mls_eval = mask & (comps == MLS) & np.all(np.isfinite(X2[:, mk]), 1)
    M2 = dict(M)
    M2["bookmaker pre-closing (Tue/Fri)"] = np.where(mls_eval[:, None], X2[:, mk], M["pre"])
    M2["gbm base + odds"] = np.where(mls_eval[:, None], walk_forward_apply(X, X2, y, ms, mls_eval, gbm_odds), M["gbm base + odds"])
    mls_with_close = blend_fit_apply(M, M2, y, ms, mls_eval, odds_names, False, odds_fb)
    print(f"  MLS replay done ({time.time() - t0:.0f}s)", flush=True)
    return {"ids": np.array([m.id for m in ms]), "comps": comps, "seasons": np.array([ex.split_of(m) for m in ms]), "y": y, "mask": mask,
            "kick": kick, "has_odds": has, "at_ko": at_ko, "days_ahead": days_ahead, "pre": M["pre"], "close": M["close"],
            "mls_eval": mls_eval, "mls_with_close": mls_with_close}


# ----------------------------------------------------------------------------------- B: the draw rule
def rule_stats(P, y, rule) -> dict:
    k = picks(P, rule)
    d = k == 1
    return {"hit_rate": float(np.mean(k == y)), "draw_share": float(d.mean()), "draw_precision": float(np.mean(y[d] == 1)) if d.any() else None,
            "draw_recall": float(np.mean(k[y == 1] == 1)) if (y == 1).any() else None, "n": int(len(y)), "draw_calls": int(d.sum())}


def choose_rule(P, y) -> tuple[dict, list[dict]]:
    grid = [{"min_draw": md, "max_gap": mg, **rule_stats(P, y, {"min_draw": md, "max_gap": mg})} for md, mg in itertools.product(GRID_MIN_DRAW, GRID_MAX_GAP)]
    ok = [g for g in grid if g["draw_share"] >= MIN_SHARE]
    best = max(ok, key=lambda g: (round(g["hit_rate"], 4), g["draw_precision"] or 0))
    return {"min_draw": best["min_draw"], "max_gap": best["max_gap"]}, grid


def track_record_of(P: np.ndarray, y: np.ndarray, close: np.ndarray, rule: dict) -> dict:
    """production.track_record's format, for the call shown under `rule`, with the bookmakers on the same matches."""
    k = picks(P, rule)
    pk = P[np.arange(len(P)), k]
    hit = k == y
    tiers = np.array([tier_of(float(v)) for v in pk])
    dc_i, _ = double_chance(P, k)
    dc_hit = np.array([y[i] in PAIRS[dc_i[i]][1] for i in range(len(y))])
    wc = np.all(np.isfinite(close), 1)
    strong = tiers == "strong"
    note = (k != 1) & (P[:, 1] >= DRAW_NOTE)
    return {
        "tiers": {t: {"n": int((tiers == t).sum()), "hit_rate": float(hit[tiers == t].mean()), "share": float((tiers == t).mean())} for t, _ in TIERS if (tiers == t).any()},
        "draw_calls": {"n": int((k == 1).sum()), "hit_rate": float(hit[k == 1].mean()) if (k == 1).any() else None, "share": float((k == 1).mean()), "base_rate": float((y == 1).mean())},
        "all_matches": {"n": int(len(y)), "hit_rate": float(hit.mean())},
        "bookmaker": {"n": int(wc.sum()), "hit_rate": float((close[wc].argmax(1) == y[wc]).mean())},
        "model_same_matches": {"n": int(wc.sum()), "hit_rate": float(hit[wc].mean())},
        "double_chance": {"n": int(len(y)), "hit_rate": float(dc_hit.mean()), "strong": {"n": int(strong.sum()), "hit_rate": float(dc_hit[strong].mean()), "share": float(strong.mean())}},
        "draw_note": {"min_draw": DRAW_NOTE, "n": int(note.sum()), "share": float(note.mean()), "ended_level": float(np.mean(y[note] == 1)) if note.any() else None},
    }


def pick_calibration(P: np.ndarray, y: np.ndarray, rule: dict, edges=(0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1.0001)) -> list[dict]:
    """How often the call shown happened, by the probability the model gave it."""
    k = picks(P, rule)
    p = P[np.arange(len(P)), k]
    hit = k == y
    out = []
    for lo, hi in zip((0.0,) + edges[:-1], edges):
        s = (p >= lo) & (p < hi)
        if s.sum() >= 30:
            out.append({"lo": round(lo, 2), "hi": round(min(hi, 1.0), 2), "n": int(s.sum()), "mean_p": float(p[s].mean()), "hit_rate": float(hit[s].mean())})
    return out


def figures(P, y, close, comps, seasons, rule) -> dict:
    """Per split, overall and per league: the model (call shown and most likely outcome) and the bookmakers' closing
    favourite on the same matches."""
    out = {}
    for sp in SPLITS:
        s = (seasons == sp) if sp != "both" else np.ones(len(y), bool)
        entry = {}
        for c in ["all"] + sorted(set(comps[s])):
            sc = s & ((comps == c) if c != "all" else True)
            wc = sc & np.all(np.isfinite(close), 1)
            e = {"model": score(P[sc], y[sc], rule)}
            if wc.any():
                e["same_matches"] = {"n": int(wc.sum()), "model": score(P[wc], y[wc], rule), "bookmaker": score(close[wc], y[wc])}
            entry[c] = e
        out[sp] = entry
    return out


# ----------------------------------------------------------------------------------- A1: freshness evidence
def odds_evidence(r: dict) -> dict:
    """Pinnacle's Tuesday/Friday price vs the market-average and Bet365 closing prices, on the same matches."""
    db = sqlite3.connect(STORE)
    db.row_factory = sqlite3.Row
    want = {("pinnacle", "pre"): "pinnacle_tue_fri", ("market_avg", "closing"): "market_avg_closing", ("bet365", "closing"): "bet365_closing"}
    px: dict[str, dict[str, tuple]] = {}
    quoted: dict[str, float] = {}
    for row in db.execute("""SELECT sm.match_id, o.bookmaker, o.kind, o.home, o.draw, o.away, o.available_at FROM odds o
                             JOIN source_matches sm ON sm.mkey=o.match_key WHERE sm.match_id IS NOT NULL AND o.source='footballdata_uk'
                             AND o.kind IN ('pre','closing') AND o.draw IS NOT NULL"""):
        name = want.get((row["bookmaker"], row["kind"]))
        if name:
            px.setdefault(row["match_id"], {})[name] = devig(row["home"], row["draw"], row["away"])
            if name == "pinnacle_tue_fri":
                quoted[row["match_id"]] = row["available_at"]
    idx = {i: k for k, i in enumerate(r["ids"])}
    rows = [(idx[m], m) for m in px if m in idx and r["mask"][idx[m]] and len(px[m]) == 3 and m in quoted]
    k = np.array([a for a, _ in rows])
    gap = np.array([r["kick"][a] - quoted[m] for a, m in rows])
    y, seasons = r["y"][k], r["seasons"][k]
    P = {name: np.array([px[m][name] for _, m in rows], float) for name in want.values()}
    out = {"fresh_window_hours": FRESH_N_S / 3600, "buckets": {}}
    for bucket, b in (("quoted_over_6h_before_kickoff", gap > FRESH_N_S), ("quoted_within_6h", gap <= FRESH_N_S)):
        e = {}
        for sp in SPLITS:
            s = b & ((seasons == sp) if sp != "both" else True)
            if s.any():
                e[sp] = {"n": int(s.sum()), "median_hours_before_kickoff": float(np.median(gap[s]) / 3600),
                         **{name: {"rps": rps(p[s], y[s]), "log_loss": ex.metrics(p[s], y[s])["log_loss"], "hit_rate": float(np.mean(p[s].argmax(1) == y[s]))} for name, p in P.items()}}
        out["buckets"][bucket] = e
    sel, tst = (out["buckets"]["quoted_over_6h_before_kickoff"].get(sp) for sp in ("selection", "test"))
    out["adopt"] = bool(sel and tst and all(x["market_avg_closing"]["rps"] < x["pinnacle_tue_fri"]["rps"] for x in (sel, tst)))
    out["rule"] = "adopt if the market-average closing price has lower RPS than Pinnacle's Tue/Fri price on both seasons (matches quoted over 6 h before kick-off)"
    return out


# ----------------------------------------------------------------------------------- A3: MLS
def mls_check(r: dict, rule: dict) -> dict:
    out = {}
    for sp in ("selection", "test"):
        s = r["mls_eval"] & (r["seasons"] == sp) & np.all(np.isfinite(r["mls_with_close"]), 1)
        y = r["y"][s]
        out[sp] = {"n": int(s.sum()), "today_no_odds": score(r["at_ko"][s], y, rule), "with_odds_blend_fed_closing": score(r["mls_with_close"][s], y, rule),
                   "closing_alone": score(r["close"][s], y)}
    ok = all(out[sp]["n"] and out[sp]["with_odds_blend_fed_closing"]["log_loss"] < out[sp]["today_no_odds"]["log_loss"]
             and out[sp]["with_odds_blend_fed_closing"]["log_loss"] <= out[sp]["closing_alone"]["log_loss"] + MLS_MAX_GAP_TO_CLOSING for sp in ("selection", "test"))
    out["include_mls"] = bool(ok)
    out["rule"] = (f"include MLS if, on both seasons, the with-odds blend fed closing prices beats today's no-odds prediction in log loss and is no more "
                   f"than {MLS_MAX_GAP_TO_CLOSING} worse than the closing prices alone")
    out["champions_league"] = "no prices of any kind in the data: cannot be checked, stays out"
    return out


# ----------------------------------------------------------------------------------- A1: no backtest changes
def price_choice_check() -> dict:
    """A1 says the freshness rule cannot change any backtest. Check it on the whole store: for every match with a
    pre-kick-off price, the price the rule before Step 13 picked (bookmaker first, then newest; used only if it
    arrived before kick-off) against the price mkmodel/data.py picks now (choose_pre)."""
    from .data import BOOK_RANK, FRESH_WINDOW_S, choose_pre, quoted_at

    db = sqlite3.connect(STORE)
    db.row_factory = sqlite3.Row
    kick = {r["match_id"]: (r["kickoff_utc"], r["competition_id"]) for r in db.execute("SELECT match_id, kickoff_utc, competition_id FROM matches")}
    old: dict[str, tuple] = {}
    new_rows: dict[str, list[dict]] = {}
    for r in db.execute("""SELECT sm.match_id, o.source, o.bookmaker, o.home, o.draw, o.away, o.available_at FROM odds o
                           JOIN source_matches sm ON sm.mkey=o.match_key WHERE sm.match_id IS NOT NULL AND o.kind IN ('pre','current')
                           AND o.draw IS NOT NULL"""):
        if r["match_id"] not in kick or r["bookmaker"] == "market_max":
            continue
        t = kick[r["match_id"]][0]
        rank = BOOK_RANK.get(r["bookmaker"], 3)
        if r["match_id"] not in old or (rank, -r["available_at"]) < old[r["match_id"]][0]:
            old[r["match_id"]] = ((rank, -r["available_at"]), dict(r))
        if r["available_at"] < t:
            new_rows.setdefault(r["match_id"], []).append({**dict(r), "rank": rank, "quoted": quoted_at(r["source"], r["available_at"], t)})
    key = lambda r: (r["source"], r["bookmaker"], r["available_at"], r["home"], r["draw"], r["away"])  # noqa: E731
    same = differ = only_new = only_old = spread = 0
    by_source: dict[str, int] = {}
    examples = []
    for mid in sorted(set(old) | set(new_rows)):
        t = kick[mid][0]
        o = old[mid][1] if mid in old and old[mid][1]["available_at"] < t else None
        n = choose_pre(new_rows[mid]) if mid in new_rows else None
        if n is not None:
            by_source[n["source"]] = by_source.get(n["source"], 0) + 1
            q = [r["quoted"] for r in new_rows[mid]]
            spread += max(q) - min(q) > FRESH_WINDOW_S
        if o is None and n is None:
            continue
        if o is None:
            only_new += 1
        elif n is None:
            only_old += 1
        elif key(o) == key(n):
            same += 1
        else:
            differ += 1
            if len(examples) < 20:
                examples.append({"match_id": mid, "competition": kick[mid][1], "before": f"{o['source']}:{o['bookmaker']}", "now": f"{n['source']}:{n['bookmaker']}"})
    return {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "protocol": "docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md (A1)",
            "store_odds_latest": datetime.fromtimestamp(db.execute("SELECT MAX(available_at) FROM odds").fetchone()[0], timezone.utc).isoformat(timespec="seconds"),
            "matches_with_a_pre_kickoff_price": same + differ + only_new, "same_price": same, "different_price": differ,
            "price_only_now": only_new, "price_only_before": only_old,
            "matches_with_quotes_over_6h_apart": int(spread), "chosen_price_source_now": by_source, "examples": examples,
            "note": "price_only_now: the rule before Step 13 picked its preferred price first and then dropped it if it arrived after "
                    "kick-off, leaving the match without one; the rule now only considers prices from before kick-off."}


# ----------------------------------------------------------------------------------- main
def main() -> None:
    if "--price-choice" in sys.argv:
        out = price_choice_check()
        (ex.RESULTS / "step13_price_choice.json").write_text(json.dumps(out, indent=1))
        print({k: v for k, v in out.items() if k not in ("examples", "note")})
        return
    t0 = time.time()
    if CACHE.exists() and "--fresh" not in sys.argv:
        r = dict(np.load(CACHE, allow_pickle=True))
    else:
        r = run()
        np.savez_compressed(CACHE, **r)
    sel = r["mask"] & np.all(np.isfinite(r["at_ko"]), 1)
    P, y, close, comps, seasons = r["at_ko"][sel], r["y"][sel], r["close"][sel], r["comps"][sel], r["seasons"][sel]
    res: dict = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "protocol": "docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md",
                 "period": "2024-25 and 2025-26 seasons (MLS 2024 and 2025), every match predicted only from earlier data, graded at kick-off"}

    # reproduction of Step 10's deployed figures
    s10 = json.loads(STEP10.read_text())["deployed"]
    rep = score(P, y, DRAW_RULE)
    res["reproduction"] = {
        "step10": {"n": s10["all"]["n"], "accuracy": s10["all"]["accuracy"], "call_hit_rate": s10["track_record"]["all_matches"]["hit_rate"], "log_loss": s10["all"]["log_loss"]},
        "here": {"n": rep["n"], "accuracy": rep["accuracy"], "call_hit_rate": rep["call_hit_rate"], "log_loss": rep["log_loss"]},
        "competitions": {c: {"step10_n": s10["competitions"].get(c, {}).get("n"), "here_n": int((comps == c).sum()),
                             "step10_accuracy": s10["competitions"].get(c, {}).get("accuracy"), "here_accuracy": float(np.mean(P[comps == c].argmax(1) == y[comps == c]))}
                         for c in sorted(set(comps) | set(s10["competitions"]))},
    }
    res["reproduction"]["within_protocol"] = bool(rep["n"] == s10["all"]["n"] and abs(rep["accuracy"] - s10["all"]["accuracy"]) <= 0.002
                                                  and abs(rep["call_hit_rate"] - s10["track_record"]["all_matches"]["hit_rate"]) <= 0.002)

    # B: the draw rule
    is_sel, is_tst = seasons == "selection", seasons == "test"
    chosen, grid = choose_rule(P[is_sel], y[is_sel])
    current = dict(DRAW_RULE)
    test_chosen, test_current = rule_stats(P[is_tst], y[is_tst], chosen), rule_stats(P[is_tst], y[is_tst], current)
    adopt = chosen != current and test_chosen["hit_rate"] >= test_current["hit_rate"]
    adopted = chosen if adopt else current
    argmax = {"min_draw": 2.0, "max_gap": 0.0}
    res["draw_rule"] = {
        "criterion": f"2024-25 (MLS 2024), all 20 leagues; draw calls in >= {MIN_SHARE:.0%} of matches; highest hit rate of the call shown (4 decimals), then draw precision",
        "adoption": "adopt only if the chosen rule's 2025-26 hit rate is not lower than the current rule's on the same matches",
        "current": current, "chosen": chosen, "adopted": adopted, "changed": bool(adopt),
        "grid_selection": grid,
        "seasons": {sp: {"current": rule_stats(P[m_], y[m_], current), "chosen": rule_stats(P[m_], y[m_], chosen),
                         "most_likely_outcome": rule_stats(P[m_], y[m_], argmax)}
                    for sp, m_ in (("selection", is_sel), ("test", is_tst), ("both", np.ones(len(y), bool)))},
        "original_11_vs_new_9": {grp: {sp: {"current": rule_stats(P[m_ & g], y[m_ & g], current)["hit_rate"], "chosen": rule_stats(P[m_ & g], y[m_ & g], chosen)["hit_rate"],
                                            "n": int((m_ & g).sum())}
                                       for sp, m_ in (("selection", is_sel), ("test", is_tst))}
                                 for grp, g in (("original_11", np.isin(comps, APP_LEAGUES_STEP9)), ("new_9", ~np.isin(comps, APP_LEAGUES_STEP9)))},
    }

    # C: the Accuracy screen (the call shown under the adopted rule; bookmakers on the same matches)
    res["deployed"] = {"rule": adopted, "figures": figures(P, y, close, comps, seasons, adopted), "track_record": track_record_of(P, y, close, adopted),
                       "pick_calibration": pick_calibration(P, y, adopted)}

    # A1 and A3
    res["odds_freshness"] = odds_evidence(r)
    res["mls_with_odds"] = mls_check(r, adopted)
    res["runtime_s"] = round(time.time() - t0)
    OUT.write_text(json.dumps(res, indent=1, default=float))

    rp = res["reproduction"]
    print(f"reproduction: n {rp['here']['n']} vs {rp['step10']['n']} | most likely {rp['here']['accuracy']:.4f} vs {rp['step10']['accuracy']:.4f} | "
          f"call {rp['here']['call_hit_rate']:.4f} vs {rp['step10']['call_hit_rate']:.4f} -> {'ok' if rp['within_protocol'] else 'DIFFERS'}")
    dr = res["draw_rule"]
    print(f"draw rule: current {current} chosen {chosen} -> {'ADOPT' if adopt else 'keep current'}")
    for sp in ("selection", "test", "both"):
        a, b, c = (dr["seasons"][sp][k] for k in ("current", "chosen", "most_likely_outcome"))
        print(f"  {sp:9s} n={a['n']} current hit {a['hit_rate']:.4f} (draws {a['draw_share']:.3f}, prec {a['draw_precision'] or 0:.3f}) | "
              f"chosen hit {b['hit_rate']:.4f} (draws {b['draw_share']:.3f}, prec {b['draw_precision'] or 0:.3f}) | most likely {c['hit_rate']:.4f}")
    tr = res["deployed"]["track_record"]
    print(f"accuracy screen: call shown {tr['all_matches']['hit_rate']:.4f} over {tr['all_matches']['n']} | same matches: model {tr['model_same_matches']['hit_rate']:.4f} "
          f"vs bookmakers {tr['bookmaker']['hit_rate']:.4f} over {tr['bookmaker']['n']}")
    of = res["odds_freshness"]
    for b, e in of["buckets"].items():
        for sp, v in e.items():
            print(f"  odds {b} {sp}: n={v['n']} (median {v['median_hours_before_kickoff']:.1f} h) RPS pinnacle Tue/Fri {v['pinnacle_tue_fri']['rps']:.5f} | "
                  f"avg closing {v['market_avg_closing']['rps']:.5f} | bet365 closing {v['bet365_closing']['rps']:.5f}")
    print("odds freshness rule:", "ADOPT" if of["adopt"] else "keep bookmaker-first order")
    mc = res["mls_with_odds"]
    for sp in ("selection", "test"):
        v = mc[sp]
        print(f"  MLS {sp}: n={v['n']} log loss today {v['today_no_odds']['log_loss']:.4f} | with-odds blend fed closing {v['with_odds_blend_fed_closing']['log_loss']:.4f} | "
              f"closing alone {v['closing_alone']['log_loss']:.4f}")
    print("MLS:", "include" if mc["include_mls"] else "leave out")


if __name__ == "__main__":
    main()
