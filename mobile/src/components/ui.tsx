import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ComponentProps, memo, ReactNode, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, PixelRatio, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Switch, type SwitchProps, Text as RNText, TextProps, TextStyle, View, ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { displayReserve, Face, fitFontSize, joinTextPieces, RESERVE_MAX_CHARS } from '@/lib/textfit';
import { calmWeight, FONTS, sansFace } from '@/theme/fonts';
import { alpha, cardShadow, radius, soft, softBorder, space, TAP, useTheme } from '@/theme/theme';

import { useDockSpace } from './dock';
import { Backdrop, Glass } from './glass';
import { BouncingBall, Float, haptic, PressableScale } from './motion';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 20, color, style }: { name: string; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return <MaterialCommunityIcons name={name as IconName} size={size} color={color ?? t.textDim} style={style} />;
}

type Variant = 'hero' | 'score' | 'display' | 'title' | 'h2' | 'h3' | 'body' | 'small' | 'tiny' | 'label' | 'mono';
/**
 * The type scale, in one face (Figtree) and sentence case: weight and size carry the hierarchy, so headings no longer
 * shout in capitals. Every weight is its own font file (theme/fonts), so a variant's weight picks the file and no
 * fontWeight reaches the platform (Android can't combine one with a custom family; a browser would fake a bolder one).
 */
const VARIANTS: Record<Variant, TextStyle> = {
  hero: { fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  score: { fontSize: 30, lineHeight: 36, fontVariant: ['tabular-nums'] },
  display: { fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
  title: { fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  h2: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  h3: { fontSize: 16 },
  body: { fontSize: 15 },
  small: { fontSize: 13 },
  tiny: { fontSize: 11 },
  label: { fontSize: 13, lineHeight: 18 },
  mono: { fontSize: 15, fontVariant: ['tabular-nums'] },
};
const WEIGHT: Record<Variant, number> = { hero: 800, score: 700, display: 700, title: 700, h2: 700, h3: 600, body: 400, small: 400, tiny: 400, label: 600, mono: 600 };
const BASE = Object.fromEntries(
  (Object.keys(VARIANTS) as Variant[]).map((v) => [v, { ...VARIANTS[v], fontFamily: sansFace(WEIGHT[v]) }]),
) as Record<Variant, TextStyle>;

/**
 * A style's own changes to its variant: a weight becomes its font file (one step lighter, see calmWeight), and a
 * size without a line height keeps the variant's spacing between lines.
 */
function ownStyle(v: Variant, style: StyleProp<TextStyle>): TextStyle | null {
  if (!style) return null;
  const flat: { -readonly [K in keyof TextStyle]: TextStyle[K] } = { ...(StyleSheet.flatten(style) ?? {}) };
  if (flat.fontWeight != null) {
    if (!flat.fontFamily) flat.fontFamily = sansFace(calmWeight(flat.fontWeight));
    delete flat.fontWeight;
  }
  const base = VARIANTS[v];
  if (typeof flat.fontSize === 'number' && flat.lineHeight == null && base.lineHeight && base.fontSize) {
    flat.lineHeight = Math.round((flat.fontSize * base.lineHeight) / base.fontSize);
  }
  return flat;
}

export function Text({ v = 'body', dim, muted, color, style, children, ...rest }: TextProps & { v?: Variant; dim?: boolean; muted?: boolean; color?: string }) {
  const t = useTheme();
  const extra = ownStyle(v, style);
  // "LV {level} · {name}" becomes one string: Android could hide the end of text written in pieces (lib/textfit)
  const text = joinTextPieces(children);
  // Android: short text ("16:30", "18", "1–0", a team code) gets room for its real width, or the phone could drop its
  // last character (lib/textfit, reserveWidth)
  const reserve = Platform.OS === 'android' ? androidReserve(v, text, extra, rest) : null;
  return (
    <RNText {...rest} style={[BASE[v], { color: color ?? (muted ? t.textMuted : dim ? t.textDim : t.text) }, extra, reserve ? { minWidth: reserve } : null]}>
      {text}
    </RNText>
  );
}

/** The condensed sports faces (the wordmark), which have their own width table. */
const DISPLAY_FONTS = new Set<string>([FONTS.display, FONTS.displayItalic, FONTS.displaySemi]);
const faceOf = (family: string | undefined): Face => (family && DISPLAY_FONTS.has(family) ? 'display' : 'sans');

function androidReserve(v: Variant, text: unknown, flat: TextStyle | null, props: TextProps): number | null {
  // cheap checks first: this runs for every Text on Android
  if ((typeof text !== 'string' && typeof text !== 'number') || String(text).length > RESERVE_MAX_CHARS) return null;
  const base = BASE[v];
  const s: TextStyle = flat ?? {};
  const variant = s.fontVariant ?? base.fontVariant;
  const reserve = displayReserve(text, {
    face: faceOf(s.fontFamily ?? base.fontFamily),
    size: s.fontSize ?? base.fontSize ?? 15,
    letterSpacing: s.letterSpacing ?? base.letterSpacing,
    upper: (s.textTransform ?? base.textTransform) === 'uppercase',
    tabular: Array.isArray(variant) && variant.includes('tabular-nums'),
    fontScale: props.allowFontScaling === false ? 1 : Math.min(PixelRatio.getFontScale(), props.maxFontSizeMultiplier || Infinity),
    numberOfLines: props.numberOfLines,
    shrinks: !!props.adjustsFontSizeToFit,
    // a box its parent sizes is as wide as it needs to be already
    sized: [s.width, s.minWidth, s.flex, s.flexGrow, s.flexBasis].some((x) => x !== undefined),
  });
  // a maxWidth still applies: the text ends in "…" or wraps there as before
  return reserve !== null && typeof s.maxWidth === 'number' ? Math.min(reserve, s.maxWidth) : reserve;
}

/**
 * Text (a team name) sized so its longest word fits the width it is given, on every platform (adjustsFontSizeToFit
 * does nothing on the web; see lib/textfit). Give it a width that does not depend on its text (flex: 1 in a row, or
 * alignSelf: 'stretch' in a column), or it would only ever measure itself.
 */
export function FitText({
  children,
  size,
  min = 12,
  lineRatio = 1.2,
  upper,
  oneLine,
  style,
  ...rest
}: Omit<ComponentProps<typeof Text>, 'children'> & { children: string; size: number; min?: number; lineRatio?: number; upper?: boolean; oneLine?: boolean }) {
  const [width, setWidth] = useState(0);
  const flat = StyleSheet.flatten(style) ?? {};
  const base = VARIANTS[rest.v ?? 'body'];
  const letterSpacing = typeof flat.letterSpacing === 'number' ? flat.letterSpacing : (base.letterSpacing ?? 0);
  const fs = fitFontSize(children, width, size, min, { upper, letterSpacing, oneLine, face: faceOf(flat.fontFamily) });
  // minWidth 0: on the web a flex item is never narrower than its longest word, so the measured width grew with the
  // font size and could settle on a size too big for the box (a 17px "Bournemouth" 14px over a match card, found by
  // the screen checks). Android's layout already lets it shrink.
  return (
    <Text {...rest} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={[{ minWidth: 0 }, style, { fontSize: fs, lineHeight: Math.round(fs * lineRatio) }]}>
      {children}
    </Text>
  );
}

/**
 * Bottom padding for a page that scrolls (not a tab: those use useDockSpace). The app draws behind Android's
 * navigation bar, so without the bar's height a page's last row stays under its buttons.
 */
export function useEndSpace(min: number = space.xxl): number {
  return useSafeAreaInsets().bottom + min;
}

/**
 * An on/off switch. Android colours its switches for the phone's theme, not the app's: with the app dark on a phone
 * in light mode, a switch that is off showed only its knob. So Android gets the app's colours; the web keeps its own.
 */
export function Toggle(props: Pick<SwitchProps, 'value' | 'disabled' | 'onValueChange' | 'accessibilityLabel'>) {
  const t = useTheme();
  if (Platform.OS !== 'android') return <Switch {...props} />;
  return (
    <Switch
      {...props}
      trackColor={{ false: alpha(t.text, 0.28), true: alpha(t.brand, 0.45) }}
      thumbColor={props.value ? t.brand : t.mode === 'dark' ? '#C9D1E0' : '#FFFFFF'}
      style={props.disabled ? { opacity: 0.45 } : undefined}
    />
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
  const dockSpace = useDockSpace();
  const endSpace = useEndSpace();
  const inner = padded ? { paddingHorizontal: space.lg } : null;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {backdrop ? <Backdrop /> : null}
      <SafeAreaView edges={edges} style={{ flex: 1 }}>
        {scroll ? (
          <ScrollView contentContainerStyle={[inner, { paddingBottom: tab ? dockSpace : endSpace }]} refreshControl={refreshControl} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, inner]}>{children}</View>
        )}
      </SafeAreaView>
    </View>
  );
}

/** An icon on a soft disc of the brand colour: how a card or row shows what it is, in place of coloured tiles. */
export function IconCircle({ name, size = 40, color }: { name: string; size?: number; color?: string }) {
  const t = useTheme();
  const c = color ?? t.brand;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: t.mode === 'light' ? soft(t, c, 0.1) : alpha(c, 0.14) }}>
      <Icon name={name} size={Math.round(size * 0.52)} color={c} />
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
      style={[styles.button, { backgroundColor: bg, borderColor: kind === 'secondary' ? t.border : 'transparent', opacity: disabled ? 0.45 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} color={fg} size={19} /> : null}
      <Text v="h3" color={fg}>
        {title}
      </Text>
    </PressableScale>
  );
}

export const Chip = memo(function Chip({ label, selected, onPress, icon, disabled, badge, left }: { label: string; selected?: boolean; onPress?: () => void; icon?: string; disabled?: boolean; badge?: string; left?: ReactNode }) {
  const t = useTheme();
  // one accent for every chosen chip: light mode fills it with the brand colour, dark mode tints it
  const solid = !!selected && t.mode === 'light';
  const accent = t.brand;
  const fg = solid ? t.brandText : selected ? t.text : t.textDim;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      feedback="select"
      scaleTo={0.92}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      style={[styles.chip, { borderColor: selected ? accent : t.border, backgroundColor: solid ? accent : selected ? alpha(accent, 0.16) : 'transparent', opacity: disabled ? 0.45 : 1 }]}
    >
      {left ?? null}
      {icon ? <Icon name={icon} size={17} color={solid ? fg : selected ? accent : t.textMuted} /> : null}
      <Text v="small" style={{ fontWeight: selected ? '600' : '500' }} color={fg}>
        {label}
      </Text>
      {badge ? (
        <View style={{ minWidth: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: solid ? fg : selected ? accent : alpha(t.text, 0.1), alignItems: 'center' }}>
          <Text v="tiny" color={solid ? accent : selected ? t.brandText : t.textDim} style={{ fontWeight: '700' }}>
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
        contentContainerStyle={{ gap: space.xl, paddingVertical: space.xs }}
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
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text v="body" color={on ? t.text : t.textMuted} style={{ fontWeight: on ? '700' : '500' }}>
                {o.label}
              </Text>
              <View style={{ height: 3, borderRadius: 1.5, marginTop: 6, backgroundColor: on ? t.brand : 'transparent' }} />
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
    <View style={[styles.segmented, { backgroundColor: t.mode === 'light' ? t.surface2 : alpha('#FFFFFF', 0.06) }]}>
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
            style={[styles.segment, on && [{ backgroundColor: t.mode === 'light' ? '#FFFFFF' : alpha('#FFFFFF', 0.12) }, cardShadow(t, 0.6)]]}
          >
            <Text v="small" style={{ fontWeight: on ? '700' : '500' }} muted={!on}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A section's title in plain text, with an optional link on the right ("See all"). */
export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={styles.sectionHeader}>
      {/* two lines: on a 360dp phone the longer headers ("Football: how good are the probabilities?") ended in "…" */}
      <Text v="h2" numberOfLines={2} style={{ flex: 1 }} accessibilityRole="header">
        {title}
      </Text>
      {action ? (
        <PressableScale onPress={onAction} hitSlop={10} accessibilityRole="button" feedback="select" style={{ flexDirection: 'row', alignItems: 'center', gap: 1, paddingVertical: 4 }}>
          <Text v="small" color={t.brand} style={{ fontWeight: '600' }}>
            {action}
          </Text>
          <Icon name="chevron-right" size={17} color={t.brand} />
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

export function Disclaimer(_: { compact?: boolean }) {
  const t = useTheme();
  return (
    <View style={[styles.disclaimer, { borderColor: t.border }]}>
      <Icon name="information-outline" size={16} color={t.textMuted} />
      <Text v="tiny" muted style={{ flex: 1 }}>
        For entertainment only. Not betting advice. Free to play.
      </Text>
    </View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

/** A number with its label. A colour is for meaning only (red for a red card, green above expectation). */
export function StatTile({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  const t = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: t.glass, borderColor: t.glassBorder }, cardShadow(t)]}>
      <Text v="small" muted>
        {label}
      </Text>
      <Text v="title" color={color} style={{ marginTop: 4 }}>
        {value}
      </Text>
      {sub ? (
        <Text v="tiny" muted>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  button: { minHeight: TAP, borderRadius: radius.md, paddingHorizontal: space.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, borderWidth: 1 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  segment: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xxl, marginBottom: space.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, marginVertical: space.sm, minHeight: TAP },
  disclaimer: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', paddingVertical: space.md, marginTop: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
  stat: { flex: 1, minWidth: 96, padding: space.lg, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
});
