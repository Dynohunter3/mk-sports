import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ComponentProps, memo, ReactNode, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, PixelRatio, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text as RNText, TextProps, TextStyle, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { displayReserve, fitFontSize, joinTextPieces, RESERVE_MAX_CHARS } from '@/lib/textfit';
import { FONTS } from '@/theme/fonts';
import { alpha, cardShadow, mix, onColor, radius, soft, softBorder, solidAccent, space, TAB_BAR_SPACE, TAP, useTheme } from '@/theme/theme';

import { Backdrop, Glass } from './glass';
import { BouncingBall, Float, haptic, PressableScale } from './motion';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 20, color, style }: { name: string; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return <MaterialCommunityIcons name={name as IconName} size={size} color={color ?? t.textDim} style={style} />;
}

type Variant = 'hero' | 'score' | 'display' | 'title' | 'h2' | 'h3' | 'body' | 'small' | 'tiny' | 'label' | 'mono';
// display variants use the condensed sports face; Android cannot combine a custom family with fontWeight, so
// any weight passed to them is dropped (the face itself is the weight)
const DISPLAY = new Set<Variant>(['hero', 'score', 'display', 'title', 'h2', 'label']);
const VARIANTS: Record<Variant, TextStyle> = {
  hero: { fontFamily: FONTS.displayItalic, fontSize: 40, lineHeight: 44, letterSpacing: 0.3 },
  score: { fontFamily: FONTS.display, fontSize: 34, lineHeight: 38, fontVariant: ['tabular-nums'] },
  display: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 32, letterSpacing: 0.2, textTransform: 'uppercase' },
  title: { fontFamily: FONTS.display, fontSize: 26, lineHeight: 30, letterSpacing: 0.3, textTransform: 'uppercase' },
  h2: { fontFamily: FONTS.display, fontSize: 21, lineHeight: 25, letterSpacing: 0.2 },
  h3: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 15 },
  small: { fontSize: 13 },
  tiny: { fontSize: 11 },
  label: { fontFamily: FONTS.displaySemi, fontSize: 14, letterSpacing: 1, textTransform: 'uppercase' },
  mono: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
};

export function Text({ v = 'body', dim, muted, color, style, children, ...rest }: TextProps & { v?: Variant; dim?: boolean; muted?: boolean; color?: string }) {
  const t = useTheme();
  let extra = style;
  if (DISPLAY.has(v) && style) {
    const flat = { ...(StyleSheet.flatten(style) ?? {}) };
    delete flat.fontWeight;
    extra = flat;
  }
  // "LV {level} · {name}" becomes one string: Android could hide the end of text written in pieces (lib/textfit)
  const text = joinTextPieces(children);
  // Android: short text in the display face ("16:30", "18", "1–0", a team code) gets room for its real width, or the
  // phone could drop its last character (lib/textfit, reserveWidth)
  const reserve = Platform.OS === 'android' ? androidReserve(v, text, extra, rest) : null;
  return (
    <RNText {...rest} style={[VARIANTS[v], { color: color ?? (muted ? t.textMuted : dim ? t.textDim : t.text) }, extra, reserve ? { minWidth: reserve } : null]}>
      {text}
    </RNText>
  );
}

/** The condensed sports faces, whether a display variant uses them or a style sets them on another variant. */
const DISPLAY_FONTS = new Set<string>([FONTS.display, FONTS.displayItalic, FONTS.displaySemi]);

function androidReserve(v: Variant, text: unknown, style: StyleProp<TextStyle>, props: TextProps): number | null {
  // cheap checks first: this runs for every Text on Android
  if ((typeof text !== 'string' && typeof text !== 'number') || String(text).length > RESERVE_MAX_CHARS) return null;
  if (!DISPLAY.has(v) && !style) return null;
  const base = VARIANTS[v];
  const flat: TextStyle = StyleSheet.flatten(style) ?? {};
  if (!DISPLAY_FONTS.has(flat.fontFamily ?? base.fontFamily ?? '')) return null;
  const variant = flat.fontVariant ?? base.fontVariant;
  const reserve = displayReserve(text, {
    size: flat.fontSize ?? base.fontSize ?? 15,
    letterSpacing: flat.letterSpacing ?? base.letterSpacing,
    upper: (flat.textTransform ?? base.textTransform) === 'uppercase',
    tabular: Array.isArray(variant) && variant.includes('tabular-nums'),
    fontScale: props.allowFontScaling === false ? 1 : Math.min(PixelRatio.getFontScale(), props.maxFontSizeMultiplier || Infinity),
    numberOfLines: props.numberOfLines,
    shrinks: !!props.adjustsFontSizeToFit,
    // a box its parent sizes is as wide as it needs to be already
    sized: [flat.width, flat.minWidth, flat.flex, flat.flexGrow, flat.flexBasis].some((x) => x !== undefined),
  });
  // a maxWidth still applies: the text ends in "…" or wraps there as before
  return reserve !== null && typeof flat.maxWidth === 'number' ? Math.min(reserve, flat.maxWidth) : reserve;
}

/**
 * Display text (a team name) sized so its longest word fits the width it is given, on every platform
 * (adjustsFontSizeToFit does nothing on the web; see lib/textfit). Give it a width that does not depend on its text
 * (flex: 1 in a row, or alignSelf: 'stretch' in a column), or it would only ever measure itself.
 */
export function FitText({
  children,
  size,
  min = 13,
  lineRatio = 1.15,
  upper,
  oneLine,
  style,
  ...rest
}: Omit<ComponentProps<typeof Text>, 'children'> & { children: string; size: number; min?: number; lineRatio?: number; upper?: boolean; oneLine?: boolean }) {
  const [width, setWidth] = useState(0);
  const flat = StyleSheet.flatten(style) ?? {};
  const letterSpacing = typeof flat.letterSpacing === 'number' ? flat.letterSpacing : (VARIANTS[rest.v ?? 'body'].letterSpacing ?? 0);
  const fs = fitFontSize(children, width, size, min, { upper, letterSpacing, oneLine });
  // minWidth 0: on the web a flex item is never narrower than its longest word, so the measured width grew with the
  // font size and could settle on a size too big for the box (a 17px "Bournemouth" 14px over a match card, found by
  // the screen checks). Android's layout already lets it shrink.
  return (
    <Text {...rest} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={[{ minWidth: 0 }, style, { fontSize: fs, lineHeight: Math.round(fs * lineRatio) }]}>
      {children}
    </Text>
  );
}

export function Screen({
  children,
  scroll = false,
  edges = ['top'],
  padded = true,
  refreshControl,
  tab = false,
  backdrop = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
  padded?: boolean;
  refreshControl?: ComponentProps<typeof ScrollView>['refreshControl'];
  /** A tab screen: leaves room for the floating tab bar. */
  tab?: boolean;
  backdrop?: boolean;
}) {
  const t = useTheme();
  const inner = padded ? { paddingHorizontal: space.lg } : null;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {backdrop ? <Backdrop /> : null}
      <SafeAreaView edges={edges} style={{ flex: 1 }}>
        {scroll ? (
          <ScrollView contentContainerStyle={[inner, { paddingBottom: tab ? TAB_BAR_SPACE + space.lg : space.xxl }]} refreshControl={refreshControl} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, inner]}>{children}</View>
        )}
      </SafeAreaView>
    </View>
  );
}

export function Card({ children, style, onPress, accessibilityLabel, tint }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string; tint?: string | null }) {
  return (
    <Glass style={style} onPress={onPress} accessibilityLabel={accessibilityLabel} tint={tint}>
      {children}
    </Glass>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  loading,
  style,
  color,
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: string;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  color?: string;
}) {
  const t = useTheme();
  const base = kind === 'primary' ? color ?? t.brand : kind === 'danger' ? t.live : null;
  const bg = base ?? (kind === 'secondary' ? t.glass : 'transparent');
  const fg = kind === 'primary' ? (color ? '#fff' : t.brandText) : kind === 'danger' ? '#fff' : kind === 'ghost' ? t.brand : t.text;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      feedback={kind === 'primary' ? 'thud' : 'tap'}
      style={[styles.button, { backgroundColor: bg, borderColor: kind === 'secondary' ? t.glassBorder : 'transparent', opacity: disabled ? 0.45 : 1, overflow: 'hidden' }, style]}
    >
      {base ? (
        <LinearGradient pointerEvents="none" colors={[mix(base, '#FFFFFF', 0.18), base, mix(base, '#000000', 0.12)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      ) : null}
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} color={fg} size={20} /> : null}
      <Text v="h2" color={fg} style={{ fontSize: 19, lineHeight: 22, letterSpacing: 0.8, textTransform: 'uppercase' }}>
        {title}
      </Text>
    </PressableScale>
  );
}

export const Chip = memo(function Chip({ label, selected, onPress, color, icon, disabled, badge, left }: { label: string; selected?: boolean; onPress?: () => void; color?: string; icon?: string; disabled?: boolean; badge?: string; left?: ReactNode }) {
  const t = useTheme();
  // light mode: the chosen chip is filled solid (a see-through tint on white looks washed out), deep enough for white text
  const solid = !!selected && t.mode === 'light';
  const accent = color ? (solid ? solidAccent(color, t) : color) : t.brand;
  const fg = solid ? onColor(accent) : selected ? t.text : t.textDim;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      feedback="select"
      scaleTo={0.92}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      style={[styles.chip, { borderColor: selected ? accent : t.glassBorder, backgroundColor: solid ? accent : selected ? alpha(accent, 0.22) : t.glass, opacity: disabled ? 0.45 : 1 }, !selected && cardShadow(t, 0.5)]}
    >
      {left ?? null}
      {icon ? <Icon name={icon} size={18} color={solid ? fg : selected ? accent : t.textDim} /> : null}
      <Text v="small" style={{ fontWeight: selected ? '700' : '500' }} color={fg}>
        {label}
      </Text>
      {badge ? (
        <View style={{ minWidth: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: solid ? fg : selected ? accent : alpha(t.text, 0.1), alignItems: 'center' }}>
          <Text v="tiny" color={solid ? accent : selected ? '#04120B' : t.textDim} style={{ fontWeight: '800' }}>
            {badge}
          </Text>
        </View>
      ) : null}
    </PressableScale>
  );
});

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: space.xs }}>
      {children}
    </ScrollView>
  );
}

/**
 * Tabs in a row that scrolls sideways (match page, News, Stats). With `fade` (the colour behind the row, which must
 * be plain: over a gradient the fade shows as a box), the right edge fades out while some tabs don't fit, so it's
 * clear there are more (the match page's Table tab was easy to miss on a narrow phone).
 */
function ScrollTabs<T extends string>({ options, value, onChange, fade }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; fade?: string }) {
  const t = useTheme();
  const [box, setBox] = useState({ w: 0, cw: 0, x: 0 });
  const hidden = (b: { w: number; cw: number }, x: number) => b.w > 0 && x + b.w < b.cw - 4;
  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.lg, paddingVertical: space.xs }}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          setBox((b) => (b.w === w ? b : { ...b, w }));
        }}
        onContentSizeChange={(cw) => setBox((b) => (b.cw === cw ? b : { ...b, cw }))}
        // redraws only when the fade comes or goes, not on every scroll step
        onScroll={(e) => {
          const x = e.nativeEvent.contentOffset.x;
          setBox((b) => (hidden(b, x) === hidden(b, b.x) ? b : { ...b, x }));
        }}
        scrollEventThrottle={32}
      >
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => {
                if (!on) haptic.select();
                onChange(o.value);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={{ minHeight: 40, justifyContent: 'center' }}
            >
              <Text v="h2" color={on ? t.brand : t.textDim} style={{ fontSize: 18, lineHeight: 22, letterSpacing: 0.4, textTransform: 'uppercase' }}>
                {o.label}
              </Text>
              <View style={{ height: 3, borderRadius: 1.5, marginTop: 3, backgroundColor: on ? t.brand : 'transparent', width: on ? 24 : 0, alignSelf: 'center' }} />
            </Pressable>
          );
        })}
      </ScrollView>
      {fade && hidden(box, box.x) ? (
        <LinearGradient pointerEvents="none" colors={[alpha(fade, 0), fade]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 44 }} />
      ) : null}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange, scroll, fade }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; scroll?: boolean; fade?: string }) {
  const t = useTheme();
  if (scroll) return <ScrollTabs options={options} value={value} onChange={onChange} fade={fade} />;
  return (
    <View style={[styles.segmented, { backgroundColor: t.glass, borderColor: t.glassBorder }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              if (!on) haptic.select();
              onChange(o.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.segment, on && (t.mode === 'light' ? { backgroundColor: t.brand } : { backgroundColor: alpha(t.brand, 0.18), borderColor: alpha(t.brand, 0.6), borderWidth: 1 })]}
          >
            <Text v="small" style={{ fontWeight: on ? '800' : '500' }} dim={!on} color={on && t.mode === 'light' ? t.brandText : undefined}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A section's title: its icon on a coloured tile and the title in the display face, with an optional action pill. */
export function SectionHeader({ title, action, onAction, icon, color }: { title: string; action?: string; onAction?: () => void; icon?: string; color?: string }) {
  const t = useTheme();
  const c = color ?? t.brand;
  const light = t.mode === 'light';
  return (
    <View style={styles.sectionHeader}>
      {icon ? (
        // light mode: a solid tile with a white or black icon; dark mode: a glowing tint of the colour
        <View style={{ width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: light ? c : alpha(c, 0.16), borderWidth: light ? 0 : 1, borderColor: alpha(c, 0.4) }}>
          <Icon name={icon} size={15} color={light ? onColor(c) : c} />
        </View>
      ) : (
        <View style={{ width: 3, height: 18, borderRadius: 1.5, backgroundColor: c }} />
      )}
      {/* two lines: on a 360dp phone the longer headers ("Football: how good are the probabilities?") ended in "…" */}
      <Text v="h2" numberOfLines={2} style={{ flex: 1, fontSize: 18, lineHeight: 22, textTransform: 'uppercase' }} accessibilityRole="header">
        {title}
      </Text>
      {action ? (
        <PressableScale
          onPress={onAction}
          hitSlop={8}
          accessibilityRole="button"
          feedback="select"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 10, paddingRight: 6, paddingVertical: 5, borderRadius: 14, backgroundColor: light ? soft(t, t.brand, 0.12) : alpha(t.brand, 0.12) }}
        >
          <Text v="tiny" color={t.brand} style={{ fontWeight: '800' }}>
            {action}
          </Text>
          <Icon name="chevron-right" size={15} color={t.brand} />
        </PressableScale>
      ) : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const t = useTheme();
  return (
    <View style={styles.center}>
      <BouncingBall color={t.brand}>
        <Icon name="soccer" size={36} color={t.text} />
      </BouncingBall>
      {label ? (
        <Text dim style={{ marginTop: space.md }}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

export function EmptyState({ icon = 'calendar-blank', title, body, action, onAction }: { icon?: string; title: string; body?: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={[styles.center, { paddingVertical: space.xxl }]}>
      <Float>
        <View style={{ width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: soft(t, t.brand, 0.12), borderWidth: 1, borderColor: softBorder(t, t.brand, 0.3) }}>
          <Icon name={icon} size={36} color={t.brand} />
        </View>
      </Float>
      <Text v="h2" style={{ marginTop: space.md, textAlign: 'center' }}>
        {title}
      </Text>
      {body ? (
        <Text dim style={{ marginTop: space.xs, textAlign: 'center', maxWidth: 320 }}>
          {body}
        </Text>
      ) : null}
      {action ? <Button title={action} onPress={onAction} kind="secondary" style={{ marginTop: space.lg }} /> : null}
    </View>
  );
}

/** Shown when we're rendering cached data because the network failed. */
export function StatusBanner({ error, offline, updatedAt, onRetry }: { error?: string; offline?: boolean; updatedAt?: number; onRetry?: () => void }) {
  const t = useTheme();
  if (!error) return null;
  const when = updatedAt ? new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <Pressable onPress={onRetry} accessibilityRole="button" style={[styles.banner, { backgroundColor: t.pending + '22', borderColor: t.pending }]}>
      <Icon name={offline ? 'wifi-off' : 'alert-circle-outline'} color={t.pending} />
      <Text v="small" style={{ flex: 1 }}>
        {offline ? "You're offline" : error}
        {when ? ` · showing data from ${when}` : ''}
      </Text>
      <Text v="small" color={t.pending} style={{ fontWeight: '700' }}>
        Retry
      </Text>
    </Pressable>
  );
}

export function Disclaimer({ compact }: { compact?: boolean }) {
  const t = useTheme();
  return (
    <View style={[styles.disclaimer, { borderColor: t.border }]}>
      <Icon name="information-outline" size={16} color={t.textMuted} />
      <Text v="tiny" muted style={{ flex: 1 }}>
        {compact
          ? 'For information & entertainment only. Not betting advice. Free to play, no real money.'
          : 'Predictions are for information and entertainment only and are not betting advice. The pick game is free to play: no real-money stakes or prizes.'}
      </Text>
    </View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

/** A number with its label: a glow of its colour from the top edge, so a row of them reads as a set of gauges. */
export function StatTile({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  const t = useTheme();
  const c = color ?? t.brand;
  return (
    <View style={[styles.stat, { backgroundColor: t.glass, borderColor: t.glassBorder, overflow: 'hidden' }, cardShadow(t)]}>
      <LinearGradient pointerEvents="none" colors={[alpha(c, t.mode === 'dark' ? 0.22 : 0.12), alpha(c, 0)]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 3, backgroundColor: c }} />
      <Text v="tiny" muted style={{ fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 }}>
        {label}
      </Text>
      <Text v="display" color={color} style={{ marginTop: 2, fontSize: 26, lineHeight: 30 }}>
        {value}
      </Text>
      {sub ? (
        <Text v="tiny" dim>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  button: { minHeight: TAP, borderRadius: radius.md, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, borderWidth: 1 },
  chip: { minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 3, borderWidth: StyleSheet.hairlineWidth },
  segment: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xl, marginBottom: space.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, marginVertical: space.sm, minHeight: TAP },
  disclaimer: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', paddingVertical: space.md, marginTop: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
  stat: { flex: 1, minWidth: 96, padding: space.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
});
