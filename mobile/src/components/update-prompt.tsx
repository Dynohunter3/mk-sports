/**
 * The pop-up when the app opens, or you come back to it, while a newer version is out (Android; the rules are
 * promptFor and returnCheckDue in data/update.ts).
 * It shows the version change, what's new and the download's size. On mobile data it asks first, with "Wait for
 * Wi-Fi", and it switches to the Wi-Fi form by itself if the phone joins Wi-Fi while it's open.
 */
import * as Network from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Backdrop } from '@/components/glass';
import { Button, Icon, Row, Text } from '@/components/ui';
import { currentVersion, openUpdate, UPDATES_SUPPORTED } from '@/components/update';
import {
  AFTER_DOWNLOAD_MS,
  checkForUpdate,
  type Connection,
  formatSize,
  NOT_NOW_MS,
  PROMPT_MAX_AGE,
  promptFor,
  readPromptSnooze,
  type Release,
  returnCheckDue,
  snoozePrompt,
  type UpdateState,
} from '@/data/update';
import { alpha, radius, space, useTheme } from '@/theme/theme';

function connectionOf(s: Network.NetworkState | null): Connection {
  if (!s) return 'other';
  if (s.isConnected === false || s.type === Network.NetworkStateType.NONE) return 'offline';
  if (s.type === Network.NetworkStateType.WIFI || s.type === Network.NetworkStateType.ETHERNET) return 'wifi';
  if (s.type === Network.NetworkStateType.CELLULAR) return 'cellular';
  return 'other';
}

/** A soft, wavy badge (12 gentle lobes) behind the icon. */
function Badge({ size, color, children }: { size: number; color: string; children: React.ReactNode }) {
  const c = size / 2;
  const pts = Array.from({ length: 121 }, (_, i) => {
    const a = (i / 120) * Math.PI * 2;
    const r = c * (0.92 + 0.06 * Math.cos(12 * a));
    return `${(c + r * Math.cos(a)).toFixed(2)},${(c + r * Math.sin(a)).toFixed(2)}`;
  });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Path d={`M${pts.join('L')}Z`} fill={color} />
      </Svg>
      {children}
    </View>
  );
}

/** What the pop-up shows (separate from when, so it can be drawn on its own). */
export function UpdatePromptView({
  release,
  current,
  mobile,
  onDownload,
  onWaitForWifi,
  onLater,
}: {
  release: Release;
  current: string;
  mobile: boolean;
  onDownload: () => void;
  onWaitForWifi: () => void;
  onLater: () => void;
}) {
  const t = useTheme();
  const size = formatSize(release.size);
  const highlights = (release.highlights ?? []).slice(0, 3);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} accessibilityViewIsModal>
      <Backdrop height={520} />
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: space.xl, gap: space.lg }}>
          <View style={{ alignItems: 'center', gap: space.md }}>
            <Badge size={132} color={alpha(t.brand, t.mode === 'dark' ? 0.2 : 0.16)}>
              <Icon name={mobile ? 'signal-cellular-3' : 'download'} size={52} color={t.brand} />
            </Badge>
            <Text v="label" color={t.brand} style={{ marginTop: space.sm }}>
              {mobile ? 'Mobile data' : 'Update available'}
            </Text>
            <Text v="h2" accessibilityRole="header" style={{ fontSize: 24, lineHeight: 28, textAlign: 'center' }}>
              {mobile ? 'Download the update over mobile data?' : `MK Sports ${release.version} is ready`}
            </Text>
            <Text dim style={{ textAlign: 'center' }}>
              {mobile
                ? `You're on mobile data.${size ? ` The download is ${size}.` : ''} Download it now, or wait until you're on Wi-Fi.`
                : `It installs over this version${size ? ` (${size})` : ''} and keeps your picks, points and leagues.`}
            </Text>
            <View
              accessible
              accessibilityLabel={`From version ${current} to ${release.version}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: 999, backgroundColor: t.glass, borderWidth: 1, borderColor: t.glassBorder }}
            >
              <Text v="h3" dim>
                {`v${current}`}
              </Text>
              <Icon name="arrow-right" size={18} color={t.textDim} />
              <Text v="h3" color={t.brand}>
                {`v${release.version}`}
              </Text>
            </View>
          </View>

          {highlights.length ? (
            <View style={{ gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: t.glass, borderWidth: 1, borderColor: t.glassBorder }}>
              <Text v="label" dim style={{ fontSize: 12 }}>
                What's new
              </Text>
              {highlights.map((h) => (
                <Row key={h} gap={space.sm} style={{ alignItems: 'flex-start' }}>
                  <Icon name="check-circle" size={18} color={t.brand} style={{ marginTop: 1 }} />
                  <Text v="small" style={{ flex: 1 }}>
                    {h}
                  </Text>
                </Row>
              ))}
              <Text v="small" color={t.brand} style={{ fontWeight: '800', marginTop: 2 }} accessibilityRole="link" onPress={() => openUpdate(release.pageUrl)}>
                All the notes ›
              </Text>
            </View>
          ) : null}

          <View style={{ gap: space.sm }}>
            <Button title={mobile ? 'Download over mobile data' : 'Download update'} icon="download" onPress={onDownload} />
            {mobile ? <Button title="Wait for Wi-Fi" icon="wifi" kind="secondary" onPress={onWaitForWifi} /> : null}
            <Button title="Not now" kind={mobile ? 'ghost' : 'secondary'} onPress={onLater} />
            <Text v="tiny" muted style={{ textAlign: 'center', marginTop: space.xs }}>
              It downloads in your browser. When it's done, open the file and tap Install.
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** Root layout: checks once the app is ready (after the intro and onboarding) and each time you come back to it after
 * a minute or more away, and shows the pop-up when due. */
export function UpdatePrompt({ enabled }: { enabled: boolean }) {
  const [state, setState] = useState<UpdateState | null>(null);
  const [connection, setConnection] = useState<Connection>('other');
  const [visible, setVisible] = useState(false);
  const [mobile, setMobile] = useState(false);
  const checked = useRef(false);
  const shown = useRef(false);
  const mounted = useRef(true);

  const decide = useCallback(async (s: UpdateState | null, c: Connection) => {
    const p = promptFor(s, await readPromptSnooze().catch(() => null), c);
    setMobile(p.mobile);
    if (!p.show) return;
    if (!shown.current && s?.latest) AccessibilityInfo.announceForAccessibility(`MK Sports ${s.latest.version} is available.`);
    shown.current = true;
    setVisible(true);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // the latest release (checked again if the last check is over 10 minutes old) and the connection
  const run = useCallback(async () => {
    const [s, n] = await Promise.all([
      checkForUpdate(currentVersion(), false, Date.now(), PROMPT_MAX_AGE),
      Network.getNetworkStateAsync().catch(() => null),
    ]);
    if (!mounted.current) return;
    const c = connectionOf(n);
    setState(s);
    setConnection(c);
    await decide(s, c);
  }, [decide]);

  // once per start
  useEffect(() => {
    if (!UPDATES_SUPPORTED || !enabled || checked.current) return;
    checked.current = true;
    void run();
  }, [enabled, run]);

  // and on coming back to the app, which Android often keeps open in the background for hours, so a new version
  // doesn't wait for the app to be closed and opened again
  useEffect(() => {
    if (!UPDATES_SUPPORTED || !enabled) return;
    let leftAt: number | null = null;
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        leftAt ??= Date.now();
        return;
      }
      const due = returnCheckDue(leftAt);
      leftAt = null;
      if (due && !shown.current) void run();
    });
    return () => sub.remove();
  }, [enabled, run]);

  // joining Wi-Fi switches the open pop-up to its Wi-Fi form, and brings it back after "Wait for Wi-Fi"
  useEffect(() => {
    if (!UPDATES_SUPPORTED || !state?.available) return;
    const sub = Network.addNetworkStateListener((n) => {
      const c = connectionOf(n);
      setConnection(c);
      void decide(state, c);
    });
    return () => sub.remove();
  }, [state, decide]);

  const release = state?.latest;
  if (!UPDATES_SUPPORTED || !state || !release || !visible) return null;
  const close = (snooze: Parameters<typeof snoozePrompt>[0]) => {
    setVisible(false);
    shown.current = false;
    void snoozePrompt(snooze);
  };
  const later = () => close({ version: release.version, until: Date.now() + NOT_NOW_MS });
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={later}>
      <UpdatePromptView
        release={release}
        current={state.current}
        mobile={mobile && connection === 'cellular'}
        onDownload={() => {
          close({ version: release.version, until: Date.now() + AFTER_DOWNLOAD_MS });
          void openUpdate(release.apkUrl);
        }}
        onWaitForWifi={() => close({ version: release.version, wifi: true })}
        onLater={later}
      />
    </Modal>
  );
}
