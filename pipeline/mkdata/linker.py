"""Turn per-source rows into one canonical match per real match, with internal team IDs.

1. Team names: the naming authority for a competition (first source in AUTHORITY that has rows)
   creates team IDs; every other source must be resolved to them: stored alias -> normalised
   name -> fixture anchoring (same date +-1 day and same final score, opponent consistent) ->
   unique strong name match. Anything left goes to the review queue.
2. Rows for the same pair of teams within +-1 day become one canonical match. A source's stale
   'scheduled' row for a game it later reports final on another date is dropped as superseded.
   A football match that sources list on different days because it was moved is still one match:
   see _superseded, _join_moved and _current.
   Odds-only sources (ODDS_ONLY) never create a team or a match: their rows only join a fixture
   another source lists, and their names count only for teams listed in that competition.
3. Fields are decided by mkdata.resolve; every disagreement goes to the conflicts table.
"""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta

from .ids import IdRegistry
from .names import similarity, tokens
from .resolve import pick_kickoff, pick_score, pick_status
from .store import Store
from .timeutil import result_available_at

DEMOTE_RATE = 0.02  # a source that disagrees with the chosen score on >2% of shared finals is demoted there
KICKOFF_ANCHOR_S = 20 * 60  # upcoming fixtures: same competition and kick-off within 20 minutes (exact times only)
DEMOTE_MIN = 30
MOVED_DAYS = 30  # football: unfinished listings of one pairing this close together, in different sources, are one moved match
POSTPONED_DAYS = 120  # the same, when the older date has passed without a result
STALE_S = 6 * 3600  # an unfinished row this long after its kick-off is out of date
# Naming authority = first source present for a competition. football-data.co.uk first: its names are
# stable across seasons and it covers the most seasons; openfootball renames clubs between seasons.
AUTHORITY = ["footballdata_uk", "football_data_org", "openfootball", "balldontlie", "the_odds_api"]
# Sources that list only upcoming games, with prices. They never name a team or make a match: a name of theirs counts
# only for a team that another source lists in that competition and season, and a row of theirs only adds odds to a
# fixture another source lists. (On 4 Dec 2026 The Odds API's 'Inter Milan', linked first in the Champions League,
# became a second Inter in Serie A, and its 'Erzurum BB' an old club record; each such row became a second fixture.)
ODDS_ONLY = frozenset({"the_odds_api"})
_CC = re.compile(r"^(.*\S)\s*\(([A-Z]{3})\)$")
FIFA_TO_SCOPE = {"ENG": "eng", "ESP": "esp", "ITA": "ita", "GER": "ger", "FRA": "fra", "NED": "ned", "POR": "por", "TUR": "tur", "USA": "usa"}


def split_country(raw: str) -> tuple[str, str | None]:
    """'Arsenal FC (ENG)' -> ('Arsenal FC', 'eng'): international competitions tag clubs with a country code."""
    m = _CC.match(raw)
    if not m:
        return raw, None
    return m.group(1), FIFA_TO_SCOPE.get(m.group(2), m.group(2).lower())


@dataclass
class LinkReport:
    per_comp: dict = field(default_factory=dict)
    conflicts: Counter = field(default_factory=Counter)
    unresolved: int = 0
    canonical: int = 0
    demoted: list = field(default_factory=list)

    def as_dict(self) -> dict:
        return {"canonical_matches": self.canonical, "unresolved_names": self.unresolved, "demoted_sources": self.demoted,
                "conflicts": {f"{k[0]}:{k[1]}": v for k, v in sorted(self.conflicts.items())}, "per_competition": self.per_comp}


def _d(s: str) -> date:
    return date.fromisoformat(s)


def _span(rows: list[dict]) -> int:
    """Days between the earliest and the latest date the rows give."""
    days = [_d(r["local_date"]) for r in rows]
    return (max(days) - min(days)).days


def _superseded(rows: list[dict]) -> list[dict]:
    """Unfinished rows of a source that has since listed the same pairing on another date. openfootball and
    football-data.co.uk rows are keyed by date, so a moved match gets a new row and the old one is never fetched again.
    Two real meetings come in the same download, so neither is dropped."""
    by: dict[tuple, list[dict]] = defaultdict(list)
    for r in rows:
        by[(r["source"], r["season"], r["home_id"], r["away_id"])].append(r)
    return [r for rs in by.values() if len(rs) > 1 for r in rs if r["status"] != "final"
            and any(x["fetched_at"] > r["fetched_at"] and x["local_date"] != r["local_date"] and _span([x, r]) <= MOVED_DAYS for x in rs)]


def _join_moved(cls: list[list[dict]], now: float) -> None:
    """Join clusters of one pairing that are the same match on different days (one source has the new date, another
    still has the old one), nearest dates first. A source that lists both dates means two real meetings (a split
    season, a play-off), so clusters that share a source are never joined. Two finished matches never are either, and
    prices alone never join a finished match."""
    while True:
        best = None
        for i, a in enumerate(cls):
            for b in cls[i + 1:]:
                sa, sb = {x["source"] for x in a}, {x["source"] for x in b}
                fa, fb = (any(x["status"] == "final" for x in c) for c in (a, b))
                if sa & sb or (fa and fb) or (fa and not sb - ODDS_ONLY) or (fb and not sa - ODDS_ONLY):
                    continue
                gap = _span(a + b)
                never_played = not (fa or fb) and sa - ODDS_ONLY and sb - ODDS_ONLY and any(
                    all(x["kickoff_utc"] < now - STALE_S for x in c) for c in (a, b))
                if gap <= (POSTPONED_DAYS if never_played else MOVED_DAYS) and (best is None or gap < best[0]):
                    best = (gap, a, b)
        if best is None:
            return
        _, a, b = best
        a.extend(b)
        cls[:] = [c for c in cls if c is not b]


def _current(cl: list[dict], now: float) -> list[dict]:
    """The rows that decide when a match is and its status. All of them, unless they are more than a day apart (it was
    moved): then the finished rows if there are any, else leave out, as long as something is left, rows that say
    'postponed', rows whose time has passed, and rows with only a date."""
    if _span(cl) <= 1:
        return cl
    done = [r for r in cl if r["status"] == "final"]
    if done:
        return done
    for keep in (lambda r: r["status"] != "postponed", lambda r: r["kickoff_utc"] >= now - STALE_S, lambda r: r["kickoff_exact"]):
        cl = [r for r in cl if keep(r)] or cl
    return cl


class Linker:
    def __init__(self, store: Store, ids: IdRegistry, comps: dict[str, dict], now: float):
        self.s, self.ids, self.comps, self.now = store, ids, comps, now

    # -- 1. names ---------------------------------------------------------------------------
    def resolve_names(self, comp_id: str) -> dict[str, dict[str, str]]:
        comp = self.comps[comp_id]
        sport, scope = comp["sport"], comp.get("country") or ""
        rows = [dict(r) for r in self.s.q("SELECT * FROM source_matches WHERE competition_id=?", comp_id)]
        by_src: dict[str, list[dict]] = defaultdict(list)
        for r in rows:
            by_src[r["source"]].append(r)
        order = [s for s in AUTHORITY if s in by_src] + sorted(s for s in by_src if s not in AUTHORITY)
        order = [s for s in order if s not in ODDS_ONLY] + [s for s in order if s in ODDS_ONLY]
        resolved: dict[str, dict[str, str]] = {}
        if not order or order[0] in ODDS_ONLY:
            return resolved  # nothing but prices: no fixture to put them on
        creator = order[0]
        creator_seasons = {r["season"] for r in by_src[creator]}
        for src in order:
            names = sorted({r["home_raw"] for r in by_src[src]} | {r["away_raw"] for r in by_src[src]})
            m: dict[str, str] = {}
            for raw in names:
                eid = self.ids.resolve(src, "team", raw, sport, scope)
                if not eid and not scope:
                    base, cc = split_country(raw)
                    if cc:
                        eid = self.ids.resolve(src, "team", base, sport, cc)
                        if eid:
                            self.ids.add_alias(src, "team", raw, scope, eid, "country-suffix", f"{base} in {cc}")
                if eid:
                    m[raw] = eid
            if src == creator:
                # before creating IDs, let fixtures prove a name is a team another source already knows
                # (e.g. 'Cheltenham Town' here vs 'Cheltenham' created earlier from a season this source lacks)
                for other in order[1:]:
                    omap = {}
                    for raw in {r["home_raw"] for r in by_src[other]} | {r["away_raw"] for r in by_src[other]}:
                        eid = self.ids.resolve(other, "team", raw, sport, scope)
                        if eid:
                            omap[raw] = eid
                    known = {r["home_raw"] for r in by_src[src]} | {r["away_raw"] for r in by_src[src]}
                    if omap and any(raw not in m for raw in known):
                        self._anchor(src, by_src[src], by_src[other], omap, m, comp_id, scope, sport, name_fallback=False)
                self._adopt_provisional(src, by_src, order, m, names, sport, scope)
                for raw in names:
                    if raw not in m:
                        eid = self.ids.resolve(src, "team", raw, sport, scope)  # a spelling created a moment ago
                        if eid:
                            m[raw] = eid
                            continue
                        base, cc = split_country(raw) if not scope else (raw, None)
                        m[raw] = self.ids.new_team(base, sport, scope or cc, created_by=src)
                        self.ids.add_alias(src, "team", raw, scope, m[raw], "created")
            elif src in ODDS_ONLY:
                self._odds_only_names(src, by_src, resolved, creator, m, comp_id, scope, sport)
            else:
                self._anchor(src, by_src[src], by_src[creator], resolved[creator], m, comp_id, scope, sport)
                self._anchor_kickoff(src, by_src, m, scope, sport)
                for raw in names:
                    if raw in m:
                        continue
                    seasons = {r["season"] for r in by_src[src] if raw in (r["home_raw"], r["away_raw"])}
                    if not seasons & creator_seasons:
                        # the authority has no data where this team plays -> safe to create
                        m[raw] = self.ids.new_team(raw, sport, scope or None, created_by=src)
                        self.ids.add_alias(src, "team", raw, scope, m[raw], "created", "no authority data for its seasons")
            resolved[src] = m
            for raw in names:
                if raw not in m:
                    guess, sc = self.ids.best_name_match(raw, sorted(set(resolved[creator].values())))
                    self.ids.note_unresolved(src, "team", raw, scope, guess, round(sc, 3))
        self.s.db.commit()
        return resolved

    def _odds_only_names(self, src, by_src, resolved, creator, m, comp_id, scope, sport) -> None:
        """A name from an odds-only source counts only for a team another source lists in this competition, in the
        seasons the odds cover. A stored alias pointing anywhere else (a team another competition created, a club record
        from earlier seasons) is set aside, and the name is matched again by kick-off time, then by a unique strong name
        match. Nothing is ever created; what is left goes to the review queue."""
        seasons = {r["season"] for r in by_src[src]}
        listed = {resolved[o].get(r[side]) for o in resolved if o not in ODDS_ONLY
                  for r in by_src[o] if r["season"] in seasons for side in ("home_raw", "away_raw")} - {None}
        for raw in [raw for raw, eid in m.items() if eid not in listed]:
            del m[raw]
        self._anchor(src, by_src[src], by_src[creator], {k: v for k, v in resolved[creator].items() if v in listed}, m, comp_id, scope, sport)
        self._anchor_kickoff(src, by_src, m, scope, sport)
        for raw in [raw for raw, eid in m.items() if eid not in listed]:
            del m[raw]

    def _forget_odds_only_teams(self) -> None:
        """Teams an odds-only source created before it was barred from doing so (The Odds API's Champions League names,
        4 Dec 2026), with their aliases: their names are matched again against the teams fixture sources list. Also
        The Odds API's rows for competitions it is no longer fetched for (that day's Champions League prices, which no
        prediction may use, A3) with their prices and review-queue entries: they could never join a fixture again."""
        from .prekick import COMPETITIONS as FETCHED

        comps = ",".join("?" * len(FETCHED))
        self.s.db.execute(f"""DELETE FROM odds WHERE source='the_odds_api' AND match_key IN (SELECT mkey FROM source_matches
                              WHERE source='the_odds_api' AND competition_id NOT IN ({comps}))""", FETCHED)
        self.s.db.execute(f"DELETE FROM source_matches WHERE source='the_odds_api' AND competition_id NOT IN ({comps})", FETCHED)
        scopes = sorted({(self.comps[c].get("country") or "") for c in FETCHED if c in self.comps})
        self.s.db.execute(f"DELETE FROM unresolved WHERE source='the_odds_api' AND scope NOT IN ({','.join('?' * len(scopes))})", scopes)
        marks = ",".join("?" * len(ODDS_ONLY))
        for (eid,) in self.s.q(f"SELECT id FROM entities WHERE kind='team' AND created_by IN ({marks})", *ODDS_ONLY):
            self.s.db.execute("DELETE FROM aliases WHERE entity_id=?", (eid,))
            self.s.db.execute("UPDATE source_matches SET match_id=NULL, home_id=NULL, away_id=NULL WHERE home_id=? OR away_id=?", (eid, eid))
            # matches of competitions this run doesn't rebuild go too; the next run that links them rebuilds them
            self.s.db.execute("DELETE FROM conflicts WHERE match_id IN (SELECT match_id FROM matches WHERE home_id=? OR away_id=?)", (eid, eid))
            self.s.db.execute("DELETE FROM matches WHERE home_id=? OR away_id=?", (eid, eid))
            self.s.db.execute("DELETE FROM entities WHERE id=?", (eid,))

    def _adopt_provisional(self, src, by_src, order, m, names, sport, scope) -> None:
        """A team ID created earlier by a non-authority source (from a season the authority lacks) is
        adopted when its name is a token subset/superset of ours ('Cheltenham' / 'Cheltenham Town'), it is
        the only such candidate, and at least 3 games line up by date (+-1 day), side and final score."""
        prov = [r for r in self.s.q("SELECT id, name FROM entities WHERE kind='team' AND sport=? AND country IS ? AND created_by != ?",
                                    sport, scope or None, src)]
        if not prov:
            return
        mine = by_src[src]
        for raw in names:
            if raw in m:
                continue
            t = set(tokens(raw))
            cands = [p for p in prov if p["id"] not in m.values() and (set(tokens(p["name"])) <= t or t <= set(tokens(p["name"]))) and tokens(p["name"])]
            if len(cands) != 1:
                continue
            cand = cands[0]["id"]
            mine_games = {(r["local_date"], r["home_raw"] == raw, r["home_score"], r["away_score"]) for r in mine
                          if r["status"] == "final" and raw in (r["home_raw"], r["away_raw"])}
            hits = 0
            for other in order[1:]:
                for r in by_src[other]:
                    if r["status"] != "final":
                        continue
                    side = self.ids.resolve(other, "team", r["home_raw"], sport, scope) == cand
                    if not side and self.ids.resolve(other, "team", r["away_raw"], sport, scope) != cand:
                        continue
                    d0 = _d(r["local_date"])
                    if any(((d0 + timedelta(days=k)).isoformat(), side, r["home_score"], r["away_score"]) in mine_games for k in (-1, 0, 1)):
                        hits += 1
            if hits >= 3:
                m[raw] = cand
                self.ids.add_alias(src, "team", raw, scope, cand, "adopted-provisional", f"{hits} games agree by date, side and score")

    def _anchor(self, src, mine, auth_rows, auth_map, m, comp_id, scope, sport, name_fallback=True) -> None:
        by_day: dict[date, list[dict]] = defaultdict(list)
        for r in auth_rows:
            if r["status"] == "final" and r["home_raw"] in auth_map and r["away_raw"] in auth_map:
                by_day[_d(r["local_date"])].append(r)
        finals = [r for r in mine if r["status"] == "final"]
        seasons_of: dict[str, set] = defaultdict(set)
        for r in mine:
            seasons_of[r["home_raw"]].add(r["season"])
            seasons_of[r["away_raw"]].add(r["season"])
        for _round in range(4):
            progress = False
            # an ID may take a second spelling only if the two spellings never appear in the same season
            claimed: dict[str, set] = defaultdict(set)
            for n, e in m.items():
                claimed[e] |= seasons_of.get(n, set())
            for raw in sorted({r["home_raw"] for r in mine} | {r["away_raw"] for r in mine}):
                if raw in m:
                    continue
                votes: Counter = Counter()
                games = [r for r in finals if raw in (r["home_raw"], r["away_raw"])]
                for r in games:
                    home_side = r["home_raw"] == raw
                    opp = m.get(r["away_raw"] if home_side else r["home_raw"])
                    d0 = _d(r["local_date"])
                    for dd in (d0 - timedelta(days=1), d0, d0 + timedelta(days=1)):
                        for c in by_day.get(dd, []):
                            if (c["home_score"], c["away_score"]) != (r["home_score"], r["away_score"]):
                                continue
                            cand = auth_map[c["home_raw"] if home_side else c["away_raw"]]
                            other = auth_map[c["away_raw"] if home_side else c["home_raw"]]
                            if opp is not None and other != opp:
                                continue
                            votes[cand] += 1.0 if opp else 0.5
                if not votes:
                    continue
                (best, v1), *rest = votes.most_common(2)
                v2 = rest[0][1] if rest else 0.0
                sim = similarity(raw, self.ids.name(best) or "")
                # only games on days the authority has results for can line up (it may be stale or partial)
                overlap = sum(1 for r in games if any(by_day.get(_d(r["local_date"]) + timedelta(days=k)) for k in (-1, 0, 1)))
                if v1 >= max(3.0, 0.4 * overlap) and v1 >= 2 * v2 and (sim >= 0.2 or v1 >= 8) and not (claimed[best] & seasons_of[raw]):
                    m[raw] = best
                    claimed[best] |= seasons_of[raw]
                    self.ids.add_alias(src, "team", raw, scope, best, "fixture-anchored",
                                       f"votes={v1:g} of {len(games)} finals, runner-up={v2:g}, name_sim={sim:.2f}")
                    progress = True
            if not progress:
                break
        if not name_fallback:
            return
        # names with no finished games yet (new season, promoted team): unique strong name match only
        team_ids = sorted(set(auth_map.values()) - set(m.values()))
        for raw in sorted({r["home_raw"] for r in mine} | {r["away_raw"] for r in mine}):
            if raw in m:
                continue
            scored = sorted(((similarity(raw, self.ids.name(t) or ""), t) for t in team_ids), reverse=True)
            if scored and scored[0][0] >= 0.75 and (len(scored) == 1 or scored[1][0] < 0.5):
                m[raw] = scored[0][1]
                self.ids.add_alias(src, "team", raw, scope, scored[0][1], "name-similarity", f"sim={scored[0][0]:.2f}")

    def _anchor_kickoff(self, src, by_src, m, scope, sport) -> None:
        """Upcoming fixtures have no score to line up, but their kick-off times are exact (The Odds API lists only
        future games, so this is how its spellings get resolved). A fixture of ours that kicks off within
        KICKOFF_ANCHOR_S of exactly one fixture another source lists for this competition names the team:
          strong  our opponent is already resolved and plays in exactly one fixture at that time;
          weak    neither side is resolved yet, and one fixture at that time is the clear best name match for both.
        A spelling is adopted on one strong vote or two weak ones, and never against a contrary vote."""
        mine = [r for r in by_src[src] if r["status"] == "scheduled" and r["kickoff_exact"]]
        if not mine:
            return
        known: dict[tuple, tuple[float, str, str]] = {}
        for other, rows in by_src.items():
            if other == src:
                continue
            for r in rows:
                if r["status"] != "scheduled" or not r["kickoff_exact"]:
                    continue
                h, a = self.ids.resolve(other, "team", r["home_raw"], sport, scope), self.ids.resolve(other, "team", r["away_raw"], sport, scope)
                if h and a:
                    known[(h, a, round(r["kickoff_utc"] / 600))] = (r["kickoff_utc"], h, a)
        fixtures = list(known.values())
        if not fixtures:
            return
        for _round in range(3):
            strong: dict[str, Counter] = defaultdict(Counter)
            weak: dict[str, Counter] = defaultdict(Counter)
            for r in mine:
                near = [f for f in fixtures if abs(f[0] - r["kickoff_utc"]) <= KICKOFF_ANCHOR_S]
                h, a = m.get(r["home_raw"]), m.get(r["away_raw"])
                if h and a or not near:
                    continue
                if h or a:
                    opts = {f[2] for f in near if f[1] == h} if h else {f[1] for f in near if f[2] == a}
                    if len(opts) == 1:
                        strong[r["away_raw"] if h else r["home_raw"]][opts.pop()] += 1
                    continue
                scored = sorted(((similarity(r["home_raw"], self.ids.name(f[1]) or "") + similarity(r["away_raw"], self.ids.name(f[2]) or ""), f) for f in near),
                                key=lambda x: -x[0])
                if scored[0][0] >= 0.5 and (len(scored) == 1 or scored[0][0] - scored[1][0] >= 0.25):
                    f = scored[0][1]
                    weak[r["home_raw"]][f[1]] += 1
                    weak[r["away_raw"]][f[2]] += 1
            progress = False
            taken = set(m.values())
            for raw in sorted(set(strong) | set(weak)):
                votes = strong[raw] + weak[raw]
                if raw in m or len(votes) != 1:
                    continue  # nothing new, or votes for two different teams: leave it to review
                eid = next(iter(votes))
                if eid in taken or not (strong[raw][eid] >= 1 or weak[raw][eid] >= 2):
                    continue
                m[raw] = eid
                taken.add(eid)
                self.ids.add_alias(src, "team", raw, scope, eid, "kickoff-anchored",
                                   f"strong={strong[raw][eid]} weak={weak[raw][eid]} fixtures within {KICKOFF_ANCHOR_S // 60} min")
                progress = True
            if not progress:
                break

    # -- 2+3. canonical matches -------------------------------------------------------------
    def build(self, comp_id: str, resolved: dict[str, dict[str, str]], report: LinkReport) -> None:
        comp = self.comps[comp_id]
        # rebuilt from scratch every run (IDs are deterministic, so they come back the same)
        self.s.db.execute("DELETE FROM conflicts WHERE match_id IN (SELECT match_id FROM matches WHERE competition_id=?)", (comp_id,))
        self.s.db.execute("DELETE FROM matches WHERE competition_id=?", (comp_id,))
        # a row that no longer makes or joins a match must not keep pointing at one (odds are joined through match_id)
        self.s.db.execute("UPDATE source_matches SET match_id=NULL, home_id=NULL, away_id=NULL WHERE competition_id=?", (comp_id,))
        rows = []
        for r in self.s.q("SELECT * FROM source_matches WHERE competition_id=?", comp_id):
            r = dict(r)
            m = resolved.get(r["source"], {})
            r["home_id"], r["away_id"] = m.get(r["home_raw"]), m.get(r["away_raw"])
            rows.append(r)
        ok = [r for r in rows if r["home_id"] and r["away_id"]]
        if comp["sport"] == "football":  # other sports play the same pairing again within days
            old = {(r["source"], r["source_key"]) for r in _superseded(ok)}
            ok = [r for r in ok if (r["source"], r["source_key"]) not in old]
        # A source's past 'scheduled' row is superseded (the game was moved) when no other source has that
        # pairing within +-1 day of it and the same source reports the pairing final within 120 days.
        finals, seen = defaultdict(list), defaultdict(list)
        for r in ok:
            pair = (r["season"], r["home_id"], r["away_id"])
            seen[pair].append((r["source"], _d(r["local_date"])))
            if r["status"] == "final":
                finals[(r["source"], *pair)].append(_d(r["local_date"]))
        live = []
        for r in ok:
            if r["status"] != "final" and r["kickoff_utc"] < self.now - STALE_S:
                pair, d0 = (r["season"], r["home_id"], r["away_id"]), _d(r["local_date"])
                confirmed = any(src != r["source"] and abs((d - d0).days) <= 1 for src, d in seen[pair])
                moved = any(abs((d - d0).days) <= 120 for d in finals.get((r["source"], *pair), []))
                if moved and not confirmed:
                    continue
            live.append(r)
        groups: dict[tuple, list[list[dict]]] = defaultdict(list)
        for r in sorted(live, key=lambda r: (r["local_date"], AUTHORITY.index(r["source"]) if r["source"] in AUTHORITY else 99)):
            key = (r["season"], r["home_id"], r["away_id"])
            for cl in groups[key]:
                if r["source"] not in {x["source"] for x in cl} and abs((_d(cl[0]["local_date"]) - _d(r["local_date"])).days) <= 1:
                    cl.append(r)
                    break
            else:
                groups[key].append([r])
        # merge a past, never-finished cluster into a finished one of the same pairing when their sources do not overlap
        for key, cls in groups.items():
            if len(cls) < 2:
                continue
            done = [c for c in cls if any(x["status"] == "final" for x in c)]
            for c in [c for c in cls if c not in done]:
                if c[0]["kickoff_utc"] >= self.now:
                    continue
                for f in done:
                    if not ({x["source"] for x in c} & {x["source"] for x in f}) and abs((_d(c[0]["local_date"]) - _d(f[0]["local_date"])).days) <= 120:
                        f.extend(c)
                        cls.remove(c)
                        break
        if comp["sport"] == "football":
            for cls in groups.values():
                _join_moved(cls, self.now)
        stats = Counter()
        for (season, h, a), cls in groups.items():
            # prices for a game no fixture source lists are left out (they would be a second, phantom fixture)
            stats["odds_only_left_out"] += sum(1 for c in cls if not {x["source"] for x in c} - ODDS_ONLY)
            cls = [c for c in cls if {x["source"] for x in c} - ODDS_ONLY]
            cls.sort(key=lambda c: min(x["local_date"] for x in c))
            for i, cl in enumerate(cls):
                mid = f"{comp_id}/{season}/{h}~{a}" + (f"#{i + 1}" if i else "")
                self._write(mid, comp, comp_id, season, h, a, cl, report)
                stats["canonical"] += 1
                stats[f"sources={len({x['source'] for x in cl})}"] += 1
        if not stats["odds_only_left_out"]:
            del stats["odds_only_left_out"]
        per_src = Counter(r["source"] for r in rows)
        per_src_ok = Counter(r["source"] for r in ok)
        report.per_comp[comp_id] = {
            "rows": dict(per_src), "rows_with_both_teams_resolved": dict(per_src_ok), **dict(stats),
        }
        report.canonical += stats["canonical"]

    def _write(self, mid, comp, comp_id, season, h, a, cl, report) -> None:
        now_rows = _current(cl, self.now)
        st, ko, sc = pick_status(now_rows), pick_kickoff(now_rows), pick_score(cl)
        for dec in (st, ko, sc):
            if dec and dec.severity:
                self.s.log_conflict(mid, dec.field, dec.severity, dec.rule, dec.source, dec.value, dec.candidates)
                report.conflicts[(dec.field, dec.severity)] += 1
                if dec.severity == "major" and dec.field == "score":
                    self.s.raise_alert("conflict", mid, "warning", f"sources disagree on the score: {dec.candidates}")
        if sc and len(sc.candidates) >= 2:
            for src, v in sc.candidates.items():
                q = self.quality[(src, comp_id, season)]
                q[0] += 1
                q[1] += v != sc.value
        if ko.severity:
            for x in cl:
                if x["kickoff_exact"] and abs(x["kickoff_utc"] - ko.value) > 15 * 60:
                    self.quality[(x["source"], comp_id, season)][2] += 1
        final = st.value == "final" and sc is not None
        avail = min((x["available_at"] for x in cl if x["status"] == "final" and sc and [x["home_score"], x["away_score"]] == sc.value), default=None)
        if avail is not None:
            # never earlier than the chosen kick-off + match length: a source with a wrong (earlier) kick-off
            # must not make the result look known before the game was played
            exact = any(x["kickoff_exact"] and x["kickoff_utc"] == ko.value for x in cl)
            avail = max(avail, result_available_at(ko.value, exact, comp["sport"]))
        if final and sc:
            agree = sum(1 for v in sc.candidates.values() if v == sc.value) / len(sc.candidates)
        else:
            agree = 1.0 if not ko.severity else 0.5
        self.s.db.execute(
            "INSERT OR REPLACE INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (mid, comp["sport"], comp_id, season, ko.value, h, a, st.value,
             sc.value[0] if final else None, sc.value[1] if final else None, avail if final else None,
             json.dumps(sorted({x["source"] for x in cl})), agree, self.now),
        )
        for x in cl:
            self.s.db.execute("UPDATE source_matches SET match_id=?, home_id=?, away_id=? WHERE source=? AND source_key=?",
                              (mid, h, a, x["source"], x["source_key"]))

    def _apply_quality(self, report: LinkReport) -> None:
        self.s.db.execute("DELETE FROM source_quality")
        demoted = []
        for (src, comp, season), (n, bad, ko_bad) in sorted(self.quality.items()):
            dem = n >= DEMOTE_MIN and bad / n > DEMOTE_RATE
            self.s.db.execute("INSERT INTO source_quality VALUES (?,?,?,?,?,?,?,?)", (src, comp, season, n, bad, ko_bad, int(dem), self.now))
            if dem:
                demoted.append((src, comp, season, n, bad))
                self.s.raise_alert("source_quality", f"{src}:{comp}/{season}", "warning",
                                   f"disagrees with the chosen score on {bad} of {n} shared finals; demoted for this competition-season")
                # matches only this source reports, in that competition-season, get zero agreement (low confidence)
                self.s.db.execute(
                    "UPDATE matches SET agreement=0 WHERE competition_id=? AND season=? AND sources=?",
                    (comp, season, json.dumps([src])),
                )
        report.demoted = [f"{s}:{c}/{y} ({b}/{n})" for s, c, y, n, b in demoted]

    def run(self, comp_ids: list[str] | None = None) -> LinkReport:
        report = LinkReport()
        self.quality = defaultdict(lambda: [0, 0, 0])
        present = [r["competition_id"] for r in self.s.q("SELECT DISTINCT competition_id FROM source_matches")]
        # domestic leagues first so international competitions can reuse their team IDs
        todo = sorted((c for c in present if (comp_ids is None or c in comp_ids) and c in self.comps),
                      key=lambda c: (self.comps[c].get("country") is None, c))
        self._forget_odds_only_teams()
        for comp_id in todo:
            resolved = self.resolve_names(comp_id)
            self.build(comp_id, resolved, report)
        self._apply_quality(report)
        self.s.db.commit()
        report.unresolved = self.s.q("SELECT COUNT(*) n FROM unresolved")[0]["n"]
        return report
