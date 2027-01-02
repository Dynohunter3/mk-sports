"""Bookmaker odds just before kick-off: one fresh call to The Odds API per competition, 20-65 minutes before a match.

The 6-hourly data job never calls The Odds API: its free plan has 500 credits a month and every call costs one
(one competition, regions=eu, markets=h2h). This job runs every 30 minutes (.github/workflows/prekick-odds.yml),
plans from the fixtures already in the store and spends nothing unless a kick-off is due. Then it calls The Odds
API once for each competition with a match 20-65 minutes away: GitHub can start a scheduled run late, so the
last run that is surely still in time is the closest to kick-off we can safely be. A match whose competition
was fetched in the 90 minutes before its kick-off is already fresh and is not fetched again.

Budget (docs/audit/STEP13_ODDS_DRAWS_ACCURACY.md, A4):
  * at most MONTH_CAP = 450 credits per calendar month (UTC) by our own ledger, keeping a 50-credit reserve of
    the 500; and never a call once The Odds API itself reports 50 or fewer credits left;
  * pacing: the coming 7 days may use at most (450 - used this month) x min(1, 7 / days left in the month) for
    calls in this month; when the known slots need more, the slots covering the most matches go first (ties:
    the earlier kick-off). A call is charged when it is made: later slots in the next calendar month draw on
    that month's budget.

    python -m mkdata prekick [--github-output FILE]          plan and, if something is due, fetch
    python -m mkdata prekick --plan-only [--github-output F] plan only: is anything due? (no call, no key needed)
    python -m mkdata prekick --due-from FILE [--github-output F]  the workflow's light check: published fixtures only
                                                             (--within MINUTES: look further ahead than 65)
    python -m mkdata prekick --dry-run --fixtures FILE       simulate the planner over published fixtures

The request URL carries the key, so nothing here prints, logs or stores a URL; errors are redacted
(mkdata.http.redact) before they reach the ledger or the console.
"""

from __future__ import annotations

import json
import time
from bisect import bisect_left
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from .http import Blocked, redact

WINDOW_S = (20 * 60, 65 * 60)  # a run fetches kick-offs this far ahead (too late to publish below; a later run above)
FRESH_S = 90 * 60  # a snapshot taken this long or less before a kick-off counts as fresh for it
RUN_EVERY_S = 30 * 60
MONTH_CAP = 450
PLAN_CREDITS = 500
RESERVE = 50
LOOKAHEAD_S = 7 * 86400
# Published competitions with an Odds API code (config/competitions.json). MLS is in: it has never had pre-match
# prices in training, but a replay with closing prices standing in for them passed the rule written down beforehand
# (Step 13, A3: audit/results/step13.json, mls_with_odds). Left out: the Champions League (no prices of any kind in
# the data, so the with-odds blend could not be checked there), and LaLiga 2, Serie B, 2. Bundesliga and Ligue 2,
# which have no Odds API code and keep football-data.co.uk's Tuesday/Friday odds.
COMPETITIONS = ("eng.1", "eng.2", "eng.3", "eng.4", "sco.1", "esp.1", "ita.1", "ger.1", "fra.1", "ned.1", "por.1", "tur.1", "bel.1", "gre.1",
                "usa.1")


@dataclass(frozen=True)
class Fixture:
    competition: str
    kickoff: float
    match_id: str


@dataclass
class Call:
    competition: str
    at: float
    cost: int = 1
    ok: bool = True


@dataclass
class Plan:
    now: float
    due: dict[str, list[Fixture]] = field(default_factory=dict)  # competition -> its uncovered fixtures in the window
    fetch: list[str] = field(default_factory=list)  # competitions to call now
    skipped: dict[str, str] = field(default_factory=dict)  # competition -> why not
    month: str = ""
    used_month: int = 0
    allowance: float = 0.0
    api_remaining: int | None = None

    def summary(self) -> dict:
        return {"now": datetime.fromtimestamp(self.now, timezone.utc).isoformat(timespec="seconds"), "month": self.month,
                "credits_used_this_month": self.used_month, "monthly_cap": MONTH_CAP, "credits_left_under_cap": MONTH_CAP - self.used_month,
                "api_reports_remaining": self.api_remaining, "allowance_next_7_days": round(self.allowance, 1),
                "due": {c: len(v) for c, v in self.due.items()}, "fetch": self.fetch, "skipped": self.skipped}


def month_bounds(t: float) -> tuple[float, float]:
    d = datetime.fromtimestamp(t, timezone.utc)
    start = datetime(d.year, d.month, 1, tzinfo=timezone.utc)
    end = datetime(d.year + (d.month == 12), d.month % 12 + 1, 1, tzinfo=timezone.utc)
    return start.timestamp(), end.timestamp()


def call_index(calls: list[Call]) -> dict[str, list[float]]:
    """competition -> sorted times of its successful calls"""
    idx: dict[str, list[float]] = defaultdict(list)
    for c in calls:
        if c.ok:
            idx[c.competition].append(c.at)
    for v in idx.values():
        v.sort()
    return idx


def is_covered(f: Fixture, idx: dict[str, list[float]]) -> bool:
    """Was its competition fetched in the FRESH_S before its kick-off?"""
    ts = idx.get(f.competition)
    if not ts:
        return False
    i = bisect_left(ts, f.kickoff - FRESH_S)
    return i < len(ts) and ts[i] < f.kickoff


def covered(f: Fixture, calls: list[Call]) -> bool:
    return is_covered(f, call_index(calls))


def slots(fixtures: list[Fixture], calls: list[Call], start: float, end: float) -> list[dict]:
    """The calls the known fixtures will need, per competition: a call about 50 minutes before a kick-off also
    covers the kick-offs up to FRESH_S after it (e.g. 15:00 and 15:30 share one; 12:30 and 15:00 do not)."""
    out = []
    idx = call_index(calls)
    by_comp: dict[str, list[Fixture]] = defaultdict(list)
    for f in fixtures:
        if start <= f.kickoff < end and not is_covered(f, idx):
            by_comp[f.competition].append(f)
    for comp, fs in by_comp.items():
        fs.sort(key=lambda f: f.kickoff)
        i = 0
        while i < len(fs):
            at = fs[i].kickoff - 50 * 60
            group = [f for f in fs[i:] if f.kickoff <= at + FRESH_S]
            out.append({"competition": comp, "kickoff": fs[i].kickoff, "matches": len(group)})
            i += len(group)
    return out


def plan(fixtures: list[Fixture], calls: list[Call], now: float, api_remaining: int | None = None) -> Plan:
    p = Plan(now=now, api_remaining=api_remaining)
    m0, m1 = month_bounds(now)
    p.month = datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m")
    p.used_month = sum(c.cost for c in calls if m0 <= c.at < m1)
    idx = call_index(calls)
    for f in fixtures:
        if f.competition in COMPETITIONS and WINDOW_S[0] <= f.kickoff - now <= WINDOW_S[1] and not is_covered(f, idx):
            p.due.setdefault(f.competition, []).append(f)
    if not p.due:
        return p
    if api_remaining is not None and api_remaining <= RESERVE:
        p.skipped = {c: f"The Odds API reports {api_remaining} credits left (reserve {RESERVE})" for c in p.due}
        return p
    # pacing over the next 7 days, this month's slots only (the due ones included)
    left = MONTH_CAP - p.used_month
    days_left = (m1 - now) / 86400
    p.allowance = left * min(1.0, 7 / days_left) if days_left > 0 else left
    # later slots, counting what this run's calls will already cover (e.g. a 15:30 kick-off after a 15:00 call)
    after = calls + [Call(c, now) for c in p.due]
    future = slots([f for f in fixtures if f.competition in COMPETITIONS], after, now + WINDOW_S[1], min(now + LOOKAHEAD_S, m1))
    # a call is charged when it is made, so the due slots always draw on this month's credits (even a kick-off just
    # after midnight on the 1st); later slots in the next calendar month draw on that month's
    due_slots = [{"competition": c, "kickoff": min(f.kickoff for f in fs), "matches": len(fs), "due": True} for c, fs in p.due.items()]
    keep = set()
    budget = min(p.allowance, left)
    for s in sorted(due_slots + future, key=lambda s: (-s["matches"], s["kickoff"], not s.get("due"))):
        if budget >= 1:
            budget -= 1
            if s.get("due"):
                keep.add(s["competition"])
    for s in due_slots:
        c = s["competition"]
        if c in keep:
            p.fetch.append(c)
        else:
            p.skipped[c] = (f"monthly cap reached ({p.used_month}/{MONTH_CAP})" if left < 1 else
                            f"budget kept for slots with more matches ({s['matches']} due here; allowance {p.allowance:.0f} over 7 days)")
    return p


# ----------------------------------------------------------------------------------- the store and the real calls
def fixtures_from_store(store, now: float) -> list[Fixture]:
    """Scheduled matches of the competitions above with an exact kick-off from at least one source."""
    marks = ",".join("?" * len(COMPETITIONS))
    rows = store.q(f"""SELECT m.match_id, m.competition_id, m.kickoff_utc FROM matches m WHERE m.status='scheduled' AND m.competition_id IN ({marks})
                         AND m.kickoff_utc BETWEEN ? AND ? AND EXISTS (SELECT 1 FROM source_matches sm WHERE sm.match_id=m.match_id AND sm.kickoff_exact=1)""",
                   *COMPETITIONS, now, now + LOOKAHEAD_S + RUN_EVERY_S)
    return [Fixture(r["competition_id"], r["kickoff_utc"], r["match_id"]) for r in rows]


def calls_from_store(store, since: float, now: float) -> tuple[list[Call], int | None]:
    """The ledger since `since`, and the credits The Odds API reported left at its latest call this month (a
    reading from last month says nothing once the monthly credits reset)."""
    rows = store.q("SELECT competition_id, at, cost, ok, remaining FROM odds_api_calls WHERE at >= ? ORDER BY at", since)
    m0, _ = month_bounds(now)
    rem = next((r["remaining"] for r in reversed(rows) if r["remaining"] is not None and r["at"] >= m0), None)
    return [Call(r["competition_id"], r["at"], r["cost"], bool(r["ok"])) for r in rows], rem


def budget_status(store, now: float) -> dict:
    """Credits used and left this month (for the health check)."""
    m0, _ = month_bounds(now)
    calls, rem = calls_from_store(store, m0, now)
    used = sum(c.cost for c in calls if c.at >= m0)
    by_comp = Counter()
    for c in calls:
        if c.at >= m0:
            by_comp[c.competition] += c.cost
    last = store.q("SELECT at, ok, error FROM odds_api_calls ORDER BY id DESC LIMIT 1")
    return {"month": datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m"), "plan_credits": PLAN_CREDITS, "reserve": RESERVE,
            "monthly_cap": MONTH_CAP, "used": used, "left_under_cap": MONTH_CAP - used, "api_reports_remaining": rem,
            "calls_this_month": sum(1 for c in calls if c.at >= m0), "by_competition": dict(by_comp),
            "last_call_at": last[0]["at"] if last else None, "last_call_ok": bool(last[0]["ok"]) if last else None,
            "last_error": last[0]["error"] if last and not last[0]["ok"] else None}


def plan_from_store(store, now: float) -> Plan:
    """The plan for a run at `now`: fixtures and the credit ledger from the store."""
    m0, _ = month_bounds(now)
    calls, rem = calls_from_store(store, min(m0, now - 2 * 86400), now)
    return plan(fixtures_from_store(store, now), calls, now, rem)


def run(store, adapter, now: float | None = None, clock=time.time) -> tuple[Plan, dict]:
    """Plan from the store and make the planned calls. Returns the plan and what was fetched."""
    now = clock() if now is None else now
    p = plan_from_store(store, now)
    done = {"calls": 0, "events": 0, "odds_rows": 0, "failed": {}, "competitions": []}
    key = adapter.spec.key() or ""
    for comp in p.fetch:
        at = clock()
        try:
            res, info = adapter.fetch_competition(comp)
        except Blocked as e:
            msg = redact(str(e), [key])
            store.log_odds_call(at, comp, adapter.code(comp) or "", False, 0, error=msg)
            store.log_run(adapter.name, f"odds_prekick:{comp}", at, False, 0, msg)
            done["failed"][comp] = msg
            if "credit reserve" in msg or e.status in (401, 403, 429):
                break  # no further calls this run
            continue
        except Exception as e:  # noqa: BLE001 - one competition's failure must not stop the others
            msg = redact(f"{type(e).__name__}: {e}", [key])
            store.log_odds_call(at, comp, adapter.code(comp) or "", False, 0, error=msg)
            store.log_run(adapter.name, f"odds_prekick:{comp}", at, False, 0, msg)
            done["failed"][comp] = msg
            continue
        store.upsert_source_matches(res.matches)
        store.add_odds(res.odds)
        store.log_odds_call(at, comp, info["sport_key"], True, info["cost"] or 1, info["used"], info["remaining"], info["events"])
        store.log_run(adapter.name, f"odds_prekick:{comp}", at, True, len(res))
        done["calls"] += 1
        done["competitions"].append(comp)
        done["events"] += info["events"]
        done["odds_rows"] += len(res.odds)
    return p, done


# ----------------------------------------------------------------------------------- dry run
def dry_run(fixtures: list[Fixture], start: float, end: float, delay_s: float = 8 * 60, run_minutes=(11, 41)) -> dict:
    """Replay the planner over real fixtures: a run at each scheduled minute (started `delay_s` late, as GitHub
    often does), each planned call booked as made and costing one credit. Nothing is fetched."""
    fixtures = sorted((f for f in fixtures if f.competition in COMPETITIONS), key=lambda f: f.kickoff)
    kicks = [f.kickoff for f in fixtures]
    calls: list[Call] = []
    per_day: Counter = Counter()
    per_month: Counter = Counter()
    per_comp: Counter = Counter()
    skipped: Counter = Counter()
    lead = []
    t = datetime.fromtimestamp(start, timezone.utc).replace(minute=0, second=0, microsecond=0)
    while t.timestamp() < end:
        for mm in run_minutes:
            now = t.replace(minute=mm).timestamp() + delay_s
            if not (start <= now < end):
                continue
            # what the store would hold: fixtures up to the look-ahead, calls since the month began (or 2 days)
            near = fixtures[bisect_left(kicks, now):bisect_left(kicks, now + LOOKAHEAD_S + RUN_EVERY_S)]
            m0, _ = month_bounds(now)
            since = min(m0, now - 2 * 86400)
            recent = calls[bisect_left([c.at for c in calls], since):] if calls else []
            p = plan(near, recent, now)
            for c in p.fetch:
                calls.append(Call(c, now))
                per_day[datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%d")] += 1
                per_month[datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m")] += 1
                per_comp[c] += 1
                lead += [(f.kickoff - now) / 60 for f in p.due[c]]
            for c in p.skipped:
                skipped[c] += 1
        t += timedelta(hours=1)
    idx = call_index(calls)
    in_window = [f for f in fixtures if start + WINDOW_S[1] <= f.kickoff < end]
    fresh = [f for f in in_window if is_covered(f, idx)]
    # how old each match's odds are at kick-off (a later kick-off in a slot shares the slot's call)
    age = sorted((f.kickoff - idx[f.competition][bisect_left(idx[f.competition], f.kickoff) - 1]) / 60 for f in fresh)
    months: dict[str, dict] = {}
    for f in in_window:
        k = datetime.fromtimestamp(f.kickoff, timezone.utc).strftime("%Y-%m")
        months.setdefault(k, {"credits": per_month.get(k, 0), "matches": 0, "matches_with_fresh_odds": 0})
        months[k]["matches"] += 1
    for f in fresh:
        months[datetime.fromtimestamp(f.kickoff, timezone.utc).strftime("%Y-%m")]["matches_with_fresh_odds"] += 1
    days = (end - start) / 86400
    lead.sort()
    return {"from": datetime.fromtimestamp(start, timezone.utc).isoformat(timespec="minutes"), "to": datetime.fromtimestamp(end, timezone.utc).isoformat(timespec="minutes"),
            "days": round(days, 2), "run_minutes": list(run_minutes), "assumed_start_delay_min": delay_s / 60, "competitions": list(COMPETITIONS),
            "calls": len(calls), "credits": len(calls), "projected_per_30_days": round(len(calls) / days * 30, 1) if days else None,
            "matches": len(in_window), "matches_with_fresh_odds": len(fresh),
            "share_with_fresh_odds": round(len(fresh) / len(in_window), 4) if in_window else None,
            "call_minutes_before_first_kickoff": {"min": round(lead[0], 1), "median": round(lead[len(lead) // 2], 1), "max": round(lead[-1], 1)} if lead else None,
            "odds_age_at_kickoff_minutes": {"median": round(age[len(age) // 2], 1), "p90": round(age[int(len(age) * 0.9)], 1), "max": round(age[-1], 1)} if age else None,
            "by_month": months, "calls_by_competition": dict(per_comp.most_common()), "calls_per_day": dict(sorted(per_day.items())),
            "runs_that_skipped_a_competition": dict(skipped)}


def fixtures_between(store, start: float, end: float) -> list[Fixture]:
    """Every match of the competitions above (any status) with an exact kick-off: for replaying a past season."""
    marks = ",".join("?" * len(COMPETITIONS))
    rows = store.q(f"""SELECT m.match_id, m.competition_id, m.kickoff_utc FROM matches m WHERE m.competition_id IN ({marks})
                         AND m.kickoff_utc BETWEEN ? AND ? AND EXISTS (SELECT 1 FROM source_matches sm WHERE sm.match_id=m.match_id AND sm.kickoff_exact=1)""",
                   *COMPETITIONS, start, end)
    return [Fixture(r["competition_id"], r["kickoff_utc"], r["match_id"]) for r in rows]


def due_competitions(fixtures: list[Fixture], now: float, until_s: float = WINDOW_S[1]) -> list[str]:
    """Covered competitions with a kick-off in the window: the workflow's light check, run every 30 minutes on the
    published fixtures, with no store and no key. The full plan (coverage, budget) runs only when this finds one.
    `until_s`: look further ahead (data-pipeline asks whether an odds job will want the queue while it does the photos)."""
    return sorted({f.competition for f in fixtures if f.competition in COMPETITIONS and WINDOW_S[0] <= f.kickoff - now <= until_s})


def fixtures_from_published(doc: dict) -> list[Fixture]:
    """Fixtures from football_predictions.json (what the published app file lists)."""
    out = []
    for m in doc.get("matches", []):
        k = datetime.fromisoformat(m["kickoff"]).timestamp()
        out.append(Fixture(m["competition"], k, m["match_id"]))
    return out


def load_published(path: str) -> list[Fixture]:
    with open(path) as f:
        return fixtures_from_published(json.load(f))
