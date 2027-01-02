"""Internal IDs, cross-source linking, conflict rules and source demotion on a small synthetic league."""

import json

from mkdata.linker import Linker, split_country

DAY = 86400
T0 = 1_756_000_000  # Aug 2025


def row(src, d, h, a, hs=None, as_=None, comp="eng.1", season="2025-26", exact=1, ko_shift=0.0, date_override=None):
    from datetime import datetime, timezone

    k = T0 + d * DAY + ko_shift
    final = hs is not None
    return {"source": src, "source_key": f"{d}:{h}:{a}:{ko_shift}", "competition_id": comp, "season": season,
            "kickoff_utc": k, "kickoff_exact": exact,
            "local_date": date_override or datetime.fromtimestamp(k, timezone.utc).date().isoformat(),
            "home_raw": h, "away_raw": a, "status": "final" if final else "scheduled",
            "home_score": hs, "away_score": as_, "fetched_at": T0 + 300 * DAY, "available_at": k + 9000 if final else T0}


FULL = {"Arsenal": "Arsenal FC", "Man United": "Manchester United FC", "Wolves": "Wolverhampton Wanderers FC", "Spurs": "Tottenham Hotspur FC"}
GAMES = [  # day, home, away, score
    (0, "Arsenal", "Man United", 2, 1), (0, "Wolves", "Spurs", 0, 0), (7, "Man United", "Wolves", 1, 1),
    (7, "Spurs", "Arsenal", 1, 3), (14, "Arsenal", "Wolves", 4, 0), (14, "Spurs", "Man United", 2, 2),
    (21, "Man United", "Arsenal", 0, 2), (21, "Spurs", "Wolves", 3, 1),
]
BASE = list(GAMES)
# two more cycles so every team has 12 games: enough evidence for fixture anchoring
GAMES += [(d + 28 * k, h, a, (hs + k) % 4, (as_ + 2 * k) % 3) for k in (1, 2) for (d, h, a, hs, as_) in BASE]


def league(store, of_overrides=None, fd_overrides=None, games=None):
    of_overrides, fd_overrides = of_overrides or {}, fd_overrides or {}
    rows = []
    for i, (d, h, a, hs, as_) in enumerate(games or GAMES):
        rows.append(of_overrides.get(i, row("openfootball", d, FULL[h], FULL[a], hs, as_)))
        rows.append(fd_overrides.get(i, row("footballdata_uk", d, h, a, hs, as_)))
    store.upsert_source_matches([r for r in rows if r])


def test_every_name_gets_one_id_and_matches_merge(store, ids, comps):
    league(store)
    rep = Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    assert rep.unresolved == 0
    assert rep.canonical == len(GAMES)
    assert store.q("SELECT COUNT(*) n FROM entities WHERE kind='team'")[0]["n"] == 4
    # football-data.co.uk is the naming authority; openfootball's full names are resolved to its IDs
    methods = {r["raw"]: r["method"] for r in store.q("SELECT raw, method FROM aliases WHERE source='openfootball'")}
    assert methods["Arsenal FC"] == "normalised-name"
    assert methods["Tottenham Hotspur FC"] == "fixture-anchored"  # 'Spurs' vs 'Tottenham Hotspur'
    assert methods["Wolverhampton Wanderers FC"] == "fixture-anchored"
    assert store.q("SELECT COUNT(*) n FROM conflicts")[0]["n"] == 0
    assert all(r["agreement"] == 1.0 for r in store.q("SELECT agreement FROM matches"))


def _gunners(games):
    g = lambda t: "The Gunners" if t == "Arsenal" else FULL[t]  # noqa: E731
    return {i: row("openfootball", d, g(h), g(a), hs, as_) for i, (d, h, a, hs, as_) in enumerate(games)}


def test_fixture_anchoring_links_unrelated_names(store, ids, comps):
    """A name with no textual overlap ('Gunners') is linked purely by date + score evidence (12 games)."""
    league(store, of_overrides=_gunners(GAMES))
    Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    al = store.q("SELECT entity_id, method FROM aliases WHERE source='openfootball' AND raw='The Gunners'")
    assert al and al[0]["entity_id"] == "fb-eng-arsenal" and al[0]["method"] == "fixture-anchored"


def test_too_little_evidence_is_not_linked(store, ids, comps):
    """With only 4 games and no name overlap the safety rule refuses to link; the name waits for review."""
    league(store, of_overrides=_gunners(BASE), games=BASE)
    Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    assert "The Gunners" in [r["raw"] for r in store.q("SELECT raw FROM unresolved")]
    assert not store.q("SELECT 1 FROM aliases WHERE raw='The Gunners'")


def test_score_disagreement_is_major_logged_and_alerted(store, ids, comps):
    league(store, of_overrides={0: row("openfootball", 0, "Arsenal FC", "Manchester United FC", 3, 1)})
    Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    c = store.q("SELECT * FROM conflicts WHERE field='score'")[0]
    assert c["severity"] == "major" and c["chosen_source"] == "footballdata_uk"
    assert json.loads(c["candidates"]) == {"footballdata_uk": [2, 1], "openfootball": [3, 1]}
    m = store.q("SELECT home_score, agreement FROM matches WHERE match_id LIKE '%arsenal~fb-eng-manchester-united'")[0]
    assert m["home_score"] == 2 and m["agreement"] == 0.5
    assert store.q("SELECT COUNT(*) n FROM alerts WHERE kind='conflict'")[0]["n"] == 1


def test_kickoff_rules(store, ids, comps):
    league(store, of_overrides={
        1: row("openfootball", 0, "Wolverhampton Wanderers FC", "Tottenham Hotspur FC", 0, 0, ko_shift=3600),  # 1 h off: minor
        2: row("openfootball", 7, "Manchester United FC", "Wolverhampton Wanderers FC", 1, 1, ko_shift=5 * 3600),  # 5 h: major
    })
    Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    sev = {r["match_id"].split("/")[-1]: r["severity"] for r in store.q("SELECT match_id, severity FROM conflicts WHERE field='kickoff'")}
    assert sev == {"fb-eng-wolverhampton~fb-eng-tottenham": "minor",
                   "fb-eng-manchester-united~fb-eng-wolverhampton": "major"}
    # football-data.co.uk outranks openfootball for kick-off times
    k = store.q("SELECT kickoff_utc FROM matches WHERE match_id LIKE '%fb-eng-wolverhampton~fb-eng-tottenham'")[0][0]
    assert k == T0


def test_stale_scheduled_row_is_staleness_not_a_clash(store, ids, comps):
    league(store, of_overrides={3: row("openfootball", 7, "Tottenham Hotspur FC", "Arsenal FC")})  # not updated
    Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    m = store.q("SELECT status, home_score FROM matches WHERE match_id LIKE '%fb-eng-tottenham~fb-eng-arsenal'")[0]
    assert (m["status"], m["home_score"]) == ("final", 1)
    c = store.q("SELECT severity, rule FROM conflicts WHERE field='status'")[0]
    assert c["severity"] == "minor"


def test_postponed_game_merges_with_its_new_date(store, ids, comps):
    # openfootball still lists the original date (never played); football-data has it 40 days later, final
    league(store, of_overrides={7: row("openfootball", 21, "Tottenham Hotspur FC", "Wolverhampton Wanderers FC")},
           fd_overrides={7: row("footballdata_uk", 61, "Spurs", "Wolves", 3, 1)})
    rep = Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    assert rep.canonical == len(GAMES)
    srcs = json.loads(store.q("SELECT sources FROM matches WHERE match_id LIKE '%fb-eng-tottenham~fb-eng-wolverhampton'")[0][0])
    assert srcs == ["footballdata_uk", "openfootball"]


def test_unrecognisable_name_goes_to_review_queue(store, ids, comps):
    league(store)
    store.upsert_source_matches([row("openfootball", 90, "Mystery Town", "Arsenal FC")])  # no finals, no name match
    Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    q = store.q("SELECT raw FROM unresolved")
    assert [r["raw"] for r in q] == ["Mystery Town"]
    assert store.q("SELECT COUNT(*) n FROM entities WHERE name LIKE 'Mystery%'")[0]["n"] == 0


def test_international_clubs_reuse_domestic_ids(store, ids, comps):
    league(store)
    store.upsert_source_matches([row("openfootball", 100, "Arsenal FC (ENG)", "Club Brugge KV (BEL)", 3, 0, comp="uefa.champions")])
    Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    m = store.q("SELECT home_id, away_id FROM matches WHERE competition_id='uefa.champions'")[0]
    assert m["home_id"] == "fb-eng-arsenal" and m["away_id"] == "fb-bel-brugge-kv"
    assert split_country("Celtic FC (SCO)") == ("Celtic FC", "sco")


def test_source_demoted_when_it_keeps_disagreeing(store, ids, comps, monkeypatch):
    import mkdata.linker as L

    monkeypatch.setattr(L, "DEMOTE_MIN", 5)
    bad = {i: row("openfootball", d, FULL[h], FULL[a], hs + 1, as_) for i, (d, h, a, hs, as_) in enumerate(GAMES) if i in (0, 6)}
    league(store, of_overrides=bad)
    rep = Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    q = store.q("SELECT * FROM source_quality WHERE source='openfootball'")[0]
    assert (q["shared_finals"], q["score_disagreements"], q["demoted"]) == (len(GAMES), 2, 1)
    assert rep.demoted and store.q("SELECT COUNT(*) n FROM alerts WHERE kind='source_quality'")[0]["n"] == 1


def test_id_created_from_a_season_the_authority_lacks_is_adopted_not_duplicated(store, ids, comps):
    # 2024-25 League One exists only in football-data.co.uk -> it creates 'Wolves' etc.
    store.upsert_source_matches([row("footballdata_uk", d, h, a, hs, as_, comp="eng.3", season="2024-25")
                                 for d, h, a, hs, as_ in GAMES])
    # 2025-26 League Two: openfootball (the naming authority) uses full names, football-data short ones
    for d, h, a, hs, as_ in GAMES:
        store.upsert_source_matches([row("openfootball", d + 365, FULL[h], FULL[a], hs, as_, comp="eng.4"),
                                     row("footballdata_uk", d + 365, h, a, hs, as_, comp="eng.4")])
    Linker(store, ids, comps, now=T0 + 800 * DAY).run()
    wolves = store.q("SELECT id FROM entities WHERE name LIKE 'Wolv%'")
    assert len(wolves) == 1
    al = store.q("SELECT method FROM aliases WHERE source='openfootball' AND raw='Wolverhampton Wanderers FC'")[0]
    assert al["method"] in ("fixture-anchored", "adopted-provisional")


def test_wrong_early_kickoff_in_one_source_cannot_leak_the_result(store, ids, comps):
    # openfootball says the game started a day earlier (it was moved); its 'available_at' is therefore early
    league(store, of_overrides={4: row("openfootball", 13, "Arsenal FC", "Wolverhampton Wanderers FC", 4, 0)})
    Linker(store, ids, comps, now=T0 + 400 * DAY).run()
    m = store.q("SELECT kickoff_utc, result_available_at FROM matches WHERE match_id LIKE '%fb-eng-arsenal~fb-eng-wolverhampton'")[0]
    assert m["kickoff_utc"] == T0 + 14 * DAY  # football-data.co.uk's time wins
    assert m["result_available_at"] >= m["kickoff_utc"] + 2 * 3600


# -- odds-only sources (The Odds API): prices join a fixture another source lists, and never make a team or a match --

def _upcoming(store, day=160):
    """football-data.co.uk lists Arsenal v Wolves at an exact time after the season's games."""
    store.upsert_source_matches([row("footballdata_uk", day, "Arsenal", "Wolves"), row("openfootball", day, FULL["Arsenal"], FULL["Wolves"])])


def _matches(store, comp="eng.1", day=160):
    k = T0 + day * DAY
    return [dict(r) for r in store.q("SELECT match_id, sources FROM matches WHERE competition_id=? AND kickoff_utc BETWEEN ? AND ?", comp, k - DAY, k + DAY)]


def test_a_team_an_odds_source_created_elsewhere_is_forgotten_and_its_prices_join_the_real_fixture(store, ids, comps):
    league(store)
    _upcoming(store)
    # the state of 4 Dec 2026: The Odds API created 'Arsenal London' while the Champions League was linked
    ids.ensure("fb-int-arsenal-london", "team", "football", "Arsenal London", None, "the_odds_api")
    ids.add_alias("the_odds_api", "team", "Arsenal London", "", "fb-int-arsenal-london", "created")
    store.upsert_source_matches([row("the_odds_api", 160, "Arsenal London", "Wolverhampton Wanderers"),
                                 row("the_odds_api", 165, "Arsenal London", "Club Brugge", comp="uefa.champions", season="2026-27")])
    Linker(store, ids, comps, now=T0 + 150 * DAY).run()
    assert store.q("SELECT COUNT(*) n FROM entities WHERE created_by='the_odds_api'")[0]["n"] == 0
    got = _matches(store)
    assert len(got) == 1 and json.loads(got[0]["sources"]) == ["footballdata_uk", "openfootball", "the_odds_api"]
    al = store.q("SELECT entity_id, method FROM aliases WHERE source='the_odds_api' AND raw='Arsenal London'")
    assert [(r["entity_id"], r["method"]) for r in al] == [("fb-eng-arsenal", "kickoff-anchored")]
    # the Champions League price row has no fixture to join, and The Odds API isn't fetched there any more: removed
    assert store.q("SELECT COUNT(*) n FROM matches WHERE competition_id='uefa.champions'")[0]["n"] == 0
    assert store.q("SELECT COUNT(*) n FROM source_matches WHERE source='the_odds_api' AND competition_id='uefa.champions'")[0]["n"] == 0
    assert store.q("SELECT COUNT(*) n FROM unresolved WHERE source='the_odds_api'")[0]["n"] == 0


def test_an_odds_name_matching_an_old_club_record_is_matched_again_by_kickoff(store, ids, comps):
    league(store)
    _upcoming(store)
    # football-data.co.uk spelled the club 'Wolves BB' in an earlier season: a separate, older team record
    store.upsert_source_matches([row("footballdata_uk", d - 365, h if h != "Wolves" else "Wolves BB", a if a != "Wolves" else "Wolves BB",
                                     hs, as_, season="2024-25") for d, h, a, hs, as_ in BASE])
    store.upsert_source_matches([row("the_odds_api", 160, "Arsenal", "Wolves BB")])
    Linker(store, ids, comps, now=T0 + 150 * DAY).run()
    got = _matches(store)
    assert len(got) == 1 and "the_odds_api" in json.loads(got[0]["sources"])
    old = store.q("SELECT id FROM entities WHERE name='Wolves BB'")[0]["id"]  # the older record is still there...
    assert store.q("SELECT entity_id FROM aliases WHERE source='the_odds_api' AND raw='Wolves BB'")[0]["entity_id"] == "fb-eng-wolverhampton" != old


def test_prices_for_a_game_no_fixture_source_lists_make_no_match(store, ids, comps):
    league(store)
    _upcoming(store)
    store.upsert_source_matches([row("the_odds_api", 161, "Spurs", "Man United"), row("the_odds_api", 160, "Arsenal", "Wolves")])
    rep = Linker(store, ids, comps, now=T0 + 150 * DAY).run()
    assert len(_matches(store)) == 1  # Arsenal v Wolves, with its prices; Spurs v Man United is listed by nobody else
    assert rep.per_comp["eng.1"]["odds_only_left_out"] == 1
    orphan = store.q("SELECT match_id FROM source_matches WHERE source='the_odds_api' AND home_raw='Spurs'")[0]["match_id"]
    assert orphan is None


def test_a_competition_with_nothing_but_prices_gets_no_teams_and_no_matches(store, ids, comps):
    store.upsert_source_matches([row("the_odds_api", 160, "Inter Milan", "Ajax", comp="ned.1", season="2026-27")])
    Linker(store, ids, comps, now=T0 + 150 * DAY).run()
    assert store.q("SELECT COUNT(*) n FROM entities")[0]["n"] == 0
    assert store.q("SELECT COUNT(*) n FROM matches")[0]["n"] == 0


# -- a moved match is one match, whatever day each source still lists it on --------------------------------------------
PAIR = ("Arsenal", "Wolves")  # meets again on day 200 in the tests below
NOW = T0 + 190 * DAY


def moved(store, *rows):
    league(store)
    store.upsert_source_matches(rows)


def fixtures(store, n=None):
    out = [dict(r) for r in store.q("SELECT * FROM matches WHERE match_id LIKE '%arsenal~fb-eng-wolverhampton%' AND kickoff_utc > ? ORDER BY kickoff_utc", T0 + 150 * DAY)]
    assert n is None or len(out) == n, out
    return out


def up(src, d, **kw):
    full = src in ("openfootball", "football_data_org")
    r = row(src, d, *(FULL[t] if full else t for t in PAIR), season="2026-27", **{k: v for k, v in kw.items() if k not in ("status", "fetched_at")})
    return {**r, **{k: v for k, v in kw.items() if k in ("status", "fetched_at")}}


def link(store, ids, comps, now=NOW):
    Linker(store, ids, comps, now=now).run()


def test_a_moved_fixture_is_one_match_before_and_after_the_old_date(store, ids, comps):
    # Chelsea - Aston Villa, Dec 2026: openfootball kept Saturday 15:00, football-data.org had Monday 20:00
    moved(store, up("openfootball", 200), up("football_data_org", 202), up("the_odds_api", 202))
    for now in (NOW, T0 + 201 * DAY):
        link(store, ids, comps, now)
        (m,) = fixtures(store, 1)
        assert "#" not in m["match_id"] and m["kickoff_utc"] == T0 + 202 * DAY and m["status"] == "scheduled"
    assert store.q("SELECT COUNT(DISTINCT match_id) FROM source_matches WHERE season='2026-27'")[0][0] == 1  # the prices join it


def test_an_exact_time_beats_a_date_days_away_without_lowering_agreement(store, ids, comps):
    moved(store, up("openfootball", 208, exact=0), up("footballdata_uk", 200))
    link(store, ids, comps)
    (m,) = fixtures(store, 1)
    assert m["kickoff_utc"] == T0 + 200 * DAY and m["agreement"] == 1.0


def test_a_passed_or_postponed_date_gives_way_to_the_new_one(store, ids, comps):
    moved(store, up("football_data_org", 189), up("footballdata_uk", 200))  # the more reliable source is behind
    link(store, ids, comps)
    assert fixtures(store, 1)[0]["kickoff_utc"] == T0 + 200 * DAY
    store.upsert_source_matches([up("football_data_org", 189, status="postponed")])
    link(store, ids, comps)
    (m,) = fixtures(store, 1)
    assert (m["kickoff_utc"], m["status"]) == (T0 + 200 * DAY, "scheduled")


def test_a_result_settles_the_date_while_another_source_still_lists_a_later_one(store, ids, comps):
    # Frosinone - Lazio: played Friday, still down for Sunday elsewhere
    moved(store, up("openfootball", 189.5), up("footballdata_uk", 187, hs=2, as_=1))
    link(store, ids, comps, T0 + 188 * DAY)
    (m,) = fixtures(store, 1)
    assert (m["status"], m["kickoff_utc"], m["home_score"]) == ("final", T0 + 187 * DAY, 2)


def test_a_game_postponed_for_weeks_is_one_match_once_its_old_date_has_passed(store, ids, comps):
    # Estoril - Maritimo: openfootball kept 8 November, football-data.org has 4 January
    moved(store, up("openfootball", 145), up("footballdata_uk", 202))
    link(store, ids, comps)
    (m,) = fixtures(store, 1)
    assert m["kickoff_utc"] == T0 + 202 * DAY and "#" not in m["match_id"]


def test_a_source_that_moved_its_own_date_keeps_only_the_new_one(store, ids, comps):
    later = T0 + 310 * DAY
    moved(store, up("openfootball", 200), up("openfootball", 207, fetched_at=later), up("footballdata_uk", 207, fetched_at=later))
    link(store, ids, comps)
    assert fixtures(store, 1)[0]["kickoff_utc"] == T0 + 207 * DAY


def test_two_real_meetings_stay_two_matches(store, ids, comps):
    # a split season or play-off: one source lists both, and the other's moved date joins the nearer one
    moved(store, up("openfootball", 200), up("openfootball", 220), up("footballdata_uk", 203))
    link(store, ids, comps)
    a, b = fixtures(store, 2)
    assert json.loads(a["sources"]) == ["footballdata_uk", "openfootball"] and json.loads(b["sources"]) == ["openfootball"]
    assert b["match_id"] == a["match_id"] + "#2"


def test_listings_months_apart_and_prices_after_a_result_are_not_joined(store, ids, comps):
    moved(store, up("openfootball", 200), up("footballdata_uk", 260))
    link(store, ids, comps)
    fixtures(store, 2)
    store.db.execute("DELETE FROM source_matches WHERE season='2026-27'")
    store.upsert_source_matches([up("openfootball", 187, hs=1, as_=0), up("the_odds_api", 200)])
    link(store, ids, comps)
    (m,) = fixtures(store, 1)
    assert m["status"] == "final" and "the_odds_api" not in m["sources"]
