import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { Article, MatchCard } from '@/api/types';
import { LEAGUE_BY_SLUG } from '@/data/leagues';
import { kickoffTime, matchProgress, pct } from '@/lib/format';
import { alpha, cardShadow, forWhiteText, matchColors, mix, pastel, radius, space, useTheme } from '@/theme/theme';
import { FONTS } from '@/theme/fonts';

import { ProbabilityBar, StatusPill, TeamBadge } from './match';
import { PressableScale } from './motion';
import { Icon, Row, Text } from './ui';

export function timeAgo(iso: string): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const m = Math.round(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d}d ago`;
}

export async function openArticle(a: Article) {
  if (!a.url) return;
  try {
    await WebBrowser.openBrowserAsync(a.url, { toolbarColor: '#060A16', controlsColor: '#2CF59A' });
  } catch {
    /* no browser available */
  }
}

/** One side of a strip tile: the crest and the team's short name. */
function TileTeam({ team, dim }: { team: MatchCard['home']; dim: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 4, opacity: dim ? 0.6 : 1 }}>
      <TeamBadge team={team} size={42} />
      <Text v="h3" numberOfLines={1} style={{ fontFamily: FONTS.display, fontSize: 16, lineHeight: 19, letterSpacing: 0.3, maxWidth: 76, textAlign: 'center' }}>
        {team.short_name}
      </Text>
    </View>
  );
}

/**
 * Live or upcoming match for horizontal strips, as a small scoreboard: each team's colour glows from its side, the
 * crests sit either side of the score (or the kick-off), and a live football match fills a line as the clock runs.
 */
export const MatchTile = memo(function MatchTile({ m }: { m: MatchCard }) {
  const t = useTheme();
  const [hc, ac] = matchColors(m.home.color, m.away.color, t);
  const started = m.status === 'live' || m.status === 'finished';
  const live = m.status === 'live';
  const hs = m.home_score ?? 0;
  const as = m.away_score ?? 0;
  const score = `${hs}–${as}`;
  const progress = live ? matchProgress(m.sport, m.clock) : null;
  const p = m.prediction;
  const dark = t.mode === 'dark';
  const pick = p ? (p.pick === 'home' ? m.home.short_name : p.pick === 'away' ? m.away.short_name : 'Draw') : null;
  const pickP = p ? (p.pick === 'home' ? p.home : p.pick === 'away' ? p.away : p.draw) : null;
  return (
    <PressableScale
      onPress={() => router.push(`/match/${m.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${m.home.name} versus ${m.away.name}${started ? `, ${hs} to ${as}` : ''}`}
      scaleTo={0.97}
      style={[{ width: 252, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: live ? alpha(t.live, 0.6) : t.glassBorder, backgroundColor: dark ? t.surface : t.surface }, cardShadow(t)]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={dark ? [alpha(hc, 0.42), alpha(hc, 0.06), alpha(ac, 0.06), alpha(ac, 0.42)] : [pastel(hc, 0.82), pastel(hc, 0.97), pastel(ac, 0.97), pastel(ac, 0.82)]}
        locations={[0, 0.45, 0.55, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={{ padding: space.md, paddingBottom: space.md - 2 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text v="tiny" dim numberOfLines={1} style={{ flex: 1, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' }}>
            {m.league.short_name}
          </Text>
          <StatusPill m={m} dayOnly />
        </Row>
        <Row style={{ marginTop: 10, alignItems: 'center' }} gap={0}>
          <TileTeam team={m.home} dim={started && hs < as} />
          <View style={{ width: 92, alignItems: 'center' }}>
            {started ? (
              <Text v="score" color={live ? t.brand : t.text} numberOfLines={1} style={{ fontSize: score.length <= 3 ? 32 : score.length <= 5 ? 26 : 22, lineHeight: 36 }}>
                {score}
              </Text>
            ) : (
              <Text v="h2" numberOfLines={1} style={{ fontSize: 24, lineHeight: 28 }}>
                {kickoffTime(m.start_time)}
              </Text>
            )}
          </View>
          <TileTeam team={m.away} dim={started && as < hs} />
        </Row>
        {!started && p && pick && pickP !== null ? (
          <View style={{ marginTop: 10 }}>
            <ProbabilityBar p={p} home={m.home.code} away={m.away.code} height={5} showLabels={false} colors={[m.home.color, m.away.color]} />
            <Text v="tiny" dim numberOfLines={1} style={{ marginTop: 6, fontWeight: '700' }}>
              AI: {pick} · {pct(pickP)}
            </Text>
          </View>
        ) : null}
      </View>
      {live ? (
        <View style={{ height: 4, backgroundColor: alpha(t.live, 0.25) }}>
          <View style={{ height: 4, width: `${Math.round((progress ?? 1) * 100)}%`, backgroundColor: t.live }} />
        </View>
      ) : null}
    </PressableScale>
  );
});

export function MatchStrip({ items }: { items: MatchCard[] }) {
  if (!items.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingVertical: space.xs, paddingRight: space.lg }}>
      {items.map((m) => (
        <MatchTile key={m.id} m={m} />
      ))}
    </ScrollView>
  );
}

/** Headline row: thumbnail left, headline right (news lists). */
export const ArticleRow = memo(function ArticleRow({ a, big }: { a: Article; big?: boolean }) {
  const t = useTheme();
  const lg = LEAGUE_BY_SLUG[a.league];
  const [broken, setBroken] = useState(false); // an image that fails to load shows the competition's colours instead
  const fallback = (style: object, size: number) => (
    <LinearGradient colors={[lg?.theme.primary ?? t.brand, mix(lg?.theme.primary ?? t.brand, '#000000', 0.45)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[style, { alignItems: 'center', justifyContent: 'center' }]}>
      <Icon name="newspaper-variant-outline" color="rgba(255,255,255,0.9)" size={size} />
      {lg ? (
        <Text v="tiny" color="rgba(255,255,255,0.85)" style={{ fontWeight: '800', marginTop: 2 }} numberOfLines={1}>
          {lg.shortName}
        </Text>
      ) : null}
    </LinearGradient>
  );
  // the competition as a small tag in its colour (its bright accent on dark, its deep colour on white)
  const tagColor = (t.mode === 'dark' ? lg?.theme.accent : lg?.theme.primary) ?? t.brand;
  if (big && a.image && !broken) {
    return (
      <Pressable onPress={() => openArticle(a)} accessibilityRole="link" accessibilityLabel={a.headline} style={({ pressed }) => [{ marginBottom: space.md }, pressed && { opacity: 0.85 }]}>
        <View style={[s.bigWrap, { borderColor: t.glassBorder }, cardShadow(t)]}>
          <Image source={{ uri: a.image }} style={s.bigImg} contentFit="cover" cachePolicy="disk" transition={150} onError={() => setBroken(true)} />
          {/* a fade to near-black under the headline, so white text reads on any picture */}
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.9)']} locations={[0.25, 0.6, 1]} style={StyleSheet.absoluteFill} />
          <Row style={{ position: 'absolute', top: space.md, left: space.md }} gap={6}>
            <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: '#FFFFFF' }}>
              <Text v="tiny" color="#0B1222" style={{ fontWeight: '900', letterSpacing: 0.6 }}>
                TOP STORY
              </Text>
            </View>
            {lg ? (
              <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: forWhiteText(lg.theme.primary, 4.5) }}>
                <Text v="tiny" color="#FFFFFF" style={{ fontWeight: '900', letterSpacing: 0.6 }}>
                  {lg.shortName.toUpperCase()}
                </Text>
              </View>
            ) : null}
          </Row>
          <View style={s.bigText}>
            <Text v="h2" color="#FFFFFF" numberOfLines={3} style={{ fontSize: 25, lineHeight: 29 }}>
              {a.headline}
            </Text>
            <Text v="tiny" color="rgba(255,255,255,0.8)" style={{ fontWeight: '700', marginTop: 6 }}>
              {timeAgo(a.published)}
              {a.byline ? ` · ${a.byline}` : ''}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => openArticle(a)} accessibilityRole="link" accessibilityLabel={a.headline} style={({ pressed }) => [s.row, { borderColor: t.glassBorder }, pressed && { opacity: 0.75 }]}>
      {a.image && !broken ? (
        <Image source={{ uri: a.image }} style={[s.thumb, { backgroundColor: t.surface2 }]} contentFit="cover" cachePolicy="disk" transition={150} onError={() => setBroken(true)} />
      ) : (
        fallback(s.thumb, 26)
      )}
      <View style={{ flex: 1, justifyContent: 'space-between', minHeight: 84 }}>
        <Text style={{ fontWeight: '800', fontSize: 15, lineHeight: 20 }} numberOfLines={3}>
          {a.headline}
        </Text>
        <Row gap={6} style={{ marginTop: 6 }}>
          {a.my_team ? <Icon name="star" size={13} color={t.pending} /> : null}
          {lg ? (
            <Row gap={4}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tagColor }} />
              <Text v="tiny" color={tagColor} style={{ fontWeight: '800' }} numberOfLines={1}>
                {lg.shortName}
              </Text>
            </Row>
          ) : null}
          <Text v="tiny" muted numberOfLines={1} style={{ flexShrink: 1 }}>
            {[timeAgo(a.published), a.type === 'Media' ? 'Video' : null].filter(Boolean).join(' · ')}
          </Text>
        </Row>
      </View>
    </Pressable>
  );
});

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: 120, height: 88, borderRadius: radius.lg },
  bigWrap: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth * 2 },
  bigImg: { width: '100%', aspectRatio: 4 / 3 },
  bigText: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.md },
});
