"""Formula 1: win and podium chances for the next Grand Prix.

Data: Jolpica-F1 (the community successor to the Ergast API), race and qualifying results since 2014. Its data is
licensed CC BY-NC-SA 4.0 and its API is free for non-commercial use (registry: ``jolpica``). Nothing here reads ESPN.

The model (chosen and measured in docs/audit/F1_MODEL.md, figures in audit/results/f1_backtest.json):

  - four form numbers per driver, each an exponentially weighted average over earlier Grands Prix (half-life
    8 races; 20% of the weight carried into a new season, because cars change):
      driver qualifying, team qualifying, driver race finish, team race finish,
    where a session's score runs from 1 (first) to 0 (last) and race retirements are left out of race form.
    A driver with little history is pulled toward the team's numbers.
  - after qualifying, two more: minus the log of the qualifying position, and 1 for pole.
  - the numbers are combined with weights fitted by maximum likelihood on the top three of every race from 2016
    to the last finished season, under a Plackett-Luce model (a driver's chance to finish ahead of the rest is
    proportional to exp(strength)). Win chances come straight from it; podium chances from 20,000 simulated races.

Tested on 2022-2026 (115 races, weights refitted before each season): after qualifying the favourite won 57.4%
of races (the pole-sitter: 58.3%), with win log loss 1.25 against 1.39 for the grid alone; before qualifying the
favourite won 45.2% (the championship leader: 43.5%).

    python -m mkmodel.f1 publish     # var/publish/f1.json (the next race; empty between seasons)
    python -m mkmodel.f1 backtest    # audit/results/f1_backtest.json
"""
from __future__ import annotations

import argparse
import json
import math
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from scipy.optimize import minimize

PIPE = Path(__file__).resolve().parents[1]
PUBLISH = PIPE / "var" / "publish"
AUDIT = PIPE.parent / "audit" / "results" / "f1_backtest.json"
BASE = "https://api.jolpi.ca/ergast/f1"

VERSION = "f1-form-grid-1"
FIRST_SEASON = 2014  # form history starts here
FIT_FROM = 2016  # first season whose races train the weights
HALF_LIFE = 8.0  # races (chosen on 2020-21, docs/audit/F1_MODEL.md)
SEASON_KEEP = 0.2
PRIOR_WEIGHT = 1.0  # races' worth of team form a new driver starts with
L2 = 0.01
SIMS = 20_000
FORM = ("driver_quali", "team_quali", "driver_race", "team_race")
GRID = ("log_grid", "pole")


# ------------------------------------------------------------------ data
@dataclass
class Race:
    season: int
    round: int
    name: str
    date: str  # YYYY-MM-DD
    # (driver id, team id, finishing position, status) in finishing order; positions as classified by the FIA
    results: list[tuple[str, str, int, str]]
    # (driver id, team id, qualifying position)
    quali: list[tuple[str, str, int]]


def finished(status: str) -> bool:
    return status in ("Finished", "Lapped") or status.startswith("+")


def _paged(http, url: str, key: str, max_age: float | None) -> list[dict]:
    """Every race of a season from a paged Jolpica list, the pages merged (a race can span two pages)."""
    from mkdata.sources import REGISTRY

    spec = REGISTRY["jolpica"]
    merged: dict[str, dict] = {}
    offset = 0
    while True:
        d = http.get(f"{url}?limit=100&offset={offset}", min_interval=spec.min_interval_s, max_age=max_age).json()["MRData"]
        for r in d["RaceTable"]["Races"]:
            m = merged.setdefault(r["round"], {k: v for k, v in r.items() if k != key} | {key: []})
            m[key].extend(r.get(key, []))
        offset += 100
        if offset >= int(d["total"]):
            break
    return sorted(merged.values(), key=lambda r: int(r["round"]))


def parse_season(results: list[dict], qualifying: list[dict]) -> list[Race]:
    q = {r["round"]: r.get("QualifyingResults", []) for r in qualifying}
    out = []
    for r in results:
        rows = [(x["Driver"]["driverId"], x["Constructor"]["constructorId"], int(x["position"]), x.get("status", "")) for x in r.get("Results", [])]
        if not rows:
            continue
        qs = [(x["Driver"]["driverId"], x["Constructor"]["constructorId"], int(x["position"])) for x in q.get(r["round"], [])]
        out.append(Race(int(r["season"]), int(r["round"]), r["raceName"], r["date"], sorted(rows, key=lambda z: z[2]), qs))
    return out


def fetch(http, now: float | None = None) -> tuple[list[Race], dict]:
    """Every finished race since FIRST_SEASON, and what is known about the next one (schedule, drivers, qualifying)."""
    now = now or time.time()
    year = datetime.fromtimestamp(now, timezone.utc).year
    races: list[Race] = []
    for y in range(FIRST_SEASON, year + 1):
        age = 6 * 3600 if y >= year - 1 else 30 * 86400  # last season stays fresh until its final results settle
        res = _paged(http, f"{BASE}/{y}/results.json", "Results", age)
        qual = _paged(http, f"{BASE}/{y}/qualifying.json", "QualifyingResults", age)
        races += parse_season(res, qual)
    nxt: dict = {}
    today = datetime.fromtimestamp(now, timezone.utc).date().isoformat()
    done = {(r.season, r.round) for r in races}
    for y in (year, year + 1):
        sched = http.get(f"{BASE}/{y}.json", max_age=6 * 3600).json()["MRData"]["RaceTable"]["Races"]
        upcoming = [r for r in sched if (int(r["season"]), int(r["round"])) not in done and r["date"] >= today]
        if upcoming:
            r = upcoming[0]
            q = http.get(f"{BASE}/{r['season']}/{r['round']}/qualifying.json", max_age=1800).json()["MRData"]["RaceTable"]["Races"]
            nxt = {
                "season": int(r["season"]),
                "round": int(r["round"]),
                "name": r["raceName"],
                "date": r["date"],
                "time": r.get("time"),
                "circuit": r.get("Circuit", {}).get("circuitName"),
                "country": r.get("Circuit", {}).get("Location", {}).get("country"),
                "quali": [(x["Driver"]["driverId"], x["Constructor"]["constructorId"], int(x["position"])) for x in (q[0].get("QualifyingResults", []) if q else [])],
            }
            break
    return races, nxt


def driver_names(http) -> dict[str, dict]:
    """Driver id -> name and code, for the drivers of the last two seasons."""
    year = datetime.now(timezone.utc).year
    out: dict[str, dict] = {}
    for y in (year - 1, year, year + 1):
        try:
            ds = http.get(f"{BASE}/{y}/drivers.json?limit=100", max_age=86400).json()["MRData"]["DriverTable"]["Drivers"]
        except Exception:  # noqa: BLE001 - a future season may not exist yet
            continue
        for d in ds:
            out[d["driverId"]] = {"name": f"{d['givenName']} {d['familyName']}", "given": d["givenName"], "family": d["familyName"], "code": d.get("code")}
    return out


# ------------------------------------------------------------------ features
class _Form:
    def __init__(self):
        self.a = 0.5 ** (1 / HALF_LIFE)
        self.s: dict[str, list[float]] = {}

    def add(self, k: str, v: float) -> None:
        s = self.s.setdefault(k, [0.0, 0.0])
        s[0] = s[0] * self.a + v
        s[1] = s[1] * self.a + 1

    def new_season(self) -> None:
        for s in self.s.values():
            s[0] *= SEASON_KEEP
            s[1] *= SEASON_KEEP

    def get(self, k: str) -> tuple[float | None, float]:
        s = self.s.get(k)
        return (s[0] / s[1], s[1]) if s and s[1] > 1e-9 else (None, 0.0)


def _score(pos: int, n: int) -> float:
    return 1 - (pos - 1) / max(n - 1, 1)


class FormBook:
    """Form as it stood before each race: feed races in date order, ask before adding each one."""

    def __init__(self):
        self.fq_d, self.fq_t, self.fr_d, self.fr_t = _Form(), _Form(), _Form(), _Form()
        self.season: int | None = None

    def start(self, season: int) -> None:
        if self.season is not None and season != self.season:
            for f in (self.fq_d, self.fq_t, self.fr_d, self.fr_t):
                f.new_season()
        self.season = season

    def form(self, driver: str, team: str) -> list[float]:
        out = []
        for fd, ft in ((self.fq_d, self.fq_t), (self.fr_d, self.fr_t)):
            tv, _ = ft.get(team)
            tv = 0.5 if tv is None else tv
            dv, dw = fd.get(driver)
            dv = tv if dv is None else (dv * dw + tv * PRIOR_WEIGHT) / (dw + PRIOR_WEIGHT)
            out += [dv, tv]
        return out

    def add(self, r: Race) -> None:
        nq = max(len(r.quali), 1)
        for d, _, p in r.quali:
            self.fq_d.add(d, _score(p, nq))
        for t in {t for _, t, _ in r.quali}:
            ps = [_score(p, nq) for _, tt, p in r.quali if tt == t]
            self.fq_t.add(t, sum(ps) / len(ps))
        n = max(len(r.results), 1)
        fin = [(d, t, p) for d, t, p, st in r.results if finished(st)]
        for d, _, p in fin:
            self.fr_d.add(d, _score(p, n))
        for t in {t for _, t, _ in fin}:
            ps = [_score(p, n) for _, tt, p in fin if tt == t]
            self.fr_t.add(t, sum(ps) / len(ps))


def grid_features(qpos: int | None, n_cars: int) -> list[float]:
    q = qpos or n_cars  # no time set: from the back
    return [-math.log(q), 1.0 if q == 1 else 0.0]


def race_rows(book: FormBook, entrants: list[tuple[str, str]], quali: dict[str, int] | None) -> np.ndarray:
    """Feature matrix for a race: entrants as (driver, team); quali positions when qualifying is done."""
    rows = []
    for d, t in entrants:
        f = book.form(d, t)
        if quali is not None:
            f += grid_features(quali.get(d), len(entrants))
        rows.append(f)
    return np.array(rows, dtype=float)


def history(races: list[Race]) -> list[tuple[Race, np.ndarray, np.ndarray, list[int]]]:
    """For every race: (race, features before qualifying, features after qualifying, finishing order as row indexes)."""
    book = FormBook()
    out = []
    for r in sorted(races, key=lambda x: (x.season, x.round)):
        book.start(r.season)
        starters = [(d, t, p, st) for d, t, p, st in r.results if st != "Did not start"]
        ent = [(d, t) for d, t, _, _ in starters]
        q = {d: p for d, _, p in r.quali}
        xa = race_rows(book, ent, None)
        xb = race_rows(book, ent, q)
        order = [i for i, _ in sorted(enumerate(starters), key=lambda z: z[1][2])]
        out.append((r, xa, xb, order))
        book.add(r)
    return out


# ------------------------------------------------------------------ model
def _top3_ll(theta: np.ndarray, order: list[int]) -> float:
    ll, rem = 0.0, np.ones(len(theta), bool)
    for i in order[:3]:
        m = theta[rem].max()
        ll += theta[i] - (m + math.log(np.exp(theta[rem] - m).sum()))
        rem[i] = False
    return ll


def fit(sets: list[tuple[np.ndarray, list[int]]]) -> np.ndarray:
    k = sets[0][0].shape[1]

    def nll(b):
        return -sum(_top3_ll(x @ b, o) for x, o in sets) / len(sets) + L2 * float(b @ b)

    return minimize(nll, np.zeros(k), method="L-BFGS-B").x


def win_probs(theta: np.ndarray) -> np.ndarray:
    e = np.exp(theta - theta.max())
    return e / e.sum()


def podium_probs(theta: np.ndarray, sims: int = SIMS, seed: int = 0) -> np.ndarray:
    """Chance of finishing in the top three: Plackett-Luce sampled with the Gumbel-max trick."""
    rng = np.random.default_rng(seed)
    g = theta[None, :] + rng.gumbel(size=(sims, len(theta)))
    top = np.argpartition(-g, 2, axis=1)[:, :3] if len(theta) > 3 else np.tile(np.arange(len(theta)), (sims, 1))
    p = np.bincount(top.ravel(), minlength=len(theta)) / sims
    return np.minimum(p, 1.0)


def weights(hist, until_season: int) -> tuple[np.ndarray, np.ndarray]:
    """Weights before and after qualifying, fitted on FIT_FROM .. until_season - 1."""
    train = [h for h in hist if FIT_FROM <= h[0].season < until_season]
    return fit([(h[1], h[3]) for h in train]), fit([(h[2], h[3]) for h in train])


# ------------------------------------------------------------------ backtest
def evaluate(rows: list[tuple[np.ndarray, list[int]]], b: np.ndarray) -> dict:
    n = len(rows)
    ll = hit = over = 0.0
    brier = 0.0
    for x, order in rows:
        th = x @ b
        pw = win_probs(th)
        ll += -math.log(max(pw[order[0]], 1e-12))
        hit += float(np.argmax(pw) == order[0])
        pp = podium_probs(th, 4000)
        real = set(order[:3])
        over += len(set(np.argsort(-pp)[:3]) & real)
        y = np.zeros(len(th))
        y[list(real)] = 1
        brier += float(((pp - y) ** 2).sum())
    return {"races": n, "win_log_loss": ll / n, "favourite_won": hit / n, "podium_named_right": over / n, "podium_brier": brier / n}


def backtest(races: list[Race], seasons=range(2022, 2027)) -> dict:
    hist = history(races)
    out: dict = {"model": VERSION, "seasons": [min(seasons), max(seasons)], "by_season": {}}
    tot: dict[str, dict] = {"before_qualifying": {}, "after_qualifying": {}}
    for y in seasons:
        test = [h for h in hist if h[0].season == y]
        if not test:
            continue
        ba, bb = weights(hist, y)
        ea = evaluate([(h[1], h[3]) for h in test], ba)
        eb = evaluate([(h[2], h[3]) for h in test], bb)
        out["by_season"][y] = {"before_qualifying": ea, "after_qualifying": eb}
        for stage, e in (("before_qualifying", ea), ("after_qualifying", eb)):
            t = tot[stage]
            for k, v in e.items():
                t[k] = t.get(k, 0) + (v if k == "races" else v * e["races"])
    for t in tot.values():
        for k in list(t):
            if k != "races":
                t[k] = round(t[k] / t["races"], 4)
    out["total"] = tot
    # simple rules on the same races
    test = [h for h in hist if h[0].season in seasons]
    pole = sum(1 for h in test if any(p == 1 for d, _, p in h[0].quali if d == h[0].results[0][0]))
    q3 = sum(len({d for d, _, p in h[0].quali if p <= 3} & {d for d, _, p, _ in h[0].results[:3]}) for h in test)
    grid_only = {}  # the grid features alone, fitted on the same training seasons
    for y in seasons:
        tr = [(h[2][:, 4:], h[3]) for h in hist if FIT_FROM <= h[0].season < y]
        te = [(h[2][:, 4:], h[3]) for h in hist if h[0].season == y]
        if te:
            e = evaluate(te, fit(tr))
            for k, v in e.items():
                grid_only[k] = grid_only.get(k, 0) + (v if k == "races" else v * e["races"])
    leader = 0
    by_season: dict[int, list[Race]] = {}
    for r in sorted(races, key=lambda x: (x.season, x.round)):
        by_season.setdefault(r.season, []).append(r)
    for y in seasons:
        pts: dict[str, float] = {}
        for r in by_season.get(y, []):
            if pts and max(pts, key=pts.get) == r.results[0][0]:
                leader += 1
            for d, _, p, _ in r.results:
                pts[d] = pts.get(d, 0) + {1: 25, 2: 18, 3: 15, 4: 12, 5: 10, 6: 8, 7: 6, 8: 4, 9: 2, 10: 1}.get(p, 0)
    ordered = sorted(races, key=lambda x: (x.season, x.round))
    repeat = sum(1 for prev, r in zip(ordered, ordered[1:])
                 if r.season in seasons and r.results and prev.results and r.results[0][0] == prev.results[0][0])
    n = len(test)
    out["baselines"] = {
        "races": n,
        "pole_sitter_won": round(pole / n, 4),
        "last_race_winner_won": round(repeat / n, 4),
        "qualifying_top3_podium_named_right": round(q3 / n, 4),
        "championship_leader_won": round(leader / n, 4),
        "grid_only_win_log_loss": round(grid_only["win_log_loss"] / grid_only["races"], 4),
        "equal_chances_win_log_loss": round(sum(math.log(len(h[3])) for h in test) / n, 4),
    }
    return out


# ------------------------------------------------------------------ publish
def predict_next(races: list[Race], nxt: dict, names: dict[str, dict]) -> dict | None:
    """The next race's chances, or None when there's nothing to say yet (between seasons, or round 1 before
    qualifying, when last season's line-ups may no longer hold)."""
    if not nxt:
        return None
    hist = history(races)
    book = FormBook()
    for r in sorted(races, key=lambda x: (x.season, x.round)):
        book.start(r.season)
        book.add(r)
    book.start(nxt["season"])
    ba, bb = weights(hist, nxt["season"])  # as in the backtest: fitted before the season, used all season
    if nxt["quali"]:
        stage = "after_qualifying"
        ent = [(d, t) for d, t, _ in sorted(nxt["quali"], key=lambda z: z[2])]
        q = {d: p for d, _, p in nxt["quali"]}
        x, b = race_rows(book, ent, q), bb
    else:
        last = [r for r in races if r.season == nxt["season"]]
        if not last:
            return None
        stage = "before_qualifying"
        ent = [(d, t) for d, t, _, st in last[-1].results if st != "Did not start"]
        q = {}
        x, b = race_rows(book, ent, None), ba
    th = x @ b
    pw, pp = win_probs(th), podium_probs(th)
    drivers = []
    for i, (d, t) in enumerate(ent):
        nm = names.get(d, {})
        drivers.append({"id": d, "name": nm.get("name", d.replace("_", " ").title()), "family": nm.get("family"), "code": nm.get("code"), "team": t, "grid": q.get(d), "win": round(float(pw[i]), 4), "podium": round(float(pp[i]), 4)})
    drivers.sort(key=lambda z: (-z["win"], -z["podium"]))
    return {"race": {k: nxt[k] for k in ("season", "round", "name", "date", "time", "circuit", "country")}, "stage": stage, "drivers": drivers}


def publish(http, publish_dir: Path = PUBLISH, now: float | None = None) -> dict:
    races, nxt = fetch(http, now)
    pred = predict_next(races, nxt, driver_names(http))
    bt = json.loads(AUDIT.read_text()) if AUDIT.exists() else None
    doc = {
        "generated_at": datetime.fromtimestamp(now or time.time(), timezone.utc).isoformat(timespec="seconds"),
        "model": VERSION,
        "source": {"name": "Jolpica-F1", "url": "https://github.com/jolpica/jolpica-f1", "licence": "CC BY-NC-SA 4.0"},
        "prediction": pred,
        "backtest": {"seasons": bt["seasons"], "total": bt["total"], "baselines": bt["baselines"]} if bt else None,
    }
    publish_dir.mkdir(parents=True, exist_ok=True)
    (publish_dir / "f1.json").write_text(json.dumps(doc, separators=(",", ":")))
    return doc


def main(argv=None) -> int:
    from mkdata.http import HttpClient

    ap = argparse.ArgumentParser(prog="mkmodel.f1")
    ap.add_argument("command", choices=("publish", "backtest"))
    a = ap.parse_args(argv)
    http = HttpClient(cache_dir=PIPE / "var" / "cache")
    if a.command == "backtest":
        races, _ = fetch(http)
        res = backtest(races)
        AUDIT.write_text(json.dumps(res, indent=1, sort_keys=True) + "\n")
        print(json.dumps({"total": res["total"], "baselines": res["baselines"]}, indent=1))
    else:
        doc = publish(http)
        p = doc["prediction"]
        print(f"f1: {p['race']['name']} {p['stage']}, favourite {p['drivers'][0]['name']} {p['drivers'][0]['win']:.0%}" if p else "f1: no race to predict yet")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
