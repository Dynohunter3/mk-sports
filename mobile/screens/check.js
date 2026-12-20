#!/usr/bin/env node
/**
 * Screen checks: opens the web build of the app in Chromium at a 360-point-wide phone size, on a made-up Premier
 * League season (screens/season.js, so no network is needed and every run sees the same data), in dark and light
 * mode, and fails when
 *  - a screen doesn't load: an error in the page, the app's "This screen hit a problem", or its expected text missing;
 *  - text is cut off by its box (names may end in "…" by design, but numbers and short labels may not), sticks out
 *    of a box that hides what overflows, is wider than the box it's in (so it runs over its neighbours), or runs off
 *    the side of the screen;
 *  - a page is wider than the screen.
 *
 *   npx expo export --platform web --output-dir dist-screens
 *   node screens/check.js dist-screens [--out screens-out] [--only match,league] [--theme dark|light]
 *
 * A screenshot of every screen and report.md go to --out (default screens-out). The web build doesn't use the
 * Android font renderer, so Android-only problems (such as the last digit of a time dropping) aren't caught here.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

const { chromium } = require('playwright');

const season = require('./season');

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const DIST = path.resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) ?? 'dist-screens');
const OUT = path.resolve(opt('out', 'screens-out'));
const ONLY = opt('only', '')
  .split(',')
  .filter(Boolean);
const THEMES = opt('theme', '') ? [opt('theme')] : ['dark', 'light'];

// the checks' "today": round 17 of the made-up season, before its late kick-offs
const NOW = new Date('2026-12-20T13:00:00Z');
const match = season.nextMatch();
const MATCH = `/match/eng.1~${match.id}`;
const [home, away] = match.competitions[0].competitors.map((c) => c.team.shortDisplayName);
const TEAM = Object.values(season.T).find((t) => t.abbreviation === 'ARS') ?? Object.values(season.T)[0];

/** Each screen: where it is, what it must show once loaded (any case), and an optional tab to tap first. */
const SCREENS = [
  { name: 'home', path: '/', expect: ['Quick Picks', 'Strongest calls'] },
  { name: 'scores', path: '/sports', expect: ['Competitions', home] },
  { name: 'match', path: MATCH, expect: [home, away, 'Recent form', 'Team comparison', 'xG against per game', 'Head to head'], height: 4600 },
  { name: 'match-upcoming', path: MATCH, tap: 'Upcoming', expect: ['matches only'], height: 4200 },
  { name: 'match-table', path: MATCH, tap: 'Table', expect: ['Pts', home] },
  { name: 'league', path: '/league/eng.1', expect: ['Premier League', 'Pts'] },
  { name: 'league-form', path: '/league/eng.1', tap: 'Form', expect: ['Last 5'] },
  { name: 'stats', path: '/stats', expect: ['Pts'] },
  { name: 'predictions', path: '/predictions', expect: ['Predictions'] },
  { name: 'team', path: `/team/football:${TEAM.id}?league=eng.1`, expect: [TEAM.shortDisplayName, 'Pts'] },
  // a full-screen card deck: checked at a phone's height
  { name: 'play', path: '/play', expect: ['Who wins?', 'free to play'], height: 780 },
  { name: 'profile', path: '/profile', expect: ['Profile'] },
  { name: 'settings', path: '/settings', expect: ['Settings', 'Light'] },
];

/** Problems looked at and accepted, as [screen, text it starts with, why]. Keep this short. */
const describe = (p) => `${p.kind}${p.text ? `: "${p.text.slice(0, 80)}"` : ''}${p.detail ? ` (${p.detail})` : ''}`;
const ACCEPTED = [];

// ---------------------------------------------------------------- a static server for the build (SPA fallback)

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.map': 'application/json' };
function serve(dir) {
  const server = http.createServer((req, res) => {
    const clean = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(dir, clean);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// ---------------------------------------------------------------- what is checked on each screen (runs in the page)

function findProblems() {
  const W = window.innerWidth;
  const out = [];
  const scrolls = (cs, axis) => /(auto|scroll)/.test(axis === 'x' ? cs.overflowX : cs.overflowY);
  const hides = (cs, axis) => /(hidden|clip)/.test(axis === 'x' ? cs.overflowX : cs.overflowY);
  const words = (el) => (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
  const pageW = document.documentElement.scrollWidth;
  if (pageW > W + 1) out.push({ kind: 'page wider than the screen', text: '', detail: `${pageW}px` });
  for (const el of document.querySelectorAll('body *')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    const text = words(el);
    if (!text) continue;
    // icons (the icon font's private-use characters, often a large watermark cropped on purpose) and anything hidden
    // from screen readers (decoration, such as the big "VS" behind a match header)
    if (/^[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\s]+$/u.test(text) || el.closest('[aria-hidden="true"]')) continue;
    // 1. cut short by its own box: one line ending in "…" (fine for a name, not for a number or a short label),
    //    several lines cut after the last one, or no "…" at all
    const oneLine = cs.textOverflow === 'ellipsis' && cs.whiteSpace.startsWith('nowrap');
    const clamped = cs.webkitLineClamp && cs.webkitLineClamp !== 'none';
    const cutX = hides(cs, 'x') && el.scrollWidth > el.clientWidth + 1;
    const cutY = hides(cs, 'y') && !oneLine && el.scrollHeight > el.clientHeight + 2;
    if (cutX || cutY) {
      const shortened = oneLine || clamped;
      const numeric = /^[\d\s:.,%+\-–'/()]+$/.test(text);
      if (!shortened) out.push({ kind: 'text cut off', text, detail: `${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}` });
      else if (numeric || text.length <= 4) out.push({ kind: 'number or short label shortened', text, detail: `needs ${el.scrollWidth}px, has ${el.clientWidth}px` });
    }
    // 2. sticking out of a box that hides what overflows (checked on each axis up to the nearest box scrolling on it)
    let doneX = false;
    let doneY = false;
    for (let a = el.parentElement; a && a !== document.body && !(doneX && doneY); a = a.parentElement) {
      const acs = getComputedStyle(a);
      const ar = a.getBoundingClientRect();
      if (ar.width < 1 || ar.height < 1) continue;
      for (const axis of ['x', 'y']) {
        if (axis === 'x' ? doneX : doneY) continue;
        if (scrolls(acs, axis)) {
          if (axis === 'x') doneX = true;
          else doneY = true;
          continue;
        }
        if (!hides(acs, axis)) continue;
        const over = axis === 'x' ? Math.max(ar.left - r.left, r.right - ar.right) : Math.max(ar.top - r.top, r.bottom - ar.bottom);
        if (over > 2) {
          out.push({ kind: 'text outside its box', text, detail: `${Math.round(over)}px (${axis === 'x' ? 'sideways' : 'up or down'})` });
          doneX = doneY = true;
        }
      }
    }
    // 3. wider than the box it's in, so it runs over what's next to it (a time too long for its slot)
    const parent = el.parentElement;
    if (!doneX && parent && !scrolls(getComputedStyle(parent), 'x')) {
      const pr = parent.getBoundingClientRect();
      const over = Math.max(pr.left - r.left, r.right - pr.right);
      if (pr.width >= 1 && over > 2 && getComputedStyle(el).position !== 'absolute')
        out.push({ kind: 'text wider than its box', text, detail: `${Math.round(over)}px over: text ${Math.round(r.width)}px at ${cs.fontSize} ${cs.fontFamily.split(',')[0]}, box ${Math.round(pr.width)}px` });
    }
    // 4. off the side of the screen, unless it's in a row that scrolls sideways
    if (!doneX && (r.right > W + 1 || r.left < -1)) out.push({ kind: 'text off the screen', text, detail: `${Math.round(r.left)} to ${Math.round(r.right)}px` });
  }
  // one entry per problem and text (the same label repeats in lists)
  const seen = new Set();
  return out.filter((p) => {
    const k = `${p.kind}|${p.text}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

// ---------------------------------------------------------------- the run

async function run() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error(`No web build in ${DIST} (npx expo export --platform web --output-dir ${path.basename(DIST)})`);
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve(DIST);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const theme of THEMES) {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem('mk.intro.seen', '1');
        } catch {}
      });
      await season.install(ctx, origin);
      const page = await ctx.newPage();
      // MK_SCREENS_CPU=4 runs the page four times slower, to see what a slow machine catches mid-load
      if (Number(process.env.MK_SCREENS_CPU) > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.MK_SCREENS_CPU) });
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e).split('\n')[0].slice(0, 200)));
      await page.clock.install({ time: NOW });
      const tap = async (text, exact = true) => {
        const el = page.getByText(text, { exact }).locator('visible=true').first();
        await el.waitFor({ timeout: 20000 });
        await el.click();
        await page.waitForTimeout(900);
      };
      const open = async (p) => {
        await page.goto(origin + p, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(1200);
      };
      // first launch: terms, two intro pages, then the feed; then the theme
      await open('/');
      for (const [t, exact] of [['Agree & get started', false], ['Continue', true], ['Continue', true], ['Show my feed', false]]) {
        await tap(t, exact).catch(() => results.push({ theme, screen: 'onboarding', problems: [{ kind: "first-launch screens changed: couldn't tap", text: t, detail: '' }] }));
      }
      if (theme === 'light') {
        await open('/settings');
        await tap('Light').catch(() => results.push({ theme, screen: 'settings', problems: [{ kind: "couldn't switch to light mode", text: 'Light', detail: '' }] }));
      }
      for (const s of SCREENS) {
        if (ONLY.length && !ONLY.includes(s.name)) continue;
        errors.length = 0;
        const problems = [];
        await page.setViewportSize({ width: 360, height: 780 });
        await open(s.path);
        if (s.tap) await tap(s.tap).catch(() => problems.push({ kind: "couldn't tap", text: s.tap, detail: '' }));
        const want = s.expect.map((x) => x.toLowerCase());
        const loaded = await page
          .waitForFunction((w) => w.every((x) => document.body.innerText.toLowerCase().includes(x)), want, { timeout: 30000, polling: 500 })
          .then(() => true)
          .catch(() => false);
        if (!loaded) {
          const body = (await page.locator('body').innerText()).toLowerCase();
          for (const x of s.expect) if (!body.includes(x.toLowerCase())) problems.push({ kind: "didn't load: missing", text: x, detail: '' });
        }
        // the whole screen at once (the app scrolls inside the page), after images and count-ups have settled
        await page.setViewportSize({ width: 360, height: s.height ?? 2000 });
        await page.waitForTimeout(1500);
        if (await page.getByText('This screen hit a problem').count()) problems.push({ kind: 'error screen', text: 'This screen hit a problem', detail: '' });
        for (const e of errors) problems.push({ kind: 'error in the page', text: e, detail: '' });
        // A slow machine can catch a card in the frame before it fits its text (FitText measures, then shrinks):
        // look again, once a second, until the problems go or stay the same for three looks in a row
        let found = await page.evaluate(findProblems);
        for (let i = 0, same = 1; found.length && same < 3 && i < 12; i++) {
          await page.waitForTimeout(1000);
          const again = await page.evaluate(findProblems);
          same = JSON.stringify(again) === JSON.stringify(found) ? same + 1 : 1;
          found = again;
        }
        problems.push(...found);
        await page.screenshot({ path: path.join(OUT, `${theme}-${s.name}.png`) });
        const kept = problems.filter((p) => !ACCEPTED.some(([screen, start]) => screen === s.name && p.text.startsWith(start)));
        results.push({ theme, screen: s.name, problems: kept });
        console.log(`${kept.length ? '✗' : '✓'} ${theme.padEnd(5)} ${s.name}${kept.length ? `: ${kept.length} problem${kept.length > 1 ? 's' : ''}` : ''}`);
        for (const p of kept) console.log(`    - ${describe(p)}`); // in the log too: the report is in the artifact
        if (kept.length)
          console.log(
            `    ${await page.evaluate(() => `window ${innerWidth}px, page ${document.documentElement.clientWidth}px; fonts: ${[...document.fonts].map((f) => `${f.family} ${f.status}`).join(', ') || 'none'}`)}`,
          );
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  const bad = results.filter((r) => r.problems.length);
  const lines = [`# Screen checks`, '', `${results.length} screens checked (${THEMES.join(' and ')} mode, 360 points wide, made-up season of ${NOW.toDateString()}); ${bad.length ? `**${bad.length} with problems**` : 'no problems'}.`, ''];
  for (const r of bad) {
    lines.push(`## ${r.screen} (${r.theme})`, '', `Screenshot: ${r.theme}-${r.screen}.png`, '');
    for (const p of r.problems) lines.push(`- ${describe(p)}`);
    lines.push('');
  }
  fs.writeFileSync(path.join(OUT, 'report.md'), lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  console.log(bad.length ? `\n${bad.length} screen${bad.length > 1 ? 's' : ''} with problems: see ${path.relative(process.cwd(), path.join(OUT, 'report.md'))}` : '\nAll screens passed.');
  process.exitCode = bad.length ? 1 : 0;
}

module.exports = { findProblems };

if (require.main === module) {
  run().catch((e) => {
    console.error(e);
    process.exitCode = 2;
  });
}
