/**
 * "Configure" for the My team widget: hold the widget on the home screen and choose Configure (or the pencil, or
 * Settings, depending on the phone) to pick the team this widget shows. Android 11 and lower open it when the
 * widget is added. Runs in its own Android activity, outside the app's navigation, so it sets up the app's
 * settings, theme and fonts itself.
 */
import { useFonts } from 'expo-font';
import { useState } from 'react';
import { View } from 'react-native';
import type { WidgetConfigurationScreenProps } from 'react-native-android-widget';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { TeamPicker } from '@/components/teamhub';
import { Button, Card, Icon, Row, Text } from '@/components/ui';
import { PrefsProvider, usePrefs, type FavouriteTeam } from '@/state/prefs';
import { FONT_FILES } from '@/theme/fonts';
import { space, ThemeProvider, useTheme } from '@/theme/theme';

import { setWidgetTeam } from './handler';

function Configure({ widgetInfo, renderWidget, setResult }: WidgetConfigurationScreenProps) {
  const t = useTheme();
  const { prefs, ready } = usePrefs();
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const [saving, setSaving] = useState(false);
  const choose = async (team: FavouriteTeam | null) => {
    if (saving) return;
    setSaving(true);
    try {
      await setWidgetTeam(widgetInfo, team, renderWidget);
      setResult('ok');
    } catch {
      setSaving(false);
    }
  };
  if (!ready || (!fontsLoaded && !fontError)) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const fav = prefs.favoriteTeam;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <TeamPicker
          title="Or choose a team for this widget"
          sub="This widget then shows their live score and next match. Your team in the app stays the same."
          onPick={(f) => choose(f)}
          header={
            <View style={{ marginBottom: space.lg }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Text v="h2">My team widget</Text>
                <Button title="Cancel" kind="ghost" onPress={() => setResult('cancel')} />
              </Row>
              <Card onPress={() => choose(null)} accessibilityLabel={fav ? `Show my team, ${fav.name}` : 'Show my team'} style={{ marginTop: space.sm }}>
                <Row style={{ alignItems: 'center' }}>
                  <Icon name="star" color={t.brand} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text v="h3">Show my team{fav ? `: ${fav.name}` : ''}</Text>
                    <Text v="tiny" dim>
                      {fav ? 'Follows your team in the app, also if you change it later.' : "Choose your team in the app and it'll show here."}
                    </Text>
                  </View>
                  {saving ? null : <Icon name="chevron-right" />}
                </Row>
              </Card>
            </View>
          }
        />
      </SafeAreaView>
    </View>
  );
}

export function ConfigureScreen(props: WidgetConfigurationScreenProps) {
  return (
    <SafeAreaProvider>
      <PrefsProvider>
        <ThemeProvider>
          <Configure {...props} />
        </ThemeProvider>
      </PrefsProvider>
    </SafeAreaProvider>
  );
}
