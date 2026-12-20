/** The game on Home: results to celebrate, the Quick Picks hero, and the level / streak chips. */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

import { invalidate } from '@/api/cache';
import { api } from '@/api/client';
import type { GamePick, GameSummary, MatchCard, SurvivorSummary } from '@/api/types';
import { levelChip } from '@/data/game';
import { alpha, dark, LIGHT_HERO, matchColors, onColor, radius, space, useDarkPalette, useTheme } from '@/theme/theme';

import { TeamBadge } from './match';
import { Float, haptic, Pop, PressableScale } from './motion';
import { Icon, Row, Text } from './ui';

const outcome = (p: GamePick) => {
  const [h, a] = p.final_score ?? [0, 0];
  return h > a ? 'home' : h < a ? 'away' : 'draw';
};

async function markSeen(ids: string[]) {
  await api('/me/game/seen', { method: 'POST', body: { ids } }).catch(() => undefined);
  invalidate((k) => k.startsWith('/me'));
}

/** "Results are in!": settled picks you have not seen yet. Fires `onCelebrate` once (for confetti). */
export function ResultsCelebration({ game, onCelebrate }: { game: GameSummary | undefined; onCelebrate: () => void }) {
  const t = useTheme();
  const items = game?.unseen ?? [];
  const fired = useRef(false);
  const won = items.filter((p) => p.status === 'won');
  useEffect(() => {
    if (items.length && !fired.current) {
      fired.current = true;
      if (won.length) {
        haptic.success();
        onCelebrate();
      }
    }
  }, [items.length, won.length, onCelebrate]);
  if (!items.length) return null;
  const points = items.reduce((s, p) => s + p.points, 0);
  const beat = won.filter((p) => p.ai_pick && p.ai_pick !== outcome(p)).length;
  const ids = items.map((p) => p.match_id);
  return (
    <Pop style={{ marginTop: space.md }}>
      <LinearGradient colors={won.length ? [t.gold, t.hot] : [t.violet, '#3B2A7A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: space.lg, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -30, top: -30, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.14)' }} />
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Text v="label" color="rgba(255,255,255,0.9)">
              Results are in
            </Text>
            <Text v="hero" color="#fff">
              {won.length ? `+${points} PTS` : 'NOT THIS TIME'}
            </Text>
            <Text v="small" color="rgba(255,255,255,0.92)" style={{ fontWeight: '700' }}>
              {won.length} of {items.length} right{beat ? ` · beat the AI ${beat}×` : ''}
            </Text>
          </View>
          <PressableScale onPress={() => markSeen(ids)} accessibilityLabel="Dismiss" feedback="select" style={{ padding: 6 }}>
            <Icon name="close" size={22} color="#fff" />
          </PressableScale>
        </Row>
        <View style={{ marginTop: space.md, gap: 6 }}>
          {items.slice(0, 4).map((p) => {
            const ok = p.status === 'won';
            const name = (o: string | null) => (o === 'home' ? p.home_code : o === 'away' ? p.away_code : 'Draw');
            return (
              <Row key={p.match_id} style={{ backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: radius.md, padding: 8 }} gap={8}>
                <Icon name={ok ? 'check-circle' : 'close-circle'} size={20} color={ok ? '#C6FFE0' : 'rgba(255,255,255,0.75)'} />
                <Text v="small" color="#fff" style={{ flex: 1, fontWeight: '800' }} numberOfLines={1}>
                  {p.home} {p.final_score ? `${p.final_score[0]}–${p.final_score[1]}` : ''} {p.away}
                </Text>
                <Text v="tiny" color="rgba(255,255,255,0.9)" style={{ fontWeight: '800' }}>
                  {name(p.pick)} · +{p.points}
                </Text>
              </Row>
            );
          })}
        </View>
        <PressableScale
          onPress={() => {
            markSeen(ids);
            router.push('/leaderboard');
          }}
          style={{ marginTop: space.md, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: 8 }}
        >
          <Text v="h2" color="#fff" style={{ fontSize: 17, lineHeight: 20 }}>
            SEE MY GAME →
          </Text>
        </PressableScale>
      </LinearGradient>
    </Pop>
  );
}

/** The Quick Picks hero: a fanned stack of the next matches and the you-vs-AI score. */
export function PlayHero({ game, next }: { game: GameSummary | undefined; next: MatchCard[] }) {
  const t = useDarkPalette();
  const lightMode = useTheme().mode === 'light';
  // dark mode: bright with dark text; light mode: deep green to blue with white text (the neon green looked off on white)
  const ink = lightMode ? '#FFFFFF' : '#04120B';
  const inkSoft = lightMode ? 'rgba(255,255,255,0.86)' : 'rgba(4,18,11,0.8)';
  const colors = lightMode ? LIGHT_HERO : ([t.brand, t.accent2, t.violet] as const);
  const vs = game?.vs_ai;
  const fan = next.slice(0, 3);
  return (
    <PressableScale onPress={() => router.push('/play')} accessibilityLabel="Quick Picks: call the next matches" scaleTo={0.97} style={{ marginTop: space.md }}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: space.lg, minHeight: 152, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: -60, bottom: -80, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(255,255,255,0.1)' }} />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, paddingRight: space.sm }}>
            <Text v="label" color={inkSoft}>
              Free to play · beat the AI
            </Text>
            <Text v="hero" color={ink}>
              QUICK PICKS
            </Text>
            <Text v="small" color={inkSoft} style={{ fontWeight: '700' }}>
              Swipe to call the next matches.
            </Text>
            <Row style={{ marginTop: space.md }} gap={8}>
              <View style={{ backgroundColor: lightMode ? '#FFFFFF' : '#04120B', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="play" size={15} color={lightMode ? LIGHT_HERO[0] : t.brand} />
                <Text v="h2" color={lightMode ? LIGHT_HERO[0] : '#fff'} style={{ fontSize: 16, lineHeight: 19 }}>
                  PLAY
                </Text>
              </View>
              {vs?.matches ? (
                <Text v="h2" color={ink} style={{ fontSize: 17 }}>
                  YOU {vs.you}–{vs.ai} AI
                </Text>
              ) : null}
            </Row>
          </View>
          <Float distance={6} duration={2000} style={{ width: 112, height: 130, justifyContent: 'center' }}>
            {(fan.length ? fan : [null, null, null]).map((m, i) => {
              const [hc, ac] = m ? matchColors(m.home.color, m.away.color, t) : [t.brand, t.pending];
              return (
                <View
                  key={m?.id ?? i}
                  style={{
                    position: 'absolute',
                    right: i * 14,
                    top: 8 + i * 6,
                    width: 82,
                    height: 108,
                    borderRadius: 14,
                    backgroundColor: '#0B1430',
                    borderWidth: 2,
                    borderColor: 'rgba(255,255,255,0.85)',
                    transform: [{ rotate: `${(i - 1) * -10}deg` }],
                    overflow: 'hidden',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    zIndex: 3 - i,
                  }}
                >
                  <LinearGradient colors={[alpha(hc, 0.85), alpha(ac, 0.85)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
                  {m ? (
                    <>
                      <TeamBadge team={m.home} size={30} plate />
                      <Text v="h2" color="#fff" style={{ fontSize: 14, lineHeight: 16 }}>
                        VS
                      </Text>
                      <TeamBadge team={m.away} size={30} plate />
                    </>
                  ) : (
                    <Icon name="soccer" size={34} color="#fff" />
                  )}
                </View>
              );
            })}
          </Float>
        </View>
      </LinearGradient>
    </PressableScale>
  );
}

/** Level and streak, side by side (Home header). */
export function GameChips({ game }: { game: GameSummary | undefined }) {
  const t = useTheme();
  if (!game) return null;
  // light mode: solid gold and pink with dark or white text (see-through tints of the darker text colours went khaki)
  const solid = t.mode === 'light';
  const gold = solid ? dark.gold : t.gold;
  const hot = t.hot;
  return (
    <Row gap={8}>
      <PressableScale onPress={() => router.push('/leaderboard')} accessibilityLabel={`Level ${game.level.level}, ${game.level.name}`} feedback="select" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: solid ? gold : alpha(gold, 0.16), borderColor: solid ? gold : alpha(gold, 0.5), borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 }}>
        <Icon name="star-four-points" size={14} color={solid ? onColor(gold) : gold} />
        {/* one string on one line, joined by non-breaking spaces and with no extra letter spacing: on some Android
            phones the name was measured on the same line but drawn on a hidden second one ("LV 2 ·" and a gap) */}
        <Text v="h2" color={solid ? onColor(gold) : gold} numberOfLines={1} style={{ fontSize: 15, lineHeight: 18, letterSpacing: 0 }}>
          {levelChip(game.level.level, game.level.name)}
        </Text>
      </PressableScale>
      {game.stats.current_streak > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: solid ? hot : alpha(hot, 0.16), borderColor: solid ? hot : alpha(hot, 0.5), borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 }}>
          <Text style={{ fontSize: 13 }}>🔥</Text>
          <Text v="h2" color={solid ? onColor(hot) : hot} style={{ fontSize: 15, lineHeight: 18 }}>
            {game.stats.current_streak}
          </Text>
        </View>
      ) : null}
    </Row>
  );
}

/** Survivor on Home and My game: your run, the AI's, and whether this week's team is in. Tapping opens Survivor. */
const INK = '#0B1222';
const HUB_TILES = {
  game: ['#FFD45C', '#FF8A3D'],
  leagues: ['#FF92C8', '#A77BFF'],
  survivor: ['#5BE7FF', '#2CF59A'],
} as const;

/**
 * Home's shortcuts as three bright tiles (the same in light and dark mode, dark text on each): My game with your
 * points, private leagues, and Survivor with your run, marked when this week's team is still needed.
 */
export function GameHub({ game, survivor }: { game: GameSummary | undefined; survivor: SurvivorSummary | undefined }) {
  const run = survivor?.run;
  const needsPick = !!survivor?.alive && !survivor.this_week;
  const tiles = [
    { key: 'game', href: '/leaderboard', icon: 'trophy', title: 'MY GAME', stat: game ? `${game.level.points} PTS · LV ${game.level.level}` : 'Points & badges', colors: HUB_TILES.game, dot: false },
    { key: 'leagues', href: '/private-leagues', icon: 'account-group', title: 'LEAGUES', stat: 'With friends', colors: HUB_TILES.leagues, dot: false },
    {
      key: 'survivor',
      href: '/survivor',
      icon: survivor?.alive ? 'shield-check' : 'shield-outline',
      title: 'SURVIVOR',
      stat: !run ? 'Beat the AI' : !survivor?.alive ? 'Out · go again' : needsPick ? 'Pick this week' : `${run.weeks} WK${run.weeks === 1 ? '' : 'S'} · IN`,
      colors: HUB_TILES.survivor,
      dot: needsPick,
    },
  ] as const;
  return (
    <Row style={{ marginTop: space.sm, alignItems: 'stretch' }} gap={space.sm}>
      {tiles.map((x) => (
        <PressableScale
          key={x.key}
          onPress={() => router.push(x.href)}
          accessibilityRole="button"
          accessibilityLabel={`${x.title.toLowerCase()}: ${x.stat}${x.dot ? ', needs this week’s team' : ''}`}
          scaleTo={0.95}
          style={{ flex: 1, borderRadius: 22, shadowColor: x.colors[1], shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
        >
          <LinearGradient colors={[...x.colors]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 22, padding: 12, minHeight: 116, justifyContent: 'space-between', overflow: 'hidden' }}>
            <View pointerEvents="none" style={{ position: 'absolute', right: -18, bottom: -20 }}>
              <Icon name={x.icon} size={84} color="rgba(255,255,255,0.28)" />
            </View>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.42)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={x.icon} size={20} color={INK} />
            </View>
            <View style={{ marginTop: space.md }}>
              <Text v="h2" color={INK} numberOfLines={1} style={{ fontSize: 19, lineHeight: 22 }}>
                {x.title}
              </Text>
              <Text v="tiny" color={INK} numberOfLines={1} style={{ fontWeight: '800' }}>
                {x.stat}
              </Text>
            </View>
            {x.dot ? <View style={{ position: 'absolute', top: 10, right: 10, width: 12, height: 12, borderRadius: 6, backgroundColor: '#E11D48', borderWidth: 2, borderColor: '#FFFFFF' }} /> : null}
          </LinearGradient>
        </PressableScale>
      ))}
    </Row>
  );
}

/**
 * A badge as a medal: earned ones are gold discs with a ring, locked ones a dashed outline with a padlock, so the
 * cabinet reads at a glance. The text stays at full strength either way (dimming the whole tile made it hard to read).
 */
/**
 * A badge tile. It sizes to its content: give it a width, and lay a grid of them out in a row that wraps with the
 * default alignItems ('stretch'), which makes the tiles in each line equally tall. Don't put flexGrow on it inside a
 * wrapper of unknown height: on Android (Yoga) the tile then grows to the height of the whole grid and spills over
 * the next section (seen in 2.13.0 on Profile); browsers don't do this, so the web build can't show it.
 */
export function BadgeMedal({ b, style }: { b: { name: string; description: string; icon: string; awarded_at: string | null }; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const on = !!b.awarded_at;
  return (
    <View
      accessible
      accessibilityLabel={`${b.name}: ${b.description}${on ? ', earned' : ', not earned yet'}`}
      style={[{ alignItems: 'center', paddingVertical: space.md, paddingHorizontal: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: on ? alpha(t.gold, 0.55) : t.glassBorder, backgroundColor: on ? alpha(t.gold, t.mode === 'dark' ? 0.1 : 0.08) : t.glass, minHeight: 132 }, style]}
    >
      {on ? (
        <View style={{ shadowColor: '#FFB300', shadowOpacity: 0.55, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 5, borderRadius: 30 }}>
          <LinearGradient colors={['#FFE38A', '#FFB300', '#E08A00']} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'rgba(255,255,255,0.65)' }}>
            <Icon name={b.icon} size={27} color={INK} />
          </LinearGradient>
        </View>
      ) : (
        <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderStyle: 'dashed', borderColor: alpha(t.text, 0.25) }}>
          <Icon name="lock-outline" size={22} color={t.textMuted} />
        </View>
      )}
      <Text v="small" style={{ fontWeight: '800', textAlign: 'center', marginTop: 8 }} color={on ? t.text : t.textDim} numberOfLines={2}>
        {b.name}
      </Text>
      <Text v="tiny" muted style={{ textAlign: 'center', marginTop: 2 }} numberOfLines={3}>
        {b.description}
      </Text>
    </View>
  );
}

export function SurvivorStrip({ s, style }: { s: SurvivorSummary | undefined; style?: object }) {
  const t = useTheme();
  if (!s) return null;
  const run = s.run;
  const needsPick = s.alive && !s.this_week;
  const title = !run
    ? 'SURVIVOR'
    : !s.alive
      ? 'SURVIVOR · OUT'
      : run.weeks
        ? `SURVIVOR · ${run.weeks} WEEK${run.weeks === 1 ? '' : 'S'}`
        : 'SURVIVOR · WEEK 1';
  const line = !run
    ? 'One team a week. Never the same team twice. Can you outlast the AI?'
    : s.alive
      ? needsPick
        ? "You need this week's team. A week without one ends your run."
        : `This week: ${s.this_week!.team.name} to win. AI: ${run.ai_alive ? (run.ai_weeks ? `still in (${run.ai_weeks})` : 'still in') : 'out'}.`
      : run.verdict === 'you'
        ? 'You outlasted the AI. Start a new run with any team.'
        : 'Start a new run: pick any team this week.';
  const accent = needsPick ? t.pending : t.accent2;
  return (
    <PressableScale onPress={() => router.push('/survivor')} accessibilityRole="button" accessibilityLabel={`${title}. ${line}`} style={[{ marginTop: space.sm }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: alpha(accent, t.mode === 'light' ? 0.1 : 0.16), borderWidth: 1, borderColor: alpha(accent, 0.5) }}>
        <Icon name={s.alive ? 'shield-check' : 'shield-outline'} size={28} color={accent} />
        <View style={{ flex: 1 }}>
          <Text v="h2" style={{ fontSize: 17, lineHeight: 20 }} numberOfLines={1}>
            {title}
          </Text>
          <Text v="small" dim numberOfLines={2}>
            {line}
          </Text>
        </View>
        {needsPick ? (
          <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: t.mode === 'light' ? dark.pending : alpha(t.pending, 0.25) }}>
            <Text v="tiny" color={t.mode === 'light' ? onColor(dark.pending) : t.pending} style={{ fontWeight: '800' }}>
              PICK
            </Text>
          </View>
        ) : (
          <Icon name="chevron-right" size={22} color={t.textMuted} />
        )}
      </View>
    </PressableScale>
  );
}
