"""The Odds API v4 (free Starter plan, key in $THE_ODDS_API_KEY). Current pre-match h2h odds.

Used only by the pre-kick-off job (mkdata.prekick), never by the 6-hourly run: the free plan has 500 credits a
month and every call costs one per competition (regions=eu, markets=h2h).

* Every call is fresh: never served from or written to the HTTP cache (a pre-kick-off price must be current).
* After each call the adapter reads the quota headers (``x-requests-remaining``, ``-used``, ``-last``) and refuses
  further calls once the remaining credits fall to the reserve, so the free plan is never exceeded and never
  "worked around".
* The key travels in the query string: the HTTP client redacts it from every URL, error and log line, and this
  adapter never returns or stores the request URL.
* Besides each bookmaker's price, every event gets a market average (the mean decimal price of each outcome over
  the bookmakers quoting all three, at least 3 of them; exchanges left out), ranked like football-data.co.uk's
  market average by mkmodel.data.
"""

from __future__ import annotations

from ..http import Blocked, FetchError, redact
from .base import Adapter, FetchResult, Unsupported, mkey

API = "https://api.the-odds-api.com/v4"
MIN_BOOKS_FOR_AVERAGE = 3
EXCHANGES = ("betfair_ex", "matchbook", "smarkets")  # back prices on an exchange are not a bookmaker's price


class TheOddsAPI(Adapter):
    name = "the_odds_api"
    remaining: int | None = None
    used: int | None = None
    last_cost: int | None = None

    def _budget_ok(self) -> None:
        reserve = self.spec.limits.get("credit_reserve", 50)
        if self.remaining is not None and self.remaining <= reserve:
            raise Blocked(API, None, f"credit reserve reached ({self.remaining} left)")

    def _read_quota(self, headers: dict[str, str]) -> None:
        def num(k: str) -> int | None:
            v = headers.get(k)
            try:
                return int(float(v)) if v is not None else None
            except ValueError:
                return None

        rem, used, last = num("x-requests-remaining"), num("x-requests-used"), num("x-requests-last")
        if rem is not None:
            self.remaining = rem
        if used is not None:
            self.used = used
        self.last_cost = last if last is not None else 1

    def fetch_competition(self, comp_id: str) -> tuple[FetchResult, dict]:
        """One fresh call for one competition: its upcoming events with every bookmaker's price, and the call's
        bookkeeping (credits it cost, used and left this month as The Odds API reports them)."""
        sk = self.code(comp_id)
        if not sk:
            raise Unsupported(f"{self.name}: no code for {comp_id}")
        self._budget_ok()
        key = self.spec.key() or ""
        try:
            r = self.http.get(
                f"{API}/sports/{sk}/odds?apiKey={key}&regions=eu&markets=h2h&oddsFormat=decimal&dateFormat=unix",
                secrets=[key], check_robots=False, use_cache=False, min_interval=self.spec.min_interval_s,
            )
            self._read_quota(r.headers)
            res = self.parse(comp_id, r.json(), r.fetched_at)
        except FetchError:
            raise  # its message already carries the redacted URL
        except Exception as e:  # noqa: BLE001 - anything else: re-raised without its context, key removed
            raise RuntimeError(redact(f"{type(e).__name__}: {e}", [key])) from None
        return res, {"sport_key": sk, "cost": self.last_cost, "used": self.used, "remaining": self.remaining, "events": len(res.matches)}

    def fetch_upcoming(self, comp_ids: list[str]) -> FetchResult:
        out = FetchResult()
        for comp_id in comp_ids:
            if not self.code(comp_id):
                continue
            res, _ = self.fetch_competition(comp_id)
            out.extend(res)
        return out

    def parse(self, comp_id: str, events: list[dict], fetched_at: float) -> FetchResult:
        from datetime import datetime, timezone

        from ..timeutil import season_of

        comp = self.comps[comp_id]
        out = FetchResult()
        for ev in events:
            kick = float(ev["commence_time"])
            if kick <= fetched_at:
                continue  # started or finished: not a pre-match price
            d = datetime.fromtimestamp(kick, timezone.utc).date()
            skey = ev["id"]
            out.matches.append({
                "source": self.name, "source_key": skey, "competition_id": comp_id, "season": season_of(d, comp["seasons"]),
                "kickoff_utc": kick, "kickoff_exact": 1, "local_date": d.isoformat(),
                "home_raw": ev["home_team"], "away_raw": ev["away_team"], "status": "scheduled",
                "home_score": None, "away_score": None, "fetched_at": fetched_at, "available_at": fetched_at,
            })
            full = []
            for b in ev.get("bookmakers", []):
                for mk in b.get("markets", []):
                    if mk.get("key") != "h2h":
                        continue
                    price = {o["name"]: float(o["price"]) for o in mk.get("outcomes", [])}
                    h, a, dr = price.get(ev["home_team"]), price.get(ev["away_team"]), price.get("Draw")
                    if h and a:
                        out.odds.append({"match_key": mkey(self.name, skey), "source": self.name, "bookmaker": b["key"],
                                         "kind": "current", "home": h, "draw": dr, "away": a,
                                         "available_at": fetched_at, "fetched_at": fetched_at})
                        if dr and min(h, dr, a) > 1.0 and not b["key"].startswith(EXCHANGES):
                            full.append((h, dr, a))
            if len(full) >= MIN_BOOKS_FOR_AVERAGE:
                avg = [sum(p[i] for p in full) / len(full) for i in range(3)]
                out.odds.append({"match_key": mkey(self.name, skey), "source": self.name, "bookmaker": "market_avg",
                                 "kind": "current", "home": round(avg[0], 4), "draw": round(avg[1], 4), "away": round(avg[2], 4),
                                 "available_at": fetched_at, "fetched_at": fetched_at})
        return out

    def fetch_season(self, comp_id: str, season: str, **_) -> FetchResult:
        raise Unsupported("historical odds are a paid feature of The Odds API")
