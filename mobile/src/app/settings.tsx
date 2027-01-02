import Constants from 'expo-constants';
import { router } from 'expo-router';
import { ReactNode, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Share, View } from 'react-native';

import { ProfileEditor } from '@/components/profile';
import { BackupError, makeBackup, parseBackup, restoreBackup, summary as backupSummary } from '@/data/backup';
import { CONTACT } from '@/data/contact';
import { SITE } from '@/data/pleagues';
import { openUpdate, UPDATES_SUPPORTED, useUpdateState } from '@/components/update';

import { invalidate } from '@/api/cache';
import { api, API_URL } from '@/api/client';
import type { Me } from '@/api/types';
import { useAuth } from '@/auth/auth';
import { Button, Card, Icon, Row, SectionHeader, Segmented, Text, Toggle, useEndSpace } from '@/components/ui';
import { clearCrashReports, crashReportsAvailable } from '@/lib/crashReports';
import { confirm, notify } from '@/lib/dialogs';
import { askLiveConsent, LIVE_EXPLAINED } from '@/live/consent';
import { anyServerAlert, applyServerAlerts, NO_SERVER_ALERTS, pushSupport, type ServerAlertPrefs } from '@/live/push';
import * as live from '@/live/sync';
import { Crest } from '@/components/crest';
import { startLiveTracking } from '@/notify/live';
import { toggleTeam } from '@/notify/watching';
import { notificationsAllowed, NOTIFY_SUPPORTED, requestPermission, sendTestAlerts, UPDATE_ALERTS_SUPPORTED, updatesOn } from '@/notify/notifications';
import { usePrefs } from '@/state/prefs';
import { space, TAP, useTheme } from '@/theme/theme';

/** App version, and the newest release when there is one (Android: installed from the download page). */
function UpdateRow() {
  const { state, checking, check, current } = useUpdateState();
  const latest = state?.available ? state.latest : null;
  const sub = checking ? 'Checking…' : latest ? `${latest.version} is out · tap to download` : state?.checkedAt ? 'Up to date' : undefined;
  return (
    <Card style={{ marginTop: space.sm, paddingVertical: 4 }}>
      <Item icon={latest ? 'download-circle-outline' : 'update'} title={`App version ${current}`} sub={sub} onPress={() => (latest ? openUpdate(latest.apkUrl) : check(true))} />
    </Card>
  );
}

/** Teams followed with the bell on their page: every match of theirs alerts. One row that opens into the list
 * (unfollow there; add from a team's page). */
function FollowedTeams() {
  const t = useTheme();
  const { prefs, update } = usePrefs();
  const [open, setOpen] = useState(false);
  const teams = (prefs.followedTeams ?? []).filter((x) => x.id !== prefs.favoriteTeam?.id);
  if (!teams.length) {
    return <Item icon="bell-badge-outline" title="Teams you follow" sub="Use the bell on a team's page" onPress={() => router.push('/search')} />;
  }
  const count = `${teams.length} ${teams.length === 1 ? 'team' : 'teams'}`;
  return (
    <View>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Teams you follow, ${count}`}
        accessibilityHint={open ? 'Hides the list' : 'Shows the list'}
        style={({ pressed }) => pressed && { opacity: 0.7 }}
      >
        <Row style={{ minHeight: TAP + 8, paddingVertical: 6 }} gap={space.md}>
          <Icon name="bell-badge-outline" color={t.textDim} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text>Teams you follow</Text>
            <Text v="tiny" muted>
              {count}
            </Text>
          </View>
          {open ? null : (
            // a peek at who's in it: the first few crests, overlapping
            <Row gap={0} style={{ paddingLeft: 8 }}>
              {teams.slice(0, 4).map((tm, i) => (
                <View key={tm.id} style={{ marginLeft: i ? -8 : 0, width: 28, height: 28, borderRadius: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.glassBorder, alignItems: 'center', justifyContent: 'center', zIndex: 4 - i }}>
                  <Crest team={tm} size={20} />
                </View>
              ))}
              {teams.length > 4 ? (
                <Text v="tiny" muted style={{ marginLeft: 4 }}>
                  +{teams.length - 4}
                </Text>
              ) : null}
            </Row>
          )}
          <Icon name={open ? 'chevron-up' : 'chevron-down'} color={t.textDim} />
        </Row>
      </Pressable>
      {open ? (
        <View>
          {teams.map((tm) => (
            <Row key={tm.id} gap={space.md} style={{ minHeight: TAP, paddingLeft: 36 }}>
              <Crest team={tm} size={24} />
              <Pressable style={{ flex: 1, minWidth: 0 }} onPress={() => router.push(`/team/${encodeURIComponent(tm.id)}`)} accessibilityRole="link" accessibilityLabel={`Open ${tm.name}`}>
                <Text numberOfLines={1}>{tm.name}</Text>
              </Pressable>
              <Pressable
                onPress={() => update({ followedTeams: toggleTeam(prefs.followedTeams, tm) })}
                accessibilityRole="button"
                accessibilityLabel={`Stop alerts for ${tm.name}`}
                hitSlop={8}
                style={{ width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="bell-off-outline" size={20} color={t.textDim} />
              </Pressable>
            </Row>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Item({ icon, title, sub, right, onPress, danger }: { icon: string; title: string; sub?: string; right?: ReactNode; onPress?: () => void; danger?: boolean }) {
  const t = useTheme();
  const body = (
    <Row style={{ minHeight: TAP + 8, paddingVertical: 6 }} gap={space.md}>
      <Icon name={icon} color={danger ? t.loss : t.textDim} />
      <View style={{ flex: 1 }}>
        <Text color={danger ? t.loss : undefined}>{title}</Text>
        {sub ? (
          <Text v="tiny" muted>
            {sub}
          </Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-right" /> : null)}
    </Row>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.7 }}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

/** The full responsible-use note, behind the row in About (the short version is on the card). */
const RESPONSIBLE_USE =
  'MK Sports predictions come from statistical models and are for information and entertainment only. They are not betting advice and no outcome is guaranteed.\n\nThe pick game is free to play: no real-money stakes, entry fees or cash prizes. MK Sports does not show bookmaker odds; if it ever does, an 18+ age check and responsible-gambling resources will be added first.\n\nIf gambling is affecting you or someone you know, seek support from a local responsible-gambling organisation.';

const NOTIFS: { key: string; title: string; sub: string }[] = [
  { key: 'match_reminders', title: 'Match reminders', sub: 'Before your favourite teams play' },
  { key: 'pick_lock_warnings', title: 'Pick-lock warnings', sub: '30 minutes before a match you haven’t picked locks' },
  { key: 'results', title: 'Results', sub: 'When your picks are settled' },
  { key: 'leaderboard', title: 'Leaderboard changes', sub: 'When you move up or down' },
];

/** Live leagues and alerts sent by MK Sports' server (only in builds with a server configured). */
function LiveSection() {
  const { prefs, update } = usePrefs();
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const cur: ServerAlertPrefs = { ...NO_SERVER_ALERTS, ...(prefs.liveAlerts ?? {}) };
  const support = pushSupport();
  useEffect(() => {
    live.liveActive().then(setActive).catch(() => undefined);
  }, [prefs.liveAlerts, busy]);
  if (!live.liveAvailable()) return null;

  const set = async (patch: Partial<ServerAlertPrefs>) => {
    const next = { ...cur, ...patch };
    const turningOn = Object.values(patch).some(Boolean);
    if (turningOn && !(await askLiveConsent())) return;
    setBusy(true);
    try {
      const why = await applyServerAlerts(next, turningOn);
      if (why) notify('Alerts not turned on', why);
      else update({ liveAlerts: next });
    } finally {
      setBusy(false);
    }
  };
  const removeAll = async () => {
    if (!(await confirm("Delete my data from MK Sports' server?", "This removes this phone's live leagues membership, score card, alert settings and watched matches from the server. Your leagues stay on this phone as link leagues. Your picks and points on this phone are not touched.", 'Delete', true))) return;
    setBusy(true);
    try {
      await applyServerAlerts(NO_SERVER_ALERTS, false).catch(() => undefined);
      await live.deleteServerData();
      update({ liveAlerts: NO_SERVER_ALERTS });
      invalidate((k) => k.startsWith('/pleagues'));
      notify('Deleted', "Nothing about this phone is left on MK Sports' server.");
    } catch (e) {
      notify('Could not delete', e instanceof Error ? e.message : 'Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  const sendTest = async () => {
    setBusy(true);
    try {
      await live.requestTestAlert();
      notify(
        'Test alert on its way',
        `It should arrive within about 5 minutes, even with the app closed. Nothing after 10 minutes? Check that notifications are allowed for MK Sports in your ${Platform.OS === 'web' ? "phone's settings (on iPhone: Settings › Notifications › MK Sports)" : "phone's settings (Settings › Apps › MK Sports › Notifications)"}, then turn the alert off and on again here.`,
      );
    } catch (e) {
      notify('Could not send a test alert', e instanceof Error ? e.message : 'Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  const sw = (key: keyof ServerAlertPrefs, label: string) => <Toggle value={cur[key]} disabled={busy} onValueChange={(v) => set({ [key]: v })} accessibilityLabel={label} />;

  return (
    <>
      <SectionHeader title="Live leagues & server alerts" />
      <Card style={{ gap: space.sm }}>
        {support === 'add-to-home-screen' ? (
          <Text v="small" style={{ fontWeight: '700' }}>
            On iPhone, add MK Sports to your Home Screen first (Share › Add to Home Screen).
          </Text>
        ) : null}
        {support === 'ok' ? (
          <>
            <Item icon="trophy-outline" title="Friends' league alerts" right={sw('league', "Friends' league alerts")} />
            {Platform.OS === 'web' ? (
              <>
                <Item icon="alarm" title="Kick-off reminders" right={sw('kickoff', 'Server kick-off reminders')} />
                <Item icon="whistle-outline" title="Full-time results" right={sw('results', 'Server full-time results')} />
              </>
            ) : null}
            {anyServerAlert(cur) ? <Item icon="bell-ring-outline" title="Send me a test alert" onPress={busy ? undefined : sendTest} /> : null}
          </>
        ) : support === 'unsupported' ? (
          <Text v="small" dim>
            This browser can't receive alerts.
          </Text>
        ) : null}
        <Item icon="information-outline" title="What the server keeps" onPress={() => notify('Live leagues', LIVE_EXPLAINED, { icon: 'information-outline' })} />
        {active ? <Item icon="delete-outline" title="Delete my data from the server" onPress={removeAll} danger /> : null}
      </Card>
    </>
  );
}

/**
 * Where the data comes from: one short line per source (every credit stays visible, including the wording
 * Football-Data.org asks for and the data licences), and the full text under "Show details".
 */
const SOURCES: { icon: string; text: string }[] = [
  { icon: 'robot-outline', text: 'Forecasts: the MK Sports model' },
  { icon: 'access-point', text: 'Scores, stats, news and crests: ESPN' },
  { icon: 'flag-checkered', text: 'F1 data: Jolpica-F1 (CC BY-NC-SA 4.0)' },
  { icon: 'cricket', text: 'Cricket data: Cricsheet (ODC Attribution License)' },
  { icon: 'database-outline', text: 'Football history: football-data.co.uk, openfootball' },
  { icon: 'whistle-outline', text: 'Football data provided by the Football-Data.org API' },
];

function DataSources() {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      {SOURCES.map((x) => (
        <Row key={x.icon} gap={space.md} style={{ alignItems: 'flex-start' }}>
          <Icon name={x.icon} size={18} color={t.textDim} style={{ marginTop: 1 }} />
          <Text v="small" dim style={{ flex: 1 }}>
            {x.text}
          </Text>
        </Row>
      ))}
      {open ? (
        <Text v="small" dim>
          Football forecasts for 20 competitions (the Premier League, Championship, League One, League Two, LaLiga, LaLiga 2, Serie A, Serie B, Bundesliga, 2. Bundesliga, Ligue 1, Ligue 2, Eredivisie, Liga Portugal, Süper Lig, Scottish Premiership, Belgian Pro League, Greek Super League, MLS and the Champions League) come from the MK Sports model, published daily and graded after every match. F1 win and podium chances also come from the MK Sports model, built on race and qualifying results from Jolpica-F1 (CC BY-NC-SA 4.0). Cricket chances come from MK Sports ratings built on Cricsheet's match results (cricsheet.org, Open Data Commons Attribution License). Football data: football-data.co.uk and openfootball (public domain); full-time results in server alerts: Football data provided by the Football-Data.org API. Fixtures, live scores, line-ups, match and player stats, tables, team news and headlines still come from ESPN's public sports feed, as do forecasts for other competitions and sports, and team crests. xG in the match centre is MK Sports' own estimate from shot positions.
        </Text>
      ) : null}
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8} style={{ minHeight: TAP, justifyContent: 'center', alignSelf: 'flex-start' }}>
        <Text v="small" color={t.brand} style={{ fontWeight: '800' }}>
          {open ? 'Hide details' : 'Show details'}
        </Text>
      </Pressable>
    </View>
  );
}

export default function Settings() {
  const { prefs: p0, update: up0 } = usePrefs();
  const setNotify = async (patch: Partial<typeof p0.notify>) => {
    const turningOn = Object.values(patch).some(Boolean);
    if (turningOn && !(await requestPermission())) {
      const again = await confirm('Notifications are off', 'Allow notifications for MK Sports in your phone settings, then turn this on again.', 'Open settings', false, { icon: 'bell-off-outline' });
      if (again) Linking.openSettings().catch(() => undefined);
      return;
    }
    up0({ notify: { ...p0.notify, ...patch } });
  };
  // "new version" alerts are on by default but need notifications allowed: the switch shows whether they'll arrive
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    if (UPDATE_ALERTS_SUPPORTED) notificationsAllowed().then(setAllowed);
  }, [p0.notify]);
  const t = useTheme();
  const endSpace = useEndSpace();
  const { prefs, update } = usePrefs();
  const auth = useAuth();
  const me = auth.me;

  async function setNotif(key: string, value: boolean) {
    await api<Me>('/me', { method: 'PATCH', body: { notification_prefs: { [key]: value } } }).catch(() => notify('Could not save', 'Check your connection and try again.'));
    await auth.refreshMe();
  }

  async function exportData() {
    try {
      if (auth.mode !== 'device') {
        // server mode: the account's data, as before
        const json = JSON.stringify(await api<unknown>('/me/export'), null, 2);
        await Share.share({ message: json, title: 'My MK Sports data' });
        return;
      }
      const json = JSON.stringify(await makeBackup(prefs as unknown as Record<string, unknown>), null, 1);
      const name = `mk-sports-backup-${new Date().toISOString().slice(0, 10)}.json`;
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
      const { File, Paths } = await import('expo-file-system');
      const Sharing = await import('expo-sharing');
      const f = new File(Paths.cache, name);
      if (f.exists) f.delete();
      f.create();
      f.write(json);
      await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: 'Save your MK Sports backup', UTI: 'public.json' });
    } catch {
      notify('Backup failed', 'Please try again.');
    }
  }

  async function importData() {
    try {
      const DocumentPicker = await import('expo-document-picker');
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', 'application/octet-stream', '*/*'], copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets?.[0]) return;
      let text: string;
      if (Platform.OS === 'web') text = await (await fetch(res.assets[0].uri)).text();
      else {
        const { File } = await import('expo-file-system');
        text = await new File(res.assets[0].uri).text();
      }
      const b = parseBackup(text);
      const s = backupSummary(b);
      const when = s.date ? ` from ${new Date(s.date).toLocaleDateString()}` : '';
      const ok = await confirm(
        `Restore this backup${when}?`,
        `It has ${s.picks} ${s.picks === 1 ? 'pick' : 'picks'}, ${s.leagues} private ${s.leagues === 1 ? 'league' : 'leagues'}${s.settings ? ' and your settings' : ''}. It replaces what is on this phone now.`,
        'Restore',
      );
      if (!ok) return;
      const restored = await restoreBackup(b);
      if (restored) update(restored as never);
      invalidate(() => true);
      await auth.refreshMe();
      notify('Backup restored', `${s.picks} ${s.picks === 1 ? 'pick' : 'picks'} and ${s.leagues} ${s.leagues === 1 ? 'league' : 'leagues'} are back.`, { icon: 'check-circle-outline' });
    } catch (e) {
      notify('Could not restore', e instanceof BackupError ? e.message : 'That file could not be read.');
    }
  }

  async function deleteAccount() {
    const device = auth.mode === 'device';
    const ok = await confirm(
      device ? 'Delete your data?' : 'Delete account?',
      device
        ? `This removes your picks, points, badges and saved forecasts from this phone${live.liveAvailable() ? ", and anything stored for live leagues on MK Sports' server" : ''}. This cannot be undone.`
        : 'This permanently deletes your account, picks, points and badges. This cannot be undone.',
      'Delete',
      true,
    );
    if (!ok) return;
    try {
      await auth.deleteAccount();
      notify(device ? 'Data deleted' : 'Account deleted', device ? 'Your picks, points and badges have been removed from this phone.' : 'Your account and data have been removed.');
      router.replace('/');
    } catch {
      notify('Could not delete account', 'Please try again.');
    }
  }

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: endSpace }}>
      <SectionHeader title="Personalisation" />
      <Card style={{ paddingVertical: 4 }}>
        <Item icon="shield-star-outline" title="My team" sub={prefs.favoriteTeam ? prefs.favoriteTeam.name : 'Not chosen yet'} onPress={() => router.navigate('/team')} />
        <Item icon="star-outline" title="Favourite sports & competitions" sub={`${prefs.sports.length} ${prefs.sports.length === 1 ? 'sport' : 'sports'} · ${prefs.leagues.length} ${prefs.leagues.length === 1 ? 'competition' : 'competitions'}`} onPress={() => router.push('/onboarding')} />
      </Card>

      <SectionHeader title="Notifications" />
      <Card style={{ gap: space.sm }}>
        {NOTIFY_SUPPORTED ? (
          <>
            <Item icon="soccer" title="Goals, kick-off & full time" right={<Toggle value={prefs.notify.matchAlerts} onValueChange={(v) => setNotify({ matchAlerts: v })} accessibilityLabel="Goal and result alerts" />} />
            {Platform.OS === 'android' ? (
              <Item
                icon="access-point"
                title="Live tracking during your matches"
                right={<Toggle value={prefs.notify.matchAlerts && prefs.notify.liveTracking !== false} disabled={!prefs.notify.matchAlerts} onValueChange={(v) => setNotify({ liveTracking: v })} accessibilityLabel="Live tracking" />}
              />
            ) : null}
            <FollowedTeams />
            <Item icon="alarm" title="Kick-off reminders (30 min before)" right={<Toggle value={prefs.notify.reminders} onValueChange={(v) => setNotify({ reminders: v })} accessibilityLabel="Kick-off reminders" />} />
            <Item icon="hand-pointing-right" title="Pick results & points" right={<Toggle value={prefs.notify.pickResults} onValueChange={(v) => setNotify({ pickResults: v })} accessibilityLabel="Pick results" />} />
            {UPDATE_ALERTS_SUPPORTED ? (
              <Item
                icon="download-circle-outline"
                title="New version of MK Sports"
                sub={allowed === false && updatesOn(prefs.notify) ? 'Notifications are off for MK Sports' : undefined}
                right={<Toggle value={updatesOn(prefs.notify) && allowed !== false} onValueChange={(v) => setNotify({ updates: v })} accessibilityLabel="New version alerts" />}
              />
            ) : null}
            {Platform.OS === 'android' ? (
              <Item
                icon="widgets-outline"
                title="Add the My team widget"
                onPress={async () => {
                  try {
                    const { requestPinWidget } = await import('react-native-android-widget');
                    const ok = await requestPinWidget({ widgetName: 'MyTeam' });
                    if (!ok) notify('Add it from your home screen', 'Long-press an empty spot on your home screen, choose Widgets, then find MK Sports.', { icon: 'widgets-outline' });
                  } catch {
                    notify('Add it from your home screen', 'Long-press an empty spot on your home screen, choose Widgets, then find MK Sports.', { icon: 'widgets-outline' });
                  }
                }}
              />
            ) : null}
            {Platform.OS === 'android' ? (
              <Item icon="eye-outline" title="Preview the widget" onPress={() => router.push('/widget-preview')} />
            ) : null}
            <Item
              icon="bell-ring-outline"
              title="Test my alerts"
              onPress={async () => {
                const ok = await sendTestAlerts();
                if (!ok) notify('Notifications are off', 'Allow notifications for MK Sports in your phone settings, then try again.', { icon: 'bell-off-outline' });
                else if (Platform.OS === 'android' && prefs.notify.matchAlerts && prefs.notify.liveTracking !== false) startLiveTracking().catch(() => undefined); // shows the live-tracking notification for a moment
              }}
            />
            {Platform.OS === 'android' ? (
              <Item
                icon="battery-heart-variant"
                title="Alerts late or missing?"
                onPress={() => router.push('/alerts-check')}
              />
            ) : null}
          </>
        ) : (
          <Text v="small" dim>
            {Platform.OS === 'web' ? 'Goal alerts need the Android app.' : 'Notifications are not available on this device.'}
          </Text>
        )}
      </Card>

      <LiveSection />

      <SectionHeader title="Appearance & data" />
      <Card style={{ gap: space.md }}>
        <Segmented
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ]}
          value={prefs.theme}
          onChange={(v) => update({ theme: v })}
        />
        <Item icon="signal-cellular-1" title="Data saver" right={<Toggle value={prefs.dataSaver} onValueChange={(v) => update({ dataSaver: v })} accessibilityLabel="Data saver" />} />
        <Item icon="robot-outline" title="Show AI prediction when picking" right={<Toggle value={prefs.showAiOnPickScreen} onValueChange={(v) => update({ showAiOnPickScreen: v })} accessibilityLabel="Show AI prediction when picking" />} />
        <Item icon="animation-play-outline" title="Animations" right={<Toggle value={prefs.motion !== false} onValueChange={(v) => update({ motion: v })} accessibilityLabel="Animations" />} />
        {Platform.OS !== 'web' ? (
          <Item icon="vibrate" title="Vibration" right={<Toggle value={prefs.haptics !== false} onValueChange={(v) => update({ haptics: v })} accessibilityLabel="Vibration" />} />
        ) : null}
      </Card>

      <SectionHeader title="Data sources" />
      <Card style={{ gap: space.sm }}>
        <DataSources />
        <Item
          icon="scale-balance"
          title="Include betting-market consensus"
          sub="Odds are never shown"
          right={
            <Toggle
              value={prefs.useMarket}
              onValueChange={(v) => {
                update({ useMarket: v });
                invalidate();
              }}
              accessibilityLabel="Include betting-market consensus"
            />
          }
        />
        <Item icon="chart-bell-curve" title="Accuracy of each source" onPress={() => router.push('/accuracy')} />
      </Card>

      {me ? (
        <>
          {auth.mode !== 'device' ? (
          <>
          <SectionHeader title="Notifications" />
          <Card style={{ paddingVertical: 4 }}>
            <Text v="tiny" muted style={{ marginTop: space.sm }}>
              Saved to your account on this server, which doesn't send these alerts itself. Match alerts on this phone are under Notifications above.
            </Text>
            {NOTIFS.map((n) => (
              <Item key={n.key} icon="bell-outline" title={n.title} sub={n.sub} right={<Toggle value={!!me.notification_prefs[n.key]} onValueChange={(v) => setNotif(n.key, v)} accessibilityLabel={n.title} />} />
            ))}
          </Card>
          </>
          ) : null}

          <SectionHeader title={auth.mode === 'device' ? 'Profile' : 'Account'} />
          <Card style={{ gap: space.sm }}>
            <ProfileEditor me={me} />
            {auth.mode === 'device' ? null : (
              <>
                <Text v="tiny" muted>
                  Signed in with {me.auth_provider === 'dev' ? 'email' : 'Supabase'} · {me.email ?? me.phone}
                </Text>
                <Item icon="logout" title="Sign out" onPress={auth.signOut} />
              </>
            )}
          </Card>

          <SectionHeader title="Privacy" />
          <Card style={{ paddingVertical: 4 }}>
            <Item icon="shield-lock-outline" title="Privacy policy" sub="No accounts, no ads, no tracking" onPress={() => Linking.openURL(`${SITE}/privacy.html`).catch(() => undefined)} />
            {crashReportsAvailable() ? (
              <Item
                icon="bug-outline"
                title="Send crash reports"
                sub="Anonymous"
                right={
                  <Toggle
                    value={prefs.crashReports !== false}
                    onValueChange={(v) => {
                      update({ crashReports: v });
                      if (!v) clearCrashReports();
                    }}
                    accessibilityLabel="Send crash reports"
                  />
                }
              />
            ) : null}
            <Item icon="download-outline" title={auth.mode === 'device' ? 'Back up my data' : 'Export my data'} onPress={exportData} />
            {auth.mode === 'device' ? <Item icon="upload-outline" title="Restore from a backup" onPress={importData} /> : null}
            {auth.mode === 'device' ? (
              <Item icon="delete-outline" title="Delete my data" onPress={deleteAccount} danger />
            ) : (
              <Item icon="delete-outline" title="Delete my account" onPress={deleteAccount} danger />
            )}
          </Card>
        </>
      ) : (
        <>
          <SectionHeader title="Account" />
          <Button title="Sign in or create account" icon="login" onPress={() => router.push('/sign-in')} />
        </>
      )}

      <SectionHeader title="About & responsible use" />
      <Card style={{ paddingVertical: 4 }}>
        <Text v="small" dim style={{ paddingTop: space.sm }}>
          Predictions are for entertainment only, not betting advice. The pick game is free: no stakes, no prizes.
        </Text>
        <Item icon="hand-heart-outline" title="Responsible use" onPress={() => notify('Responsible use', RESPONSIBLE_USE, { icon: 'hand-heart-outline' })} />
        <Item icon="chart-bell-curve" title="How accurate is the model?" onPress={() => router.push('/accuracy')} />
      </Card>

      <SectionHeader title="Contact us" />
      <Card style={{ paddingVertical: 4 }}>
        <Item icon="email-outline" title="Email" sub={CONTACT.email} onPress={() => Linking.openURL(`mailto:${CONTACT.email}?subject=${encodeURIComponent('MK Sports')}`).catch(() => notify(CONTACT.email))} />
        <Item icon="phone-outline" title="Call" sub={CONTACT.phoneLabel} onPress={() => Linking.openURL(`tel:${CONTACT.phone}`).catch(() => notify(CONTACT.phoneLabel))} />
        <Item icon="whatsapp" title="WhatsApp" sub={CONTACT.whatsappLabel} onPress={() => Linking.openURL(`https://wa.me/${CONTACT.whatsapp.replace('+', '')}`).catch(() => notify(CONTACT.whatsappLabel))} />
        <Item
          icon="share-variant"
          title="Share MK Sports"
          onPress={() => Share.share({ message: `Join me on MK Sports: live scores, AI predictions and a free game where you try to beat the AI. Free for Android and iPhone: ${SITE}/` }).catch(() => undefined)}
        />
      </Card>
      {UPDATES_SUPPORTED ? (
        <UpdateRow />
      ) : (
        <Text v="tiny" muted style={{ marginTop: space.md, textAlign: 'center' }}>
          MK Sports {Constants.expoConfig?.version ?? ''}
          {auth.mode === 'device' ? '' : ` · API ${API_URL}`}
        </Text>
      )}
    </ScrollView>
  );
}

export { ErrorBoundary } from '@/components/route-error';
