"""Most likely scores that agree with the published chances (the match page's goals outlook).

The app draws its score grid from the Dixon-Coles expected goals, while the over/under 2.5 figure beside it comes from
the gbm+mix goals model and the home/draw/away chances from the production blend, so the three can disagree. On
5 December 2026 Napoli v Lecce showed four of its five likely scores at two goals or fewer beside "Over 2.5 goals 51%"
(the grid itself put over 2.5 near 40%). Candidates, compared on the Step 13 replay matches (the selection season
chooses, the test season is only reported):

  dc        the Dixon-Coles grid from dc_lh / dc_la, rho -0.08 (what the phone shows today)
  rake_ou   that grid rescaled so its over 2.5 equals the published over 2.5
  rake_all  rescaled to match both the published home/draw/away and over 2.5 (iterative proportional fitting)

Metrics: log loss of the exact final score, how often the top score happened, and whether the grid's own over 2.5
and result chances match the published ones (they do by construction for the raked grids).

    MK_RUN=step13 python -m mkmodel.scoreline_experiment     (writes audit/results/scoreline_experiment.json)
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np

from .data import APP_LEAGUES_STEP9 as APP_LEAGUES, load
from .experiment import CACHE, FEATURE_START, FEED, RESULTS, TRAIN_FROM, month_key
from .features import Config, EloParams, build
from .goals_experiment import COL, fit_gbm_binary, logit, NON_MARKET

MAX = 8  # goals per side in the grid, as on the phone (src/engine/scorelines.ts)
RHO = -0.08


def grid(lh: float, la: float, rho: float = RHO) -> np.ndarray:
    k = np.arange(MAX + 1)
    fact = np.cumprod(np.r_[1, k[1:]]).astype(float)
    ph = np.exp(-max(0.05, lh)) * max(0.05, lh) ** k / fact
    pa = np.exp(-max(0.05, la)) * max(0.05, la) ** k / fact
    g = np.outer(ph, pa)
    g[0, 0] *= 1 - lh * la * rho
    g[0, 1] *= 1 + lh * rho
    g[1, 0] *= 1 + la * rho
    g[1, 1] *= 1 - rho
    g = np.maximum(g, 0)
    return g / g.sum()


H, A = np.meshgrid(np.arange(MAX + 1), np.arange(MAX + 1), indexing="ij")
HOME, DRAW, AWAY, OVER = H > A, H == A, H < A, (H + A) >= 3


def rake(g: np.ndarray, p3: np.ndarray | None, over: float | None, iters: int = 60) -> np.ndarray:
    """Rescale the grid so the result groups sum to p3 and the over-2.5 cells to `over` (each optional)."""
    g = g.copy()
    for _ in range(iters if p3 is not None and over is not None else 1):
        if p3 is not None:
            for mask, target in zip((HOME, DRAW, AWAY), p3):
                s = g[mask].sum()
                if s > 0:
                    g[mask] *= target / s
        if over is not None:
            for mask, target in ((OVER, over), (~OVER, 1 - over)):
                s = g[mask].sum()
                if s > 0:
                    g[mask] *= target / s
    return g / g.sum()


def main() -> None:
    ms_all = load(comps=APP_LEAGUES + FEED)
    X, ms = build(ms_all, Config(elo=EloParams(), start=FEATURE_START))
    rep = np.load(CACHE, allow_pickle=True)  # the Step 13 replay: production home/draw/away before kick-off
    idx = {m.id: i for i, m in enumerate(ms)}
    rows = [(idx[i], j) for j, i in enumerate(rep["ids"]) if rep["mask"][j] and i in idx and np.all(np.isfinite(rep["pre"][j]))]
    kick = np.array([m.t for m in ms])
    res_at = np.array([m.result_at if m.result_at is not None else np.inf for m in ms])
    played = np.array([m.outcome is not None for m in ms])
    y_ou = np.array([float(m.outcome is not None and m.hs + m.as_ >= 3) for m in ms])

    # the published over 2.5 (gbm+mix, mkmodel.production.over25_probs), walk-forward: trees refitted monthly
    want = np.zeros(len(ms), bool)
    want[[i for i, _ in rows]] = True
    gbm = np.full(len(ms), np.nan)
    for yy, mm in sorted({month_key(kick[i]) for i, _ in rows}):
        start = datetime(yy, mm, 1, tzinfo=timezone.utc).timestamp()
        end = datetime(yy + (mm == 12), mm % 12 + 1, 1, tzinfo=timezone.utc).timestamp()
        te = want & (kick >= start) & (kick < end)
        tr = played & (res_at < start) & (kick >= TRAIN_FROM)
        clf = fit_gbm_binary(X[tr], y_ou[tr], kick[tr], start)
        gbm[te] = clf.predict_proba(X[te][:, NON_MARKET])[:, 1]
    dc_o, dcx_o = X[:, COL["dc_o25"]], X[:, COL["dcx_o25"]]
    dcx_o = np.where(np.isfinite(dcx_o), dcx_o, dc_o)
    mix = 1 / (1 + np.exp(-(logit(dc_o) + logit(dcx_o)) / 2))
    over = 1 / (1 + np.exp(-(logit(gbm) + logit(np.where(np.isfinite(mix), mix, gbm))) / 2))

    stats: dict = {}
    beyond = 0
    for i, j in rows:
        m = ms[i]
        lh, la, ov = X[i, COL["dc_lh"]], X[i, COL["dc_la"]], over[i]
        if not (np.isfinite(lh) and np.isfinite(la) and np.isfinite(ov)):
            continue
        split = str(rep["seasons"][j])
        base = grid(lh, la)
        p3 = rep["pre"][j]
        cands = {"dc": base, "rake_ou": rake(base, None, ov), "rake_all": rake(base, p3, ov)}
        if m.hs > MAX or m.as_ > MAX:
            beyond += 1
        for name, g in cands.items():
            s = stats.setdefault(name, {}).setdefault(split, {"n": 0, "ll": 0.0, "top1": 0, "top5": 0, "ou_gap": 0.0, "res_gap": 0.0, "top_over": 0})
            p = g[m.hs, m.as_] if m.hs <= MAX and m.as_ <= MAX else 1e-6
            order = np.argsort(g, axis=None)[::-1]
            top = [divmod(int(k), MAX + 1) for k in order[:5]]
            s["n"] += 1
            s["ll"] += -np.log(max(p, 1e-12))
            s["top1"] += int(top[0] == (m.hs, m.as_))
            s["top5"] += int((m.hs, m.as_) in top)
            s["ou_gap"] += abs(g[OVER].sum() - ov)
            s["res_gap"] += float(np.abs(np.array([g[HOME].sum(), g[DRAW].sum(), g[AWAY].sum()]) - p3).sum() / 2)
            s["top_over"] += sum(int(h + a >= 3) for h, a in top)
    out = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "scores_beyond_grid": beyond, "candidates": {}}
    for name, by in stats.items():
        out["candidates"][name] = {
            split: {"n": s["n"], "exact_score_log_loss": s["ll"] / s["n"], "top_score_hit_rate": s["top1"] / s["n"], "top5_hit_rate": s["top5"] / s["n"],
                    "mean_over25_gap": s["ou_gap"] / s["n"], "mean_result_gap": s["res_gap"] / s["n"], "over25_scores_in_top5": s["top_over"] / s["n"]}
            for split, s in by.items()}
    chosen = min(out["candidates"], key=lambda c: out["candidates"][c]["selection"]["exact_score_log_loss"])
    out["chosen"] = chosen
    for name, by in out["candidates"].items():
        for split in ("selection", "test"):
            r = by[split]
            print(f"{name:9s} {split:9s} n={r['n']:5d} LL {r['exact_score_log_loss']:.4f} top1 {r['top_score_hit_rate']:.3f} top5 {r['top5_hit_rate']:.3f} "
                  f"O/U gap {r['mean_over25_gap']:.3f} result gap {r['mean_result_gap']:.3f} over-2.5 scores in top 5 {r['over25_scores_in_top5']:.2f}")
    print("chosen on the selection season:", chosen)
    (RESULTS / "scoreline_experiment.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
