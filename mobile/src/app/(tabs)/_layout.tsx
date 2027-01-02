import { Redirect, Tabs } from 'expo-router';
import { type ComponentProps, type ReactNode, useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Crest } from '@/components/crest';
import { DockProvider, useDock } from '@/components/dock';
import { GlassBar } from '@/components/glass';
import { haptic, motionEnabled } from '@/components/motion';
import { Icon, Text } from '@/components/ui';
import { DOCK_H, dockBottom } from '@/lib/dock';
import { type FavouriteTeam, usePrefs } from '@/state/prefs';
import { alpha, type Palette, useTheme } from '@/theme/theme';

/** The inner padding around each tab's capsule. */
const PAD = 5;
const CAPSULE_H = DOCK_H - PAD * 2;
/** How small the dock gets while you scroll down to read. */
const SHRINK = 0.84;
/** How far an icon moves down to the middle when its label fades out (half the label's line plus its gap). */
const LABEL_HALF = 8;

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: { name: string; title: string; icon: string; iconOn: string }[] = [
  { name: 'index', title: 'Home', icon: 'home-variant-outline', iconOn: 'home-variant' },
  { name: 'sports', title: 'Scores', icon: 'scoreboard-outline', iconOn: 'scoreboard' },
  { name: 'team', title: 'My Team', icon: 'shield-star-outline', iconOn: 'shield-star' },
  { name: 'news', title: 'News', icon: 'newspaper-variant-outline', iconOn: 'newspaper-variant' },
  { name: 'stats', title: 'Stats', icon: 'chart-box-outline', iconOn: 'chart-box' },
];

const STILL = new Animated.Value(0);

/** The dock's glass: nearly solid over the browser's blur, and solid on Android, which has no blur to hide the text
 * scrolling under it. */
const dockFill = (t: Palette) => {
  if (Platform.OS === 'android') return t.mode === 'dark' ? '#11182A' : t.surface;
  return t.mode === 'dark' ? 'rgba(17,24,42,0.95)' : t.glassStrong;
};

/** 0 → 1 when `on` turns true, with a little overshoot; straight back to 0 when it turns false. */
function useOn(on: boolean) {
  const a = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    if (motionEnabled()) Animated.spring(a, { toValue: on ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: on ? 10 : 0 }).start();
    else a.setValue(on ? 1 : 0);
  }, [on, a]);
  return a;
}

/** A tab's icon and label; the label fades and the icon settles in the middle while the dock is compact. */
function TabFace({ icon, label, on, color, compact }: { icon: ReactNode; label: string; on: boolean; color: string; compact: Animated.Value }) {
  return (
    <Animated.View style={{ alignItems: 'center', transform: [{ translateY: compact.interpolate({ inputRange: [0, 1], outputRange: [0, LABEL_HALF] }) }] }}>
      {icon}
      <Animated.View style={{ opacity: compact.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }) }}>
        <Text v="tiny" style={{ marginTop: 2, fontWeight: on ? '700' : '500' }} color={color} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

/** A tab in the pill: the chosen one sits in a solid capsule of the brand colour that grows in when it's picked. */
function PillTab({ title, icon, on, onPress, compact }: { title: string; icon: string; on: boolean; onPress: () => void; compact: Animated.Value }) {
  const t = useTheme();
  const a = useOn(on);
  const color = on ? t.brandText : t.textMuted;
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={title} style={{ flex: 1, height: CAPSULE_H, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: CAPSULE_H / 2,
            backgroundColor: t.brand,
            opacity: a,
            transform: [{ scaleX: a.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }, { scaleY: a.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }) }],
          },
        ]}
      />
      <TabFace icon={<Icon name={icon} size={24} color={color} />} label={title} on={on} color={color} compact={compact} />
    </Pressable>
  );
}

/** My Team: its own round button beside the pill, showing the club's crest once one is chosen. */
function TeamButton({ fav, on, onPress, compact }: { fav: FavouriteTeam | null; on: boolean; onPress: () => void; compact: Animated.Value }) {
  const t = useTheme();
  const a = useOn(on);
  const color = on ? t.brand : t.textMuted;
  const icon = fav ? <Crest team={{ code: fav.code, color: fav.color, logo: fav.logo }} size={26} /> : <Icon name={on ? 'shield-star' : 'shield-plus-outline'} size={24} color={color} />;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={fav ? `My team: ${fav.name}` : 'My team: choose your team'}
    >
      <GlassBar radius={DOCK_H / 2} fill={dockFill(t)}>
        <View style={{ width: DOCK_H, height: DOCK_H, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: PAD - 1,
              left: PAD - 1,
              right: PAD - 1,
              bottom: PAD - 1,
              borderRadius: DOCK_H / 2,
              borderWidth: 2,
              borderColor: t.brand,
              backgroundColor: alpha(t.brand, t.mode === 'dark' ? 0.16 : 0.1),
              opacity: a,
              transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
            }}
          />
          <TabFace icon={icon} label={fav ? fav.code : 'Team'} on={on} color={color} compact={compact} />
        </View>
      </GlassBar>
    </Pressable>
  );
}

/**
 * The floating dock: Home, Scores, News and Stats in a glass pill, and My Team as a round button beside it. It
 * shrinks while you scroll down to read and grows back when you scroll up or reach the top (components/dock).
 */
function Dock({ state, navigateToTab }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { prefs } = usePrefs();
  const dock = useDock();
  const compact = dock?.compact ?? STILL;
  // a tab switch shows another list: the dock comes back to full size
  useEffect(() => {
    dock?.reset();
  }, [state.index, dock]);

  const tabs = state.routes.flatMap((route, i) => {
    const tab = TABS.find((x) => x.name === route.name);
    return tab ? [{ route, tab, on: state.index === i }] : [];
  });
  const go = (key: string, on: boolean) => () => {
    if (on) return;
    haptic.select();
    navigateToTab(key);
  };
  const team = tabs.find((x) => x.tab.name === 'team');

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingBottom: dockBottom(insets.bottom) }}>
      <Animated.View
        pointerEvents="box-none"
        style={{
          width: '100%',
          maxWidth: 460,
          paddingHorizontal: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          // shrinks towards its bottom edge, so it stays the same distance from the bottom of the screen
          transform: [
            { translateY: compact.interpolate({ inputRange: [0, 1], outputRange: [0, ((1 - SHRINK) * DOCK_H) / 2] }) },
            { scale: compact.interpolate({ inputRange: [0, 1], outputRange: [1, SHRINK] }) },
          ],
        }}
      >
        <GlassBar radius={DOCK_H / 2} fill={dockFill(t)} style={{ flex: 1 }}>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignItems: 'center', height: DOCK_H, paddingHorizontal: PAD }}>
            {tabs
              .filter((x) => x.tab.name !== 'team')
              .map(({ route, tab, on }) => (
                <PillTab key={route.key} title={tab.title} icon={on ? tab.iconOn : tab.icon} on={on} onPress={go(route.key, on)} compact={compact} />
              ))}
          </View>
        </GlassBar>
        {team ? <TeamButton fav={prefs.favoriteTeam} on={team.on} onPress={go(team.route.key, team.on)} compact={compact} /> : null}
      </Animated.View>
    </View>
  );
}

export default function TabLayout() {
  const { prefs } = usePrefs();
  if (!prefs.onboarded) return <Redirect href="/onboarding" />;
  return (
    <DockProvider>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <Dock {...props} />}>
        {TABS.map((tab) => (
          <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />
        ))}
      </Tabs>
    </DockProvider>
  );
}

export { ErrorBoundary } from '@/components/route-error';
