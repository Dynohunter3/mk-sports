/**
 * Settings › Alerts late or missing? (Android): test alerts with MK Sports closed, see what the phone allows, the
 * steps for its maker, and a short log of what the alerts did on this phone (src/notify/check.ts, wakeup.ts).
 */
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, ScrollView, View } from 'react-native';

import { Button, Card, Icon, Row, SectionHeader, Text } from '@/components/ui';
import { notify } from '@/lib/dialogs';
import { evaluateTest, fmtDelay, MAKER_STEPS, makerOf, runClosedAppTest, type TestResult } from '@/notify/check';
import { notificationsAllowed } from '@/notify/notifications';
import { alertLog, type LogLine, nextWakeups, openAutoStart, phoneStatus, type PhoneStatus, WAKEUPS_SUPPORTED } from '@/notify/wakeup';
import { usePrefs } from '@/state/prefs';
import { space, useTheme } from '@/theme/theme';

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const when = (ms: number) => {
  const d = new Date(ms);
  const today = new Date().toDateString() === d.toDateString();
  return today ? time(ms) : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${time(ms)}`;
};

/** A log line in words. */
function describe(l: LogLine): string {
  const d = l.detail;
  switch (l.kind) {
    case 'set': {
      const m = /^(\d+) next=(\d+) (\S+)/.exec(d);
      return m ? `Kick-off wake-ups set: ${m[1]}, next ${when(Number(m[2]))}${m[3] === 'alarm-clock' ? '' : ` (${m[3]})`}` : 'Kick-off wake-ups cleared (no watched matches)';
    }
    case 'restore':
      return `Wake-ups set again after ${d.startsWith('restart') ? 'a restart' : d.startsWith('update') ? 'an update' : 'a settings change'}`;
    case 'fired':
      return d === 'test' ? 'Test wake-up went off' : 'Kick-off wake-up went off';
    case 'live-start':
      return `Live tracking started (${d === 'test' ? 'test' : d})`;
    case 'live-refused':
      return `Android refused to start live tracking (${d})`;
    case 'tracking':
      return d === 'off in settings' ? 'Wake-up skipped: live tracking is off in Settings' : 'Live tracking running';
    case 'check':
      return 'Background check ran';
    case 'test':
      return 'Closed-app test started';
    case 'test-set':
      return `Test wake-up set for ${time(Number(d.split(' ')[0]) || l.at)}`;
    case 'test-pass':
      return `Test passed (${d})`;
    default:
      return `${l.kind} ${d}`.trim();
  }
}

function Check({ ok, title, sub, warn }: { ok: boolean | null; title: string; sub?: string; warn?: boolean }) {
  const t = useTheme();
  const colour = ok === null ? t.textDim : ok ? t.win : warn ? t.draw : t.loss;
  return (
    <Row gap={space.md} style={{ alignItems: 'flex-start', paddingVertical: 4 }}>
      <Icon name={ok === null ? 'help-circle-outline' : ok ? 'check-circle' : warn ? 'alert-circle-outline' : 'close-circle'} color={colour} />
      <View style={{ flex: 1 }}>
        <Text>{title}</Text>
        {sub ? (
          <Text v="tiny" muted>
            {sub}
          </Text>
        ) : null}
      </View>
    </Row>
  );
}

function resultText(r: TestResult): { ok: boolean | null; title: string; body: string } | null {
  switch (r.state) {
    case 'none':
      return null;
    case 'waiting':
      return { ok: null, title: `Test running: due at ${time(r.at)}`, body: 'Close MK Sports (swipe it away from your recent apps) and lock your phone. Two alerts should arrive at that time: "Kick-off alerts work" and "Live tracking works".' };
    case 'passed':
      return r.closed
        ? { ok: true, title: 'Passed: alerts work with MK Sports closed', body: 'The wake-up went off on time, live tracking started by itself and its alerts came through. If you also got "Kick-off alerts work", everything is set.' }
        : { ok: null, title: 'It worked, but MK Sports was open', body: 'Run the test again and close the app (swipe it away) while you wait: that is the case that matters.' };
    case 'late':
      return { ok: false, title: `Held back by your phone for ${fmtDelay(r.lateMs)}`, body: 'The wake-up only went off long after it was due, usually when MK Sports was opened again. Your phone is pausing the app while it is closed: follow the steps below, then test again.' };
    case 'refused':
      return { ok: false, title: 'Android refused to start live tracking', body: `The wake-up went off on time, but the phone didn't let live tracking start (${r.reason}). Set the battery to Unrestricted and follow the steps below.` };
    case 'no-code':
      return { ok: false, title: "Live tracking started but didn't report back", body: 'The wake-up went off and live tracking was allowed to start, but its alerts never ran. The phone may have closed it straight away: follow the steps below, then test again.' };
    case 'not-fired':
      return { ok: false, title: 'The wake-up never went off', body: "Your phone stopped MK Sports while it was closed, so its alarms didn't run. This is what delays goal and full-time alerts. Follow the steps below, then test again." };
  }
}

export default function AlertsCheck() {
  const t = useTheme();
  const { prefs } = usePrefs();
  const params = useLocalSearchParams<{ start?: string }>();
  const [log, setLog] = useState<LogLine[]>([]);
  const [status, setStatus] = useState<PhoneStatus | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    setLog(alertLog());
    setStatus(phoneStatus());
    setNext(nextWakeups()[0] ?? null);
    setNow(Date.now());
    notificationsAllowed()
      .then(setAllowed)
      .catch(() => setAllowed(null));
  }, []);

  useFocusEffect(refresh);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    const timer = setInterval(refresh, 5000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [refresh]);

  const start = useCallback(async () => {
    setBusy(true);
    try {
      const r = await runClosedAppTest();
      if (!r.ok) {
        notify('Notifications are off', 'Allow notifications for MK Sports in your phone settings, then try again.', { icon: 'bell-off-outline' });
        return;
      }
      refresh();
      notify(
        'Now close MK Sports',
        `Swipe it away from your recent apps and lock your phone. At ${time(r.at)} two alerts should arrive: "Kick-off alerts work" and "Live tracking works". Then come back here for the result.`,
        { icon: 'timer-sand' },
      );
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  // emulator verification builds only (set at build time; never in a release): start the test from a link
  const autoStarted = useRef(false);
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_E2E_ALERTS === '1' && params.start === '1' && !autoStarted.current) {
      autoStarted.current = true;
      // Android can reopen the app with the link that started it: don't start a second test, show the first
      if (alertLog().some((l) => l.kind === 'test-set' && Date.now() - l.at < 10 * 60_000)) return;
      runClosedAppTest().then(refresh).catch(() => undefined);
    }
  }, [params.start, refresh]);

  if (Platform.OS !== 'android' || !WAKEUPS_SUPPORTED) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg }}>
        <Text dim>This check is for the Android app, which sets its alerts on the phone.</Text>
      </ScrollView>
    );
  }

  const result = resultText(evaluateTest(log, now));
  const maker = makerOf(status);
  const steps = MAKER_STEPS[maker];
  const tracking = prefs.notify.matchAlerts && prefs.notify.liveTracking !== false;
  const lastCheck = [...log].reverse().find((l) => l.kind === 'check');

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.md }}>
      <Text dim>
        Goal and full-time alerts come from live tracking, which starts by itself two minutes before each of your matches. Some phones pause apps that are closed, even with the battery set to Unrestricted. Test yours here.
      </Text>

      <SectionHeader title="Test with the app closed" />
      <Card style={{ gap: space.md }}>
        {result ? (
          <Check ok={result.ok} title={result.title} sub={result.body} />
        ) : (
          <Text v="small" dim>
            Takes about a minute. You start it, close MK Sports and lock your phone; two alerts should then arrive by themselves.
          </Text>
        )}
        <Button title={result ? 'Test again' : 'Start the test'} icon="timer-outline" onPress={start} loading={busy} />
      </Card>

      <SectionHeader title="This phone" />
      <Card style={{ gap: 2 }}>
        <Check ok={allowed} title="Notifications allowed" sub={allowed === false ? 'Turn them on in the app settings below.' : undefined} />
        <Check ok={status ? status.batteryUnrestricted : null} title="Battery: Unrestricted" sub={status && !status.batteryUnrestricted ? 'Open the app settings below › Battery › Unrestricted.' : undefined} />
        <Check ok={status ? status.exactAlarms : null} title="Alarms on time allowed" sub={status && !status.exactAlarms ? 'App settings › Alarms & reminders: allow.' : undefined} />
        {status?.powerSaver ? <Check ok={false} warn title="Battery saver is on" sub="It can delay alerts while it's on." /> : null}
        <Check ok={tracking} title="Live tracking on" sub={tracking ? undefined : 'Settings › Notifications › Live tracking.'} />
        <Check ok={next !== null ? true : null} title={next !== null ? `Next kick-off wake-up: ${when(next)}` : 'No kick-off wake-up set'} sub={next !== null ? 'An alarm icon may show in the status bar until then.' : 'Set when one of your teams has a match in the next 8 days.'} />
        <Check ok={lastCheck ? true : null} title={lastCheck ? `Last background check: ${when(lastCheck.at)}` : 'No background check yet'} sub="Android runs it about every 15 minutes, less often in battery saver." warn />
      </Card>

      <SectionHeader title={`On ${steps.name}`} />
      <Card style={{ gap: space.sm }}>
        {steps.steps.map((s, i) => (
          <Row key={i} gap={space.sm} style={{ alignItems: 'flex-start' }}>
            <Text v="small" dim>
              {i + 1}.
            </Text>
            <Text v="small" style={{ flex: 1 }}>
              {s}
            </Text>
          </Row>
        ))}
        {maker !== 'other' ? (
          <Button
            title="Open auto-start settings"
            kind="secondary"
            icon="rocket-launch-outline"
            onPress={() => {
              const opened = openAutoStart();
              if (opened === 'app') notify('Opened the app settings', "Your phone's auto-start screen couldn't be opened directly. Look for Battery, Auto-start or App launch here, or in your phone's manager app.", { icon: 'cog-outline' });
            }}
          />
        ) : null}
        <Button title="Open MK Sports' app settings" kind="secondary" icon="cog-outline" onPress={() => Linking.openSettings().catch(() => undefined)} />
      </Card>

      {log.length ? (
        <>
          <SectionHeader title="What happened on this phone" />
          <Card style={{ gap: 4 }}>
            {[...log]
              .reverse()
              .slice(0, 15)
              .map((l, i) => (
                <Row key={`${l.at}-${i}`} gap={space.sm} style={{ alignItems: 'flex-start' }}>
                  <Text v="tiny" muted style={{ minWidth: 92 }}>
                    {when(l.at)}
                  </Text>
                  <Text v="tiny" style={{ flex: 1 }}>
                    {describe(l)}
                  </Text>
                </Row>
              ))}
            <Text v="tiny" muted style={{ marginTop: space.xs }}>
              Kept on this phone only. A screenshot of this screen helps if you contact us.
            </Text>
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
}
