/**
 * Widget preview (Settings › Preview the widget): the real home-screen widget, drawn by Android inside the app at
 * every layout (the card, a strip, a small square), with your team's live data or sample matches, plus each widget
 * already on your home screen at its own size. A quick way to see what a size looks like before adding or resizing
 * it, and to check the widget on a real phone. Android only (iPhone and the web have no widget).
 */
import { useEffect, useMemo, useState } from 'react';
import { PixelRatio, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { getWidgetInfo, WidgetPreview } from 'react-native-android-widget';

import { Card, Chip, ChipRow, EmptyState, Loading, SectionHeader, Text, useEndSpace } from '@/components/ui';
import { usePrefs } from '@/state/prefs';
import { space, useTheme } from '@/theme/theme';
import { readJSON } from '@/lib/storage';
import type { WidgetState } from '@/widget/data';
import { loadWidgetState } from '@/widget/data';
import { WIDGET_NAMES } from '@/widget/layout';
import { MyTeamWidget } from '@/widget/MyTeamWidget';
import { sampleStates } from '@/widget/samples';
import { teamFor, WIDGET_TEAMS_KEY, type WidgetTeams } from '@/widget/teams';

type Source = 'live' | keyof ReturnType<typeof sampleStates>;
const SOURCES: { key: Source; label: string }[] = [
  { key: 'live', label: 'My team now' },
  { key: 'next', label: 'Next match' },
  { key: 'live_match', label: 'Live match' },
  { key: 'full_time', label: 'Full time' },
  { key: 'no_team', label: 'No team' },
];
// starting sizes (dp) close to what home screens give: 4×2 on a large and a smaller phone, 4×1, 2×2 and 2×1
const SIZES = [
  { label: 'Card, 4×2 (large phone)', width: 397, height: 210 },
  { label: 'Card, 4×2', width: 352, height: 170 },
  { label: 'Strip, 4×1', width: 352, height: 90 },
  { label: 'Small, 2×2', width: 170, height: 170 },
  { label: 'Narrow strip, 2×1', width: 160, height: 80 },
];

type Placed = { id: number; name: string; width: number; height: number; s: WidgetState | null };

function Preview({ s, width, height, max }: { s: WidgetState; width: number; height: number; max: number }) {
  const scale = PixelRatio.getFontScale();
  // wider than the screen: drawn at its real size and scaled down to fit, so the layout is the one for that size
  const k = Math.min(1, max / width);
  return (
    <View style={{ width: width * k, height: height * k, overflow: 'hidden' }}>
      <View style={{ width, height, transform: [{ scale: k }], transformOrigin: 'top left' }}>
        <WidgetPreview width={width} height={height} renderWidget={() => <MyTeamWidget s={s} size={{ width, height, scale }} />} />
      </View>
    </View>
  );
}

export default function WidgetPreviewScreen() {
  const t = useTheme();
  const endSpace = useEndSpace();
  const { prefs } = usePrefs();
  const { width: screen } = useWindowDimensions();
  const [source, setSource] = useState<Source>('live');
  const [live, setLive] = useState<WidgetState | null>(null);
  const [placed, setPlaced] = useState<Placed[] | null>(null);
  const samples = useMemo(() => sampleStates(prefs.favoriteTeam), [prefs.favoriteTeam]);
  const android = Platform.OS === 'android';

  useEffect(() => {
    if (!android) return;
    let on = true;
    loadWidgetState(prefs).then((s) => on && setLive(s));
    (async () => {
      const teams = (await readJSON<WidgetTeams>(WIDGET_TEAMS_KEY)) ?? {};
      const found: Placed[] = [];
      for (const name of WIDGET_NAMES) {
        for (const info of await getWidgetInfo(name).catch(() => [])) {
          found.push({ id: info.widgetId, name, width: info.width, height: info.height, s: null });
        }
      }
      if (on) setPlaced(found);
      const states = await Promise.all(found.map((p) => loadWidgetState(prefs, new Date(), teamFor(teams, p.id, prefs.favoriteTeam))));
      if (on) setPlaced(found.map((p, i) => ({ ...p, s: states[i] })));
    })().catch(() => on && setPlaced([]));
    return () => {
      on = false;
    };
  }, [android, prefs]);

  if (!android) return <EmptyState icon="widgets-outline" title="The widget is on Android only" body="iPhone and the web app don't have home-screen widgets yet." />;
  const s = source === 'live' ? live : samples[source];
  const max = screen - space.lg * 2;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: endSpace }}>
      <Text dim>
        The real widget, drawn by Android at each layout. Resize a widget on your home screen to switch between them: under one row tall it becomes a strip, under about two columns wide a small square.
      </Text>
      <ChipRow>
        {SOURCES.map((x) => (
          <Chip key={x.key} label={x.label} selected={source === x.key} onPress={() => setSource(x.key)} />
        ))}
      </ChipRow>
      {placed && placed.length ? (
        <>
          <SectionHeader title="On your home screen" />
          {placed.map((p) => (
            <View key={p.id} style={{ marginBottom: space.lg }}>
              <Text v="tiny" muted style={{ marginBottom: space.xs }}>
                {Math.round(p.width)} × {Math.round(p.height)} dp · {p.s && p.s.kind !== 'none' ? `${p.s.home.code} v ${p.s.away.code}` : 'loading'}
              </Text>
              {p.s ? <Preview s={p.s} width={p.width} height={p.height} max={max} /> : <Loading />}
            </View>
          ))}
        </>
      ) : null}
      <SectionHeader title="Every layout" />
      {!s ? (
        <Loading label="Loading your team's matches" />
      ) : (
        SIZES.map((z) => (
          <View key={z.label} style={{ marginBottom: space.lg }}>
            <Text v="tiny" muted style={{ marginBottom: space.xs }}>
              {z.label} · {z.width} × {z.height} dp
            </Text>
            <Preview s={s} width={z.width} height={z.height} max={max} />
          </View>
        ))
      )}
      <Card style={{ marginTop: space.md }}>
        <Text v="tiny" dim>
          Each widget can show its own team: hold it on your home screen and choose Configure (on some phones a pencil or Settings). The sample matches use made-up scores.
        </Text>
      </Card>
    </ScrollView>
  );
}
