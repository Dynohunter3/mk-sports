/** The game on Home: results to celebrate, the Quick Picks hero, and the level / streak chips. */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

import { invalidate } from '@/api/cache';
import { api } from '@/api/client';
import type { GamePick, GameSummary, MatchCard, SurvivorSummary } from '@/api/types';
import { levelChip } from '@/data/game';
import { notify } from '@/lib/dialogs';
import { alpha, cardShadow, HERO, radius, space, useTheme } from '@/theme/theme';

import { TeamBadge } from './match';
import { Float, haptic, Pop, PressableScale } from './motion';
import { Icon, IconCircle, Row, Text } from './ui';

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
      <LinearGradient colors={[...HERO]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: space.lg, overflow: 'hidden' }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Text v="label" color="rgba(255,255,255,0.9)">
              Results are in
            </Text>
            <Text v="hero" color="#fff">
              {won.length ? `+${points} pts` : 'Not this time'}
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
                <Text v="small" color="#fff" style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>
                  {p.home} {p.final_score ? `${p.final_score[0]}–${p.final_score[1]}` : ''} {p.away}
                </Text>
                <Text v="tiny" color="rgba(255,255,255,0.9)" style={{ fontWeight: '600' }}>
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
          <Text v="small" color="#fff" style={{ fontWeight: '700' }}>
            See my game →
          </Text>
        </PressableScale>
      </LinearGradient>
    </Pop>
  );
}

/** The Quick Picks hero: a fanned stack of the next matches and the you-vs-AI score. */
export function PlayHero({ game, next }: { game: GameSummary | undefined; next: MatchCard[] }) {
  // the app's one gradient, the same in both modes, with white text
  const ink = '#FFFFFF';
  const inkSoft = 'rgba(255,255,255,0.86)';
  const vs = game?.vs_ai;
  const fan = next.slice(0, 3);
  return (
    <PressableScale onPress={() => router.push('/play')} accessibilityLabel="Quick Picks: call the next matches" scaleTo={0.97} style={{ marginTop: space.md }}>
      <LinearGradient colors={[...HERO]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: space.lg, minHeight: 152, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, paddingRight: space.sm }}>
            <Text v="label" color={inkSoft}>
              Free to play · beat the AI
            </Text>
            <Text v="hero" color={ink}>
              Quick Picks
            </Text>
            <Row style={{ marginTop: space.md }} gap={8}>
              <View style={{ backgroundColor: '#FFFFFF', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="play" size={15} color={HERO[0]} />
                <Text v="small" color={HERO[0]} style={{ fontWeight: '700' }}>
                  Play
                </Text>
              </View>
              {vs?.matches ? (
                <Text v="small" color={ink} style={{ fontWeight: '600' }}>
                  You {vs.you}–{vs.ai} AI
                </Text>
              ) : null}
            </Row>
          </View>
          <Float distance={6} duration={2000} style={{ width: 112, height: 130, justifyContent: 'center' }}>
            {(fan.length ? fan : [null, null, null]).map((m, i) => {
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
                    backgroundColor: 'rgba(255,255,255,0.14)',
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.4)',
                    transform: [{ rotate: `${(i - 1) * -10}deg` }],
                    overflow: 'hidden',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    zIndex: 3 - i,
                  }}
                >
                  {m ? (
                    <>
                      <TeamBadge team={m.home} size={30} plate />
                      <Text v="tiny" color="#fff" style={{ fontWeight: '800' }}>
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

/** Level and streak, side by side (Home header): plain outlined pills, the brand colour only on the star. */
export function GameChips({ game }: { game: GameSummary | undefined }) {
  const t = useTheme();
  if (!game) return null;
  const pill = { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: t.border, backgroundColor: t.mode === 'light' ? t.surface : 'transparent', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 } as const;
  return (
    <Row gap={8}>
      <PressableScale onPress={() => router.push('/leaderboard')} accessibilityLabel={`Level ${game.level.level}, ${game.level.name}`} feedback="select" style={pill}>
        <Icon name="star-four-points" size={14} color={t.brand} />
        {/* one string on one line, joined by non-breaking spaces and with no extra letter spacing: on some Android
            phones the name was measured on the same line but drawn on a hidden second one ("LV 2 ·" and a gap) */}
        <Text v="small" numberOfLines={1} style={{ fontWeight: '600' }}>
          {levelChip(game.level.level, game.level.name)}
        </Text>
      </PressableScale>
      {game.stats.current_streak > 0 ? (
        <View style={pill}>
          <Text style={{ fontSize: 13 }}>🔥</Text>
          <Text v="small" style={{ fontWeight: '600' }}>
            {game.stats.current_streak}
          </Text>
        </View>
      ) : null}
    </Row>
  );
}

/** Survivor on Home and My game: your run, the AI's, and whether this week's team is in. Tapping opens Survivor. */
const INK = '#0B1222';
/**
 * Home's shortcuts as three plain cards: My game with your points, private leagues, and Survivor with your run,
 * marked when this week's team is still needed.
 */
export function GameHub({ game, survivor }: { game: GameSummary | undefined; survivor: SurvivorSummary | undefined }) {
  const t = useTheme();
  const run = survivor?.run;
  const needsPick = !!survivor?.alive && !survivor.this_week;
  const tiles = [
    { key: 'game', href: '/leaderboard', icon: 'trophy-outline', title: 'My game', stat: game ? `${game.level.points} pts · Level ${game.level.level}` : 'Points & badges', dot: false },
    { key: 'leagues', href: '/private-leagues', icon: 'account-group-outline', title: 'Leagues', stat: '', dot: false },
    {
      key: 'survivor',
      href: '/survivor',
      icon: survivor?.alive ? 'shield-check-outline' : 'shield-outline',
      title: 'Survivor',
      stat: !run ? '' : !survivor?.alive ? 'Out · go again' : needsPick ? 'Pick this week' : `${run.weeks} week${run.weeks === 1 ? '' : 's'} · in`,
      dot: needsPick,
    },
  ] as const;
  return (
    <Row style={{ marginTop: space.md, alignItems: 'stretch' }} gap={space.sm}>
      {tiles.map((x) => (
        <PressableScale
          key={x.key}
          onPress={() => router.push(x.href)}
          accessibilityRole="button"
          accessibilityLabel={`${x.title}${x.stat ? `: ${x.stat}` : ''}${x.dot ? ', needs this week’s team' : ''}`}
          scaleTo={0.96}
          style={[{ flex: 1, borderRadius: radius.lg, padding: space.md, minHeight: 112, justifyContent: 'space-between', backgroundColor: t.glass, borderWidth: 1, borderColor: t.glassBorder }, cardShadow(t)]}
        >
          <IconCircle name={x.icon} size={36} />
          <View style={{ marginTop: space.md }}>
            <Text v="body" numberOfLines={1} style={{ fontWeight: '700' }}>
              {x.title}
            </Text>
            {x.stat ? (
              <Text v="tiny" muted numberOfLines={1}>
                {x.stat}
              </Text>
            ) : null}
          </View>
          {x.dot ? <View style={{ position: 'absolute', top: 12, right: 12, width: 10, height: 10, borderRadius: 5, backgroundColor: t.live }} /> : null}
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
    <PressableScale
      onPress={() => notify(b.name, `${b.description}.${on ? ' Earned.' : ''}`, { icon: on ? b.icon : 'lock-outline' })}
      accessibilityRole="button"
      accessibilityLabel={`${b.name}: ${b.description}${on ? ', earned' : ', not earned yet'}`}
      scaleTo={0.96}
      style={[{ alignItems: 'center', paddingVertical: space.md, paddingHorizontal: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: on ? alpha(t.gold, 0.55) : t.glassBorder, backgroundColor: on ? alpha(t.gold, t.mode === 'dark' ? 0.1 : 0.08) : t.glass, minHeight: 112 }, style]}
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
    </PressableScale>
  );
}

export function SurvivorStrip({ s, style }: { s: SurvivorSummary | undefined; style?: object }) {
  const t = useTheme();
  if (!s) return null;
  const run = s.run;
  const needsPick = s.alive && !s.this_week;
  const title = !run
    ? 'Survivor'
    : !s.alive
      ? 'Survivor · out'
      : run.weeks
        ? `Survivor · ${run.weeks} week${run.weeks === 1 ? '' : 's'}`
        : 'Survivor · week 1';
  const line = !run
    ? 'One team a week. Never the same team twice. Can you outlast the AI?'
    : s.alive
      ? needsPick
        ? "You need this week's team. A week without one ends your run."
        : `This week: ${s.this_week!.team.name} to win. AI: ${run.ai_alive ? (run.ai_weeks ? `still in (${run.ai_weeks})` : 'still in') : 'out'}.`
      : run.verdict === 'you'
        ? 'You outlasted the AI. Start a new run with any team.'
        : 'Start a new run: pick any team this week.';
  return (
    <PressableScale onPress={() => router.push('/survivor')} accessibilityRole="button" accessibilityLabel={`${title}. ${line}`} style={[{ marginTop: space.sm }, style]}>
      <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: t.glass, borderWidth: 1, borderColor: t.glassBorder }, cardShadow(t)]}>
        <IconCircle name={s.alive ? 'shield-check-outline' : 'shield-outline'} />
        <View style={{ flex: 1 }}>
          <Text v="body" style={{ fontWeight: '700' }} numberOfLines={1}>
            {title}
          </Text>
          <Text v="small" dim numberOfLines={2}>
            {line}
          </Text>
        </View>
        {needsPick ? (
          <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: t.brand }}>
            <Text v="tiny" color={t.brandText} style={{ fontWeight: '700' }}>
              Pick
            </Text>
          </View>
        ) : (
          <Icon name="chevron-right" size={22} color={t.textMuted} />
        )}
      </View>
    </PressableScale>
  );
}
