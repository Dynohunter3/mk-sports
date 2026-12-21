"""Cricket: win chances from Cricsheet results, for international and club matches.

Data: Cricsheet (cricsheet.org), every international and major T20-league match it covers since 2005, under the
Open Data Commons Attribution License (registry: ``cricsheet``). The full archive is read once; after that only
Cricsheet's "added in the last 7 (or 30) days" file is fetched. Only a compact list of matches is kept (teams,
date, format, place, result, the winner's total), never the ball-by-ball data. Nothing here reads ESPN.

The model (chosen on 2019-2022, tested on 2023-2026; docs/audit/CRICKET_MODEL.md, figures in
audit/results/cricket_backtest.json): an Elo rating per team in separate pools for men and women, for
international and club teams, and for each family of formats (Tests and first-class, one-day, T20). It adds

  - home advantage: a side counts as at home in a city where it has played at least twice and at least three
    times as often as its opponent (so neutral grounds and tournaments count as neutral);
  - margin of victory: a bigger win moves the ratings more (runs as a share of the winner's total, or wickets);
  - faster learning for a team's first five matches; and, for club teams, 30% of a rating pulled back toward
    average at the first match of a new year (squads change).

Draws (Tests and first-class) get the pool's draw rate over the last three years.

    python -m mkmodel.cricket publish     # var/publish/cricket.json (ratings the app turns into win chances)
    python -m mkmodel.cricket backtest    # audit/results/cricket_backtest.json
"""
from __future__ import annotations

import argparse
import gzip
import io
import json
import math
import time
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

PIPE = Path(__file__).resolve().parents[1]
PUBLISH = PIPE / "var" / "publish"
STORE = PIPE / "var" / "cricket" / "matches.json.gz"
AUDIT = PIPE.parent / "audit" / "results" / "cricket_backtest.json"
BASE = "https://cricsheet.org/downloads"

VERSION = "cricket-elo-1"
FAMILY = {"Test": "long", "MDM": "long", "ODI": "oneday", "ODM": "oneday", "T20": "t20", "IT20": "t20"}
START = 1500.0


@dataclass(frozen=True)
class Settings:
    k: float
    home: float  # Elo points
    mov: float  # margin-of-victory weight
    k_new: float  # K for a team's first `new` matches
    new: int
    regress: float  # share of a rating pulled back to START at a team's first match of a new year


# chosen on 2019-2022 by log loss, separately for the two kinds of team (they never play each other)
SETTINGS = {
    "international": Settings(k=28, home=80, mov=2.0, k_new=64, new=5, regress=0.0),
    "club": Settings(k=12, home=25, mov=2.0, k_new=64, new=5, regress=0.3),
}
PLAIN = Settings(k=24, home=0, mov=0.0, k_new=0, new=0, regress=0.0)  # the comparison: a plain Elo
MIN_MATCHES = 10  # a team is published once it has this many rated matches in a pool ...
ACTIVE_YEARS = 3  # ... and played one in the last three years
VAL, TEST = ("2019", "2022"), ("2023", "2026")


# ------------------------------------------------------------------ data
def compact(d: dict, mid: str) -> dict | None:
    """One Cricsheet match (JSON) -> the few fields the model needs, or None for formats and shapes it skips."""
    i = d.get("info") or {}
    teams = i.get("teams") or []
    if i.get("match_type") not in FAMILY or len(teams) != 2 or not (i.get("dates") or []):
        return None
    o = i.get("outcome") or {}
    winner = o.get("winner")
    top = None  # the winner's best innings total, for the margin of victory
    if winner:
        for inn in d.get("innings") or []:
            if inn.get("team") == winner:
                runs = sum((b.get("runs") or {}).get("total", 0) for ov in inn.get("overs") or [] for b in ov.get("deliveries") or [])
                top = max(top or 0, runs)
    return {
        "id": mid,
        "date": i["dates"][0],
        "type": i["match_type"],
        "gender": i.get("gender") or "male",
        "team_type": i.get("team_type") or "international",
        "teams": teams,
        "city": i.get("city"),
        "venue": i.get("venue"),
        "winner": winner,
        "result": o.get("result"),
        "by": o.get("by") or {},
        "top": top,
    }


def read_zip(body: bytes) -> list[dict]:
    out = []
    with zipfile.ZipFile(io.BytesIO(body)) as z:
        for n in z.namelist():
            if n.endswith(".json") and "/" not in n:
                m = compact(json.loads(z.read(n)), n[:-5])
                if m:
                    out.append(m)
    return out


def load_store(path: Path = STORE) -> dict:
    if not path.exists():
        return {"updated": 0, "matches": []}
    return json.loads(gzip.decompress(path.read_bytes()))


def save_store(store: dict, path: Path = STORE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(json.dumps(store, separators=(",", ":")).encode()))


def update(http, now: float | None = None, path: Path = STORE, every_s: float = 12 * 3600) -> list[dict]:
    """The match list, refreshed from Cricsheet at most every 12 hours: the "added in the last 7 days" file when
    the list is under 6 days old, the 30-day file under 28 days, else the whole archive (first run: about 150 MB,
    read in memory and never cached)."""
    from mkdata.sources import REGISTRY

    now = now or time.time()
    store = load_store(path)
    age = now - store["updated"]
    if store["matches"] and age < every_s:
        return store["matches"]
    name = "recently_added_7_json.zip" if store["matches"] and age < 6 * 86400 else "recently_added_30_json.zip" if store["matches"] and age < 28 * 86400 else "all_json.zip"
    r = http.get(f"{BASE}/{name}", min_interval=REGISTRY["cricsheet"].min_interval_s, use_cache=False)
    fresh = read_zip(r.body)
    byid = {m["id"]: m for m in store["matches"]}
    byid.update({m["id"]: m for m in fresh})
    store = {"updated": now, "source": name, "matches": sorted(byid.values(), key=lambda m: (m["date"], m["id"]))}
    save_store(store, path)
    return store["matches"]


# ------------------------------------------------------------------ model
def pool_of(m: dict) -> str:
    return f"{m['gender']}:{FAMILY[m['type']]}:{m['team_type']}"


def place(m: dict) -> str | None:
    return m.get("city") or m.get("venue")


def home_side(counts: Counter, tt: str, a: str, b: str, city: str | None) -> str | None:
    """The side at home in `city`: one that has played there at least twice and three times as often as the other."""
    if not city:
        return None
    ca, cb = counts[(tt, a, city)], counts[(tt, b, city)]
    if ca >= 2 and ca >= 3 * max(cb, 0.5):
        return a
    if cb >= 2 and cb >= 3 * max(ca, 0.5):
        return b
    return None


def score_of(m: dict) -> float | None:
    """1 if the first-listed team won, 0 if it lost, 0.5 for a tie or a draw, None for no result."""
    a = m["teams"][0]
    if m["winner"]:
        return 1.0 if m["winner"] == a else 0.0
    if m["result"] in ("tie", "draw"):
        return 0.5
    return None


def margin(m: dict) -> float:
    by = m.get("by") or {}
    if "runs" in by:
        return min(by["runs"] / max(m.get("top") or 150, 1), 1.0)
    if "wickets" in by:
        return by["wickets"] / 10
    return 0.0


class Book:
    """Ratings as matches are played, in date order."""

    def __init__(self, settings: dict[str, Settings]):
        self.settings = settings
        self.rating: dict[tuple[str, str], float] = {}
        self.n: Counter = Counter()
        self.year: dict[tuple[str, str], int] = {}
        self.last: dict[tuple[str, str], str] = {}
        self.places: Counter = Counter()  # (team_type, team, city) -> matches played there

    def current(self, key: tuple[str, str], year: int) -> float:
        """A team's rating for a match in `year` (pulled back toward average at a new year, for club teams)."""
        s = self.settings[key[0].rsplit(":", 1)[1]]
        r = self.rating.get(key, START)
        if s.regress and key in self.year and self.year[key] < year:
            r = r * (1 - s.regress) + START * s.regress
        return r

    def expect(self, m: dict) -> tuple[float, str | None]:
        """Chance that the first-listed team wins (draws count half), and the side at home (if any)."""
        a, b = m["teams"]
        p, tt, y = pool_of(m), m["team_type"], int(m["date"][:4])
        h = home_side(self.places, tt, a, b, place(m))
        hadv = self.settings[tt].home * (1 if h == a else -1 if h == b else 0)
        diff = self.current((p, a), y) - self.current((p, b), y) + hadv
        return 1 / (1 + 10 ** (-diff / 400)), h

    def add(self, m: dict) -> dict | None:
        """Rate one finished match; returns what was expected beforehand (None for a no-result)."""
        a, b = m["teams"]
        p, tt, y = pool_of(m), m["team_type"], int(m["date"][:4])
        s = self.settings[tt]
        ka, kb = (p, a), (p, b)
        e, h = self.expect(m)
        for k in (ka, kb):
            self.rating[k] = self.current(k, y)
            self.year[k] = y
        res = score_of(m)
        row = None
        if res is not None:
            row = {"date": m["date"], "pool": p, "e": e, "s": res, "draw": m["result"] == "draw", "home_first": None if h is None else h == a, "na": self.n[ka], "nb": self.n[kb]}
            mult = 1 + s.mov * margin(m) if m["winner"] else 1.0
            ga = (s.k_new if s.k_new and self.n[ka] < s.new else s.k) * mult
            gb = (s.k_new if s.k_new and self.n[kb] < s.new else s.k) * mult
            self.rating[ka] += ga * (res - e)
            self.rating[kb] -= gb * (res - e)
            self.n[ka] += 1
            self.n[kb] += 1
            self.last[ka] = self.last[kb] = m["date"]
        c = place(m)
        self.places[(tt, a, c)] += 1
        self.places[(tt, b, c)] += 1
        return row


def draw_rates(matches: list[dict], until: str, years: int = 3) -> dict[str, float]:
    """Share of finished long-format matches drawn, per pool, in the `years` years before `until` (YYYY-MM-DD)."""
    lo = f"{int(until[:4]) - years}{until[4:]}"
    n: Counter = Counter()
    d: Counter = Counter()
    for m in matches:
        if FAMILY.get(m["type"]) == "long" and lo <= m["date"] < until and score_of(m) is not None:
            n[pool_of(m)] += 1
            d[pool_of(m)] += m["result"] == "draw"
    return {p: d[p] / n[p] for p in n if n[p] >= 10}


# ------------------------------------------------------------------ backtest
def _metrics(rows: list[dict]) -> dict:
    """Matches with a winner: log loss, hit rate, Brier (draws and ties left out)."""
    rows = [r for r in rows if r["s"] in (0.0, 1.0)]
    if not rows:
        return {"matches": 0}
    ll = br = hit = 0.0
    for r in rows:
        e = min(max(r["e"], 1e-6), 1 - 1e-6)
        ll -= math.log(e if r["s"] == 1 else 1 - e)
        br += (e - r["s"]) ** 2
        hit += 0.5 if e == 0.5 else float((e > 0.5) == (r["s"] == 1))
    n = len(rows)
    return {"matches": n, "log_loss": round(ll / n, 4), "hit_rate": round(hit / n, 4), "brier": round(br / n, 4)}


def _in(rows, span):
    return [r for r in rows if span[0] <= r["date"][:4] <= span[1]]


def run(matches: list[dict], settings: dict[str, Settings]) -> list[dict]:
    book = Book(settings)
    rows = []
    for m in matches:
        r = book.add(m)
        if r:
            rows.append(r)
    return rows


def backtest(matches: list[dict]) -> dict:
    tuned = run(matches, SETTINGS)
    plain = run(matches, {"international": PLAIN, "club": PLAIN})
    out: dict = {"model": VERSION, "validation": list(VAL), "test": list(TEST), "settings": {k: vars(v) for k, v in SETTINGS.items()}, "by_kind": {}, "by_pool": {}}
    for kind in ("international", "club", "all"):
        pick = (lambda r: True) if kind == "all" else (lambda r, k=kind: r["pool"].endswith(":" + k))
        out["by_kind"][kind] = {
            "validation": {"model": _metrics(_in([r for r in tuned if pick(r)], VAL)), "plain_elo": _metrics(_in([r for r in plain if pick(r)], VAL))},
            "test": {"model": _metrics(_in([r for r in tuned if pick(r)], TEST)), "plain_elo": _metrics(_in([r for r in plain if pick(r)], TEST))},
            "test_both_established": _metrics([r for r in _in([r for r in tuned if pick(r)], TEST) if min(r["na"], r["nb"]) >= MIN_MATCHES]),
        }
        t = [r for r in _in([r for r in tuned if pick(r)], TEST) if r["s"] in (0.0, 1.0)]
        conf = defaultdict(list)
        for r in t:
            c = max(r["e"], 1 - r["e"])
            conf["70% or more" if c >= 0.7 else "60-70%" if c >= 0.6 else "under 60%"].append(r)
        out["by_kind"][kind]["test_by_confidence"] = {k: _metrics(v) for k, v in sorted(conf.items())}
        home = [r for r in t if r["home_first"] is not None]
        out["by_kind"][kind]["test_home_side_known"] = {
            "matches": len(home),
            "home_side_won": round(sum(r["s"] == (1.0 if r["home_first"] else 0.0) for r in home) / len(home), 4) if home else None,
            "model": _metrics(home),
        }
    for p in sorted({r["pool"] for r in tuned}):
        out["by_pool"][p] = {"validation": _metrics(_in([r for r in tuned if r["pool"] == p], VAL)), "test": _metrics(_in([r for r in tuned if r["pool"] == p], TEST))}
    out["draws"] = _draw_test(matches, tuned)
    return out


def _draw_test(matches: list[dict], rows: list[dict]) -> dict:
    """Tests and first-class on the test years, three ways (win / draw / loss): the model with the pool's draw rate
    of the previous three years, against the same draw rate with the rest split evenly."""
    out = {}
    long_rows = [r for r in _in(rows, TEST) if ":long:" in r["pool"]]
    rates_by_year = {y: draw_rates(matches, f"{y}-01-01") for y in range(int(TEST[0]), int(TEST[1]) + 1)}
    for kind in ("international", "club"):
        ll = base = n = draws = 0
        for r in long_rows:
            if not r["pool"].endswith(":" + kind):
                continue
            d = rates_by_year[int(r["date"][:4])].get(r["pool"])
            if d is None:
                continue
            pa, pl = (1 - d) * r["e"], (1 - d) * (1 - r["e"])
            got = d if r["draw"] else pa if r["s"] == 1 else pl if r["s"] == 0 else None
            if got is None:  # a tie
                continue
            ll -= math.log(max(got, 1e-6))
            base -= math.log(d if r["draw"] else (1 - d) / 2)
            n += 1
            draws += r["draw"]
        if n:
            out[kind] = {"matches": n, "drawn": draws, "log_loss": round(ll / n, 4), "draw_rate_only_log_loss": round(base / n, 4)}
    return out


# ------------------------------------------------------------------ publish
def ratings(matches: list[dict], now: float) -> dict:
    """Published ratings per pool: established, active teams only, as they stand for a match today."""
    book = Book(SETTINGS)
    for m in matches:
        book.add(m)
    today = datetime.fromtimestamp(now, timezone.utc)
    since = f"{today.year - ACTIVE_YEARS}{today.strftime('-%m-%d')}"
    rates = draw_rates(matches, today.strftime("%Y-%m-%d"))
    pools: dict[str, dict] = {}
    for (p, team), n in book.n.items():
        if n < MIN_MATCHES or book.last.get((p, team), "") < since:
            continue
        pools.setdefault(p, {"teams": {}})["teams"][team] = {"rating": round(book.current((p, team), today.year), 1), "matches": n, "last": book.last[(p, team)]}
    places: dict[str, dict[str, dict[str, int]]] = {"international": {}, "club": {}}
    names = {(p.rsplit(":", 1)[1], t) for p, d in pools.items() for t in d["teams"]}
    for (tt, team, city), c in book.places.items():
        if c >= 2 and city and (tt, team) in names:
            places[tt].setdefault(team, {})[city] = c
    for p, d in pools.items():
        tt = p.rsplit(":", 1)[1]
        d["home_advantage"] = SETTINGS[tt].home
        d["draw_rate"] = round(rates[p], 4) if ":long:" in p and p in rates else None
        d["teams"] = dict(sorted(d["teams"].items(), key=lambda kv: -kv[1]["rating"]))
    return {"pools": dict(sorted(pools.items())), "places": places}


def publish(http, publish_dir: Path = PUBLISH, now: float | None = None) -> dict:
    now = now or time.time()
    matches = update(http, now)
    bt = json.loads(AUDIT.read_text()) if AUDIT.exists() else None
    doc = {
        "generated_at": datetime.fromtimestamp(now, timezone.utc).isoformat(timespec="seconds"),
        "model": VERSION,
        "source": {"name": "Cricsheet", "url": "https://cricsheet.org", "licence": "Open Data Commons Attribution License 1.0"},
        "matches_rated": len(matches),
        "latest_match": matches[-1]["date"] if matches else None,
        "home_rule": {"min_matches": 2, "times_opponent": 3},
        **ratings(matches, now),
        "backtest": {k: {"test": v["test"]["model"], "plain_elo": v["test"]["plain_elo"]} for k, v in bt["by_kind"].items()} if bt else None,
    }
    publish_dir.mkdir(parents=True, exist_ok=True)
    (publish_dir / "cricket.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    return doc


def main(argv=None) -> int:
    from mkdata.http import HttpClient

    ap = argparse.ArgumentParser(prog="mkmodel.cricket")
    ap.add_argument("command", choices=("publish", "backtest"))
    a = ap.parse_args(argv)
    http = HttpClient(cache_dir=PIPE / "var" / "cache", timeout=120)
    if a.command == "backtest":
        res = backtest(update(http))
        AUDIT.write_text(json.dumps(res, indent=1, sort_keys=True) + "\n")
        print(json.dumps(res["by_kind"], indent=1))
    else:
        doc = publish(http)
        print(f"cricket: {doc['matches_rated']} matches to {doc['latest_match']}; {sum(len(p['teams']) for p in doc['pools'].values())} teams in {len(doc['pools'])} pools")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
