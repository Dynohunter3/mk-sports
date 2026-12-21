"""Source registry: what each source provides, what it costs, its limits, and what its terms allow.

This file is the single source of truth; ``docs/SOURCE_REGISTRY.md`` is generated from it
(``python -m mkdata registry-doc``). ``terms`` records what was actually read on ``terms_checked``;
nothing here is assumed. A source is only fetched when ``usable()`` is true: terms permit it, it
is not excluded, and any key it needs is present in the server-side environment.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

# Data categories (STEP 2 of the brief)
RESULTS = "fixtures_results"
STANDINGS = "standings"
ADV_STATS = "advanced_stats"
RATINGS = "ratings"
LINEUPS = "lineups_injuries"
SCHEDULE = "schedule_context"
ODDS_HIST = "odds_historical"
ODDS_LIVE = "odds_current"
PHOTOS = "player_photos"
PROFILES = "player_profiles"

# Terms status
PERMITTED = "permitted"  # terms read; our use is allowed
PERMITTED_ATTRIBUTION = "permitted_with_attribution"
RESTRICTED = "restricted"  # terms read; they forbid our use -> never fetched by the pipeline
UNVERIFIED = "unverified"  # terms could not be read from here -> not fetched until checked
EXCLUDED = "excluded"  # rejected for another reason (offline, brief says no, no official access)


@dataclass(frozen=True)
class SourceSpec:
    name: str
    title: str
    provides: tuple[str, ...]
    sports: tuple[str, ...]
    cost: str
    rate_limit: str
    terms: str
    terms_status: str
    terms_url: str
    terms_checked: str  # ISO date the terms/robots were read
    reliability: float  # prior weight used by conflict rules, 0..1 (higher wins ties)
    key_env: str | None = None  # server-side environment variable holding the key
    min_interval_s: float = 1.0  # politeness / published rate limit, per host
    attribution: str | None = None
    notes: str = ""
    homepage: str = ""
    implemented: bool = False
    limits: dict = field(default_factory=dict)

    def key(self) -> str | None:
        return os.environ.get(self.key_env) if self.key_env else None

    def usable(self) -> tuple[bool, str]:
        if not self.implemented:
            return False, "no adapter"
        if self.terms_status in (RESTRICTED, UNVERIFIED, EXCLUDED):
            return False, f"terms: {self.terms_status}"
        if self.key_env and not self.key():
            return False, f"no key in ${self.key_env}"
        return True, "ok"


CHECKED = "2026-11-06"

REGISTRY: dict[str, SourceSpec] = {
    s.name: s
    for s in [
        SourceSpec(
            name="footballdata_uk",
            title="football-data.co.uk CSV files",
            homepage="https://www.football-data.co.uk/data.php",
            provides=(RESULTS, ADV_STATS, ODDS_HIST, ODDS_LIVE, SCHEDULE),
            sports=("football",),
            cost="free, no sign-up",
            rate_limit="none published; we wait 2 s between files and cache them",
            min_interval_s=2.0,
            terms=(
                "Free CSV downloads offered for users. The disclaimer only limits liability and "
                "gambling advice; it places no restriction on using the data. robots.txt allows all "
                "agents except named AI-training crawlers (GPTBot, anthropic-ai, Google-Extended, ...)."
            ),
            terms_status=PERMITTED,
            terms_url="https://www.football-data.co.uk/disclaimer.php",
            terms_checked=CHECKED,
            reliability=0.9,
            notes=(
                "Results, half-time, referee, shots, shots on target, corners, cards; pre-match odds "
                "(collected Friday/Tuesday afternoon) and closing odds (Pinnacle, market average, Bet365). "
                "fixtures.csv has odds for the next round. Main + lower divisions of 11 countries, MLS in new/USA.csv. "
                "Kick-off times are UK local time."
            ),
            implemented=True,
        ),
        SourceSpec(
            name="openfootball",
            title="openfootball football.json (GitHub)",
            homepage="https://github.com/openfootball/football.json",
            provides=(RESULTS, SCHEDULE),
            sports=("football",),
            cost="free, no sign-up",
            rate_limit="GitHub raw file hosting; we wait 1 s between files and cache them",
            terms="Dedicated to the public domain: 'Use as you please with no restrictions whatsoever.'",
            terms_status=PERMITTED,
            terms_url="https://github.com/openfootball/football.json#license",
            terms_checked=CHECKED,
            reliability=0.75,
            notes=(
                "Community-maintained fixtures and results with full club names. Top 9 European leagues, "
                "English League One/Two, MLS, Champions League (2024-25), World Cup 2026. "
                "Kick-off times are local; no odds or stats. Fully independent of football-data.co.uk. "
                "Measured (Step 2): 100% score agreement with football-data.co.uk in the top divisions, but its "
                "2025-26 League One/Two files are faulty (276 wrong-year dates, 11-12% scores disagree, times 1 h off) "
                "and it lags: 31-50% of current-season results older than 3 days are missing."
            ),
            implemented=True,
        ),
        SourceSpec(
            name="football_data_org",
            title="football-data.org API v4 (free tier)",
            homepage="https://www.football-data.org/",
            provides=(RESULTS, STANDINGS, SCHEDULE),
            sports=("football",),
            cost="free tier (12 competitions, delayed scores); paid from EUR 12/month",
            rate_limit="10 calls/minute on the free tier",
            min_interval_s=6.5,
            terms=(
                "Terms and Conditions (about page): one API key per application, fair use, keys must "
                "not be committed to open-source repositories, and the app must show the attribution "
                "'Football data provided by the Football-Data.org API'. No ban on apps or commercial use found."
            ),
            terms_status=PERMITTED_ATTRIBUTION,
            terms_url="https://www.football-data.org/about",
            terms_checked=CHECKED,
            reliability=0.95,
            key_env="FOOTBALL_DATA_ORG_KEY",
            attribution="Football data provided by the Football-Data.org API",
            notes=("UTC kick-off times and official match status. Needs a free sign-up (you). The live leagues server "
                   "(supabase/functions/alerts) uses the same key for full-time results: at most one call per 5-minute run, "
                   "only when a result is due; the app shows the attribution in Settings."),
            implemented=True,
        ),
        SourceSpec(
            name="the_odds_api",
            title="The Odds API v4 (free Starter plan)",
            homepage="https://the-odds-api.com/",
            provides=(ODDS_LIVE, RESULTS),
            sports=("football", "basketball", "american-football", "hockey", "baseball"),
            cost="free Starter plan: 500 credits/month; paid from USD 30/month (historical odds are paid)",
            rate_limit="credit-based quota; we stop when the remaining-credits header falls below a reserve",
            min_interval_s=1.0,
            terms=(
                "Explicitly allows storing the data indefinitely, showing it in a mobile app (including "
                "commercially), deriving values from it, and training statistical/ML models. Forbids "
                "reselling or redistributing it as a raw data feed or API."
            ),
            terms_status=PERMITTED,
            terms_url="https://the-odds-api.com/terms-and-conditions.html",
            terms_checked=CHECKED,
            reliability=0.9,
            key_env="THE_ODDS_API_KEY",
            notes=(
                "Pre-match odds from many bookmakers, fetched only for football matches kicking off in the next "
                "20-65 minutes by the pre-kick-off job (mkdata.prekick, .github/workflows/prekick-odds.yml), "
                "one call per competition, capped at 450 credits a month with 50 kept in reserve (Step 13). "
                "The 6-hourly run never calls it and does not hold the key. The key travels in the query string, "
                "so it is only ever used server-side and redacted from every URL, error and log line; raw prices are "
                "stored but never published (only the predictions derived from them, and which bookmaker and when). "
                "Needs a free sign-up (you)."
            ),
            implemented=True,
            limits={"credit_reserve": 50,
                    "on_demand": "called only by the pre-kick-off job (prekick-odds.yml): see odds_api_credits"},
        ),
        SourceSpec(
            name="balldontlie",
            title="BALLDONTLIE NBA API (free tier)",
            homepage="https://www.balldontlie.io/",
            provides=(RESULTS, SCHEDULE),
            sports=("basketball",),
            cost="free: 5 requests/minute, basic data; box scores/advanced stats from USD 9.99/month",
            rate_limit="5 requests/minute on the free tier",
            min_interval_s=12.5,
            terms=(
                "Allows any lawful personal or commercial use, including paid apps and analytics, with no "
                "credit required. Forbids offering a substitute sports-data API, evading rate limits, and "
                "using the data to accept, grade or settle wagers without verification."
            ),
            terms_status=PERMITTED,
            terms_url="https://www.balldontlie.io/terms",
            terms_checked=CHECKED,
            reliability=0.85,
            key_env="BALLDONTLIE_API_KEY",
            notes="Second independent NBA results/schedule source. Needs a free sign-up (you).",
            implemented=True,
        ),
        SourceSpec(
            name="jolpica",
            title="Jolpica-F1 API (successor to the Ergast F1 API)",
            homepage="https://github.com/jolpica/jolpica-f1",
            provides=(RESULTS, SCHEDULE),
            sports=("formula1",),
            cost="free, no sign-up",
            rate_limit="4 requests/second burst, 500/hour sustained (unauthenticated); we wait 1 s and cache",
            min_interval_s=1.0,
            terms=(
                "TERMS.md (updated 5 Dec 2026): 'The data is licensed under Creative Commons "
                "Attribution-NonCommercial-ShareAlike 4.0' and 'The API is freely available for non-commercial "
                "use'; reselling the data needs a commercial licence; a custom User-Agent is required. robots.txt "
                "allows all agents except named AI-training crawlers (Content-Signal ai-train=no)."
            ),
            terms_status=PERMITTED_ATTRIBUTION,
            terms_url="https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md",
            terms_checked="2026-12-21",
            reliability=0.9,
            attribution="F1 data: Jolpica-F1 (CC BY-NC-SA 4.0)",
            notes=(
                "Race, qualifying and sprint results since 1950 and the season calendar. Used for the F1 win and "
                "podium chances (mkmodel/f1.py). MK Sports is free and non-commercial; the published f1.json is "
                "shared under the same licence."
            ),
            implemented=True,
        ),
        SourceSpec(
            name="cricsheet",
            title="Cricsheet (cricket match data)",
            homepage="https://cricsheet.org",
            provides=(RESULTS,),
            sports=("cricket",),
            cost="free, no sign-up",
            rate_limit="none published; we download one zip at most every 12 hours (the full archive only once)",
            min_interval_s=5.0,
            terms=(
                "Licensing page (read 21 Dec 2026): 'Most of the data is covered by the Open Data Commons Attribution "
                "License, whereas the XML match data alone is available under the Creative Commons Attribution 4.0 "
                "International License.' Summary: free to copy, distribute, use and adapt the data, and to produce "
                "works from it, as long as any public use attributes it and makes the licence clear. robots.txt "
                "allows /downloads/."
            ),
            terms_status=PERMITTED_ATTRIBUTION,
            terms_url="https://cricsheet.org/licensing/",
            terms_checked="2026-12-21",
            reliability=0.9,
            attribution="Cricket data: Cricsheet (cricsheet.org), Open Data Commons Attribution License",
            notes=(
                "Results of about 23,600 international and major league matches since 2005 (JSON). Used for the "
                "cricket ratings and win chances (mkmodel/cricket.py); only a compact list of results is kept, "
                "never the ball-by-ball data."
            ),
            implemented=True,
        ),
        SourceSpec(
            name="internal_elo",
            title="Our own Elo ratings (computed in mkdata.ratings)",
            homepage="",
            provides=(RATINGS,),
            sports=("football", "basketball", "american-football", "hockey", "baseball"),
            cost="free (computed from permitted results)",
            rate_limit="n/a",
            terms="Derived from permitted sources only.",
            terms_status=PERMITTED,
            terms_url="",
            terms_checked=CHECKED,
            reliability=0.8,
            implemented=True,
        ),
        SourceSpec(
            name="clubelo",
            title="ClubElo API",
            homepage="http://clubelo.com/API",
            provides=(RATINGS,),
            sports=("football",),
            cost="free, no sign-up",
            rate_limit="none published",
            min_interval_s=2.0,
            terms=(
                "Not verified: clubelo.com and api.clubelo.com could not be reached from this environment "
                "(connection reset at the network edge, 6 Nov 2026), so neither the site nor its terms "
                "could be read."
            ),
            terms_status=UNVERIFIED,
            terms_url="http://clubelo.com/",
            terms_checked=CHECKED,
            reliability=0.85,
            notes="Adapter is written and tested offline; it stays off until the terms are read and the host answers.",
            implemented=True,
        ),
        SourceSpec(
            name="espn",
            title="ESPN site/core/web APIs (undocumented)",
            homepage="https://www.espn.com/",
            provides=(RESULTS, STANDINGS, ADV_STATS, LINEUPS, ODDS_HIST, ODDS_LIVE),
            sports=("football", "basketball", "american-football", "hockey", "baseball"),
            cost="free, undocumented",
            rate_limit="none published",
            terms=(
                "Disney Terms of Use (which cover ESPN) forbid, without written permission: commercial or "
                "business use or building a business on Disney products (B.viii) and accessing, copying or "
                "extracting them 'using a robot, spider, script, or other automated means', including for "
                "data mining or 'compiling, building, creating or contributing to any collection of data, "
                "data set or database' (B.x). www.espn.com/robots.txt also blocks AI crawlers outright."
            ),
            terms_status=RESTRICTED,
            terms_url="https://disneytermsofuse.com/english/",
            terms_checked=CHECKED,
            reliability=0.8,
            notes=(
                "The current app (1.4.1) reads ESPN directly on each phone, and the Step 1 audit downloaded "
                "ESPN history. The pipeline does not fetch ESPN. Keeping, licensing or replacing ESPN in the "
                "app is the owner's decision."
            ),
            implemented=False,
        ),
        SourceSpec(
            name="wikidata",
            title="Wikidata (query service)",
            homepage="https://www.wikidata.org/",
            provides=(PHOTOS,),
            sports=("football",),
            cost="free, no key",
            rate_limit="1 query a minute at times (outage rule, Nov 2026); robot policy",
            terms=(
                "Structured data is CC0 (public domain). Wikimedia's robot policy asks bots for a User-Agent with "
                "contact details, to honour Retry-After on a 429, and to keep request rates low; the query service "
                "currently limits clients to one request a minute."
            ),
            terms_status=PERMITTED,
            terms_url="https://wikitech.wikimedia.org/wiki/Robot_policy",
            terms_checked="2026-11-24",
            reliability=0.7,
            min_interval_s=61.0,
            notes=(
                "Player photos and player facts. Photos (mkdata/photos.py): footballers' dates of birth, photos (P18) and ESPN FC "
                "IDs (P3681). Facts (mkdata/wikifacts.py, since 2.4): height (P2048), place of birth (P19) and senior clubs and "
                "national team (P54 with start, end and loan qualifiers), cleaned before publishing and credited on the player "
                "page. Club memberships are often out of date, so they are never used for matching, and captain statements "
                "(P634) were checked and rejected as too stale to show."
            ),
            implemented=True,
        ),
        SourceSpec(
            name="wikimedia_commons",
            title="Wikimedia Commons (photos)",
            homepage="https://commons.wikimedia.org/",
            provides=(PHOTOS,),
            sports=("football",),
            cost="free, no key",
            rate_limit="robot policy: Action API 1 at a time, under 5/s; media 2 at a time, 25 Mbps, standard thumbnail sizes",
            terms=(
                "Every file carries its own licence. The job reads each photo's licence, author and licence URL from "
                "the Commons API and uses only CC0, public domain, CC BY and CC BY-SA files. The author, licence and "
                "source are credited in the app and on photo-credits.html. Crops of CC BY-SA photos are shared under "
                "the same licence. Access follows Wikimedia's robot policy."
            ),
            terms_status=PERMITTED_ATTRIBUTION,
            terms_url="https://wikitech.wikimedia.org/wiki/Robot_policy",
            terms_checked="2026-11-24",
            reliability=0.7,
            min_interval_s=5.0,
            attribution="Photo: <author>, <licence>, via Wikimedia Commons",
            notes="Face crops (160 px) are re-hosted on GitHub Pages so phones never hit Wikimedia's servers.",
            implemented=True,
        ),
        SourceSpec(
            name="nba_com",
            title="NBA.com stats and injury report",
            homepage="https://www.nba.com/stats",
            provides=(ADV_STATS, LINEUPS),
            sports=("basketball",),
            cost="free, undocumented",
            rate_limit="n/a",
            terms=(
                "NBA.com Terms of Use, 'NBA Statistics': only for news reporting or private non-commercial "
                "use; not 'in connection with any gambling activity', 'any fantasy game or other commercial "
                "product or service', or a regularly updated statistics database. robots.txt disallows /api/*."
            ),
            terms_status=RESTRICTED,
            terms_url="https://www.nba.com/termsofuse",
            terms_checked=CHECKED,
            reliability=0.95,
            notes="A prediction app with a pick game falls inside the prohibited uses. Not used.",
        ),
        SourceSpec(
            name="understat",
            title="Understat (football xG)",
            homepage="https://understat.com/",
            provides=(ADV_STATS,),
            sports=("football",),
            cost="free website",
            rate_limit="n/a",
            terms="Site offline when checked ('We will come back soon'); no robots.txt or terms available.",
            terms_status=EXCLUDED,
            terms_url="https://understat.com/",
            terms_checked=CHECKED,
            reliability=0.0,
            notes="Not live. Re-check later; it has no official API.",
        ),
        SourceSpec(
            name="fbref",
            title="FBref",
            homepage="https://fbref.com/",
            provides=(ADV_STATS,),
            sports=("football",),
            cost="free website",
            rate_limit="n/a",
            terms="Excluded by the brief: FBref no longer carries Opta advanced stats, so it is not used for xG.",
            terms_status=EXCLUDED,
            terms_url="",
            terms_checked=CHECKED,
            reliability=0.0,
        ),
        SourceSpec(
            name="api_football",
            title="API-Football (api-sports.io)",
            homepage="https://www.api-football.com/",
            provides=(RESULTS, LINEUPS, ADV_STATS, ODDS_LIVE),
            sports=("football",),
            cost="free tier advertised (100 requests/day); not confirmed",
            rate_limit="not confirmed",
            terms="Not verified: the terms and pricing pages returned HTTP 403 (bot protection) from this environment.",
            terms_status=UNVERIFIED,
            terms_url="https://www.api-football.com/terms",
            terms_checked=CHECKED,
            reliability=0.0,
            notes="The only candidate found for free football lineups/injuries. Needs a manual terms check before any sign-up.",
        ),
        SourceSpec(
            name="sportmonks",
            title="Sportmonks Football API",
            homepage="https://www.sportmonks.com/football-api/",
            provides=(PROFILES, LINEUPS, ADV_STATS, RESULTS, STANDINGS),
            sports=("football",),
            cost="free plan; Starter EUR 29/month (5 leagues), Growth EUR 99/month (30 leagues), Pro EUR 249/month (120 leagues); 20% less paid yearly; prices exclude VAT",
            rate_limit="2,000-3,000 calls per entity per hour, by plan",
            terms=(
                "General Terms art. 6: \"Reproduction, transfer, distribution, or storage of Sportmonks' services or data is "
                "prohibited without prior written consent\", including making the data available to third parties through any "
                "technical interface, platform or distribution method. Art. 5: use for a single domain only; reselling needs "
                "consent. Profile pictures and logos are not Sportmonks' to license: the user must arrange the rights."
            ),
            terms_status=RESTRICTED,
            terms_url="https://www.sportmonks.com/terms-of-service/",
            terms_checked="2026-12-03",
            reliability=0.0,
            notes=(
                "Player profiles (height, position, career, season stats) are in every plan. Our design stores derived data "
                "and publishes it as files on GitHub Pages for the app and web app, which art. 6 forbids without written "
                "consent; usable only if Sportmonks agrees to that in writing. Its player photos could not be used either way."
            ),
        ),
    ]
}


def usable_sources(category: str, sport: str) -> list[SourceSpec]:
    """Sources for a category/sport in conflict-rule priority order (most reliable first)."""
    out = [s for s in REGISTRY.values() if category in s.provides and sport in s.sports and s.usable()[0]]
    return sorted(out, key=lambda s: -s.reliability)
