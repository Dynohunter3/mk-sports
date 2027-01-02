"""Step 13: pre-kick-off odds from The Odds API (mkdata.prekick and its adapter), the price the model uses
(mkmodel.data.choose_pre), the credit health check, and that the key never reaches a log, an error, the store
or the console."""

import json
import logging
import time
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

import pytest

from conftest import FakeClock, FakeTransport
from mkdata import monitor, prekick
from mkdata.adapters import TheOddsAPI
from mkdata.cli import ODDS_SOURCES, RESULT_SOURCES, main
from mkdata.http import HttpClient, redact
from mkdata.linker import Linker
from mkdata.prekick import Call, Fixture
from mkdata.timeutil import fd_preclosing_collected_at
from mkmodel.data import BOOK_RANK, FRESH_WINDOW_S, choose_pre, quoted_at

KEY = "k3y-0dd5-5ecret"
ROOT = Path(__file__).resolve().parents[2]
MIN = 60.0
QUOTA = {"x-requests-remaining": "420", "x-requests-used": "80", "x-requests-last": "1"}


def utc(*a):
    return datetime(*a, tzinfo=timezone.utc).timestamp()


NOW = utc(2026, 12, 12, 14, 19)  # a Saturday: the 14:11 run, started 8 minutes late


def event(eid, kick, home, away, books):
    return {"id": eid, "commence_time": kick, "home_team": home, "away_team": away,
            "bookmakers": [{"key": b, "markets": [{"key": "h2h", "outcomes": [
                {"name": home, "price": h}, {"name": away, "price": a}, {"name": "Draw", "price": d}]}]}
                for b, (h, d, a) in books.items()]}


def odds_api(comps, answers, clock, tmp_path=None):
    t = FakeTransport({"https://api.the-odds-api.com": answers})
    http = HttpClient(cache_dir=(tmp_path / "cache") if tmp_path else None, transport=t, clock=clock, sleep=clock.sleep)
    return TheOddsAPI(http, comps), t


def fx(comp, minutes, i=0):
    return Fixture(comp, NOW + minutes * MIN, f"{comp}/{minutes}/{i}")


def scheduled(store, kick, comp="eng.1"):
    """An upcoming fixture as the 6-hourly run leaves it: football-data.co.uk's row, exact kick-off, linked."""
    mid = f"{comp}/2026-27/fb-eng-leeds~fb-eng-fulham"
    store.upsert_source_matches([{"source": "footballdata_uk", "source_key": f"E0:{kick}", "competition_id": comp, "season": "2026-27",
                                  "kickoff_utc": kick, "kickoff_exact": 1, "local_date": "2026-12-12", "home_raw": "Leeds", "away_raw": "Fulham",
                                  "status": "scheduled", "home_score": None, "away_score": None, "fetched_at": kick - 86400, "available_at": kick - 86400}])
    store.db.execute("UPDATE source_matches SET match_id=? WHERE source='footballdata_uk'", (mid,))
    store.db.execute("INSERT INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                     (mid, "football", comp, "2026-27", kick, "fb-eng-leeds", "fb-eng-fulham", "scheduled", None, None, None, '["footballdata_uk"]', 1.0, 0.0))
    store.db.commit()


# -- the adapter --------------------------------------------------------------------------------------------------
def test_odds_api_call_is_fresh_counted_and_adds_a_market_average(comps, monkeypatch, tmp_path):
    monkeypatch.setenv("THE_ODDS_API_KEY", KEY)
    clock = FakeClock(NOW)
    evs = [event("e1", NOW + 3600, "Leeds United", "Fulham", {"pinnacle": (2.1, 3.4, 3.6), "bet365": (2.0, 3.3, 3.7),
                                                               "williamhill": (2.05, 3.35, 3.5), "betfair_ex_eu": (2.3, 3.6, 3.9)}),
           event("e2", NOW + 7200, "Everton", "Brentford", {"pinnacle": (2.5, 3.2, 3.0), "bet365": (2.4, 3.1, 3.1)}),
           event("e0", NOW - 60, "Arsenal", "Chelsea", {"pinnacle": (1.9, 3.5, 4.0)})]  # kicked off: not a pre-match price
    a, t = odds_api(comps, [(200, json.dumps(evs), QUOTA)], clock, tmp_path)
    res, info = a.fetch_competition("eng.1")
    assert info == {"sport_key": "soccer_epl", "cost": 1, "used": 80, "remaining": 420, "events": 2}
    by = {(o["match_key"].split(":")[1], o["bookmaker"]): o for o in res.odds}
    assert by[("e1", "market_avg")]["home"] == round((2.1 + 2.0 + 2.05) / 3, 4)  # three bookmakers; the exchange left out
    assert ("e2", "market_avg") not in by  # two bookmakers are not a market
    assert not any(k[0] == "e0" for k in by) and [m["source_key"] for m in res.matches] == ["e1", "e2"]
    assert all(o["kind"] == "current" and o["available_at"] == NOW for o in res.odds)
    a.fetch_competition("eng.1")  # never served from or written to the HTTP cache: a pre-kick-off price must be current
    assert len(t.calls) == 2 and not list((tmp_path / "cache").rglob("*.body"))


def test_redact_covers_the_key_raw_and_url_quoted():
    k = "a/b+c d"
    text = f"GET https://x/?apiKey={k}&q=1 (seen as {urllib.parse.quote(k, safe='')})"
    out = redact(text, [k])
    assert k not in out and urllib.parse.quote(k, safe="") not in out and out.count("***") == 2


# -- the planner ---------------------------------------------------------------------------------------------------
def test_only_kickoffs_20_to_65_minutes_ahead_are_fetched():
    p = prekick.plan([fx("eng.1", 10), fx("eng.1", 41), fx("ita.1", 70), fx("esp.2", 41), fx("uefa.champions", 41), fx("usa.1", 50)], [], NOW)
    assert p.fetch == ["eng.1", "usa.1"]  # LaLiga 2 has no Odds API code; the Champions League stays out (Step 13, A3)


def test_a_call_covers_its_competition_for_90_minutes():
    f = fx("eng.1", 41)
    assert prekick.plan([f], [Call("eng.1", NOW - 30 * MIN)], NOW).fetch == []  # fetched 71 minutes before kick-off
    assert prekick.plan([f], [Call("eng.1", NOW - 60 * MIN)], NOW).fetch == ["eng.1"]  # 101 minutes: not fresh
    assert prekick.plan([f], [Call("eng.1", NOW - 30 * MIN, ok=False)], NOW).fetch == ["eng.1"]  # a failed call covers nothing
    assert prekick.plan([f], [Call("ita.1", NOW - 30 * MIN)], NOW).fetch == ["eng.1"]


def test_reserve_and_monthly_cap():
    f = fx("eng.1", 41)
    p = prekick.plan([f], [], NOW, api_remaining=50)
    assert p.fetch == [] and "reserve" in p.skipped["eng.1"]
    spent = [Call("ita.1", utc(2026, 12, 1) + i * 60) for i in range(450)]
    p = prekick.plan([f], spent, NOW)
    assert p.fetch == [] and p.used_month == 450 and "cap" in p.skipped["eng.1"]
    november = [Call("ita.1", utc(2026, 11, 30) + i) for i in range(450)]
    assert prekick.plan([f], november, NOW).fetch == ["eng.1"]  # last month's calls do not count


def test_a_call_before_midnight_counts_in_the_month_it_is_made():
    late = utc(2026, 12, 31, 23, 25)
    f = Fixture("eng.1", utc(2027, 1, 1, 0, 10), "x")  # 45 minutes ahead, but January
    spent = [Call("ita.1", utc(2026, 12, 1) + i * 60) for i in range(450)]
    assert prekick.plan([f], spent, late).fetch == []


def test_pacing_keeps_credits_for_slots_with_more_matches():
    # 6 credits left on 12 December: the next 7 days may use 6 x 7 / 19.4 days = 2.2 calls
    spent = [Call("ita.1", utc(2026, 12, 1) + i * 60) for i in range(444)]
    tomorrow = [fx("eng.1", 24 * 60 + k, k) for k in range(5)]  # five kick-offs, one call
    sunday = [fx("esp.1", 26 * 60 + k, k) for k in range(3)]
    p = prekick.plan([fx("gre.1", 41)] + tomorrow + sunday, spent, NOW)
    assert p.fetch == [] and "more matches" in p.skipped["gre.1"] and round(p.allowance, 1) == 2.2
    six = [fx("gre.1", 41, k) for k in range(6)]
    assert prekick.plan(six + tomorrow + sunday, spent, NOW).fetch == ["gre.1"]


def test_last_months_remaining_reading_is_ignored(store):
    store.log_odds_call(utc(2026, 11, 30, 20), "eng.1", "soccer_epl", True, 1, used=490, remaining=10)
    calls, rem = prekick.calls_from_store(store, utc(2026, 11, 1), NOW)
    assert rem is None and len(calls) == 1  # the monthly credits have reset since
    store.log_odds_call(utc(2026, 12, 5, 20), "eng.1", "soccer_epl", True, 1, used=3, remaining=497)
    assert prekick.calls_from_store(store, utc(2026, 11, 1), NOW)[1] == 497


def test_dry_run_counts_calls_and_fresh_matches():
    fs = [Fixture("eng.1", utc(2026, 12, 12, 15), "a"), Fixture("eng.1", utc(2026, 12, 12, 15), "b"),
          Fixture("eng.1", utc(2026, 12, 12, 15, 30), "c"), Fixture("eng.1", utc(2026, 12, 12, 17, 30), "d"),
          Fixture("esp.2", utc(2026, 12, 12, 15), "e")]
    out = prekick.dry_run(fs, utc(2026, 12, 12, 10), utc(2026, 12, 12, 20))
    # 15:00 and 15:30 share the 14:19 call; 17:30 needs its own; LaLiga 2 is never fetched
    assert out["calls"] == 2 and out["matches"] == 4 and out["matches_with_fresh_odds"] == 4
    assert out["call_minutes_before_first_kickoff"]["median"] == 41.0 and out["odds_age_at_kickoff_minutes"]["max"] == 71.0


# -- the real calls (fake network) ------------------------------------------------------------------------------
def test_run_fetches_once_and_records_the_call(store, comps, monkeypatch, capsys, caplog):
    monkeypatch.setenv("THE_ODDS_API_KEY", KEY)
    caplog.set_level(logging.DEBUG)
    clock = FakeClock(NOW)
    kick = NOW + 41 * MIN
    scheduled(store, kick)
    books = {"pinnacle": (2.1, 3.4, 3.6), "bet365": (2.0, 3.3, 3.7), "williamhill": (2.05, 3.35, 3.5)}
    a, t = odds_api(comps, [(200, json.dumps([event("e1", kick, "Leeds United", "Fulham", books)]), QUOTA)], clock)
    p, done = prekick.run(store, a, clock=clock)
    assert p.fetch == ["eng.1"] and done["calls"] == 1 and done["competitions"] == ["eng.1"] and len(t.calls) == 1
    led = store.q("SELECT ok, cost, used, remaining, events, error FROM odds_api_calls")
    assert [tuple(r) for r in led] == [(1, 1, 80, 420, 1, None)]
    assert {r[0] for r in store.q("SELECT bookmaker FROM odds WHERE source='the_odds_api'")} == {"pinnacle", "bet365", "williamhill", "market_avg"}
    clock.t += 5 * MIN  # the next run: still in the window, but covered
    _, again = prekick.run(store, a, clock=clock)
    assert again["calls"] == 0 and len(t.calls) == 1
    assert prekick.budget_status(store, clock.t)["used"] == 1
    # the request carried the key; nothing we keep, log or print does
    assert KEY in t.calls[0][0]
    kept = "\n".join(str(tuple(r)) for tbl in ("odds_api_calls", "source_runs", "source_matches", "odds") for r in store.q(f"SELECT * FROM {tbl}"))
    assert KEY not in kept + json.dumps(done) + capsys.readouterr().out + caplog.text


@pytest.mark.parametrize("answer", [
    OSError(f"connection reset while reading https://api.the-odds-api.com/v4/sports/soccer_epl/odds?apiKey={KEY}"),
    ValueError(f"cannot parse https://api.the-odds-api.com/v4/sports/soccer_epl/odds?apiKey={KEY}&regions=eu"),
    (401, f"invalid key {KEY}", {}),
    (200, f"<html>{KEY}</html>", QUOTA),
])
def test_failures_are_recorded_without_the_key(store, comps, monkeypatch, capsys, caplog, answer):
    monkeypatch.setenv("THE_ODDS_API_KEY", KEY)
    caplog.set_level(logging.DEBUG)
    clock = FakeClock(NOW)
    scheduled(store, NOW + 41 * MIN)
    a, _ = odds_api(comps, [answer], clock)
    _, done = prekick.run(store, a, clock=clock)
    assert done["calls"] == 0 and "eng.1" in done["failed"]
    led = store.q("SELECT ok, cost, error FROM odds_api_calls")[0]
    run = store.q("SELECT ok, error FROM source_runs WHERE source='the_odds_api'")[0]
    assert (led["ok"], led["cost"], run["ok"]) == (0, 0, 0) and led["error"] == run["error"] == done["failed"]["eng.1"]
    assert KEY not in json.dumps(done) + led["error"] + capsys.readouterr().out + caplog.text


# -- linking The Odds API's spellings by kick-off -----------------------------------------------------------------
def test_odds_api_spellings_link_by_kickoff(store, ids, comps):
    from test_linker import DAY, T0, league, row

    league(store)
    store.upsert_source_matches([
        row("footballdata_uk", 100, "Arsenal", "Wolves"),  # the upcoming fixture, exact kick-off
        dict(row("the_odds_api", 100, "Arsenal", "Old Gold", ko_shift=5 * MIN), source_key="e1"),  # Wolves, in no other source
        dict(row("the_odds_api", 107, "Spurs", "The Bees"), source_key="e2"),  # no fixture of ours within 20 minutes
    ])
    Linker(store, ids, comps, now=T0 + 99 * DAY).run()
    wolves = store.q("SELECT entity_id FROM aliases WHERE source='footballdata_uk' AND raw='Wolves'")[0][0]
    al = store.q("SELECT entity_id, method FROM aliases WHERE source='the_odds_api' AND raw='Old Gold'")
    assert [tuple(r) for r in al] == [(wolves, "kickoff-anchored")]
    assert not store.q("SELECT 1 FROM aliases WHERE source='the_odds_api' AND raw='The Bees'")
    mid = store.q("SELECT match_id FROM source_matches WHERE source='the_odds_api' AND source_key='e1'")[0][0]
    assert mid and mid == store.q("SELECT match_id FROM source_matches WHERE source='footballdata_uk' AND kickoff_utc=?", T0 + 100 * DAY)[0][0]
    assert "the_odds_api" in json.loads(store.q("SELECT sources FROM matches WHERE match_id=?", mid)[0][0])


# -- which price the model uses (Step 13, A1) ------------------------------------------------------------------
def _row(source, book, available_at, kick):
    return {"source": source, "bookmaker": book, "available_at": available_at, "rank": BOOK_RANK.get(book, 3),
            "quoted": quoted_at(source, available_at, kick)}


def test_freshest_prices_beat_days_old_preferred_ones():
    kick = utc(2026, 12, 12, 15)  # Saturday 15:00
    friday = fd_preclosing_collected_at(kick)
    rows = [_row("footballdata_uk", "pinnacle", friday, kick),
            _row("footballdata_uk", "pinnacle", kick - 4 * 3600, kick),  # fixtures.csv downloaded on Saturday: still Friday's prices
            _row("the_odds_api", "bet365", kick - 45 * MIN, kick), _row("the_odds_api", "market_avg", kick - 45 * MIN, kick)]
    assert rows[1]["quoted"] == friday and kick - 45 * MIN - friday > FRESH_WINDOW_S
    assert (choose_pre(rows)["source"], choose_pre(rows)["bookmaker"]) == ("the_odds_api", "market_avg")
    # without the fresh call: Pinnacle, the latest download of it (as before Step 13)
    assert choose_pre(rows[:2]) is rows[1]


def test_within_six_hours_the_preferred_bookmaker_still_wins():
    kick = utc(2026, 12, 12, 15)
    rows = [_row("the_odds_api", "pinnacle", kick - 5 * 3600, kick), _row("the_odds_api", "market_avg", kick - 45 * MIN, kick)]
    assert choose_pre(rows)["bookmaker"] == "pinnacle"


def test_historical_choices_are_unchanged():
    """Before Step 13 the choice was the best-ranked bookmaker, then the latest. Tuesday/Friday prices are all quoted
    at the same collection, so for them the fresh rule changes nothing."""
    kick = utc(2025, 3, 15, 15)
    friday = fd_preclosing_collected_at(kick)
    for books in (["pinnacle", "market_avg", "bet365"], ["market_avg", "bet365"], ["bet365", "williamhill"], ["williamhill"]):
        rows = [_row("footballdata_uk", b, friday, kick) for b in books]
        old = min(rows, key=lambda r: (r["rank"], -r["available_at"]))
        assert choose_pre(rows) is old


# -- health check and the workflows --------------------------------------------------------------------------------
def test_health_shows_credits_and_alerts(store):
    for i in range(3):
        store.log_odds_call(NOW - 3600 * (i + 1), "eng.1", "soccer_epl", True, 1, used=12 - i, remaining=488 + i)
    b, alerts = monitor.odds_budget(store, NOW)
    assert (b["used"], b["left_under_cap"], b["calls_this_month"], b["api_reports_remaining"]) == (3, 447, 3, 488) and alerts == []
    store.log_odds_call(NOW - 60, "esp.1", "soccer_spain_la_liga", False, 0, error="401 not authorised ... apiKey=***")
    _, alerts = monitor.odds_budget(store, NOW)
    assert [(a.severity, a.message.startswith("last call failed")) for a in alerts] == [("info", True)]
    store.log_odds_call(NOW - 30, "ita.1", "soccer_italy_serie_a", True, 1, used=455, remaining=45)
    _, alerts = monitor.odds_budget(store, NOW)
    assert any(a.severity == "warning" and "45 credits left" in a.message for a in alerts)
    assert monitor.check(store, NOW)["odds_api_credits"]["used"] == 4


def test_on_demand_source_failures_alert_but_silence_does_not(store, monkeypatch):
    monkeypatch.delenv("THE_ODDS_API_KEY", raising=False)  # the 6-hourly run does not hold the key
    store.log_run("the_odds_api", "odds_prekick:eng.1", 0.0, True, 10)
    later = time.time() + 5 * 86400  # an international break: no kick-off, no call
    health, alerts = monitor.source_health(store, later)
    assert "pre-kick-off" in health["the_odds_api"]["why"] and not [a for a in alerts if a.subject == "the_odds_api"]
    for _ in range(3):
        store.log_run("the_odds_api", "odds_prekick:eng.1", 0.0, False, 0, "401 not authorised")
    _, alerts = monitor.source_health(store, later)
    assert [a.kind for a in alerts if a.subject == "the_odds_api"] == ["source_failure"]


def test_the_six_hourly_run_never_calls_the_odds_api():
    assert ODDS_SOURCES == ["footballdata_uk"] and "the_odds_api" not in RESULT_SOURCES
    six_hourly = (ROOT / ".github" / "workflows" / "data-pipeline.yml").read_text()
    assert "THE_ODDS_API_KEY" not in six_hourly
    # it may only ask whether a kick-off is near (published fixtures: no store, no key, no call)
    assert six_hourly.count("mkdata prekick") == six_hourly.count("mkdata prekick --due-from var/publish/") == 1
    pre = (ROOT / ".github" / "workflows" / "prekick-odds.yml").read_text()
    # the key reaches one step only (plus the is-it-set check), in a job that shares data-pipeline's concurrency group
    assert pre.count("secrets.THE_ODDS_API_KEY") == 2 and "group: data-pipeline" in pre
    assert "mkdata prekick --github-output" in pre and "cache/save" in pre


def test_every_publisher_waits_in_one_queue_and_none_is_dropped():
    # GitHub's default keeps one waiting job and a newer arrival throws it out: that cost odds jobs on 20 Dec 2026
    flows = {p.name: p.read_text() for p in (ROOT / ".github" / "workflows").glob("*.yml")}
    sharing = {n: t for n, t in flows.items() if "group: data-pipeline" in t}
    assert set(sharing) == {"data-pipeline.yml", "prekick-odds.yml", "publish-site.yml"}
    for name, text in sharing.items():
        after = text.split("group: data-pipeline", 1)[1].splitlines()[1]
        assert after.strip().startswith("queue: max"), name
    # a new web app or release publishes the site only: the whole pipeline would hold the queue for a quarter of an hour
    for name in ("app-ci.yml", "release.yml"):
        assert "gh workflow run publish-site.yml" in flows[name] and "gh workflow run data-pipeline.yml" not in flows[name]


def test_cli_due_check_reads_published_fixtures_only(tmp_path):
    iso = lambda t: datetime.fromtimestamp(t, timezone.utc).isoformat()  # noqa: E731
    now = time.time()
    doc = {"matches": [{"match_id": "a", "competition": "esp.2", "kickoff": iso(now + 40 * MIN)},  # no Odds API code
                       {"match_id": "b", "competition": "ita.1", "kickoff": iso(now + 3 * 3600)}]}
    f, out, db = tmp_path / "fp.json", tmp_path / "gho", tmp_path / "s.sqlite"
    f.write_text(json.dumps(doc))
    assert main(["--db", str(db), "prekick", "--due-from", str(f), "--github-output", str(out)]) == 0
    doc["matches"].append({"match_id": "c", "competition": "ita.1", "kickoff": iso(now + 40 * MIN)})
    f.write_text(json.dumps(doc))
    assert main(["--db", str(db), "prekick", "--due-from", str(f), "--github-output", str(out)]) == 0
    assert out.read_text() == "due=false\ndue=true\n" and not db.exists()  # no store, no key, no call


def test_cli_within_looks_further_ahead(tmp_path):
    # data-pipeline leaves the long photo step to another run when an odds job will want the queue soon
    now, f, out = time.time(), tmp_path / "f.json", tmp_path / "gho"
    iso = lambda t: datetime.fromtimestamp(t, timezone.utc).isoformat()  # noqa: E731
    f.write_text(json.dumps({"matches": [{"match_id": "a", "competition": "eng.1", "kickoff": iso(now + 120 * MIN)},
                                         {"match_id": "b", "competition": "esp.2", "kickoff": iso(now + 40 * MIN)}]}))  # esp.2: not covered
    for extra in ([], ["--within", "135"], ["--within", "100"]):
        assert main(["--db", str(tmp_path / "s.sqlite"), "prekick", "--due-from", str(f), *extra, "--github-output", str(out)]) == 0
    assert out.read_text() == "due=false\ndue=true\ndue=false\n"


def test_cli_without_a_key_calls_nothing(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("THE_ODDS_API_KEY", raising=False)
    out = tmp_path / "gho"
    assert main(["--db", str(tmp_path / "s.sqlite"), "prekick", "--github-output", str(out)]) == 0
    assert out.read_text() == "fetched=false\ncomps=\nledger=false\n"
    assert '"the_odds_api": "no key in $THE_ODDS_API_KEY"' in capsys.readouterr().out
