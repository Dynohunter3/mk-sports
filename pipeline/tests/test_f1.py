"""F1 model (mkmodel/f1.py): parsing, form without look-ahead, the fit, chances and the published file."""
import json

import numpy as np

from mkmodel import f1


def race(season, rnd, order, quali=None, teams=None, dnf=()):
    """A race where `order` finishes in that order; `quali` defaults to the same order."""
    teams = teams or {d: f"team_{d}" for d in order}
    quali = quali or order
    return f1.Race(
        season,
        rnd,
        f"GP {rnd}",
        f"{season}-{rnd:02d}-01",
        [(d, teams[d], i + 1, "Retired" if d in dnf else "Finished") for i, d in enumerate(order)],
        [(d, teams[d], i + 1) for i, d in enumerate(quali)],
    )


DRIVERS = ["a", "b", "c", "d", "e", "f"]


def season_of(year, n=8, rng=None):
    rng = rng or np.random.default_rng(year)
    out = []
    for k in range(1, n + 1):
        # "a" is clearly fastest, "f" clearly slowest, the middle shuffles
        mid = list(rng.permutation(["b", "c", "d", "e"]))
        out.append(race(year, k, ["a"] + mid + ["f"]))
    return out


def test_parse_season_merges_qualifying_and_sorts():
    res = [{"season": "2026", "round": "1", "raceName": "Australian Grand Prix", "date": "2026-03-08", "Results": [
        {"position": "2", "status": "Finished", "Driver": {"driverId": "b"}, "Constructor": {"constructorId": "x"}},
        {"position": "1", "status": "Finished", "Driver": {"driverId": "a"}, "Constructor": {"constructorId": "y"}},
    ]}]
    q = [{"round": "1", "QualifyingResults": [{"position": "1", "Driver": {"driverId": "b"}, "Constructor": {"constructorId": "x"}}]}]
    [r] = f1.parse_season(res, q)
    assert [x[0] for x in r.results] == ["a", "b"]
    assert r.quali == [("b", "x", 1)]


def test_finished_statuses():
    assert f1.finished("Finished") and f1.finished("+1 Lap") and f1.finished("Lapped")
    assert not f1.finished("Retired") and not f1.finished("Did not start")


def test_form_uses_only_earlier_races():
    races = [race(2020, 1, ["a", "b"]), race(2020, 2, ["b", "a"])]
    hist = f1.history(races)
    # before the first race nobody has form: everyone sits at the neutral 0.5
    assert np.allclose(hist[0][1], 0.5)
    # before the second race "a" (won race 1) is ahead of "b" on every form number; rows follow race 2's order
    r2, xa = hist[1][0], hist[1][1]
    ia, ib = [d for d, *_ in r2.results].index("a"), [d for d, *_ in r2.results].index("b")
    assert (xa[ia] > xa[ib]).all()


def test_retirements_are_left_out_of_race_form():
    book = f1.FormBook()
    book.start(2020)
    book.add(race(2020, 1, ["a", "b", "c"], dnf=("a",)))
    # "a" qualified first but retired: qualifying form is high, race form stays at the team's (none -> 0.5)
    dq, _, dr, _ = book.form("a", "team_a")
    assert dq == 1.0 and dr == 0.5


def test_new_season_keeps_a_fifth_of_the_weight():
    form = f1._Form()
    form.add("a", 1.0)
    form.new_season()
    form.add("a", 0.0)
    v, w = form.get("a")
    assert abs(w - (0.2 * form.a + 1)) < 1e-12
    assert 0 < v < 0.5


def test_fit_puts_the_fast_driver_first_and_chances_add_up():
    races = [r for y in range(2016, 2020) for r in season_of(y)]
    hist = f1.history(races)
    ba, bb = f1.weights(hist, 2020)
    assert (ba > 0).all()  # better form means a better chance
    x = hist[-1][1]
    pw = f1.win_probs(x @ ba)
    pp = f1.podium_probs(x @ ba, 5000)
    assert abs(pw.sum() - 1) < 1e-9 and abs(pp.sum() - 3) < 1e-9
    assert int(np.argmax(pw)) == 0  # "a"
    assert pw[0] > 0.3 and pw[-1] < pw[0] / 5


def test_predict_next_before_and_after_qualifying():
    races = [r for y in range(2016, 2021) for r in season_of(y)]
    nxt = {"season": 2020, "round": 9, "name": "GP 9", "date": "2020-12-01", "time": None, "circuit": None, "country": None, "quali": []}
    p = f1.predict_next(races, nxt, {"a": {"name": "Ann A", "family": "A", "code": "AAA"}})
    assert p["stage"] == "before_qualifying"
    assert p["drivers"][0]["id"] == "a" and p["drivers"][0]["name"] == "Ann A" and p["drivers"][0]["grid"] is None
    # "f" on pole: after qualifying "f" gains a lot
    nxt["quali"] = [("f", "team_f", 1)] + [(d, f"team_{d}", i + 2) for i, d in enumerate(["a", "b", "c", "d", "e"])]
    after = f1.predict_next(races, nxt, {})
    f_before = next(d for d in p["drivers"] if d["id"] == "f")["win"]
    f_after = next(d for d in after["drivers"] if d["id"] == "f")["win"]
    assert after["stage"] == "after_qualifying" and f_after > 2 * f_before
    assert abs(sum(d["podium"] for d in after["drivers"]) - 3) < 1e-3  # each rounded to 4 places


def test_round_one_waits_for_qualifying():
    races = [r for y in range(2016, 2021) for r in season_of(y)]
    nxt = {"season": 2021, "round": 1, "name": "GP 1", "date": "2021-03-01", "time": None, "circuit": None, "country": None, "quali": []}
    assert f1.predict_next(races, nxt, {}) is None  # last season's line-ups may not hold
    assert f1.predict_next(races, {}, {}) is None  # between seasons


def test_backtest_reports_model_and_simple_rules():
    races = [r for y in range(2014, 2024) for r in season_of(y, 6)]
    res = f1.backtest(races, seasons=range(2022, 2024))
    t = res["total"]["after_qualifying"]
    assert t["races"] == 12 and 0 <= t["favourite_won"] <= 1
    b = res["baselines"]
    assert b["pole_sitter_won"] == 1.0  # in this toy world the pole-sitter always wins
    assert b["equal_chances_win_log_loss"] > t["win_log_loss"]


def test_publish_writes_the_file(tmp_path, monkeypatch):
    races = [r for y in range(2016, 2021) for r in season_of(y)]
    nxt = {"season": 2020, "round": 9, "name": "GP 9", "date": "2020-12-01", "time": "13:00:00Z", "circuit": "Somewhere", "country": "Nowhere", "quali": []}
    monkeypatch.setattr(f1, "fetch", lambda http, now=None: (races, nxt))
    monkeypatch.setattr(f1, "driver_names", lambda http: {})
    doc = f1.publish(None, tmp_path, now=1_600_000_000)
    saved = json.loads((tmp_path / "f1.json").read_text())
    assert saved["prediction"]["race"]["name"] == "GP 9" and saved["source"]["licence"] == "CC BY-NC-SA 4.0"
    assert doc["model"] == f1.VERSION
