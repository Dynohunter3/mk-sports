"""Cricket model (mkmodel/cricket.py): reading Cricsheet, refreshing the store, the ratings and the published file."""
import io
import json
import zipfile

from mkmodel import cricket as c


def cricsheet(teams=("India", "Australia"), winner="India", by=None, mtype="ODI", gender="male", team_type="international", date="2024-01-05", city="Mumbai", result=None):
    """A Cricsheet-shaped match: each side bats one 'innings' of a single over with the given runs."""
    outcome = {"winner": winner, "by": by or {"runs": 50}} if winner else {"result": result}
    return {
        "info": {"match_type": mtype, "gender": gender, "team_type": team_type, "teams": list(teams), "dates": [date], "city": city, "venue": f"{city} Stadium", "outcome": outcome},
        "innings": [
            {"team": teams[0], "overs": [{"deliveries": [{"runs": {"total": 200}}, {"runs": {"total": 50}}]}]},
            {"team": teams[1], "overs": [{"deliveries": [{"runs": {"total": 200}}]}]},
        ],
    }


def match(a, b, winner, date, kind="international", mtype="T20", city="X", gender="male", result=None, by=None):
    return {"id": f"{date}{a}{b}", "date": date, "type": mtype, "gender": gender, "team_type": kind, "teams": [a, b], "city": city, "venue": None,
            "winner": winner, "result": result, "by": by or ({"runs": 20} if winner else {}), "top": 160}


def zip_of(docs):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("README.txt", "listing")
        for k, d in docs.items():
            z.writestr(f"{k}.json", json.dumps(d))
    return buf.getvalue()


def test_compact_keeps_the_result_and_the_winners_total():
    m = c.compact(cricsheet(), "1")
    assert m["teams"] == ["India", "Australia"] and m["winner"] == "India" and m["top"] == 250 and m["by"] == {"runs": 50}
    assert m["date"] == "2024-01-05" and m["type"] == "ODI" and m["city"] == "Mumbai"
    d = cricsheet(winner=None, result="no result")
    assert c.compact(d, "2")["winner"] is None and c.score_of(c.compact(d, "2")) is None
    odd = cricsheet(mtype="ODI")
    odd["info"]["match_type"] = "The Hundred?"
    assert c.compact(odd, "3") is None


def test_read_zip_skips_the_readme():
    ms = c.read_zip(zip_of({"1": cricsheet(), "2": cricsheet(teams=("England", "Ireland"), winner="Ireland")}))
    assert sorted(m["id"] for m in ms) == ["1", "2"]


class FakeHttp:
    def __init__(self, body):
        self.body, self.urls = body, []

    def get(self, url, **kw):
        assert kw.get("use_cache") is False  # never put a 150 MB archive in the HTTP cache
        self.urls.append(url)
        return type("R", (), {"body": self.body})()


def test_update_reads_the_archive_once_then_only_recent_files(tmp_path):
    store = tmp_path / "m.json.gz"
    http = FakeHttp(zip_of({"1": cricsheet()}))
    day = 86400
    assert len(c.update(http, now=1000 * day, path=store)) == 1
    assert http.urls[-1].endswith("/all_json.zip")
    c.update(http, now=1000 * day + 3600, path=store)  # within 12 hours: nothing fetched
    assert len(http.urls) == 1
    http.body = zip_of({"1": cricsheet(), "9": cricsheet(teams=("Nepal", "Oman"), winner="Oman", date="2024-02-01")})
    assert len(c.update(http, now=1001 * day, path=store)) == 2  # merged, not duplicated
    assert http.urls[-1].endswith("/recently_added_7_json.zip")
    c.update(http, now=1011 * day, path=store)
    assert http.urls[-1].endswith("/recently_added_30_json.zip")
    c.update(http, now=1050 * day, path=store)
    assert http.urls[-1].endswith("/all_json.zip")


def test_home_side_needs_twice_and_three_times_the_opponent():
    from collections import Counter

    n = Counter({("international", "India", "Mumbai"): 6, ("international", "Australia", "Mumbai"): 2, ("international", "England", "Mumbai"): 1})
    assert c.home_side(n, "international", "India", "England", "Mumbai") == "India"
    assert c.home_side(n, "international", "Australia", "India", "Mumbai") == "India"  # 6 >= 3 x 2
    assert c.home_side(n, "international", "Australia", "England", "Mumbai") is None  # 2 < 3 x 1
    assert c.home_side(n, "club", "India", "England", "Mumbai") is None
    assert c.home_side(n, "international", "India", "England", None) is None


def test_ratings_move_with_results_margin_and_new_year():
    book = c.Book(c.SETTINGS)
    small = match("A", "B", "A", "2024-01-01", kind="club", by={"runs": 1})
    row = book.add(small)
    assert row["e"] == 0.5 and row["s"] == 1.0
    gap_small = book.rating[("male:t20:club", "A")] - 1500
    book2 = c.Book(c.SETTINGS)
    book2.add(match("A", "B", "A", "2024-01-01", kind="club", by={"runs": 160}))
    assert book2.rating[("male:t20:club", "A")] - 1500 > gap_small > 0  # a bigger win moves more
    # club ratings are pulled 30% back toward average at a team's first match of a new year
    r = book.rating[("male:t20:club", "A")]
    assert abs(book.current(("male:t20:club", "A"), 2025) - (r * 0.7 + 1500 * 0.3)) < 1e-9
    assert book.current(("male:t20:club", "A"), 2024) == r
    # internationals keep their rating
    book.add(match("C", "D", "C", "2024-01-01"))
    ri = book.rating[("male:t20:international", "C")]
    assert book.current(("male:t20:international", "C"), 2025) == ri
    # no result: nothing rated
    assert book.add(match("A", "B", None, "2024-02-01", kind="club", result="no result")) is None


def test_draw_rates_count_only_long_formats_in_the_window():
    ms = [match("A", "B", None, f"2024-0{i}-01", mtype="Test", result="draw") for i in range(1, 4)]
    ms += [match("A", "B", "A", f"2024-0{i}-02", mtype="Test") for i in range(1, 8)]
    ms += [match("A", "B", None, "2024-05-01", mtype="T20", result="tie")]
    assert c.draw_rates(ms, "2025-01-01") == {"male:long:international": 0.3}
    assert c.draw_rates(ms, "2024-01-01") == {}


def league(years, kind="international"):
    """Four teams with a clear order, playing each other every month."""
    out = []
    teams = ["Strong", "Good", "Fair", "Weak"]
    for y in years:
        for mth in range(1, 13):
            for i in range(4):
                for j in range(i + 1, 4):
                    winner = teams[i] if (mth + i + j) % 5 else teams[j]  # the better side wins 4 in 5
                    out.append(match(teams[i], teams[j], winner, f"{y}-{mth:02d}-{10 + i + j:02d}", kind=kind, city=teams[i]))
    return sorted(out, key=lambda m: m["date"])


def test_backtest_scores_validation_and_test_years():
    res = c.backtest(league(range(2017, 2027)))
    t = res["by_kind"]["international"]["test"]["model"]
    assert t["matches"] > 0 and t["hit_rate"] > 0.6
    assert res["by_kind"]["club"]["test"]["model"] == {"matches": 0}
    assert res["by_kind"]["international"]["test_home_side_known"]["matches"] > 0


def test_publish_lists_established_active_teams(tmp_path, monkeypatch):
    ms = league(range(2023, 2027)) + [match("Gone", "Weak", "Weak", "2015-01-01")] * 12
    ms.sort(key=lambda m: m["date"])
    monkeypatch.setattr(c, "update", lambda http, now=None: ms)
    monkeypatch.setattr(c, "AUDIT", tmp_path / "none.json")
    doc = c.publish(None, tmp_path, now=1_798_000_000)  # December 2026
    pool = doc["pools"]["male:t20:international"]
    assert list(pool["teams"])[0] == "Strong" and "Gone" not in pool["teams"]
    assert pool["home_advantage"] == 80 and pool["draw_rate"] is None
    assert doc["places"]["international"]["Strong"]["Strong"] >= 2
    saved = json.loads((tmp_path / "cricket.json").read_text())
    assert saved["source"]["name"] == "Cricsheet" and saved["model"] == c.VERSION and saved["backtest"] is None
