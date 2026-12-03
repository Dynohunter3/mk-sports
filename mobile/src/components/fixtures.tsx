/**
 * Fixtures and results for one competition, grouped by day ("Today", "Yesterday", "Sat 6 Dec") with each match
 * on one centred line: home team, the score (or kick-off time), away team. Under it: full time, the live minute,
 * or the AI's call.
 */
import { router } from 'expo-router';
import { Fragment, memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { MatchCard } from '@/api/types';
import { finalLabel, TeamBadge } from '@/components/match';
import { PulseDot } from '@/components/motion';
import { Text } from '@/components/ui';
import { dateKey, dayLabel, kickoffTime } from '@/lib/format';
import { alpha, radius, space, useTheme } from '@/theme/theme';

const outcome = (m: MatchCard) => (m.home_score === null || m.away_score === null ? null : m.home_score > m.away_score ? 'home' : m.home_score < m.away_score ? 'away' : 'draw');

/** The line under the score: FT, the live minute, a postponement, or the AI's call. */
function Caption({ m }: { m: MatchCard }) {
  const t = useTheme();
  if (m.status === 'live')
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <PulseDot color={t.live} size={6} />
        <Text v="tiny" color={t.live} style={{ fontWeight: '800' }}>
          {m.clock ?? 'Live'}
        </Text>
      </View>
    );
  const p = m.prediction;
  const callName = p ? (p.pick === 'home' ? m.home.short_name : p.pick === 'away' ? m.away.short_name : 'Draw') : null;
  const callPct = p ? Math.round((p.pick === 'home' ? p.home : p.pick === 'away' ? p.away : p.draw ?? 0) * 100) : null;
  if (m.status === 'finished') {
    const right = p ? outcome(m) === p.pick : null;
    return (
      <Text v="tiny" muted style={{ fontWeight: '700' }}>
        {finalLabel(m.clock)}
        {right === null ? '' : right ? '  ·  AI ✓' : '  ·  AI ✗'}
      </Text>
    );
  }
  if (m.status === 'postponed' || m.status === 'cancelled')
    return (
      <Text v="tiny" color={t.pending} style={{ fontWeight: '700' }}>
        {m.status === 'postponed' ? 'Postponed' : 'Cancelled'}
      </Text>
    );
  return callName ? (
    <Text v="tiny" muted>
      AI: {callName} {callPct}%
    </Text>
  ) : null;
}

export const FixtureRow = memo(function FixtureRow({ m }: { m: MatchCard }) {
  const t = useTheme();
  const started = m.status === 'live' || m.status === 'finished';
  const live = m.status === 'live';
  const won = outcome(m);
  const name = (side: 'home' | 'away') => (
    <Text
      v="body"
      numberOfLines={1}
      style={{ flex: 1, textAlign: side === 'home' ? 'right' : 'left', fontWeight: '800', opacity: m.status === 'finished' && won && won !== side && won !== 'draw' ? 0.6 : 1 }}
    >
      {m[side].short_name}
    </Text>
  );
  return (
    <Pressable
      onPress={() => !m.offline && router.push(`/match/${m.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${m.home.name} ${started ? `${m.home_score} ${m.away.name} ${m.away_score}` : `against ${m.away.name} at ${kickoffTime(m.start_time)}`}`}
      style={({ pressed }) => [st.row, pressed && { backgroundColor: alpha(t.text, 0.05) }]}
    >
      <View style={st.line}>
        {name('home')}
        <TeamBadge team={m.home} size={28} />
        <View style={[st.box, { backgroundColor: started ? (t.mode === 'dark' ? alpha('#000000', 0.35) : alpha(t.text, 0.06)) : 'transparent', borderColor: live ? t.live : started ? 'transparent' : alpha(t.text, 0.15) }]}>
          <Text v="h2" color={live ? t.live : t.text} style={{ fontSize: started ? 20 : 17, lineHeight: 24, fontVariant: ['tabular-nums'] }}>
            {started ? `${m.home_score ?? 0} - ${m.away_score ?? 0}` : kickoffTime(m.start_time)}
          </Text>
        </View>
        <TeamBadge team={m.away} size={28} />
        {name('away')}
      </View>
      <View style={{ alignItems: 'center', marginTop: 4, minHeight: 14 }}>
        <Caption m={m} />
      </View>
    </Pressable>
  );
});

/** One match, with its day's heading when it is the first of that day in the list. */
export function FixtureItem({ m, prev, index }: { m: MatchCard; prev?: MatchCard; index: number }) {
  const t = useTheme();
  const first = !prev || dateKey(new Date(prev.start_time)) !== dateKey(new Date(m.start_time));
  return (
    <Fragment>
      {first ? (
        <Text v="h3" style={{ marginTop: index ? space.xl : space.sm, marginBottom: space.xs }}>
          {dayLabel(new Date(m.start_time))}
          {m.round ? (
            <Text v="small" color={t.textMuted}>
              {'  '}
              {m.round}
            </Text>
          ) : null}
        </Text>
      ) : null}
      <FixtureRow m={m} />
    </Fragment>
  );
}

/** Matches grouped by local day, in the order given (fixtures soonest first, results latest first). */
export function FixtureList({ items }: { items: MatchCard[] }) {
  return (
    <View>
      {items.map((m, i) => (
        <FixtureItem key={m.id} m={m} prev={items[i - 1]} index={i} />
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  row: { paddingVertical: space.md, borderRadius: radius.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  box: { minWidth: 70, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
});
