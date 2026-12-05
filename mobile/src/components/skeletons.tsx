/**
 * Placeholder layouts shown while a screen's data loads, shaped like the screen that follows so nothing jumps when it
 * arrives (Home has its own in (tabs)/index.tsx). The sheen stops when the system asks for reduced motion.
 */
import { router } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alpha, radius, space, useTheme } from '@/theme/theme';

import { PressableScale, Skeleton } from './motion';
import { Icon, Row } from './ui';

/** The match page: the hero with both crests and the score, the tabs, then two cards. */
export function MatchSkeleton() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const base = alpha(t.text, 0.07);
  const crest = alpha(t.text, 0.1);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} accessibilityLabel="Loading the match" accessibilityRole="progressbar">
      <View style={{ backgroundColor: alpha(t.text, 0.05), paddingTop: insets.top + space.sm, paddingBottom: space.xl, paddingHorizontal: space.lg }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <PressableScale
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={10}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: alpha(t.text, 0.1), alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="chevron-left" size={26} color={t.text} />
          </PressableScale>
          <Skeleton width={120} height={14} base={base} />
          <View style={{ width: 40 }} />
        </Row>
        <Row style={{ marginTop: space.lg, justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <TeamSide base={base} crest={crest} />
          <View style={{ width: 128, alignItems: 'center', paddingTop: 18 }}>
            <Skeleton width={96} height={44} radius={12} base={crest} />
            <Skeleton width={60} height={12} style={{ marginTop: space.sm }} base={base} />
          </View>
          <TeamSide base={base} crest={crest} />
        </Row>
      </View>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
        <Row>
          {[84, 72, 64, 80].map((w, i) => (
            <Skeleton key={i} width={w} height={36} radius={18} base={base} />
          ))}
        </Row>
        <Skeleton height={150} radius={radius.lg} style={{ marginTop: space.md }} base={base} />
        <Skeleton height={110} radius={radius.lg} style={{ marginTop: space.sm }} base={base} />
      </View>
    </View>
  );
}

function TeamSide({ base, crest }: { base: string; crest: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Skeleton width={84} height={84} radius={42} base={crest} />
      <Skeleton width={90} height={18} style={{ marginTop: space.sm }} base={base} />
    </View>
  );
}

/** A list screen under the top bar: optional filter chips, then cards. */
export function ListSkeleton({ rows = 4, chips = true, hero = false, height = 120 }: { rows?: number; chips?: boolean; hero?: boolean; height?: number }) {
  const t = useTheme();
  const base = alpha(t.text, 0.07);
  return (
    <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }} accessibilityLabel="Loading" accessibilityRole="progressbar">
      {hero ? <Skeleton height={150} radius={radius.xl} base={alpha(t.text, 0.09)} style={{ marginBottom: space.md }} /> : null}
      {chips ? (
        <Row style={{ marginBottom: space.md }}>
          {[96, 132, 88].map((w, i) => (
            <Skeleton key={i} width={w} height={36} radius={18} base={base} />
          ))}
        </Row>
      ) : null}
      <Skeleton width={150} height={14} base={base} style={{ marginBottom: space.sm }} />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={height} radius={radius.lg} style={{ marginBottom: space.sm }} base={base} />
      ))}
    </View>
  );
}
