/**
 * A made-up but self-consistent Premier League season for the screen checks (screens/check.js), built from the
 * ESPN response shapes in src/data/__fixtures__: 16 rounds played (Sundays from 30 Aug 2026), round 17 on 20 Dec 2026
 * (the checks' "today"), fixtures after that, and the table worked out from those results. Crests are drawn as
 * simple shields. The browser never reaches the internet: everything else gets an empty answer or "not found".
 */
const fs = require('fs');
const path = require('path');

const FX = path.join(__dirname, '../src/data/__fixtures__');
const SB = JSON.parse(fs.readFileSync(`${FX}/espn/scoreboard-soccer-eng.1.json`, 'utf8'));
const ST = JSON.parse(fs.readFileSync(`${FX}/espn/standings-soccer-eng.1.json`, 'utf8'));
const TEAMS_RAW = JSON.parse(fs.readFileSync(`${FX}/espn/teams-soccer-eng.1.json`, 'utf8'));
const teams = TEAMS_RAW.sports[0].leagues[0].teams.map((x) => x.team);
// strength from the real table's order
const order = ST.children[0].standings.entries.map((e) => e.team.id);
const strength = Object.fromEntries(teams.map((t) => [t.id, 1.45 - (order.indexOf(t.id) >= 0 ? order.indexOf(t.id) : 10) * 0.045]));

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261220);
const poisson = (l) => { let k = 0, p = 1; const L = Math.exp(-l); do { k++; p *= rand(); } while (p > L); return k - 1; };

// double round robin (circle method)
const ids = teams.map((t) => t.id);
const rounds = [];
let arr = ids.slice();
for (let r = 0; r < 19; r++) {
  const games = [];
  for (let i = 0; i < 10; i++) {
    const a = arr[i], b = arr[19 - i];
    games.push(r % 2 === 0 ? [a, b] : [b, a]);
  }
  rounds.push(games);
  arr = [arr[0], arr[19], ...arr.slice(1, 19)];
}
for (let r = 0; r < 19; r++) rounds.push(rounds[r].map(([a, b]) => [b, a]));

const PLAYED = 16;
const T = Object.fromEntries(teams.map((t) => [t.id, t]));
const base = SB.events[0];
const times = ['12:30', '15:00', '15:00', '15:00', '15:00', '17:30', '15:00', '15:00', '14:00', '16:30'];
function competitor(t, homeAway, score, state, winner) {
  const c = JSON.parse(JSON.stringify(base.competitions[0].competitors[homeAway === 'home' ? 0 : 1]));
  c.id = t.id; c.uid = `s:600~t:${t.id}`; c.homeAway = homeAway; c.order = homeAway === 'home' ? 0 : 1;
  c.team = { ...c.team, id: t.id, uid: `s:600~t:${t.id}`, abbreviation: t.abbreviation, displayName: t.displayName, shortDisplayName: t.shortDisplayName, name: t.name, location: t.location, color: t.color, alternateColor: t.alternateColor, logo: `https://a.espncdn.com/i/teamlogos/soccer/500/${t.id}.png` };
  if (state === 'post') { c.score = String(score); c.winner = winner; } else { c.score = '0'; c.winner = false; }
  delete c.form; delete c.statistics; delete c.leaders;
  return c;
}
const events = [];
rounds.forEach((games, r) => {
  const day = Date.parse('2026-08-30T00:00:00Z') + r * 7 * 86400000;
  games.forEach(([h, a], i) => {
    const date = new Date(day + Date.parse(`1970-01-01T${times[i]}:00Z`)).toISOString().replace(':00.000Z', 'Z');
    const played = r < PLAYED;
    const hs = played ? poisson(1.35 * strength[h] / strength[a] * 1.08) : 0;
    const as = played ? poisson(1.15 * strength[a] / strength[h]) : 0;
    const id = String(760000 + r * 10 + i);
    const e = JSON.parse(JSON.stringify(base));
    e.id = id; e.uid = `s:600~l:700~e:${id}`; e.date = date; e.name = `${T[a].displayName} at ${T[h].displayName}`; e.shortName = `${T[a].abbreviation} @ ${T[h].abbreviation}`;
    const c = e.competitions[0];
    c.id = id; c.uid = e.uid; c.date = date; c.startDate = date;
    c.status = played
      ? { clock: 5400, displayClock: "90'", period: 2, type: { id: '28', name: 'STATUS_FULL_TIME', state: 'post', completed: true, description: 'Full Time', detail: 'FT', shortDetail: 'FT' } }
      : { clock: 0, displayClock: "0'", period: 0, type: { id: '1', name: 'STATUS_SCHEDULED', state: 'pre', completed: false, description: 'Scheduled', detail: date, shortDetail: date } };
    c.competitors = [competitor(T[h], 'home', hs, played ? 'post' : 'pre', hs > as), competitor(T[a], 'away', as, played ? 'post' : 'pre', as > hs)];
    c.details = []; delete c.odds; delete c.headlines; delete c.broadcasts; delete c.geoBroadcasts;
    e.status = c.status;
    e.season = { year: 2026, type: base.season.type, slug: '2026-27-english-premier-league' };
    e._round = r + 1; e._h = h; e._a = a; e._hs = hs; e._as = as; e._played = played;
    events.push(e);
  });
});
const strip = (e) => { const { _round, _h, _a, _hs, _as, _played, ...rest } = e; return rest; };

function table() {
  const s = Object.fromEntries(ids.map((id) => [id, { id, p: 0, w: 0, d: 0, l: 0, f: 0, a: 0 }]));
  for (const e of events) if (e._played) {
    const H = s[e._h], A = s[e._a];
    H.p++; A.p++; H.f += e._hs; H.a += e._as; A.f += e._as; A.a += e._hs;
    if (e._hs > e._as) { H.w++; A.l++; } else if (e._hs < e._as) { A.w++; H.l++; } else { H.d++; A.d++; }
  }
  const rows = Object.values(s).sort((x, y) => (y.w * 3 + y.d) - (x.w * 3 + x.d) || (y.f - y.a) - (x.f - x.a) || y.f - x.f);
  const note = (rank) => rank <= 4 ? { color: '#81D6AC', description: 'Champions League', rank } : rank === 5 ? { color: '#B2D7F5', description: 'Europa League', rank } : rank === 6 ? { color: '#ABB2F2', description: 'Conference League Qualifying', rank } : rank >= 18 ? { color: '#FF7F84', description: 'Relegation', rank } : null;
  const tmpl = ST.children[0].standings.entries;
  const entries = rows.map((r, i) => {
    const old = tmpl.find((e) => e.team.id === r.id) ?? tmpl[0];
    const vals = { gamesPlayed: r.p, losses: r.l, pointDifferential: r.f - r.a, points: r.w * 3 + r.d, pointsAgainst: r.a, pointsFor: r.f, ties: r.d, wins: r.w, rank: i + 1, rankChange: 0 };
    const stats = old.stats.map((st) => (st.name in vals ? { ...st, value: vals[st.name], displayValue: st.name === 'pointDifferential' && vals[st.name] > 0 ? `+${vals[st.name]}` : String(vals[st.name]) } : st.name === 'overall' ? { ...st, displayValue: `${r.w}-${r.d}-${r.l}` } : st));
    const e = { ...old, team: { ...old.team, id: r.id, abbreviation: T[r.id].abbreviation, displayName: T[r.id].displayName, shortDisplayName: T[r.id].shortDisplayName, logos: [{ href: `https://a.espncdn.com/i/teamlogos/soccer/500/${r.id}.png`, rel: ['full', 'default'] }] }, stats };
    const n = note(i + 1);
    if (n) e.note = n; else delete e.note;
    return e;
  });
  return { ...ST, children: [{ ...ST.children[0], standings: { ...ST.children[0].standings, entries } }] };
}
const TABLE = table();

const logos = [{ href: 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png', rel: ['full', 'default'] }, { href: 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/23.png', rel: ['full', 'dark'] }];
function board(list) { return { leagues: [{ ...SB.leagues[0], logos }], events: list.map(strip) }; }
function byDates(d) {
  const day = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
  let from, to;
  if (/^\d{4}$/.test(d)) { from = Date.UTC(+d, 0, 1); to = Date.UTC(+d + 1, 0, 1); }
  else if (/^\d{6}$/.test(d)) { from = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, 1); to = Date.UTC(+d.slice(0, 4), +d.slice(4, 6), 1); }
  else if (/^\d{8}$/.test(d)) { from = day(d); to = from + 86400000; }
  else if (/^\d{8}-\d{8}$/.test(d)) { from = day(d.slice(0, 8)); to = day(d.slice(9)) + 86400000; }
  else return [];
  return events.filter((e) => Date.parse(e.date) >= from && Date.parse(e.date) < to);
}

function crest(t) {
  const c = `#${(t.color || '334155').replace('#', '')}`;
  const alt = `#${(t.alternateColor || 'ffffff').replace('#', '')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 100 100"><path d="M50 4 L90 16 L86 58 Q80 84 50 96 Q20 84 14 58 L10 16 Z" fill="${c}" stroke="${alt}" stroke-width="5"/><text x="50" y="60" font-family="Arial" font-weight="900" font-size="24" text-anchor="middle" fill="${alt}">${t.abbreviation}</text></svg>`;
}
const svgDisc = (txt, bg, fg) => `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><circle cx="250" cy="250" r="240" fill="${bg}"/><text x="250" y="305" font-family="Arial" font-weight="900" font-size="160" text-anchor="middle" fill="${fg}">${txt}</text></svg>`;

/** Made-up shots for a finished match, the same every run: each goal from close in, misses from further out. */
function shotsFor(e) {
  const c = e.competitions[0];
  if (!c.status.type.completed) return [];
  let seed = Number(e.id) % 2147483647;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const plays = [];
  for (const side of c.competitors) {
    const team = { id: side.team.id, displayName: side.team.displayName };
    const goals = Number(side.score);
    const misses = 8 + Math.floor(rnd() * 7);
    for (let i = 0; i < goals + misses; i++) {
      const goal = i < goals;
      // the older ESPN layout: x is the share of half the pitch from the goal line, y across the pitch
      const x = goal ? 0.04 + rnd() * 0.1 : 0.08 + rnd() * 0.3;
      const y = 0.5 + (rnd() - 0.5) * (goal ? 0.25 : 0.6);
      plays.push({ play: { id: `${e.id}-${side.homeAway}-${i}`, type: { type: goal ? 'goal' : 'shot-off-target' }, team, fieldPositionX: x, fieldPositionY: y, clock: { displayValue: `${5 + i * 7}'` }, participants: [] } });
    }
  }
  return plays;
}

function summaryFor(id) {
  const e = events.find((x) => x.id === id);
  if (!e) return null;
  const c = e.competitions[0];
  return {
    header: { id: e.id, competitions: [c], season: e.season, league: { slug: 'eng.1', name: 'English Premier League', abbreviation: 'Premier League' } },
    boxscore: { teams: [] }, rosters: [], keyEvents: [], commentary: shotsFor(e), gameInfo: { venue: { fullName: 'Synthetic Stadium' } }, headToHeadGames: [],
    lastFiveGames: [e._h, e._a].map((id) => ({ team: { id }, events: lastFive(id, e) })),
  };
}

/** A team's last five played matches before `e`, as ESPN lists them in a summary (oldest first). */
function lastFive(id, e) {
  return events
    .filter((x) => x._played && x._round < e._round && (x._h === id || x._a === id))
    .slice(-5)
    .map((x) => {
      const home = x._h === id;
      const [f, a] = home ? [x._hs, x._as] : [x._as, x._hs];
      const opp = T[home ? x._a : x._h];
      return { id: x.id, gameDate: x.date, atVs: home ? 'vs' : '@', homeTeamId: x._h, awayTeamId: x._a, homeTeamScore: String(x._hs), awayTeamScore: String(x._as), score: `${x._hs}-${x._as}`, gameResult: f > a ? 'W' : f < a ? 'L' : 'D', leagueName: 'English Premier League', leagueAbbreviation: 'Premier League', opponent: { id: opp.id, displayName: opp.displayName, abbreviation: opp.abbreviation } };
    });
}

/** Answers every request that leaves the app's own server (`ownOrigin`) from the made-up season. */
async function install(ctx, ownOrigin) {
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  // "not found" rather than a refused connection: the app retries failed connections with a back-off (which made
  // screens wait for many seconds here) but takes a 404 as the answer
  const notFound = (r) => json(r, { error: 'not in the test season' }, 404);
  await ctx.route(
    (url) => url.origin !== ownOrigin,
    (r) => {
      const u = new URL(r.request().url());
      const p = u.pathname;
      if (u.host === 'a.espncdn.com') {
        const svg = (b) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: b });
        if (u.href.includes('leaguelogos')) return svg(u.href.includes('500-dark') ? svgDisc('PL', '#FFFFFF', '#37003C') : svgDisc('PL', '#37003C', '#FFFFFF'));
        const m = /teamlogos\/soccer\/500(?:-dark)?\/(\d+)\.png/.exec(decodeURIComponent(u.href));
        if (m && T[m[1]]) return svg(crest(T[m[1]]));
        return svg(svgDisc('?', '#94A3B8', '#FFFFFF'));
      }
      if (u.host === 'site.api.espn.com') {
        if (p.endsWith('/soccer/eng.1/standings')) return json(r, u.searchParams.get('season') ? { ...TABLE, children: [] } : TABLE);
        if (p.endsWith('/soccer/eng.1/scoreboard')) {
          const d = u.searchParams.get('dates');
          return json(r, board(d ? byDates(d) : events.filter((e) => e._round === 17)));
        }
        if (p.endsWith('/soccer/eng.1/teams')) return json(r, TEAMS_RAW);
        if (p.endsWith('/soccer/eng.1/summary')) {
          const s = summaryFor(u.searchParams.get('event'));
          return s ? json(r, s) : notFound(r);
        }
        // other competitions: no matches (the match and team pages wait for every competition's day)
        if (p.endsWith('/scoreboard')) return json(r, { leagues: [], events: [] });
        if (p.endsWith('/news')) return json(r, { articles: [] });
      }
      return notFound(r);
    },
  );
}

/** The match the checks open: Nottingham Forest's in round 17, kicking off later on the checks' "today". */
const nextMatch = () => events.find((e) => e._round === 17 && (T[e._h].abbreviation === 'NFO' || T[e._a].abbreviation === 'NFO')) ?? events.find((e) => e._round === 17);
module.exports = { install, events, TABLE, T, nextMatch, summaryFor };
