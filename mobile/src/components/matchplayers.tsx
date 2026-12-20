/**
 * The match page's Players tab: everyone who has been on the pitch, ranked by one of ESPN's match numbers
 * (or MK Sports' xG from their shots), with minutes played. No ratings: only counted numbers.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { LineupPlayer, MatchCentre, MatchDetail } from '@/api/types';
import { rankPlayers, SORTS, type SortKey } from '@/data/matchplayers';
import { alpha, space, useTheme } from '@/theme/theme';

import { KitShirt } from './crest';
import { Glass } from './glass';
import { Chip, ChipRow, EmptyState, Icon, Row, Text } from './ui';

export function MatchPlayers({ m, c, loading, kits }: { m: MatchDetail; c: MatchCentre | undefined; loading: boolean; kits: { home: [string, string]; away: [string, string] } }) {
  const t = useTheme();
  const [sort, setSort] = useState<SortKey>('ga');
  if (!c?.lineups) {
    return <EmptyState icon="account-group-outline" title={loading ? 'Loading players…' : 'Line-ups not announced yet'} body={loading ? undefined : 'Player numbers appear here once the teams are named and the match is under way.'} />;
  }
  if (m.status === 'scheduled') {
    return <EmptyState icon="account-group-outline" title="Not kicked off yet" body="Each player's goals, shots, xG, saves and minutes appear here once the match starts." />;
  }
  const sorts = SORTS.filter((s) => s.key !== 'xg' || !!c.xg);
  const active = sorts.find((s) => s.key === sort) ?? sorts[0];
  const { rows, rest } = rankPlayers(c.lineups, active.key);
  const team = (side: 'home' | 'away') => (side === 'home' ? m.home : m.away);
  const open = (p: LineupPlayer) => p.id && router.push({ pathname: '/player/[id]', params: { id: p.id, league: m.league.id, match: m.id } });
  return (
    <View style={{ marginTop: space.md }}>
      <ChipRow>
        {sorts.map((s) => (
          <Chip key={s.key} label={s.label} selected={s.key === active.key} onPress={() => setSort(s.key)} />
        ))}
      </ChipRow>
      <Glass padded={false} style={{ marginTop: space.sm }}>
        {rows.length ? (
          rows.map(({ p, side, value, rank, detail }, i) => {
            const [kit, trim] = kits[side];
            return (
              <Pressable
                key={`${side}-${p.id || p.name}`}
                onPress={() => open(p)}
                disabled={!p.id}
                accessibilityRole="button"
                accessibilityLabel={`${rank}. ${p.name}, ${team(side).short_name}, ${active.spoken(value)}${p.minutes !== null && p.minutes !== undefined ? `, ${p.minutes} minutes` : ''}`}
                style={({ pressed }) => ({ backgroundColor: pressed ? alpha(t.text, 0.05) : 'transparent', borderTopWidth: i ? 1 : 0, borderColor: t.glassBorder })}
              >
                <Row gap={10} style={{ paddingHorizontal: space.md, paddingVertical: 9 }}>
                  <Text v="small" dim style={{ width: 20, textAlign: 'right', fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                    {rank}
                  </Text>
                  <KitShirt size={32} color={kit} trim={trim} number={p.jersey} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Row gap={5}>
                      <Text v="small" style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>
                        {p.short || p.name}
                      </Text>
                      {p.red ? <View style={{ width: 8, height: 11, borderRadius: 2, backgroundColor: '#EF4444' }} /> : p.yellow ? <View style={{ width: 8, height: 11, borderRadius: 2, backgroundColor: '#FACC15' }} /> : null}
                    </Row>
                    <Text v="tiny" muted numberOfLines={1}>
                      {[team(side).short_name, p.minutes !== null && p.minutes !== undefined ? `${p.minutes}'` : null, detail].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Text v="h2" color={rank === 1 ? t.brand : undefined} style={{ fontSize: 18, lineHeight: 21, fontVariant: ['tabular-nums'] }}>
                    {active.fmt(value)}
                  </Text>
                </Row>
              </Pressable>
            );
          })
        ) : (
          <Row gap={8} style={{ padding: space.lg }}>
            <Icon name="information-outline" size={16} />
            <Text v="small" dim style={{ flex: 1 }}>
              {active.none}
            </Text>
          </Row>
        )}
      </Glass>
      <Text v="tiny" muted style={{ marginTop: space.xs }}>
        {rest ? `${rest} other player${rest === 1 ? '' : 's'} who ${rest === 1 ? 'has' : 'have'} played ${rest === 1 ? 'has' : 'have'} none. ` : ''}
        Numbers are ESPN&apos;s{c.xg ? '; xG is MK Sports’ estimate from each player’s shots' : ''}. Tap a player for their shots and season.
      </Text>
    </View>
  );
}
