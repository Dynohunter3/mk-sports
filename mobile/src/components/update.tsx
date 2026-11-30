/** The "new version" card on Home and the version row's state in Settings (Android; see data/update.ts). */
import Constants from 'expo-constants';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { Glass } from '@/components/glass';
import { Button, Icon, Row, Text } from '@/components/ui';
import { checkForUpdate, dismissUpdate, type UpdateState } from '@/data/update';
import { space, useTheme } from '@/theme/theme';

export const UPDATES_SUPPORTED = Platform.OS === 'android';
export const currentVersion = () => Constants.expoConfig?.version ?? '0.0.0';

export function useUpdateState() {
  const [state, setState] = useState<UpdateState | null>(null);
  const [checking, setChecking] = useState(false);
  const check = useCallback(async (force = false) => {
    if (!UPDATES_SUPPORTED) return;
    setChecking(true);
    setState(await checkForUpdate(currentVersion(), force));
    setChecking(false);
  }, []);
  useEffect(() => {
    check(false);
  }, [check]);
  return { state, checking, check, current: currentVersion() };
}

export const openUpdate = (url: string) => Linking.openURL(url).catch(() => undefined);

/** Home: shown once a newer release is published, until "Later" (for that version) or the update. */
export function UpdateCard() {
  const t = useTheme();
  const { state } = useUpdateState();
  const [hidden, setHidden] = useState(false);
  if (!UPDATES_SUPPORTED || !state?.available || state.dismissed || hidden || !state.latest) return null;
  const latest = state.latest;
  return (
    <Glass tint={t.brand} style={{ marginTop: space.md, gap: space.sm }}>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <Icon name="download-circle-outline" size={28} color={t.brand} />
        <View style={{ flex: 1 }}>
          <Text v="h3">MK Sports {latest.version} is out</Text>
          <Text v="small" dim>
            Download it and install it over this version ({state.current}). Your picks, points and leagues stay.
          </Text>
        </View>
      </Row>
      <Row gap={space.sm}>
        <Button title="Update" icon="download" onPress={() => openUpdate(latest.apkUrl)} style={{ flex: 1 }} />
        <Button
          title="Later"
          kind="secondary"
          onPress={() => {
            setHidden(true);
            dismissUpdate(latest.version);
          }}
          style={{ flex: 1 }}
        />
      </Row>
      <Text v="tiny" muted onPress={() => openUpdate(latest.pageUrl)} accessibilityRole="link">
        What's new in {latest.version} ›
      </Text>
    </Glass>
  );
}
