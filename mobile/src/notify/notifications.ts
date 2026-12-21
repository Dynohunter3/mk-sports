/**
 * Notifications, all generated on the phone (no push server), for the matches in watching.ts (My team, teams you
 * follow, matches with the bell on, matches you've picked):
 *  - Kick-off reminders: scheduled locally 30 minutes before. They fire on time even if the app is closed.
 *  - Kick-off: scheduled for the exact kick-off time (an exact alarm), like the reminders.
 *  - Goals and full time: found by checking the live data. While one of your matches is on, live
 *    tracking (live.ts, a foreground service with a live-score notification) checks every 30 seconds.
 *    On Android a kick-off wake-up (an exact alarm two minutes before, wakeup.ts) starts it even when the app
 *    is closed. Otherwise every minute while the app is open and about every 15 minutes in the background
 *    (Android decides that timing and may wait longer in battery saver).
 *  - Pick results: when a pick is settled (won / lost, with points).
 *  - New version (Android): once per release, from the same background check, unless turned off in Settings.
 *    Then the check runs about every 2 hours even with every match alert off; it only fetches a small file
 *    from GitHub Pages, at most every 3 hours (data/update.ts).
 */
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import Constants from 'expo-constants';

import * as espn from '@/data/espn';
import * as game from '@/data/game';
import * as pleagues from '@/data/pleagues';
import * as survivor from '@/data/survivor';
import { readKV, writeKV } from '@/data/kv';
import { LEAGUE_BY_SLUG } from '@/data/leagues';
import { checkForUpdate, NOTIFIED_KEY, updateNotice } from '@/data/update';
import { readJSON, writeJSON } from '@/lib/storage';
import type { Prefs } from '@/state/prefs';

import { diffMatches, IOS_SCHEDULE_BUDGET, reminders, Seen, shareReminderAt, soonestWithin, survivorReminderAt, wakeupTimes } from './alerts';
import { setWakeups, WAKEUPS_SUPPORTED } from './wakeup';
import { watchList } from './watching';

export const ALERT_TASK = 'mk-sports-alerts';
export const NOTIFY_SUPPORTED = Platform.OS === 'android' || Platform.OS === 'ios';
const DAY = 86_400_000;
const SEEN_KEY = 'notify:seen:v1';
const SENT_KEY = 'notify:sent:v1';
const PICKS_KEY = 'notify:picks:v1';

export type NotifyPrefs = { matchAlerts: boolean; reminders: boolean; pickResults: boolean; liveTracking?: boolean; updates?: boolean };

/** Watched matches that are live or about to start (for live tracking), from the latest check. */
export type LiveMatch = { id: string; home: string; away: string; hs: number | null; as: number | null; clock: string | null; status: string };
let live: { matches: LiveMatch[]; at: number } = { matches: [], at: 0 };
export const liveState = () => live;
export const anyOn = (n?: Partial<NotifyPrefs> | null) => !!(n && (n.matchAlerts || n.reminders || n.pickResults));
/** "New version" alerts: Android only (the app is installed from the download page), on unless turned off. */
export const UPDATE_ALERTS_SUPPORTED = Platform.OS === 'android';
export const updatesOn = (n?: Partial<NotifyPrefs> | null) => UPDATE_ALERTS_SUPPORTED && n?.updates !== false;

if (NOTIFY_SUPPORTED) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

export async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('match', { name: 'Goals & results', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200], lightColor: '#2CF59A' });
  await Notifications.setNotificationChannelAsync('reminders', { name: 'Kick-off reminders', importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationChannelAsync('picks', { name: 'Pick results', importance: Notifications.AndroidImportance.DEFAULT });
  // sent by MK Sports' server for live leagues: overtakes, weekly awards, pick reminders
  await Notifications.setNotificationChannelAsync('league', { name: "Friends' leagues", importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationChannelAsync('updates', { name: 'App updates', importance: Notifications.AndroidImportance.DEFAULT });
}

export async function requestPermission(): Promise<boolean> {
  if (!NOTIFY_SUPPORTED) return false;
  await ensureChannels();
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Are notifications allowed for MK Sports (without asking)? */
export async function notificationsAllowed(): Promise<boolean> {
  if (!NOTIFY_SUPPORTED) return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

async function show(id: string, title: string, body: string, matchId: string | null, channel: 'match' | 'picks') {
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title, body, data: matchId ? { matchId } : {}, sound: 'default' },
    trigger: Platform.OS === 'android' ? { channelId: channel } : null,
  });
}

/** An alert now that opens a screen of the app when tapped (the closed-app test). */
export async function showNow(id: string, title: string, body: string, url: string) {
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title, body, data: { url }, sound: 'default' },
    trigger: Platform.OS === 'android' ? { channelId: 'match' } : null,
  });
}

let running: Promise<number> | null = null;

/** One pass: deliver new alerts, refresh the scheduled ones. Returns how many alerts were sent.
 * `fresh`: live tracking (data at most ~15 s old instead of a minute). */
export function runAlertCheck(fresh = false): Promise<number> {
  if (!running) running = check(fresh).finally(() => (running = null));
  return running;
}

/** Keep the scheduled notifications with this prefix exactly matching `want` (exact alarms). `prune` false: when
 * some data didn't load, add and update only, so being offline doesn't cancel alerts that are still wanted. */
async function syncScheduled(
  prefix: string,
  all: { id: string; matchId: string; at: number; title: string; body: string; url?: string }[],
  channel: 'match' | 'reminders',
  prune = true,
  alarmClock = false,
) {
  // alarm-clock delivery (Android): never held back for battery saving; the status bar may show an alarm icon
  const delivery = Platform.OS === 'android' && alarmClock ? 'alarmClock' : undefined;
  const want = Platform.OS === 'ios' ? soonestWithin(all, IOS_SCHEDULE_BUDGET[prefix] ?? 10) : all;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const have = new Map(scheduled.filter((x) => x.identifier.startsWith(prefix)).map((x) => [x.identifier, x]));
  for (const r of want) {
    const prev = have.get(r.id);
    have.delete(r.id);
    const prevData = prev?.content.data as { at?: number; delivery?: string } | undefined;
    if (prev && prevData?.at === r.at && prev.content.body === r.body && prevData?.delivery === delivery) continue; // already right
    if (prev) await Notifications.cancelScheduledNotificationAsync(r.id);
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { matchId: r.matchId, at: r.at, ...(r.url ? { url: r.url } : {}), ...(delivery ? { delivery } : {}) }, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(r.at), ...(Platform.OS === 'android' ? { channelId: channel } : {}), ...(delivery ? { delivery } : {}) },
    });
  }
  if (prune) for (const id of have.keys()) await Notifications.cancelScheduledNotificationAsync(id); // no longer wanted
}

async function check(fresh = false): Promise<number> {
  if (!NOTIFY_SUPPORTED) return 0;
  const prefs = await readJSON<Prefs>('prefs:v2');
  const n = prefs?.notify;
  if (!anyOn(n)) {
    setWakeups([]);
    return 0;
  }
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) {
    setWakeups([]);
    return 0;
  }
  const st = await game.loadGame();
  const picks = Object.values(st.picks);
  // My team, the teams you follow, matches with the bell on and matches you've picked
  const { leagues, watched } = watchList(prefs!, Object.keys(st.picks), picks.filter((p) => p.status === 'pending').map((p) => p.league));
  const now = Date.now();
  // live tracking wants fresh data only where a watched match is on or about to start: with several teams
  // followed, the other competitions are checked less often (the 15-minute background check is unchanged)
  const hot = new Set(live.matches.map((m) => m.id.split('~')[0]));
  const ttl = (slug: string) => (!fresh ? 60 : hot.has(slug) || !live.at ? 15 : 120);
  const res = await Promise.allSettled([...leagues].filter((l) => LEAGUE_BY_SLUG[l]?.format === 'match').map((slug) => espn.scoreboard(slug, new Date(now - 1.5 * DAY), new Date(now + 8 * DAY), ttl(slug))));
  const events = [...new Map(res.flatMap((r) => (r.status === 'fulfilled' ? r.value.events : [])).map((e) => [e.id, e])).values()];
  // every competition loaded: what isn't in the data any more can be cancelled (otherwise keep it)
  const complete = res.every((r) => r.status === 'fulfilled');
  const sent = new Set((await readJSON<string[]>(SENT_KEY)) ?? []);
  let count = 0;
  // what live tracking follows: watched matches that are live, or kick off within 15 minutes
  if (res.some((r) => r.status === 'fulfilled')) {
    live = {
      at: now,
      matches: events
        .filter((ev) => watched(ev) && (ev.status === 'live' || (ev.status === 'scheduled' && Date.parse(ev.start) - now < 15 * 60_000 && now - Date.parse(ev.start) < 3 * 3600_000)))
        .map((ev) => ({ id: ev.id, home: ev.home.short, away: ev.away.short, hs: ev.homeScore, as: ev.awayScore, clock: ev.clock, status: ev.status })),
    };
  }

  const tracking = WAKEUPS_SUPPORTED && n!.liveTracking !== false;
  if (n!.matchAlerts) {
    // kick-off alerts are scheduled for the exact kick-off time (an exact alarm), so they never wait
    // for a background check; the checked kick-off alert is then skipped as already sent
    const kick = events
      .filter((ev) => ev.status === 'scheduled' && watched(ev) && Date.parse(ev.start) > now + 60_000 && Date.parse(ev.start) < now + 8 * DAY)
      .map((ev) => {
        const p = st.picks[ev.id];
        const yours = p ? (p.pick === 'draw' ? 'Draw' : p.pick === 'home' ? p.homeName : p.awayName) : null;
        return {
          id: `ko:${ev.id}`,
          matchId: ev.id,
          at: Date.parse(ev.start),
          title: `Kick-off: ${ev.home.short} v ${ev.away.short}`,
          body: `${LEAGUE_BY_SLUG[ev.league]?.shortName ?? ev.league} · ${yours ? `your pick: ${yours} · ` : ''}${tracking ? 'goal and full-time alerts follow' : 'open for live tracking'}`,
        };
      });
    // alarm-clock delivery: some phones held back ordinary exact alarms until the app was opened
    await syncScheduled('ko:', kick, 'match', complete, true);
    for (const k of kick) sent.add(`${k.matchId}:ko`);
    // Android: wake live tracking just before each kick-off, so goals and full time arrive within about 30 seconds
    // even when the app hasn't been opened (modules/kickoff-wakeup). When a competition didn't load, keep the
    // wake-ups already set (they may be for its matches) and add the new ones.
    if (tracking) setWakeups(wakeupTimes(events, watched, now), !complete);
    else setWakeups([]);
  } else {
    await syncScheduled('ko:', [], 'match');
    setWakeups([]);
  }

  if (n!.matchAlerts) {
    const seen = (await readJSON<Record<string, Seen>>(SEEN_KEY)) ?? {};
    const { alerts, next } = diffMatches(seen, events, watched, now);
    await writeJSON(SEEN_KEY, next);
    for (const a of alerts) {
      if (sent.has(a.id)) continue;
      await show(a.id, a.title, a.body, a.matchId, 'match');
      sent.add(a.id);
      count += 1;
    }
  }

  if (n!.pickResults) {
    await game.settle(events); // settles picks whose matches finished (idempotent)
    const last = (await readJSON<Record<string, string>>(PICKS_KEY)) ?? {};
    const nowStatus: Record<string, string> = {};
    for (const p of Object.values(game.gameState()?.picks ?? st.picks)) {
      nowStatus[p.matchId] = p.status;
      const before = last[p.matchId];
      if (before === 'pending' && (p.status === 'won' || p.status === 'lost')) {
        const id = `${p.matchId}:pick`;
        if (sent.has(id)) continue;
        const score = p.final_score ? ` ${p.homeName} ${p.final_score[0]}-${p.final_score[1]} ${p.awayName}` : '';
        await show(id, p.status === 'won' ? `Your pick won · +${p.points} points` : 'Your pick lost this time', `${score.trim()}${score ? ' · ' : ''}see My points for your streak`, p.matchId, 'picks');
        sent.add(id);
        count += 1;
      }
    }
    await writeJSON(PICKS_KEY, nowStatus);
  }

  if (n!.reminders) {
    const pickFor = (id: string) => {
      const p = st.picks[id];
      if (!p) return null;
      return p.pick === 'draw' ? 'Draw' : `${p.pick === 'home' ? p.homeName : p.awayName}${p.home_score !== null && p.away_score !== null ? ` ${p.home_score}-${p.away_score}` : ''}`;
    };
    await syncScheduled('kick:', reminders(events, watched, pickFor, 30, now), 'reminders', complete);
  } else {
    await syncScheduled('kick:', [], 'reminders');
  }
  // private leagues: tables change only when members share, so after the last match you picked this week, remind
  await syncScheduled('plshare:', n?.pickResults ? await leagueShareReminder(picks, now) : [], 'reminders');
  // Survivor: a run that's still in needs this week's team
  await syncScheduled('svpick:', n?.reminders || n?.pickResults ? survivorReminder(now) : [], 'reminders');
  await writeJSON(SENT_KEY, [...sent].slice(-300));
  return count;
}

async function leagueShareReminder(picks: game.LocalPick[], now: number) {
  const ls = await pleagues.leagues().catch(() => []);
  if (!ls.length) return [];
  const at = shareReminderAt(picks, now);
  if (at === null) return [];
  const name = ls.length === 1 ? ls[0].name : `your ${ls.length} leagues`;
  return [{ id: `plshare:${game.weekKey(new Date(now))}`, matchId: '', at, url: '/private-leagues', title: 'Update your league table 🏆', body: `Your picks this week are in. Tables only change when members share: tap Share & update in ${name}.` }];
}

function survivorReminder(now: number) {
  const s = survivor.summary(game.gameState()?.survivor ?? survivor.emptySurvivor(), now);
  const at = survivorReminderAt(s.alive, !!s.this_week, now);
  if (at === null || !s.run) return [];
  return [{ id: `svpick:${s.week}`, matchId: '', at, url: '/survivor', title: `Survivor: you need a team 🛡️`, body: `You've survived ${s.run.weeks} week${s.run.weeks === 1 ? '' : 's'}. Pick this week's team before Sunday's last match, or your run ends.` }];
}

/** Post the "new version" alert if a newer release is out and it hasn't been posted for that version yet.
 * Never asks for permission (it runs in the background); without it, the card on Home still offers the update. */
export async function runUpdateCheck(): Promise<boolean> {
  if (!UPDATE_ALERTS_SUPPORTED) return false;
  const prefs = await readJSON<Prefs>('prefs:v2');
  if (!updatesOn(prefs?.notify)) return false;
  if (!(await Notifications.getPermissionsAsync()).granted) return false;
  const state = await checkForUpdate(Constants.expoConfig?.version ?? '0.0.0');
  const notified = (await readKV<string>(NOTIFIED_KEY)) ?? null;
  // updated already: take down an alert for that version if it's still in the shade
  if (!state.available && notified) await Notifications.dismissNotificationAsync(`update:${notified}`).catch(() => undefined);
  const notice = updateNotice(state, notified);
  if (!notice) return false;
  await ensureChannels();
  // a tap opens Home, where the card has Update, Later and what's new
  await Notifications.scheduleNotificationAsync({
    identifier: notice.id,
    content: { title: notice.title, body: notice.body, data: { url: '/' }, sound: 'default' },
    trigger: { channelId: 'updates' },
  });
  await writeKV(NOTIFIED_KEY, state.latest!.version);
  return true;
}

const BG_INTERVAL_KEY = 'notify:bg-interval';

/** The background check: about every 15 minutes while any match alert is on; about every 2 hours when only
 * "new version" alerts are (Android decides the exact timing and may wait longer in battery saver). */
export async function syncBackground(on: boolean, updates = false) {
  if (!NOTIFY_SUPPORTED) return;
  const want = on ? 15 : updates ? 120 : 0;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(ALERT_TASK);
    const had = (await readJSON<number>(BG_INTERVAL_KEY)) ?? (registered ? 15 : 0);
    if (registered && (!want || had !== want)) await BackgroundTask.unregisterTaskAsync(ALERT_TASK);
    if (want && (!registered || had !== want)) await BackgroundTask.registerTaskAsync(ALERT_TASK, { minimumInterval: want });
    await writeJSON(BG_INTERVAL_KEY, want);
  } catch {
    /* background work restricted on this device: in-app checks still run */
  }
}

/** Settings > Test my alerts: one now, and one exact-scheduled a minute ahead. */
export async function sendTestAlerts(): Promise<boolean> {
  if (!(await requestPermission())) return false;
  await show(`test:${Date.now()}`, 'MK Sports alerts are working ✅', 'A second test arrives in one minute: if it is on time, kick-off alerts will be too.', null, 'match');
  await Notifications.scheduleNotificationAsync({
    identifier: `test-later:${Date.now()}`,
    content: { title: 'Right on time ⏱️', body: 'This alert was scheduled a minute ago. Kick-off reminders use the same exact timing.', sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + 60_000), ...(Platform.OS === 'android' ? { channelId: 'match' } : {}) },
  });
  return true;
}

export async function cancelAll() {
  if (!NOTIFY_SUPPORTED) return;
  setWakeups([]);
  await Notifications.cancelAllScheduledNotificationsAsync();
}
