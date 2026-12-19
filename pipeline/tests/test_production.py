"""Step 4: versioned bundles, deterministic retrains, prediction log (recompute only on input change),
grading of the last pre-kick-off prediction, confidence."""

import json
import sqlite3

import numpy as np
import pytest

pytest.importorskip("lightgbm")

from mkdata.store import Store  # noqa: E402
from mkmodel import production as P  # noqa: E402
from mkmodel.data import load  # noqa: E402
from test_models import DAY, synthetic  # noqa: E402

COMPS = ["eng.1"]


def make_store(path, ms, upto_final: float):
    s = Store(path)
    for m in ms:
        final = m.t < upto_final
        s.db.execute("INSERT INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                     (m.id, "football", m.comp, m.season, m.t, m.h, m.a, "final" if final else "scheduled",
                      m.hs if final else None, m.as_ if final else None, m.result_at if final else None, '["footballdata_uk"]', 1.0, 0.0))
        s.db.execute("""INSERT INTO source_matches (source, source_key, competition_id, season, kickoff_utc, kickoff_exact, local_date,
                        home_raw, away_raw, status, fetched_at, available_at, match_id, mkey) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                     ("footballdata_uk", m.id, m.comp, m.season, m.t, 1, "2020-01-01", m.h, m.a, "final", 0, 0, m.id, f"footballdata_uk:{m.id}"))
    s.db.commit()
    return s


@pytest.fixture
def world(tmp_path):
    ms = synthetic(seasons=3, seed=3)
    now = ms[-20].t - 3600  # the last 20 matches are still to play
    store_path = tmp_path / "s.sqlite"
    s = make_store(store_path, ms, now)
    s.close()
    cutoff = P.month_start(now)
    return {"ms": ms, "now": now, "store": store_path, "cutoff": cutoff, "models": tmp_path / "models", "pub": tmp_path / "pub"}


_BUNDLES = {}


def _retrain(w, fresh=False):
    """Bundles are deterministic, so tests share one per cutoff (fresh=True retrains for the determinism test)."""
    key = (w["cutoff"], fresh)
    if fresh or key not in _BUNDLES:
        _BUNDLES[key] = P.retrain(w["cutoff"], store=w["store"], out_root=w["models"], app_comps=COMPS, lower=[])
    return _BUNDLES[key]


def _predict(w, b, now=None, **kw):
    return P.predict(now or w["now"], store=w["store"], bundle=b, horizon_days=60, publish=w["pub"], app_comps=COMPS, lower=[], **kw)


def test_retrain_is_deterministic_and_versioned(world):
    b1 = _retrain(world)
    b2 = _retrain(world, fresh=True)
    assert b1.version == b2.version and b1.version.startswith("fb-")
    man = json.loads((world["models"] / b1.version / "manifest.json").read_text())
    assert man["data_version"] and man["code_hash"] and man["seed"] == 42
    assert man["cutoff"] == world["cutoff"]
    X = np.random.default_rng(0).normal(size=(5, len(P.FEATURES)))
    np.testing.assert_array_equal(b1.learn["gbm_mkt_predict"](X), b2.learn["gbm_mkt_predict"](X))


def test_predict_twice_writes_nothing_new(world):
    b = _retrain(world)
    first = _predict(world, b)
    assert first["new"] == first["considered"] > 0
    second = _predict(world, b, now=world["now"] + 60)
    assert second["new"] == 0 and second["unchanged"] == first["considered"]
    db = sqlite3.connect(world["store"])
    reasons = {r[0] for r in db.execute("SELECT reason FROM predictions")}
    assert reasons == {"first prediction"}
    doc = json.loads((world["pub"] / "football_predictions.json").read_text())
    assert doc["model_version"] == b.version and len(doc["matches"]) == first["considered"]
    assert all(abs(sum(m["p"].values()) - 1) < 1e-3 for m in doc["matches"])
    for m in doc["matches"]:
        assert m["call"]["pick"] in ("home", "draw", "away") and m["call"]["tier"] in ("strong", "likely", "lean", "toss-up")
        assert m["call"]["double_chance"]["probability"] >= max(m["p"].values())
        assert m["goals"]["over25"] is None or 0 < m["goals"]["over25"] < 1
    logged = db.execute("SELECT pick, tier, dc_call, p_over25 FROM predictions LIMIT 1").fetchone()
    assert logged[0] in ("home", "draw", "away") and logged[1] and logged[2]


def test_odds_arrival_triggers_a_logged_recompute(world):
    b = _retrain(world)
    _predict(world, b)
    target = next(m for m in world["ms"] if m.t > world["now"])
    db = sqlite3.connect(world["store"])
    db.execute("INSERT INTO odds VALUES (?,?,?,?,?,?,?,?,?)",
               (f"footballdata_uk:{target.id}", "footballdata_uk", "pinnacle", "current", 2.0, 3.5, 4.0, world["now"] + 100, world["now"] + 100))
    db.commit()
    out = _predict(world, b, now=world["now"] + 200)
    assert out["new"] == 1 and out["reasons"] == {"bookmaker odds published": 1}
    row = db.execute("SELECT variant, confidence_reasons FROM predictions WHERE match_id=? ORDER BY made_at DESC LIMIT 1", (target.id,)).fetchone()
    assert row[0] == "with odds" and "no bookmaker odds yet" not in json.loads(row[1])
    # the published entry shows how the prediction moved: the version before, and when
    doc = json.loads((world["pub"] / "football_predictions.json").read_text())
    e = next(m for m in doc["matches"] if m["match_id"] == target.id)
    assert e["versions"] == 2 and e["last_change"] == "bookmaker odds published"
    assert set(e["previous"]["p"]) == {"home", "draw", "away"} and e["previous"]["made_at"] < e["made_at"]
    assert e["previous"]["p"] != e["p"]
    assert all("previous" not in m for m in doc["matches"] if m["versions"] == 1)


def test_new_result_changes_ratings_and_is_explained(world):
    b = _retrain(world)
    _predict(world, b)
    nxt = next(m for m in world["ms"] if m.t > world["now"])
    db = sqlite3.connect(world["store"])
    db.execute("UPDATE matches SET status='final', home_score=?, away_score=?, result_available_at=? WHERE match_id=?",
               (nxt.hs, nxt.as_, nxt.result_at, nxt.id))
    db.commit()
    out = _predict(world, b, now=nxt.result_at + 60)
    assert out["new"] > 0 and any("new results updated the ratings" in r for r in out["reasons"])


def test_grade_uses_last_prediction_before_kickoff(world):
    b = _retrain(world)
    _predict(world, b)
    nxt = next(m for m in world["ms"] if m.t > world["now"])
    db = sqlite3.connect(world["store"])
    # an odds update just before kick-off creates the official (last pre-kick-off) prediction
    db.execute("INSERT INTO odds VALUES (?,?,?,?,?,?,?,?,?)",
               (f"footballdata_uk:{nxt.id}", "footballdata_uk", "pinnacle", "current", 1.8, 3.6, 4.5, nxt.t - 2700, nxt.t - 2700))
    db.commit()
    _predict(world, b, now=nxt.t - 1800)
    assert _predict(world, b, now=nxt.t + 60)["considered"] < 20  # started matches are never predicted
    db.execute("UPDATE matches SET status='final', home_score=?, away_score=?, result_available_at=? WHERE match_id=?",
               (nxt.hs, nxt.as_, nxt.result_at, nxt.id))
    db.commit()
    assert P.grade(nxt.result_at + 1, store=world["store"])["graded"] == 1
    rows = db.execute("SELECT made_at, official, log_loss FROM predictions WHERE match_id=? ORDER BY made_at", (nxt.id,)).fetchall()
    assert [r[1] for r in rows] == [0, 1] and rows[1][0] == nxt.t - 1800 and rows[1][2] > 0
    assert P.grade(nxt.result_at + 2, store=world["store"])["graded"] == 0  # idempotent
    # finished matches carry the call that was shown, so the app can review it after full time
    _predict(world, b, now=nxt.result_at + 60)
    doc = json.loads((world["pub"] / "football_predictions.json").read_text())
    r = next(m for m in doc["recent"] if m["match_id"] == nxt.id)
    assert r["result"] == [nxt.hs, nxt.as_] and r["call"]["tier"] and r["call"]["double_chance"]["call"]
    assert r["call"]["pick"] in ("home", "draw", "away")
    acc = P.publish_accuracy(store=world["store"], publish=world["pub"], now=nxt.result_at + 60)
    acc = json.loads((world["pub"] / "accuracy.json").read_text())
    g = acc["live"]["recent"][0]
    assert g["match_id"] == nxt.id and g["tier"] and g["safer_call"] and g["safer_correct"] in (0, 1)
    assert acc["live"]["last_7_days"]["matches"]["n"] == 1 and acc["live"]["last_30_days"]["safer_call"]["n"] == 1


def test_confidence_drops_for_missing_odds_shots_and_disagreement():
    x = np.full(len(P.FEATURES), 1.0)
    comps = {k: np.array([[0.5, 0.3, 0.2]]) for k in ("elo", "dc", "gbm_nomkt")}
    full, why = P.confidence(x, comps, 0, {})
    assert full == 1.0 and why == [] and P.label(full) == "high"
    nomk = x.copy()
    nomk[P.COL["mk_h"]] = np.nan
    s_nomk, why_nomk = P.confidence(nomk, comps, 0, {})
    assert s_nomk == 0.8 and why_nomk == ["no bookmaker odds yet"] and P.label(s_nomk) == "medium"
    dis = dict(comps, dc=np.array([[0.85, 0.1, 0.05]]))
    s_dis, why_dis = P.confidence(nomk, dis, 0, {"source_conflict": True, "stale_league": True})
    assert s_dis < 0.6 and P.label(s_dis) == "low" and "component models disagree strongly" in why_dis
    # a small history alone is not penalised: no measurable effect in the selection season
    cold = x.copy()
    cold[P.COL["games_a"]] = 2
    assert P.confidence(cold, comps, 0, {})[0] == 1.0


def test_as_of_load_hides_later_results(world):
    ms = load(world["store"], comps=COMPS, as_of=world["now"] - 30 * DAY)
    late = [m for m in ms if m.t > world["now"] - 30 * DAY - 3 * 3600]
    assert late and all(m.outcome is None for m in late)


def test_rps_and_live_record_check():
    from mkmodel.production import RECORD_MIN, _rps, record_check

    assert _rps((1.0, 0.0, 0.0), "home") == 0.0
    assert abs(_rps((0.0, 0.0, 1.0), "home") - 1.0) < 1e-12  # certain and wrong
    assert abs(_rps((0.5, 0.3, 0.2), "draw") - ((0.5 - 0) ** 2 + (0.8 - 1) ** 2) / 2) < 1e-12
    assert _rps((0.5, None, 0.2), "home") is None
    # 28 matches: too early to judge, band about +-18 points around 52%
    r = record_check(28, 0.607, 0.52)
    assert r["status"] == "too_few" and abs(r["band"] - 1.96 * (0.52 * 0.48 / 28) ** 0.5) < 1e-12
    # enough matches: inside, below and above the band
    assert record_check(400, 0.53, 0.52)["status"] == "within"
    assert record_check(400, 0.40, 0.52)["status"] == "below"
    assert record_check(400, 0.65, 0.52)["status"] == "above"
    assert record_check(RECORD_MIN - 1, 0.20, 0.52)["status"] == "too_few"
    assert record_check(0, None, 0.52)["status"] == "no_data"


# -- Step 13 ------------------------------------------------------------------------------------------------------
def test_fresh_odds_win_and_the_prediction_records_which_it_used(world):
    b = _retrain(world)
    _predict(world, b)
    nxt = next(m for m in world["ms"] if m.t > world["now"])
    db = sqlite3.connect(world["store"])
    tue_fri, fresh = nxt.t - 30 * 3600, nxt.t - 45 * 60
    db.executemany("INSERT INTO odds VALUES (?,?,?,?,?,?,?,?,?)", [
        (f"footballdata_uk:{nxt.id}", "footballdata_uk", "pinnacle", "pre", 2.0, 3.4, 4.0, tue_fri, tue_fri),
        (f"footballdata_uk:{nxt.id}", "the_odds_api", "bet365", "current", 1.7, 3.8, 5.0, fresh, fresh),
        (f"footballdata_uk:{nxt.id}", "the_odds_api", "market_avg", "current", 1.72, 3.75, 4.9, fresh, fresh)])
    db.commit()
    _predict(world, b, now=fresh + 300)
    row = db.execute("""SELECT reason, odds_source, odds_quoted_at, odds_fetched_at, variant FROM predictions WHERE match_id=?
                        ORDER BY made_at DESC LIMIT 1""", (nxt.id,)).fetchone()
    assert "bookmaker odds updated just before kick-off" in row[0]
    assert row[1:] == ("the_odds_api:market_avg", fresh, fresh, "with odds")
    doc = json.loads((world["pub"] / "football_predictions.json").read_text())
    e = next(m for m in doc["matches"] if m["match_id"] == nxt.id)
    assert e["odds"]["source"] == "the_odds_api" and e["odds"]["bookmaker"] == "market_avg"
    assert set(e["odds"]) == {"source", "label", "bookmaker", "quoted_at", "fetched_at"}  # which price and when; never the price
    assert all(m["odds"] is None for m in doc["matches"] if m["variant"] == "no odds yet")


def test_a_new_draw_rule_re_versions_only_the_calls_it_changes(world, monkeypatch):
    from mkmodel import picks

    b = _retrain(world)
    _predict(world, b)
    db = sqlite3.connect(world["store"])
    draws_before = db.execute("SELECT COUNT(*) FROM predictions WHERE pick='draw'").fetchone()[0]
    monkeypatch.setattr(picks, "DRAW_RULE", {"min_draw": 0.0, "max_gap": 1.0})  # every match a draw call
    out = _predict(world, b, now=world["now"] + 60)
    assert out["new"] == out["considered"] - draws_before > 0
    assert out["reasons"] == {"the rule for calling draws changed": out["new"]}
    # the call the app shows is the stored one, which is the one graded
    doc = json.loads((world["pub"] / "football_predictions.json").read_text())
    last = {r[0]: r[1] for r in db.execute("""SELECT match_id, pick FROM predictions p WHERE made_at =
                                              (SELECT MAX(made_at) FROM predictions q WHERE q.match_id=p.match_id)""")}
    assert all(m["call"]["pick"] == last[m["match_id"]] == "draw" for m in doc["matches"])
    assert _predict(world, b, now=world["now"] + 120)["new"] == 0


def test_odds_split_compares_fresh_and_tuesday_friday_predictions_on_the_same_matches(tmp_path):
    s = Store(tmp_path / "s.sqlite")
    P.ensure_log_columns(s.db)
    ko = 100_000
    rows = [  # match, made_at, probabilities, pick, odds source, fetched, official, outcome
        ("m1", 100, (0.50, 0.30, 0.20), "home", "footballdata_uk:pinnacle", 50, 0, None),
        ("m1", ko - 2400, (0.60, 0.25, 0.15), "home", "the_odds_api:market_avg", ko - 2500, 1, "home"),
        ("m2", 100, (0.30, 0.30, 0.40), "away", "footballdata_uk:pinnacle", 50, 0, None),
        ("m2", ko - 2400, (0.32, 0.36, 0.32), "draw", "the_odds_api:pinnacle", ko - 2500, 1, "draw"),
        ("m3", 100, (0.20, 0.30, 0.50), "away", "footballdata_uk:market_avg", 50, 1, "away"),
        # The Odds API's prices from 15 hours before kick-off (the one-off call of 4 Dec 2026): not fresh, left out
        ("m4", 100, (0.40, 0.30, 0.30), "home", "footballdata_uk:pinnacle", 50, 0, None),
        ("m4", ko - 15 * 3600 + 60, (0.45, 0.30, 0.25), "home", "the_odds_api:pinnacle", ko - 15 * 3600, 1, "away"),
    ]
    for mid, t, p, pick, src, fetched, off, outcome in rows:
        s.db.execute("""INSERT INTO predictions (prediction_id, match_id, model_version, made_at, p_home, p_draw, p_away, inputs_hash, reason,
                        pick, odds_source, odds_fetched_at, official, outcome) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                     (f"{mid}@{t}", mid, "v", t, *p, "h", "r", pick, src, fetched, off, outcome))
    for mid in ("m1", "m2", "m3", "m4"):
        s.db.execute("INSERT INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                     (mid, "football", "eng.1", "2026-27", ko, "a", "b", "final", 1, 0, ko + 9000, "[]", 1.0, ko))
    s.db.commit()
    out = P.odds_split(s.db)
    assert out["matches"] == 2 and out["graded_by_odds_source"] == {"the_odds_api": 3, "footballdata_uk": 1}
    assert out["odds_api_older_left_out"] == 1 and "90 minutes" in out["definition"]
    assert out["fresh"]["hit_rate"] == 1.0 and out["tue_fri"]["hit_rate"] == 0.5
    assert abs(out["fresh"]["rps"] - (P._rps((0.60, 0.25, 0.15), "home") + P._rps((0.32, 0.36, 0.32), "draw")) / 2) < 1e-12


def test_accuracy_rows_per_sport_and_per_league_against_the_bookmakers():
    """Step 13 (Task 3): one row per sport (no total across sports), football from all 20 leagues graded on the call
    shown, per-league bookmakers' figures on the same matches, in the shape older app versions read."""
    from mkmodel.data import APP_LEAGUES
    from mkmodel.picks import DRAW_RULE

    sp = P.sports_figures()
    assert set(sp) == {"football", "basketball", "ice-hockey", "american-football"}  # rows only, never a mixed total
    fb = sp["football"]
    assert fb["competitions"] == len(APP_LEAGUES) == 20 and fb["model"]["n"] == 14423
    assert fb["same_games"]["n"] <= fb["model"]["n"] and "call shown" in fb["graded_on"]
    g = fb["groups"]
    assert g["original_11"]["n"] + g["added_9"]["n"] == fb["model"]["n"]
    assert g["original_11"]["same_games"]["n"] + g["added_9"]["same_games"]["n"] == fb["same_games"]["n"]
    for s in ("basketball", "ice-hockey", "american-football"):
        assert sp[s]["same_games"]["n"] <= sp[s]["model"]["n"] and 0.5 < sp[s]["same_games"]["bookmaker"] < 0.8
    bt = P.backtest_figures()
    assert bt["draw_rule"] == DRAW_RULE and set(bt["competitions"]) == set(APP_LEAGUES) | {"all"}
    assert abs(bt["competitions"]["all"]["new"]["accuracy"] - fb["model"]["hit_rate"]) < 1e-12
    for c, r in bt["competitions"].items():
        assert {"accuracy", "log_loss", "brier"} <= set(r["new"])  # what versions before 2.11 read
        assert r["previous"] is None or set(r["previous"]) == {"accuracy", "log_loss", "brier"}
        if r["bookmaker"] is None:
            assert r["model_same_matches"] is None
        else:  # model and bookmakers on exactly the same matches
            assert r["bookmaker"]["n"] == r["model_same_matches"]["n"] <= r["n"]
    assert bt["competitions"]["uefa.champions"]["bookmaker"] is None  # no closing odds in the data


def test_odds_api_prices_reach_only_the_competitions_step13_cleared(tmp_path):
    """Step 13, A3: the Champions League has never been checked with prices, so prices The Odds API gave for it (the
    6-hourly run fetched them once, before Step 13) never reach its predictions; a cleared league's do."""
    from mkdata.prekick import COMPETITIONS

    assert "uefa.champions" not in COMPETITIONS and "eng.1" in COMPETITIONS
    ms = synthetic(seasons=1, seed=5)
    ucl, epl = ms[-1], ms[-2]
    ucl.comp = "uefa.champions"
    s = make_store(tmp_path / "s.sqlite", ms, ms[0].t)
    for m in (ucl, epl):
        s.db.execute("INSERT INTO odds VALUES (?,?,?,?,?,?,?,?,?)",
                     (f"footballdata_uk:{m.id}", "the_odds_api", "pinnacle", "current", 1.9, 3.5, 4.2, m.t - 3600, m.t - 3600))
    s.db.commit()
    s.close()
    got = {m.id: m for m in load(tmp_path / "s.sqlite", comps=["eng.1", "uefa.champions"])}
    assert got[epl.id].pre is not None and got[epl.id].pre_src == "the_odds_api:pinnacle"
    assert got[ucl.id].pre is None and got[ucl.id].pre_src is None


def test_live_record_next_to_the_bookmakers_on_the_same_matches():
    now = 1_800_000_000.0
    iso = lambda t: P.datetime.fromtimestamp(t, P.timezone.utc).isoformat()  # noqa: E731
    odds = lambda h, d, a: json.dumps({"odds": {"mk_h": h, "mk_d": d, "mk_a": a}})  # noqa: E731
    rows = [  # kick-off, the call shown, outcome, the prices the prediction used
        (now - 2 * P.DAY, "home", "home", odds(0.5, 0.3, 0.2)),   # both right
        (now - 3 * P.DAY, "draw", "draw", odds(0.4, 0.35, 0.25)),  # our draw call right, the favourite (home) wrong
        (now - 40 * P.DAY, "away", "home", odds(0.3, 0.3, 0.4)),  # both wrong, older than 30 days
        (now - 4 * P.DAY, "home", "away", None),                  # no prices: left out
        (now - 5 * P.DAY, "home", "away", "not json"),            # unreadable inputs: left out
    ]
    graded = []
    for ko, pick, outcome, inputs in rows:
        p = (0.45, 0.30, 0.25)
        graded.append({"kickoff": iso(ko), "correct": int(pick == outcome), "outcome": outcome, "rps": P._rps(p, outcome), "market": P._market(inputs)})
    out = P.bookmaker_same_matches(graded, now)
    assert out["n"] == 3 and abs(out["model_hit_rate"] - 2 / 3) < 1e-12 and abs(out["bookmaker_hit_rate"] - 1 / 3) < 1e-12
    want = (P._rps((0.5, 0.3, 0.2), "home") + P._rps((0.4, 0.35, 0.25), "draw") + P._rps((0.3, 0.3, 0.4), "home")) / 3
    assert abs(out["bookmaker_rps"] - want) < 1e-12
    assert out["last_30_days"]["n"] == 2 and out["last_30_days"]["bookmaker_hit_rate"] == 0.5
    assert "favourite" in out["definition"]
    # prices that don't add up to 1 are normalised; missing or negative ones are no prices
    assert P._market(odds(0.55, 0.33, 0.22)) == pytest.approx((0.5, 0.3, 0.2))
    assert P._market(odds(0.5, None, 0.5)) is None and P._market(odds(0.5, -0.1, 0.6)) is None and P._market(json.dumps({})) is None
    assert P.bookmaker_same_matches([], now) == {"definition": out["definition"], "n": 0, "last_30_days": None}
