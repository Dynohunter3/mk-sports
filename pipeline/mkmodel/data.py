"""Load canonical football data from the mkdata store in kick-off order, with point-in-time fields."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

from mkdata.prekick import COMPETITIONS as ODDS_API_COMPETITIONS
from mkdata.resolve import devig
from mkdata.timeutil import fd_preclosing_collected_at

STORE = Path(__file__).resolve().parents[1] / "var" / "mkdata.sqlite"
# the competitions published until Step 10, and the lower divisions that fed their ratings (used by the Step 3-10 experiments)
APP_LEAGUES_STEP9 = ["eng.1", "eng.2", "esp.1", "ita.1", "ger.1", "fra.1", "ned.1", "por.1", "tur.1", "usa.1", "uefa.champions"]
LOWER_STEP9 = ["eng.3", "eng.4", "ger.2", "ita.2", "esp.2", "fra.2"]
LOWER_LEGACY = ["eng.3", "eng.4"]  # what the Step 3-5 runs used
# Step 10 (audit/results/step10.json): nine more leagues, each better than the on-device engine on the same matches,
# with no loss on the existing ones
STEP10_LEAGUES = ["eng.3", "eng.4", "sco.1", "ger.2", "ita.2", "esp.2", "fra.2", "bel.1", "gre.1"]
APP_LEAGUES = APP_LEAGUES_STEP9 + STEP10_LEAGUES  # published
# divisions that only feed ratings (none since Step 10: every division in the store is published)
LOWER: list[str] = [c for c in LOWER_STEP9 if c not in STEP10_LEAGUES]
DAY = 86400.0
# Which pre-kick-off price the model uses (Step 13, A1; docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md): prices quoted more
# than FRESH_WINDOW_S before the newest pre-kick-off quote for the match are set aside; among the rest the preferred
# bookmaker wins (BOOK_RANK), then the newest. Before Step 13 the bookmaker came first, so a days-old Pinnacle price
# beat a price from just before kick-off.
FRESH_WINDOW_S = 6 * 3600
BOOK_RANK = {"pinnacle": 0, "market_avg": 1, "bet365": 2}
# Same evaluation windows as Step 1 ([from, to) UTC)
EU = (datetime(2024, 7, 1, tzinfo=timezone.utc).timestamp(), datetime(2026, 7, 1, tzinfo=timezone.utc).timestamp())
EVAL = {c: EU for c in APP_LEAGUES if c != "usa.1"}
EVAL["usa.1"] = (datetime(2024, 2, 1, tzinfo=timezone.utc).timestamp(), datetime(2026, 1, 1, tzinfo=timezone.utc).timestamp())


@dataclass
class M:
    id: str
    comp: str
    season: str
    t: float  # kick-off UTC
    h: str
    a: str
    hs: int | None
    as_: int | None
    result_at: float | None
    agreement: float
    stats: dict = field(default_factory=dict)  # side -> {shots, shots_on_target, ...}, available after result_at
    pre: tuple | None = None  # de-vigged pre-closing market probs (available before kick-off)
    pre_at: float | None = None  # when that price reached us (point in time)
    pre_src: str | None = None  # "<source>:<bookmaker>" of the price used, e.g. "the_odds_api:pinnacle"
    pre_quoted: float | None = None  # when the bookmaker's price was taken (football-data.co.uk: its Tue/Fri collection)
    close: tuple | None = None  # de-vigged closing probs: the benchmark; a feature only for LATER matches (market history)
    close_src: str | None = None

    @property
    def outcome(self) -> int | None:
        if self.hs is None:
            return None
        return 0 if self.hs > self.as_ else 1 if self.hs == self.as_ else 2


def load(path: Path = STORE, comps: list[str] | None = None, as_of: float | None = None) -> list[M]:
    """All canonical matches. With ``as_of``, the data exactly as it was known then: results known later
    are blanked and odds published later are dropped (used by production and by honest replays)."""
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    comps = comps or APP_LEAGUES + LOWER
    marks = ",".join("?" * len(comps))
    out: dict[str, M] = {}
    for r in db.execute(
        f"""SELECT match_id, competition_id, season, kickoff_utc, home_id, away_id, home_score, away_score, status,
                   result_available_at, agreement FROM matches WHERE sport='football' AND competition_id IN ({marks})
            ORDER BY kickoff_utc, match_id""", comps):
        final = r["status"] == "final" and (as_of is None or (r["result_available_at"] or 1e18) < as_of)
        out[r["match_id"]] = M(r["match_id"], r["competition_id"], r["season"], r["kickoff_utc"], r["home_id"], r["away_id"],
                               r["home_score"] if final else None, r["away_score"] if final else None,
                               r["result_available_at"] if final else None, r["agreement"])
    for r in db.execute("""SELECT sm.match_id, t.side, t.stats, t.available_at FROM team_stats t JOIN source_matches sm ON sm.mkey=t.match_key
                           WHERE sm.match_id IS NOT NULL"""):
        m = out.get(r["match_id"])
        if m:
            m.stats[r["side"]] = json.loads(r["stats"])
    closing: dict[str, tuple] = {}
    pre: dict[str, list[dict]] = {}
    for r in db.execute("""SELECT sm.match_id, o.source, o.bookmaker, o.kind, o.home, o.draw, o.away, o.available_at FROM odds o
                           JOIN source_matches sm ON sm.mkey=o.match_key WHERE sm.match_id IS NOT NULL AND o.kind IN ('pre','current','closing')
                           AND o.draw IS NOT NULL"""):
        if as_of is not None and r["available_at"] >= as_of:
            continue
        m = out.get(r["match_id"])
        if not m:
            continue
        book_rank = BOOK_RANK.get(r["bookmaker"], 3)
        if r["bookmaker"] == "market_max":
            continue  # best price across books is not a probability
        if r["kind"] == "closing":
            if book_rank == 3:
                continue  # the closing benchmark uses known books only
            cand = (book_rank, -r["available_at"])
            if r["match_id"] not in closing or cand < closing[r["match_id"]][0]:
                closing[r["match_id"]] = (cand, devig(r["home"], r["draw"], r["away"]), r["bookmaker"])
            continue
        # 'current' (live pre-match odds: football-data.co.uk fixtures.csv, The Odds API) plays the role of 'pre'
        if r["available_at"] >= m.t:
            continue
        # The Odds API's prices only where Step 13 (A3) checked the with-odds model: not the Champions League, which the
        # 6-hourly run priced once before Step 13 took The Odds API out of it
        if r["source"] == "the_odds_api" and m.comp not in ODDS_API_COMPETITIONS:
            continue
        pre.setdefault(r["match_id"], []).append({**dict(r), "rank": book_rank, "quoted": quoted_at(r["source"], r["available_at"], m.t)})
    for mid, (_, p, book) in closing.items():
        out[mid].close, out[mid].close_src = p, book
    for mid, rows in pre.items():
        r = choose_pre(rows)
        m = out[mid]
        m.pre, m.pre_at, m.pre_src, m.pre_quoted = devig(r["home"], r["draw"], r["away"]), r["available_at"], f"{r['source']}:{r['bookmaker']}", r["quoted"]
    return sorted(out.values(), key=lambda m: (m.t, m.id))


def quoted_at(source: str, available_at: float, kickoff: float) -> float:
    """When a pre-kick-off price was taken: football-data.co.uk collects its prices on Tuesday/Friday afternoons
    (fixtures.csv included), however late we download them; anything else is as fresh as our request."""
    if source == "footballdata_uk":
        return min(available_at, fd_preclosing_collected_at(kickoff))
    return available_at


def choose_pre(rows: list[dict]) -> dict:
    """The freshness rule (FRESH_WINDOW_S above): drop quotes over 6 h older than the newest, then bookmaker, then newest."""
    newest = max(r["quoted"] for r in rows)
    fresh = [r for r in rows if r["quoted"] >= newest - FRESH_WINDOW_S]
    return min(fresh, key=lambda r: (r["rank"], -r["quoted"], -r["available_at"]))


def in_eval(m: M) -> bool:
    w = EVAL.get(m.comp)
    return bool(w) and w[0] <= m.t < w[1] and m.outcome is not None
