// The words of each alert. Short: phones cut titles at about 40 characters and bodies at about two lines.
import { type Award, type Card, weeklyAwards } from './awards.ts';
import type { Final, Watched } from './fd.ts';

export type Kind = 'kickoff' | 'results' | 'league';
/** A test alert goes to every device the player turned server alerts on for, whatever the kinds. */
export type AlertKind = Kind | 'test';
export type Alert = { user_id: string; key: string; kind: AlertKind; title: string; body: string; url: string; channel: 'league' | 'match' | 'reminders' };
export type Overtake = { code: string; league: string; victim: string; rank: number; size: number; by: { name: string; avatar: string; points: number } };
export type AwardsJob = { code: string; league: string; week: string; job: string; members: (Card & { user_id: string })[] };
export type Reminder = { user_id: string; code: string; league: string; names: string[]; week: string };

const pickName = (w: Watched) => (w.pick === 'draw' ? 'Draw' : w.pick === 'home' ? w.home : w.pick === 'away' ? w.away : null);
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const listNames = (names: string[], max = 2) =>
  names.length <= 1 ? names.join('') : names.length <= max ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : `${names.slice(0, max).join(', ')} and ${names.length - max} other${names.length - max === 1 ? '' : 's'}`;

export function kickoffAlert(w: Watched, now: number): Alert {
  const min = Math.max(1, Math.round((Date.parse(w.kickoff) - now) / 60_000));
  const p = pickName(w);
  return {
    user_id: w.user_id, key: `ko:${w.match_id}`, kind: 'kickoff', channel: 'reminders', url: `/match/${w.match_id}`,
    title: `Kick-off in ${min} min ⏱️`,
    body: `${w.home} v ${w.away}${p ? ` · your pick: ${p}` : ''}`,
  };
}

export function resultAlert(w: Watched, f: Final): Alert {
  const base = { user_id: w.user_id, key: `ft:${w.match_id}`, kind: 'results' as const, channel: 'match' as const, url: `/match/${w.match_id}` };
  if (f.extraTime) return { ...base, title: `${w.home} v ${w.away} went to extra time`, body: 'Open MK Sports for the final score.' };
  const p = pickName(w);
  const outcome = f.home > f.away ? 'home' : f.home < f.away ? 'away' : 'draw';
  return {
    ...base,
    title: `Full time: ${w.home} ${f.home}–${f.away} ${w.away}`,
    body: p ? `Your pick: ${p} ${w.pick === outcome ? '✅' : '❌'}` : 'Tap for the match report.',
  };
}

/** One alert per person and league, naming everyone who passed them in this run. At most once in 6 hours per league: alert_work
 * leaves out anyone told in the last 6 hours, and the key (a 6-hour block) stops two overlapping runs both sending. */
export function overtakeAlerts(list: Overtake[], now: number): Alert[] {
  const by = new Map<string, Overtake[]>();
  for (const o of list) by.set(`${o.victim}|${o.code}`, [...(by.get(`${o.victim}|${o.code}`) ?? []), o]);
  const block = Math.floor(now / (6 * 3600_000));
  return [...by.values()].map((os) => {
    const o = os[0];
    const who = listNames(os.map((x) => `${x.by.name} ${x.by.avatar}`));
    return {
      user_id: o.victim, key: `ot:${o.code}:${block}`, kind: 'league' as const, channel: 'league' as const, url: '/private-leagues',
      title: `${who} overtook you`,
      body: `${o.league}: you're now ${ordinal(o.rank)} of ${o.size}.`,
    };
  });
}

/** Last week's awards in one league, to each member; null when there is nothing to award (no points scored). */
export function awardAlerts(job: AwardsJob): Alert[] {
  const items: Award[] = weeklyAwards(job.members, job.week);
  if (!items.length) return [];
  const line = items.map((a) => `${a.emoji} ${a.title.replace(' of the week', '')}: ${listNames(a.winners.map((w) => `${w.name} ${w.avatar}`))} (${a.detail})`).join(' · ');
  return job.members.map((m) => ({
    user_id: m.user_id, key: `aw:${job.code}:${job.week}`, kind: 'league' as const, channel: 'league' as const, url: '/private-leagues',
    title: `${job.league}: last week's awards 🏆`,
    body: line,
  }));
}

/** Friday nudge, once a week per person (the league with the most pickers is named). */
export function reminderAlerts(list: Reminder[]): Alert[] {
  const best = new Map<string, Reminder>();
  for (const r of list) if (!best.has(r.user_id) || r.names.length > best.get(r.user_id)!.names.length) best.set(r.user_id, r);
  return [...best.values()].map((r) => ({
    user_id: r.user_id, key: `pr:${r.week}`, kind: 'league' as const, channel: 'reminders' as const, url: '/',
    title: 'Weekend picks 🗳️',
    body: `${listNames(r.names)} in ${r.league} ${r.names.length === 1 ? 'has' : 'have'} made picks for the next few days. Yours?`,
  }));
}

/** "Send me a test alert" from Settings. */
export function testAlert(t: { user_id: string; key: string }): Alert {
  return {
    user_id: t.user_id, key: t.key, kind: 'test', channel: 'league', url: '/settings',
    title: 'MK Sports test alert ✅',
    body: "Server alerts reach this device. You're all set.",
  };
}
