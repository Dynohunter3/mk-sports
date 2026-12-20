/**
 * "Liquid glass" surfaces: translucent tiles with a soft specular edge, floating over a
 * competition-coloured gradient. The glass look comes from translucency + highlight rather than
 * a live backdrop blur, which keeps scrolling smooth on mid-range Android phones (on the web the
 * browser's backdrop blur is added).
 */
import { LinearGradient } from 'expo-linear-gradient';
import { ReactNode, useId } from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import { alpha, cardShadow, DarkSurface, pastel, radius as R, useTheme } from '@/theme/theme';

import { PressableScale } from './motion';

const WEB_BLUR = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(140%)' } as unknown as ViewStyle) : null;

export function Glass({
  children,
  style,
  radius = R.lg,
  strong,
  onPress,
  accessibilityLabel,
  tint,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  strong?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  tint?: string | null;
  padded?: boolean;
}) {
  const t = useTheme();
  // light mode cards are opaque (a see-through card shows its own shadow on Android), and a tint is a clean pastel
  const fill = tint ? (t.mode === 'dark' ? alpha(tint, 0.22) : pastel(tint, 0.95)) : strong ? t.glassStrong : t.glass;
  const body = (
    <>
      <LinearGradient
        pointerEvents="none"
        colors={[t.glassHighlight, 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.6, y: 0.9 }}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
      {children}
    </>
  );
  const base: StyleProp<ViewStyle> = [
    { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.glassBorder, backgroundColor: fill, overflow: 'hidden' },
    cardShadow(t),
    padded && { padding: 14 },
    style,
  ];
  if (onPress) {
    return (
      <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} scaleTo={0.975} style={base}>
        {body}
      </PressableScale>
    );
  }
  return <View style={base}>{body}</View>;
}

/** Frosted bar for floating chrome (tab bar, sticky headers). */
export function GlassBar({ children, style, radius = R.xl }: { children: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  const t = useTheme();
  const shadow: ViewStyle = { shadowColor: '#000', shadowOpacity: t.mode === 'dark' ? 0.45 : 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 };
  return (
    <View style={[{ borderRadius: radius }, shadow, style]}>
      <View style={{ borderRadius: radius, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.glassBorder }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: t.glassStrong }, WEB_BLUR]} />
        <LinearGradient pointerEvents="none" colors={[t.glassHighlight, 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        {children}
      </View>
    </View>
  );
}

type Glow = { c: string; o: number; cx: string; cy: string; rx: string; ry: string };

/**
 * The colour behind the top of a screen: soft glows (an aurora) that fade into the page. Dark mode: the competition's
 * deep colour from the top left, with the brand green and violet at the edges. Light mode: none, a plain neutral page
 * (even faint glows tinted the whites; a see-through deep colour turned it a dull lavender-grey).
 */
export function Backdrop({ height = 420 }: { height?: number }) {
  const t = useTheme();
  const id = useId().replace(/[^A-Za-z0-9]/g, '');
  const glows: Glow[] =
    t.mode === 'dark'
      ? [
          { c: t.heroFrom, o: 1, cx: '18%', cy: '0%', rx: '95%', ry: '60%' },
          { c: t.brand, o: 0.38, cx: '100%', cy: '12%', rx: '72%', ry: '36%' },
          { c: t.violet, o: 0.32, cx: '0%', cy: '50%', rx: '66%', ry: '34%' },
        ]
      : // light mode: a plain, neutral page so whites stay white (coloured glows tinted the top of every screen)
        [];
  // overflow hidden: nothing may make the page wider than the screen (the web app could be dragged sideways)
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, overflow: 'hidden' }]}>
      <Svg width="100%" height={height}>
        <Defs>
          {glows.map((g, i) => (
            <RadialGradient key={i} id={`${id}g${i}`}>
              <Stop offset="0" stopColor={g.c} stopOpacity={g.o} />
              <Stop offset="0.55" stopColor={g.c} stopOpacity={g.o * 0.4} />
              <Stop offset="1" stopColor={g.c} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {glows.map((g, i) => (
          <Ellipse key={i} cx={g.cx} cy={g.cy} rx={g.rx} ry={g.ry} fill={`url(#${id}g${i})`} />
        ))}
      </Svg>
    </View>
  );
}

/** Gradient header block in the current competition's colours. */
export function Hero({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <LinearGradient colors={[t.heroFrom, t.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={[{ borderRadius: R.xl, padding: 16, overflow: 'hidden' }, style]}>
      <View pointerEvents="none" style={{ position: 'absolute', right: -40, top: -40, width: 160, height: 160, borderRadius: 80, backgroundColor: alpha(t.brand, 0.16) }} />
      <DarkSurface>{children}</DarkSurface>
    </LinearGradient>
  );
}
