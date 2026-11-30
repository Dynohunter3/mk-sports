/**
 * Are ESPN's feeds still in the shape the app reads? Run by hand from a developer machine before a release:
 *
 *   npm run espn-check
 *
 * It asks for one scoreboard per team sport, a few tables and team lists, and one match summary (about a dozen
 * requests), runs the app's own parsers and format checks on them (src/data/feedhealth.ts), and exits with an
 * error if anything is off. It is deliberately not scheduled on a server: the project never fetches ESPN
 * automatically (ESPN's terms); on phones, the same checks run on what each user's app receives.
 */
import { scoreboardCurrent, standings, summary, teams } from '../src/data/espn';
import { feedProblems } from '../src/data/feedhealth';

const SCOREBOARDS = ['eng.1', 'esp.1', 'uefa.champions', 'nba', 'nfl', 'nhl', 'mlb'];
const TABLES = ['eng.1', 'nba'];

(async () => {
  let reached = 0;
  const failed: string[] = [];
  const attempt = async (label: string, f: () => Promise<unknown>) => {
    try {
      await f();
      reached++;
    } catch (e) {
      failed.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  let sampleEvent: string | null = null;
  for (const slug of SCOREBOARDS)
    await attempt(`scoreboard ${slug}`, async () => {
      const sb = await scoreboardCurrent(slug, 0);
      console.log(`scoreboard ${slug.padEnd(15)} ${sb.events.length} matches`);
      sampleEvent ??= sb.events[0]?.id ?? null;
    });
  for (const slug of TABLES) {
    await attempt(`standings ${slug}`, async () => console.log(`standings  ${slug.padEnd(15)} ${(await standings(slug)).length} rows`));
    await attempt(`teams ${slug}`, async () => console.log(`teams      ${slug.padEnd(15)} ${(await teams(slug)).length} teams`));
  }
  if (sampleEvent) await attempt(`summary ${sampleEvent}`, async () => console.log(`summary    ${sampleEvent} ${(await summary(sampleEvent!, 0)).event ? 'read' : 'NOT read'}`));

  const found = feedProblems();
  for (const p of found) console.log(`PROBLEM ${p.feed} ${p.where}: ${p.detail}`);
  for (const f of failed) console.log(`UNREACHABLE ${f}`);
  console.log(found.length || failed.length ? `\n${found.length} format problem(s), ${failed.length} unreachable, ${reached} fine` : `\nAll ${reached} responses read as expected.`);
  process.exit(found.length ? 1 : 0);
})();
