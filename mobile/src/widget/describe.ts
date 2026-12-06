/**
 * What TalkBack reads for the "My team" widget: one sentence instead of the separate pieces (crests, codes, the
 * clock). Kept apart from the widget primitives so it can be tested in Node.
 */
import type { Result, WidgetState } from './data';

const RESULT: Record<Result, string> = { W: 'won', D: 'drew', L: 'lost' };
const name = (t: { name: string; code: string }) => t.name || t.code;
/** "63'" → "63 minutes", "HT" → "half time", "90'+3'" → "90 minutes plus 3" */
export function spokenClock(clock: string): string {
  const c = clock.trim();
  if (/^HT$/i.test(c) || /half ?time/i.test(c)) return 'half time';
  if (/^FT$/i.test(c)) return 'full time';
  const m = /^(\d+)'?\s*\+\s*(\d+)'?$/.exec(c);
  if (m) return `${m[1]} minutes plus ${m[2]}`;
  const n = /^(\d+)'$/.exec(c);
  return n ? `${n[1]} minutes` : c;
}

export function describeWidget(s: WidgetState): string {
  if (s.kind === 'none') {
    if (s.reason === 'no_team') return 'MK Sports widget. No team chosen. Tap to choose your team.';
    if (s.reason === 'unsupported') return "MK Sports widget. Your team's matches can't be shown here yet. Tap to open MK Sports.";
    return "MK Sports widget. Couldn't load your team's matches. Tap to try again.";
  }
  const teams = `${name(s.home)} v ${name(s.away)}`;
  const score = `${name(s.home)} ${s.home.score ?? 0}, ${name(s.away)} ${s.away.score ?? 0}`;
  if (s.kind === 'live') return `Live, ${spokenClock(s.when)}: ${score}. ${s.competition}. Tap for the live match centre.`;
  if (s.kind === 'last') {
    const fav = s.home.fav ? s.home : s.away.fav ? s.away : null;
    const res = fav && s.result ? ` ${name(fav)} ${RESULT[s.result]}.` : '';
    return `Full time: ${score}.${res} ${s.competition}. Tap for the match report.`;
  }
  const when = [s.day ?? s.when, s.time ? `at ${s.time}` : 'time to be confirmed'].join(' ');
  const parts = [`Next match: ${teams}, ${when}. ${s.competition}.`];
  if (s.ai) parts.push(s.ai.text === 'Draw' ? `The AI expects a draw, ${s.ai.pct}%.` : `The AI picks ${s.ai.team ?? s.ai.text.replace(/ win$/, '')} to win, ${s.ai.pct}%.`);
  if (s.last) parts.push(`Last match: ${s.last.spoken ?? s.last.text}${s.last.result ? `, ${RESULT[s.last.result]}` : ''}.`);
  parts.push('Tap to open the match.');
  return parts.join(' ');
}
