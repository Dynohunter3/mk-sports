import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Linking, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApi } from '@/api/cache';
import type { Injury, LineupPlayer, MatchCentre, MatchDetail, TeamNews, TeamNewsSide, TeamStat, TimelineItem } from '@/api/types';
import { MatchShareCard } from '@/components/cards';
import { FormCard } from '@/components/formstrip';
import { Glass } from '@/components/glass';
import { ShareSheet } from '@/components/sharecard';
import { ConfidencePill, finalLabel, ProbabilityBar, StandingsTable, StatusChip, TeamBadge, TierPill } from '@/components/match';
import { MatchPlayers } from '@/components/matchplayers';
import { kitColors, MatchPitch, ShotMap } from '@/components/pitch';
import { KitShirt } from '@/components/crest';
import { Float, PressableScale } from '@/components/motion';
import { goalsOutlook, goalsRead } from '@/engine/scorelines';
import { xgFor } from '@/engine/xg';
import { chancesVerdict, Deserved, deservedLine, deservedResult } from '@/engine/xgresult';
import { commitUrl, proofFor, RECORD_PAGE, useProof } from '@/data/published';
import { LINEUP_WATCH_MIN, LINEUPS_BEFORE_MIN, msUntilWatch, watchingForLineups } from '@/data/teamnews';
import { WinProbabilityCard } from '@/components/winprob';
import { TeamCompare } from '@/components/comparecard';
import { Chip, Button, Disclaimer, EmptyState, FitText, Icon, IconCircle, Row, SectionHeader, Segmented, StatusBanner, Text } from '@/components/ui';
import { MatchSkeleton } from '@/components/skeletons';
import { confirm, notify } from '@/lib/dialogs';
import { dayLabel, kickoffTime, matchProgress, outcomeLabel, relative, rulesText } from '@/lib/format';
import { useNow } from '@/lib/useNow';
import { NOTIFY_SUPPORTED, requestPermission } from '@/notify/notifications';
import { usePrefs } from '@/state/prefs';
import { alpha, HERO, forWhiteText, LeagueTheme, matchColors, mix, onColor, radius, soft, softBorder, space, TAP, useTheme } from '@/theme/theme';

type Tab = 'overview' | 'lineups' | 'players' | 'stats' | 'timeline' | 'table';

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const league = id?.split('~')[0] ?? null;
  return (
    <LeagueTheme league={league}>
      <Stack.Screen options={{ headerShown: false }} />
      <Match id={id} />
    </LeagueTheme>
  );
}

function Match({ id }: { id: string }) {
  const t = useTheme();
  const { prefs } = usePrefs();
  const [poll, setPoll] = useState(0);
  const [centrePoll, setCentrePoll] = useState(0);
  const detail = useApi<MatchDetail>(`/matches/${id}`, { maxAge: 20, poll });
  const m = detail.data;
  const centre = useApi<MatchCentre>(m ? `/matches/${id}/centre` : null, { maxAge: 20, poll: centrePoll, persist: m?.status !== 'live' });
  const football = m?.sport === 'football';
  const news = useApi<TeamNews>(m && football ? `/matches/${id}/team-news` : null, { maxAge: 20, poll: m?.status === 'live' ? 0 : centrePoll });
  const hasLineups = !!centre.data?.lineups;
  const [tabRaw, setTab] = useState<Tab | null>(null);
  const insets = useSafeAreaInsets();
  const scrollY = useRef(new Animated.Value(0)).current;
  const [heroH, setHeroH] = useState(0);
  // Poll while the match is in progress, and for football from 90 minutes before kick-off until the line-ups are
  // out (they usually come about an hour before); never in data-saver mode. A page opened earlier starts on time.
  const [watchTick, setWatchTick] = useState(0);
  useEffect(() => {
    if (!m || !football) return undefined;
    const ms = msUntilWatch(m.status, m.start_time);
    if (!ms) return undefined;
    const timer = setTimeout(() => setWatchTick((x) => x + 1), Math.min(ms, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [m, football]);
  const watching = !!m && football && watchingForLineups(m.status, m.start_time);
  const lineupNote = prefs.dataSaver
    ? 'Data saver is on, so pull down to check for them.'
    : watching
      ? 'This page checks for them every minute.'
      : `This page starts checking for them ${LINEUP_WATCH_MIN} minutes before kick-off.`;
  useEffect(() => {
    const live = m?.status === 'live';
    setPoll(prefs.dataSaver ? 0 : live ? 20 : watching ? 120 : 0);
    setCentrePoll(prefs.dataSaver ? 0 : live ? 20 : watching && !hasLineups ? 60 : 0);
  }, [m?.status, prefs.dataSaver, watching, hasLineups, watchTick]);
  // the team news follows the line-ups as soon as they arrive
  const newsRefresh = news.refresh;
  useEffect(() => {
    if (hasLineups) newsRefresh();
  }, [hasLineups, newsRefresh]);

  if (detail.loading) return <MatchSkeleton />;
  if (!m) return <EmptyState icon="alert-circle-outline" title="Match unavailable" body={detail.error} action="Retry" onAction={detail.refresh} />;
  const c = centre.data;
  const tabs: { value: Tab; label: string }[] = [
    { value: 'overview', label: m.status === 'scheduled' ? 'Preview' : 'Overview' },
    ...(football ? [{ value: 'lineups' as Tab, label: 'Lineups' }] : []),
    ...(football && (m.status === 'live' || m.status === 'finished') ? [{ value: 'players' as Tab, label: 'Players' }] : []),
    { value: 'stats', label: 'Stats' },
    ...(football ? [{ value: 'timeline' as Tab, label: 'Timeline' }] : []),
    ...(m.standings.length ? [{ value: 'table' as Tab, label: 'Table' }] : []),
  ];
  const tab: Tab = tabRaw ?? (m.status === 'live' && football && c?.lineups ? 'lineups' : 'overview');
  const refresh = () => {
    detail.refresh();
    centre.refresh();
    news.refresh();
  };
  const tabsTop = scrollY.interpolate({
    inputRange: [Math.max(0, heroH - insets.top), Math.max(1, heroH)],
    outputRange: [space.sm, space.sm + insets.top],
    extrapolate: 'clamp',
  });

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={detail.refreshing} onRefresh={refresh} tintColor="#fff" />}
        stickyHeaderIndices={[1]}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })}
        scrollEventThrottle={16}
      >
        <View onLayout={(e) => setHeroH(e.nativeEvent.layout.height)}>
          <MatchHero m={m} xg={c?.xg ?? null} deserved={deservedFor(m, c)} />
        </View>
        {/* once the tabs stick to the top they move down out of the status bar (Android draws the app under it) */}
        <Animated.View style={{ backgroundColor: t.bg, paddingHorizontal: space.lg, paddingBottom: 4, paddingTop: tabsTop }}>
          <Segmented scroll fade={t.bg} options={tabs} value={tab} onChange={setTab} />
        </Animated.View>
        <View style={{ paddingHorizontal: space.lg }}>
          <StatusBanner error={detail.error ?? centre.error} offline={detail.offline} updatedAt={detail.updatedAt} onRetry={refresh} />
          {tab === 'overview' ? <Overview m={m} deserved={deservedFor(m, c)} news={news.data} lineupNote={lineupNote} /> : null}
          {tab === 'lineups' ? <Lineups m={m} c={c} loading={centre.loading} lineupNote={lineupNote} /> : null}
          {tab === 'players' ? <MatchPlayers m={m} c={c} loading={centre.loading} kits={matchKits(m, c)} /> : null}
          {tab === 'stats' ? <Stats m={m} c={c} loading={centre.loading} /> : null}
          {tab === 'timeline' ? <Timeline m={m} c={c} loading={centre.loading} /> : null}
          {tab === 'table' ? (
            <Glass style={{ marginTop: space.md }}>
              <StandingsTable rows={m.standings} highlight={[m.home.id, m.away.id]} sport={m.sport} onTeam={(tm) => router.push({ pathname: '/team/[id]', params: { id: tm.id, league: m.league.id } })} />
            </Glass>
          ) : null}
          <Text v="tiny" muted style={{ marginTop: space.lg }}>
            Data: ESPN (fixtures, scores, line-ups, match stats, tables, team news, matchup predictor). xG and forecasts: MK Sports models; betting-market consensus is used inside forecasts but odds are never shown. MK Sports is not affiliated with these sources.
          </Text>
          <Disclaimer />
        </View>
      </Animated.ScrollView>
    </View>
  );
}

// ------------------------------------------------------------------ header
/** Whether the result matched the chances: from each shot's xG (finished or live football with shot positions). */
function deservedFor(m: MatchDetail, c: MatchCentre | undefined): { line: string; d: Deserved } | null {
  if (!c?.xg || m.sport !== 'football' || (m.status !== 'finished' && m.status !== 'live') || m.home_score === null || m.away_score === null) return null;
  const hs: number[] = [];
  const as: number[] = [];
  for (const s of c.shots) {
    if ((s.x === null || s.y === null) && !s.penalty) continue;
    (s.side === 'home' ? hs : as).push(xgFor(s.x ?? 0, s.y ?? 0, s.penalty));
  }
  return { line: deservedLine(m.home.short_name, m.away.short_name, c.xg.home, c.xg.away, m.home_score, m.away_score, m.status === 'live'), d: deservedResult(hs, as) };
}

function MatchHero({ m, xg, deserved }: { m: MatchDetail; xg: MatchCentre['xg']; deserved: { line: string } | null }) {
  const t = useTheme();
  const started = m.status === 'live' || m.status === 'finished';
  const quarters = m.score_detail.quarters;
  const [hc, ac] = matchColors(m.home.color, m.away.color, t);
  const liveShare = m.status === 'live' ? matchProgress(m.sport, m.clock) : null;
  const team = (tm: MatchDetail['home'], side: 'home' | 'away') => (
    <PressableScale onPress={() => router.push({ pathname: '/team/[id]', params: { id: tm.id, league: m.league.id } })} accessibilityRole="button" accessibilityLabel={`${tm.name} team page`} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
      <Float distance={5} duration={side === 'home' ? 1900 : 2300}>
        <View style={{ width: 88, height: 88, alignItems: 'center', justifyContent: 'center' }}>
          <TeamBadge team={tm} size={84} plate />
        </View>
      </Float>
      <FitText v="h2" color="#FFFFFF" size={18} min={13} style={{ alignSelf: 'stretch', textAlign: 'center' }} numberOfLines={2}>
        {tm.short_name}
      </FitText>
    </PressableScale>
  );
  return (
    <View style={{ overflow: 'hidden' }}>
      {/* a diagonal split in the two teams' colours */}
      <LinearGradient
        colors={[forWhiteText(mix(hc, '#000000', 0.15), 3.5), mix(hc, '#000000', 0.5), mix(ac, '#000000', 0.5), forWhiteText(mix(ac, '#000000', 0.15), 3.5)]}
        locations={[0, 0.49, 0.51, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* dark mode: the hero melts into the page; light mode keeps it deep to the edge, so the white names stay readable */}
      <LinearGradient colors={['rgba(0,0,0,0)', t.mode === 'dark' ? alpha(t.bg, 0.85) : 'rgba(0,0,0,0.28)']} start={{ x: 0, y: 0.55 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* decoration only: screen readers skip it */}
      <Text v="hero" color="rgba(255,255,255,0.07)" aria-hidden style={{ position: 'absolute', alignSelf: 'center', top: 70, fontSize: 128, lineHeight: 135 }}>
        VS
      </Text>
      <SafeAreaView edges={['top']}>
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
          <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
            <PressableScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="chevron-left" size={26} color="#fff" />
            </PressableScale>
            <Pressable onPress={() => router.push(`/league/${m.league.id}`)} accessibilityRole="link" style={{ flex: 1, alignItems: 'center' }}>
              <Text v="label" color="rgba(255,255,255,0.85)" numberOfLines={1}>
                {m.league_name ?? m.league.short_name}
              </Text>
              {m.round ? (
                <Text v="tiny" color="rgba(255,255,255,0.7)" numberOfLines={1}>
                  {m.round}
                </Text>
              ) : null}
            </Pressable>
            <FollowBell m={m} />
          </Row>
          <Row style={{ alignItems: 'flex-start', marginTop: space.md }}>
            {team(m.home, 'home')}
            <View style={{ width: 128, alignItems: 'center', paddingTop: 10 }}>
              {m.status === 'live' ? (
                <View style={{ paddingHorizontal: 10, paddingVertical: 2, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.35)' }}>
                  <StatusChip m={m} />
                </View>
              ) : (
                <Text v="label" color="rgba(255,255,255,0.85)">
                  {m.status === 'finished' ? finalLabel(m.clock) : m.status === 'scheduled' ? dayLabel(new Date(m.start_time)) : m.status}
                </Text>
              )}
              <Text
                v={started ? 'hero' : 'display'}
                color="#FFFFFF"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.5}
                maxFontSizeMultiplier={1.1}
                style={[{ alignSelf: 'stretch', textAlign: 'center' }, started ? { fontSize: 42, lineHeight: 50, letterSpacing: 0, fontVariant: ['tabular-nums'] } : { fontSize: 28, lineHeight: 34, marginTop: 2 }]}
                accessibilityLabel={started ? `Score ${m.home_score} to ${m.away_score}` : undefined}
              >
                {started ? `${m.home_score}–${m.away_score}` : kickoffTime(m.start_time)}
              </Text>
              {xg && started ? (
                <Text v="tiny" color="rgba(255,255,255,0.85)" style={{ fontWeight: '800' }}>
                  xG {xg.home.toFixed(2)} – {xg.away.toFixed(2)}
                </Text>
              ) : null}
            </View>
            {team(m.away, 'away')}
          </Row>
          {deserved ? (
            <Text v="small" color="rgba(255,255,255,0.88)" style={{ textAlign: 'center', marginTop: space.sm, fontWeight: '600' }}>
              {deserved.line}
            </Text>
          ) : null}
          {quarters?.length ? (
            <Text v="tiny" color="rgba(255,255,255,0.75)" style={{ textAlign: 'center', marginTop: space.sm }}>
              {quarters.map((q) => `${q[0]}-${q[1]}`).join('  ·  ')}
            </Text>
          ) : null}
          <Row style={{ justifyContent: 'center', marginTop: space.md, flexWrap: 'wrap' }} gap={12}>
            {m.venue ? (
              <Row gap={4}>
                <Icon name="stadium-variant" size={14} color="rgba(255,255,255,0.75)" />
                <Text v="tiny" color="rgba(255,255,255,0.8)">
                  {m.venue}
                  {m.neutral ? ' (neutral)' : ''}
                </Text>
              </Row>
            ) : null}
            {m.attendance ? (
              <Row gap={4}>
                <Icon name="account-group" size={14} color="rgba(255,255,255,0.75)" />
                <Text v="tiny" color="rgba(255,255,255,0.8)">
                  {m.attendance.toLocaleString()}
                </Text>
              </Row>
            ) : null}
            {m.status === 'live' ? (
              <Text v="tiny" color="#FFFFFF" style={{ fontWeight: '700' }}>
                Live · updates every 20s
              </Text>
            ) : null}
          </Row>
          {liveShare !== null ? (
            // how far a live football match has gone: a red line with a glowing marker at the minute
            <View style={{ marginTop: space.md }} accessibilityLabel={`${Math.round(liveShare * 100)}% of the match played`}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)' }}>
                <View style={{ height: 4, borderRadius: 2, width: `${Math.round(liveShare * 100)}%`, backgroundColor: t.live }} />
              </View>
              <View style={{ position: 'absolute', top: -4, left: `${Math.round(liveShare * 100)}%`, marginLeft: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: '#FFFFFF', borderWidth: 3, borderColor: t.live, shadowColor: t.live, shadowOpacity: 0.8, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } }} />
              <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
                {["0'", 'HT', "90'"].map((x) => (
                  <Text key={x} v="tiny" color="rgba(255,255,255,0.7)" style={{ fontWeight: '700' }}>
                    {x}
                  </Text>
                ))}
              </Row>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

/** Bell: alerts for this match (goals, kick-off, full time, a reminder before kick-off). */
function FollowBell({ m }: { m: MatchDetail }) {
  const { prefs, update } = usePrefs();
  const on = prefs.followed.includes(m.id) || (!!prefs.favoriteTeam && (prefs.favoriteTeam.id === m.home.id || prefs.favoriteTeam.id === m.away.id));
  const mine = !!prefs.favoriteTeam && (prefs.favoriteTeam.id === m.home.id || prefs.favoriteTeam.id === m.away.id);
  if (!NOTIFY_SUPPORTED || m.status === 'finished' || m.status === 'cancelled') return <View style={{ width: 40 }} />;
  const toggle = async () => {
    if (mine) return; // your team's matches always alert
    if (prefs.followed.includes(m.id)) {
      update({ followed: prefs.followed.filter((x) => x !== m.id) });
      return;
    }
    if (!(await requestPermission())) {
      const again = await confirm('Notifications are off', 'Allow notifications for MK Sports in your phone settings to follow matches.', 'Open settings');
      if (again) Linking.openSettings().catch(() => undefined);
      return;
    }
    update({ followed: [m.id, ...prefs.followed].slice(0, 50), notify: { ...prefs.notify, matchAlerts: true, reminders: prefs.notify.reminders || m.status === 'scheduled' } });
    notify('Following this match', 'You will get kick-off, goal and full-time alerts. Turn alert types on or off in Settings.');
  };
  const active = on && prefs.notify.matchAlerts;
  return (
    <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={active ? 'Stop following this match' : 'Follow this match'} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: active ? 'rgba(255,255,255,0.92)' : 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={active ? 'bell-ring' : 'bell-outline'} size={22} color={active ? '#0B1430' : '#fff'} />
    </Pressable>
  );
}

/** One line of "The calls": a brand icon, or a colour when it means something (a chance rising or falling). */
function CallRow({ icon, title, value, color }: { icon: string; title: string; value: string; color?: string }) {
  return (
    <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
      <IconCircle name={icon} size={34} color={color} />
      <View style={{ flex: 1, gap: 2, paddingTop: value ? 0 : 7 }}>
        <Text v="body" style={{ fontWeight: '600' }}>
          {title}
        </Text>
        {value ? (
          <Text v="small" muted>
            {value}
          </Text>
        ) : null}
      </View>
    </Row>
  );
}

/** Goals outlook: expected goals, the most likely scorelines, over/under and clean sheets (model estimates). */
function GoalsOutlook({ m, p }: { m: MatchDetail; p: NonNullable<MatchDetail['prediction_full']> }) {
  const t = useTheme();
  const [lh, la] = p.expected;
  // with the published model's over/under, the score grid is matched to it and to the call's result chances, so the
  // likeliest scores, the over/under and the clean sheets tell the same story (engine/scorelines.ts, matchGrid). On
  // 11,595 past matches this also predicted the actual score better (audit/results/scoreline_experiment.json).
  const pr = p.probabilities;
  const o = goalsOutlook(
    lh,
    la,
    p.goals && pr.home !== undefined && pr.away !== undefined ? { p: { home: pr.home, draw: pr.draw ?? 0, away: pr.away }, over25: p.goals.over25 } : undefined,
  );
  const [hc, ac] = matchColors(m.home.color, m.away.color, t);
  const over = o.over25;
  const maxTotal = Math.max(...o.totals, 0.01);
  const maxXg = Math.max(lh, la, 0.1);
  const bar = (v: number, c: string) => (
    <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: alpha(t.text, 0.06), overflow: 'hidden' }}>
      <View style={{ width: `${(v / maxXg) * 100}%`, height: '100%', borderRadius: 5, backgroundColor: c }} />
    </View>
  );
  return (
    <>
      <SectionHeader title="Goals outlook" />
      <Glass>
        <Text v="small" dim>
          {goalsRead(lh, la, m.home.short_name, m.away.short_name)}
        </Text>
        <View style={{ marginTop: space.md, gap: 8 }}>
          {(
            [
              [m.home.short_name, lh, hc],
              [m.away.short_name, la, ac],
            ] as const
          ).map(([name, v, c]) => (
            <Row key={name} gap={space.sm}>
              <Text v="small" style={{ width: 96, fontWeight: '800' }} numberOfLines={1}>
                {name}
              </Text>
              {bar(v, c)}
              <Text v="h2" style={{ width: 44, textAlign: 'right', fontSize: 16 }}>
                {v.toFixed(1)}
              </Text>
            </Row>
          ))}
          <Text v="tiny" muted>
            Expected goals from the model
          </Text>
        </View>
        <Text v="label" style={{ marginTop: space.md }}>
          Most likely scores
        </Text>
        <Row style={{ flexWrap: 'wrap', marginTop: 6 }} gap={8}>
          {o.top.map((c, i) => (
            <View key={`${c.h}-${c.a}`} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.md, backgroundColor: i === 0 ? soft(t, t.brand, 0.18, 0.92) : alpha(t.text, 0.06), borderWidth: 1, borderColor: i === 0 ? softBorder(t, t.brand, 0.6) : 'transparent', alignItems: 'center' }}>
              <Text v="h2" style={{ fontSize: 16, lineHeight: 18, textAlign: 'center' }}>
                {c.h}–{c.a}
              </Text>
              <Text v="tiny" dim style={{ fontWeight: '700' }}>
                {Math.round(c.p * 100)}%
              </Text>
            </View>
          ))}
        </Row>
        <Row style={{ marginTop: space.md }} gap={space.sm}>
          {(
            [
              [over >= 0.5 ? 'Over 2.5 goals' : 'Under 2.5 goals', Math.max(over, 1 - over)],
              [`${m.home.code} clean sheet`, o.homeCleanSheet],
              [`${m.away.code} clean sheet`, o.awayCleanSheet],
            ] as const
          ).map(([label, v]) => (
            <View key={label} style={{ flex: 1, padding: space.sm, borderRadius: radius.md, backgroundColor: alpha(t.text, 0.05) }}>
              <Text v="tiny" muted numberOfLines={2} style={{ fontWeight: '700' }}>
                {label}
              </Text>
              <Text v="h2" style={{ fontSize: 18 }}>
                {Math.round(v * 100)}%
              </Text>
            </View>
          ))}
        </Row>
        <Text v="label" style={{ marginTop: space.md }}>
          Total goals
        </Text>
        <Row style={{ marginTop: 6, alignItems: 'flex-end' }} gap={6}>
          {o.totals.map((v, k) => (
            <View key={k} style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`${k === 5 ? '5 or more' : k} goals: ${Math.round(v * 100)}%`}>
              <Text v="tiny" dim style={{ fontWeight: '700' }}>
                {Math.round(v * 100)}%
              </Text>
              <View style={{ width: '70%', height: 4 + 40 * (v / maxTotal), borderRadius: 4, marginTop: 2, backgroundColor: k >= 3 ? alpha(t.accent2, 0.85) : alpha(t.brand, 0.85) }} />
              <Text v="small" style={{ fontWeight: '800', marginTop: 2 }}>
                {k === 5 ? '5+' : k}
              </Text>
            </View>
          ))}
        </Row>
        <Text v="tiny" muted style={{ marginTop: space.sm }}>
          {p.goals
            ? `Model estimates: scores from the expected goals, matched to the model's result and over/under chances. Low scores are each the likeliest, but 3+ goals can be likelier in total, spread over many scores. Even the most likely score usually doesn't happen${
                p.goals.hit_rate ? `; over/under 2.5 was right ${Math.round(p.goals.hit_rate * 100)}% of the time in backtests` : ''
              }.`
            : "Model estimates from the expected goals. Even the most likely score usually doesn't happen."}
        </Text>
      </Glass>
    </>
  );
}

/** How the published prediction moved since its previous version, and why. */
function Movement({ mv, pick, now, home, away }: { mv: NonNullable<NonNullable<MatchDetail['prediction_full']>['call']>['movement'] & object; pick: 'home' | 'draw' | 'away'; now: { home?: number; draw?: number | null; away?: number }; home: string; away: string }) {
  const t = useTheme();
  const name = (o: 'home' | 'draw' | 'away') => (o === 'home' ? home : o === 'away' ? away : 'Draw');
  const before = mv.from[pick];
  const after = (now[pick] ?? 0) as number;
  const delta = Math.round((after - before) * 100);
  const when = new Date(mv.at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const changed = mv.from_pick && mv.from_pick !== pick;
  if (!changed && Math.abs(delta) < 2) return null; // small moves (e.g. a routine refit) are not worth a line
  const title = changed ? `Call changed: ${name(mv.from_pick!)} → ${name(pick)}` : `${name(pick)}: ${Math.round(before * 100)}% → ${Math.round(after * 100)}%`;
  return (
    <View>
      <CallRow icon={delta > 0 ? 'trending-up' : delta < 0 ? 'trending-down' : 'trending-neutral'} color={delta >= 0 ? t.win : t.loss} title={title} value={`since ${when}`} />
      <Text v="tiny" muted style={{ marginLeft: 32 + space.md, marginTop: 4 }}>
        Why: {mv.reason}
      </Text>
    </View>
  );
}

/** After full time: was each call right? (result, safer call, goals) */
function Review({ m, p, hs, as, deserved }: { m: MatchDetail; p: NonNullable<MatchDetail['prediction_full']>; hs: number; as: number; deserved?: { line: string; d: Deserved } | null }) {
  const t = useTheme();
  const call = p.call!;
  const o = hs > as ? 'home' : hs < as ? 'away' : 'draw';
  const pick = m.prediction?.pick;
  const rows: [string, boolean][] = [];
  if (pick) rows.push([`Call: ${outcomeLabel(pick, m.home.short_name, m.away.short_name)}`, pick === o]);
  rows.push([`Safer call: ${call.safer.label}`, call.safer.pair.split(' or ').includes(o)]);
  if (p.goals) rows.push([p.goals.over25 >= 0.5 ? 'Over 2.5 goals' : 'Under 2.5 goals', p.goals.over25 >= 0.5 === hs + as > 2.5]);
  return (
    <View style={{ marginTop: space.lg, padding: space.md, borderRadius: radius.md, backgroundColor: t.glass, borderWidth: 1, borderColor: t.glassBorder, gap: space.sm }}>
      <Text v="tiny" muted style={{ fontWeight: '700' }}>
        HOW THE CALLS DID · FT {hs}-{as}
      </Text>
      {rows.map(([label, ok]) => (
        <Row key={label} style={{ justifyContent: 'space-between' }}>
          <Text v="small" style={{ flex: 1 }} numberOfLines={1}>
            {label}
          </Text>
          <Text v="small" color={ok ? t.win : t.loss} style={{ fontWeight: '700' }}>
            {ok ? '✓ Right' : '✗ Wrong'}
          </Text>
        </Row>
      ))}
      {deserved && pick ? <Text v="small" dim style={{ marginTop: space.xs }}>{chancesVerdict(deserved.d, pick, o, m.home.short_name, m.away.short_name)}</Text> : null}
    </View>
  );
}

function ProofRow({ p, kickoff }: { p: NonNullable<MatchDetail['prediction_full']>; kickoff: string }) {
  const t = useTheme();
  const proof = useProof();
  const pub = p.call?.published;
  if (p.call?.source !== 'model' || !pub) return null;
  const e = proofFor(proof, pub.match_id, pub.made_at);
  const before = e ? Date.parse(e.at) < Date.parse(kickoff) : false;
  return (
    <Pressable
      onPress={() => void Linking.openURL(e ? commitUrl(e.commit) : RECORD_PAGE)}
      accessibilityRole="link"
      accessibilityLabel={e ? 'Open the public record of this prediction on GitHub' : 'Open the public track record'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.md, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: t.glassBorder }}
    >
      <Icon name="source-commit" size={18} color={t.accent2} />
      <Text v="small" dim style={{ flex: 1 }}>
        {e
          ? `In the public record since ${new Date(e.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${before ? ', before kick-off' : ''}: commit ${e.commit.slice(0, 7)} on GitHub.`
          : 'Every published prediction goes into a public, timestamped record on GitHub. See the track record.'}
      </Text>
      <Icon name="open-in-new" size={16} color={t.textMuted} />
    </Pressable>
  );
}

// ------------------------------------------------------------------ overview (prediction, form, news)
function Overview({ m, deserved, news, lineupNote }: { m: MatchDetail; deserved?: { line: string; d: Deserved } | null; news?: TeamNews; lineupNote: string }) {
  const t = useTheme();
  const p = m.prediction_full;
  const [shareCard, setShareCard] = useState(false);
  return (
    <View>
      <PickCta m={m} />
      {p ? (
        <>
          <SectionHeader title="AI prediction" action={m.prediction && m.status === 'scheduled' ? 'Share' : undefined} onAction={() => setShareCard(true)} />
          {m.prediction && m.status === 'scheduled' ? (
            <ShareSheet visible={shareCard} onClose={() => setShareCard(false)} title={`${m.home.short_name} v ${m.away.short_name}: AI prediction`}>
              <MatchShareCard m={m} />
            </ShareSheet>
          ) : null}
          {/* the prediction itself: the call, how strong it is, the chances and the reasoning */}
          <Glass padded={false}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: space.md, padding: space.lg, paddingBottom: 0 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text v="small" muted>
                  {m.status === 'scheduled' ? 'Most likely' : 'Predicted before kick-off'}
                </Text>
                <Text v="display" numberOfLines={2}>
                  {outcomeLabel(m.prediction!.pick, m.home.short_name, m.away.short_name)} {p.predicted_score[0]}-{p.predicted_score[1]}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                {p.call ? <TierPill tier={p.call.tier} /> : <ConfidencePill level={p.confidence} />}
                {p.correct !== null ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: p.correct ? t.win : t.loss }}>
                    <Icon name={p.correct ? 'check' : 'close'} size={13} color="#FFFFFF" />
                    <Text v="tiny" color="#FFFFFF" style={{ fontWeight: '700' }}>
                      {p.correct ? 'Called it' : 'Missed'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Row>
            <View style={{ padding: space.lg }}>
              <ProbabilityBar p={{ home: p.probabilities.home ?? 0, draw: p.probabilities.draw ?? null, away: p.probabilities.away ?? 0 }} home={m.home.short_name} away={m.away.short_name} height={10} />
              <Text dim style={{ marginTop: space.lg, lineHeight: 22 }}>
                {p.explanation.summary}
              </Text>
            </View>
          </Glass>

          {/* the calls: how sure, the safer call, goals */}
          {p.call ? (
            <>
              <SectionHeader title="The calls" />
              <Glass>
                <View style={{ gap: space.lg }}>
                  <CallRow
                    icon={p.call.tier === 'strong' ? 'shield-check' : p.call.tier === 'likely' ? 'thumb-up-outline' : p.call.tier === 'lean' ? 'scale-balance' : 'help-circle-outline'}
                    title={p.call.tier_label}
                    value={p.call.tier_hit_rate !== null ? `Calls like this were ${Math.round(p.call.tier_hit_rate * 100)}% right in backtests` : ''}
                  />
                  <CallRow
                    icon="shield-half-full"
                    title={`Safer call: ${p.call.safer.label}`}
                    value={`${Math.round(p.call.safer.probability * 100)}% chance${p.call.safer.hit_rate !== null ? ` · ${Math.round(p.call.safer.hit_rate * 100)}% right in backtests` : ''}`}
                  />
                  {p.call.draw_note ? <CallRow icon="equal" title={p.call.draw_note} value="" /> : null}
                  {p.call.movement && m.prediction ? <Movement mv={p.call.movement} pick={m.prediction.pick} now={p.probabilities} home={m.home.short_name} away={m.away.short_name} /> : null}
                  {p.goals ? (
                    <CallRow icon="soccer" title={p.goals.over25 >= 0.5 ? 'Over 2.5 goals' : 'Under 2.5 goals'} value={`${Math.round(Math.max(p.goals.over25, 1 - p.goals.over25) * 100)}% chance`} />
                  ) : null}
                  {p.goals && p.goals.btts !== null ? (
                    <CallRow icon="swap-horizontal" title={p.goals.btts >= 0.5 ? 'Both teams to score' : 'At least one side kept out'} value={`${Math.round(Math.max(p.goals.btts, 1 - p.goals.btts) * 100)}% chance`} />
                  ) : null}
                </View>
                {m.status === 'finished' && m.home_score !== null && m.away_score !== null ? <Review m={m} p={p} hs={m.home_score} as={m.away_score} deserved={deserved} /> : null}
                <ProofRow p={p} kickoff={m.start_time} />
              </Glass>
            </>
          ) : (
            <ProofRow p={p} kickoff={m.start_time} />
          )}

          {/* why: the key factors */}
          {p.key_factors.length ? (
            <>
              <SectionHeader title="Key factors" />
              <Glass>
                {/* each factor marked with the crest of the team it favours */}
                <View style={{ gap: space.md }}>
                  {p.key_factors.map((f, i) => (
                    <Row key={i} gap={space.md} style={{ alignItems: 'flex-start' }}>
                      <View style={{ width: 20, alignItems: 'center', marginTop: 1 }}>
                        {f.favours === 'home' || f.favours === 'away' ? <TeamBadge team={f.favours === 'home' ? m.home : m.away} size={20} /> : <Icon name="circle-small" size={20} color={t.textMuted} />}
                      </View>
                      <Text style={{ flex: 1, lineHeight: 22 }}>{f.text}</Text>
                    </Row>
                  ))}
                </View>
              </Glass>
            </>
          ) : null}

          {/* where it comes from: the sources, the method and the model */}
          {p.sources?.length ? (
            <>
              <SectionHeader title={`Sources · ${p.sources.length}`} />
              <Glass>
                <Sources p={p} home={m.home.short_name} away={m.away.short_name} hasDraws={m.has_draws} />
                <ModelFooter p={p} />
              </Glass>
            </>
          ) : (
            <Glass style={{ marginTop: space.lg }}>
              <ModelFooter p={p} />
            </Glass>
          )}
          {m.sport === 'football' && p.expected && p.expected[0] > 0 && p.expected[1] > 0 && (m.status === 'live' || m.status === 'finished') ? <WinProbabilityCard m={m} expected={[p.expected[0], p.expected[1]]} /> : null}
          {m.sport === 'football' && p.expected && p.expected[0] > 0 && p.expected[1] > 0 ? <GoalsOutlook m={m} p={p} /> : null}
        </>
      ) : m.status === 'scheduled' ? (
        <Glass style={{ marginTop: space.md }}>
          <Text dim>Building the prediction from recent results… pull to refresh in a moment.</Text>
        </Glass>
      ) : null}

      {m.events.length ? (
        <>
          <SectionHeader title="Match events" />
          <Glass>
            {m.events.map((e, i) => (
              <Row key={i} style={{ minHeight: 32, flexDirection: e.side === 'home' ? 'row' : 'row-reverse' }}>
                <Text v="mono" dim style={{ width: 52, textAlign: e.side === 'home' ? 'left' : 'right' }}>
                  {e.clock ?? `${e.minute}'`}
                </Text>
                <Icon name={e.type.endsWith('goal') ? 'soccer' : 'card'} size={16} color={e.type === 'red_card' ? t.live : e.type === 'yellow_card' ? '#FACC15' : t.text} />
                <Text v="small" numberOfLines={2} style={{ flexShrink: 1, textAlign: e.side === 'home' ? 'left' : 'right' }}>
                  {e.player}
                  {e.type === 'own_goal' ? ' (og)' : e.type === 'penalty_goal' ? ' (pen)' : ''}
                </Text>
              </Row>
            ))}
          </Glass>
        </>
      ) : null}

      <SectionHeader title="Recent form" />
      <Glass>
        <FormCard matchId={m.id} home={m.home} away={m.away} form={m.form} />
      </Glass>

      <TeamCompare m={m} />

      <SectionHeader title="Head to head" />
      <Glass>
        {m.head_to_head.length ? (
          m.head_to_head.map((g) => (
            <Row key={g.match_id} style={{ minHeight: 36, justifyContent: 'space-between' }}>
              <Text v="small" dim>
                {new Date(g.date).toLocaleDateString([], { day: 'numeric', month: 'short', year: '2-digit' })}
              </Text>
              <Text v="small" style={{ fontWeight: '600' }}>
                {g.home ? `${m.home.short_name} ${g.score} ${g.opponent}` : `${g.opponent} ${g.score} ${m.home.short_name}`}
              </Text>
            </Row>
          ))
        ) : (
          <Text dim>No recent meetings on record.</Text>
        )}
      </Glass>

      <SectionHeader title="Team news" />
      <Glass>
        {m.sport === 'football' && m.injuries_available === false ? (
          <FootballTeamNews m={m} news={news} lineupNote={lineupNote} />
        ) : m.injuries_available === false ? (
          <Text v="small" dim>
            Our data source hasn't published team news for this match, so the prediction doesn't include injuries or suspensions.
          </Text>
        ) : (
          <>
            <Injuries name={m.home.short_name} list={m.injuries.home} />
            <View style={{ height: space.md }} />
            <Injuries name={m.away.short_name} list={m.injuries.away} />
          </>
        )}
      </Glass>

      {m.standings.length ? (
        <>
          <SectionHeader title="Standings" action="Full table" onAction={() => router.push(`/league/${m.league.id}`)} />
          <Glass>
            <StandingsTable rows={m.standings} highlight={[m.home.id, m.away.id]} sport={m.sport} compact />
          </Glass>
        </>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ line-ups
/** The worn kit's main colour and a trim colour that stands out on it. */
function kitOf(l: { kit?: { color: string; alt: string | null } | null; color: string | null }, fallback: string): [string, string] {
  const c = l.kit?.color ?? l.color ?? fallback;
  const alt = l.kit?.alt && l.kit.alt.toLowerCase() !== c.toLowerCase() ? l.kit.alt : onColor(c) === '#FFFFFF' ? '#FFFFFF' : '#0B1430';
  return [c, alt];
}

/** Both teams' shirt and trim colours, told apart from each other (as on the line-ups pitch). */
function matchKits(m: MatchDetail, c: MatchCentre | undefined): { home: [string, string]; away: [string, string] } {
  if (!c?.lineups) return { home: [m.home.color, '#FFFFFF'], away: [m.away.color, '#FFFFFF'] };
  const [hk0, ht] = kitOf(c.lineups.home, m.home.color);
  const [ak0, at] = kitOf(c.lineups.away, m.away.color);
  const [hk, ak] = kitColors(hk0, ak0);
  return { home: [hk, ht], away: [ak, at] };
}

function Lineups({ m, c, loading, lineupNote }: { m: MatchDetail; c: MatchCentre | undefined; loading: boolean; lineupNote: string }) {
  const t = useTheme();
  const [showXg, setShowXg] = useState(false); // the pitch stays uncluttered unless asked
  if (!c?.lineups) {
    const body =
      m.status === 'scheduled'
        ? `Teams usually name them about an hour before kick-off, so around ${lineupsDue(m.start_time)}. ${lineupNote}`
        : 'ESPN has no line-ups for this match.';
    return <EmptyState icon="tshirt-crew-outline" title={loading ? 'Loading line-ups…' : m.status === 'scheduled' ? 'Line-ups not announced yet' : 'No line-ups'} body={loading ? undefined : body} />;
  }
  const { home, away } = c.lineups;
  const hasXg = [...home.rows.flat(), ...away.rows.flat()].some((p) => p.xg !== undefined && p.xg >= 0.01);
  const [hk0, ht] = kitOf(home, m.home.color);
  const [ak0, at] = kitOf(away, m.away.color);
  const [hk, ak] = kitColors(hk0, ak0);
  const open = (p: LineupPlayer) => p.id && router.push({ pathname: '/player/[id]', params: { id: p.id, league: m.league.id, match: m.id } });
  const bench = (l: typeof home, kit: string, trim: string, team: MatchDetail['home']) => {
    // who each substitute replaced: the starter taken off at the same minute (when only one was)
    const off = l.rows.flat().filter((p) => p.subbedOut);
    const replaced = (p: LineupPlayer) => {
      const same = off.filter((o) => o.subbedOut === p.subbedIn);
      return same.length === 1 ? same[0] : null;
    };
    return (
      <Glass padded={false} style={{ flex: 1 }}>
        <Row gap={6} style={{ padding: space.md, paddingBottom: space.sm }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: kit, borderWidth: 2, borderColor: trim }} />
          <Text v="label" style={{ flex: 1, fontSize: 12 }} numberOfLines={1}>
            {team.short_name}
          </Text>
        </Row>
        {l.bench.map((p, i) => {
          const r = p.subbedIn !== null ? replaced(p) : null;
          return (
            <Pressable key={p.id || p.name} onPress={() => open(p)} accessibilityRole="button" accessibilityLabel={`${p.name}${p.subbedIn !== null ? `, came on ${p.subbedIn}${r ? ` for ${r.name}` : ''}` : ', unused substitute'}`} style={{ borderTopWidth: i ? 1 : 0, borderColor: t.glassBorder }}>
              <Row gap={8} style={{ paddingHorizontal: space.sm, paddingVertical: 7, opacity: p.subbedIn !== null ? 1 : 0.62 }}>
                <KitShirt size={32} color={kit} trim={trim} number={p.jersey} />
                <View style={{ flex: 1 }}>
                  <Text v="small" style={{ fontWeight: p.subbedIn !== null ? '800' : '500' }} numberOfLines={1}>
                    {p.short}
                  </Text>
                  {p.subbedIn !== null ? (
                    <Row gap={3}>
                      <Icon name="arrow-up-bold" size={11} color={t.win} />
                      <Text v="tiny" color={t.win} numberOfLines={1} style={{ flexShrink: 1 }}>
                        {p.subbedIn || 'on'}
                        {r ? ` for ${r.short.split(' ').slice(-1)[0]}` : ''}
                      </Text>
                    </Row>
                  ) : null}
                </View>
                {p.goals ? <Icon name="soccer" size={13} color={t.text} /> : null}
                {p.yellow || p.red ? <View style={{ width: 8, height: 11, borderRadius: 2, backgroundColor: p.red ? '#EF4444' : '#FACC15' }} /> : null}
              </Row>
            </Pressable>
          );
        })}
      </Glass>
    );
  };
  return (
    <View style={{ marginTop: space.md }}>
      {hasXg ? (
        <Row style={{ justifyContent: 'flex-end' }}>
          <Chip label="Player xG" icon="target" selected={showXg} onPress={() => setShowXg((v) => !v)} />
        </Row>
      ) : null}
      <MatchPitch home={{ lineup: home, team: m.home, kit: hk, trim: ht }} away={{ lineup: away, team: m.away, kit: ak, trim: at }} onPlayer={open} league={m.league.id} showXg={showXg} />
      <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
        <Text v="tiny" muted style={{ flex: 1 }}>
          Tap a player for this match, season stats and recent form.{c.xg ? ' xG: MK Sports’ estimate from his shots.' : ''}
        </Text>
        {c.referee ? (
          <Row gap={4}>
            <Icon name="whistle" size={14} />
            <Text v="tiny" dim>
              {c.referee}
            </Text>
          </Row>
        ) : null}
      </Row>
      {home.bench.length || away.bench.length ? (
        <>
          <SectionHeader title="Substitutes" />
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
            {bench(home, hk, ht, m.home)}
            {bench(away, ak, at, m.away)}
          </View>
        </>
      ) : null}
    </View>
  );
}

function StatBar({ s, homeColor, awayColor }: { s: TeamStat; homeColor: string; awayColor: string }) {
  const t = useTheme();
  const h = Math.max(0, s.homeValue ?? 0);
  const a = Math.max(0, s.awayValue ?? 0);
  const tot = h + a || 1;
  const hLead = h > a;
  const aLead = a > h;
  return (
    <View style={{ marginBottom: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text v="mono" style={{ minWidth: 48 }} color={hLead ? t.text : t.textDim}>
          {s.home}
        </Text>
        <Text v="small" dim style={{ flex: 1, textAlign: 'center', fontWeight: '700' }}>
          {s.label}
        </Text>
        <Text v="mono" style={{ minWidth: 48, textAlign: 'right' }} color={aLead ? t.text : t.textDim}>
          {s.away}
        </Text>
      </Row>
      <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>
        <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: alpha(t.text, 0.08), alignItems: 'flex-end', overflow: 'hidden' }}>
          <View style={{ width: `${(100 * h) / tot}%`, height: 6, borderRadius: 3, backgroundColor: hLead ? homeColor : alpha(homeColor, 0.5) }} />
        </View>
        <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: alpha(t.text, 0.08), overflow: 'hidden' }}>
          <View style={{ width: `${(100 * a) / tot}%`, height: 6, borderRadius: 3, backgroundColor: aLead ? awayColor : alpha(awayColor, 0.5) }} />
        </View>
      </View>
      {s.note ? (
        <Text v="tiny" muted style={{ textAlign: 'center', marginTop: 3 }}>
          {s.note}
        </Text>
      ) : null}
    </View>
  );
}

function Stats({ m, c, loading }: { m: MatchDetail; c: MatchCentre | undefined; loading: boolean }) {
  const t = useTheme();
  if (!c?.stats.length) return <EmptyState icon="chart-bar" title={loading ? 'Loading match stats…' : m.status === 'scheduled' ? 'Stats appear at kick-off' : 'No match stats published'} />;
  const [hc, ac] = kitColors(m.home.color, m.away.color);
  const barColors = [t.mode === 'dark' && hc === '#111827' ? '#94A3B8' : hc, t.mode === 'dark' && ac === '#111827' ? '#94A3B8' : ac];
  return (
    <View style={{ marginTop: space.md }}>
      <Glass>
        <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
          <Row gap={6}>
            <TeamBadge team={m.home} size={22} />
            <Text v="small" style={{ fontWeight: '800' }}>
              {m.home.code}
            </Text>
          </Row>
          <Text v="label" dim>
            Team stats
          </Text>
          <Row gap={6}>
            <Text v="small" style={{ fontWeight: '800' }}>
              {m.away.code}
            </Text>
            <TeamBadge team={m.away} size={22} />
          </Row>
        </Row>
        {c.stats.map((s) => (
          <StatBar key={s.key} s={s} homeColor={barColors[0]} awayColor={barColors[1]} />
        ))}
      </Glass>
      {c.xg && c.shots.length ? (
        <>
          <SectionHeader title="Shot map" />
          <Glass>
            <ShotMap shots={c.shots} homeColor={barColors[0]} awayColor={barColors[1]} homeName={m.home.short_name} awayName={m.away.short_name} />
            <Text v="tiny" muted style={{ marginTop: space.sm }}>
              xG is MK Sports' own estimate from where each shot was taken, using a model fitted on {c.xg_model.shots.toLocaleString()} real shots from {c.xg_model.matches} matches. It is not an official provider's figure: the data doesn't say whether a shot was a header, so headers and kicks from the same spot get the same value.
            </Text>
          </Glass>
        </>
      ) : null}
      {c.performers.length ? (
        <>
          <SectionHeader title="Top performers" />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {(['home', 'away'] as const).map((side) => (
              <Glass key={side} style={{ flex: 1 }} padded={false}>
                <Row gap={6} style={{ padding: space.md, paddingBottom: 4 }}>
                  <TeamBadge team={side === 'home' ? m.home : m.away} size={18} />
                  <Text v="small" style={{ fontWeight: '800' }}>
                    {(side === 'home' ? m.home : m.away).code}
                  </Text>
                </Row>
                {c.performers
                  .filter((p) => p.side === side)
                  .map((p, i) => (
                    <Pressable key={`${p.category}-${i}`} disabled={!p.id} onPress={() => p.id && router.push({ pathname: '/player/[id]', params: { id: p.id, league: m.league.id } })} style={{ paddingHorizontal: space.md, paddingVertical: 8 }}>
                      <Text v="tiny" muted>
                        {p.category}
                      </Text>
                      <Text v="small" style={{ fontWeight: '700' }} numberOfLines={1}>
                        {p.player}
                      </Text>
                      <Text v="tiny" dim numberOfLines={2}>
                        {p.value}
                      </Text>
                    </Pressable>
                  ))}
              </Glass>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ timeline
const TL_ICON: Record<string, [string, string | null]> = {
  goal: ['soccer', null],
  own_goal: ['soccer', '#F87171'],
  penalty_goal: ['soccer', null],
  penalty_miss: ['close-circle-outline', '#F87171'],
  yellow_card: ['card', '#FACC15'],
  red_card: ['card', '#EF4444'],
  sub: ['swap-vertical-bold', '#22C55E'],
  var: ['monitor-eye', null],
  period: ['whistle', null],
};

function Timeline({ m, c, loading }: { m: MatchDetail; c: MatchCentre | undefined; loading: boolean }) {
  const t = useTheme();
  if (!c || (!c.timeline.length && !c.commentary.length)) return <EmptyState icon="timeline-clock-outline" title={loading ? 'Loading timeline…' : m.status === 'scheduled' ? 'Timeline starts at kick-off' : 'No timeline published'} />;
  const items = [...c.timeline].reverse();
  return (
    <View style={{ marginTop: space.md }}>
      {items.length ? (
        <Glass>
          {items.map((e: TimelineItem, i) => {
            const [icon, color] = TL_ICON[e.type] ?? ['circle-small', null];
            if (e.type === 'period') {
              return (
                <View key={i} style={{ alignItems: 'center', paddingVertical: 8 }}>
                  <Text v="tiny" muted style={{ fontWeight: '800' }}>
                    {e.text.split('.')[0]}
                  </Text>
                </View>
              );
            }
            const right = e.side === 'away';
            return (
              <Row key={i} style={{ minHeight: 44, flexDirection: right ? 'row-reverse' : 'row' }} gap={10}>
                <Text v="mono" dim style={{ width: 52, textAlign: right ? 'right' : 'left' }}>
                  {e.minute}
                </Text>
                <Icon name={icon} size={18} color={color ?? t.text} />
                <View style={{ flex: 1, alignItems: right ? 'flex-end' : 'flex-start' }}>
                  <Text v="small" style={{ fontWeight: '700' }}>
                    {e.player}
                    {e.type === 'own_goal' ? ' (og)' : e.type === 'penalty_goal' ? ' (pen)' : e.type === 'penalty_miss' ? ' (pen missed)' : ''}
                  </Text>
                  {e.detail ? (
                    <Text v="tiny" muted>
                      {e.detail}
                    </Text>
                  ) : null}
                </View>
              </Row>
            );
          })}
        </Glass>
      ) : null}
      {c.commentary.length ? (
        <>
          <SectionHeader title="Commentary" />
          <Glass>
            {c.commentary.map((x, i) => (
              <Row key={i} style={{ alignItems: 'flex-start', paddingVertical: 6 }} gap={10}>
                <Text v="tiny" muted style={{ width: 40, fontWeight: '800' }}>
                  {x.minute}
                </Text>
                <Text v="small" style={{ flex: 1 }}>
                  {x.text}
                </Text>
              </Row>
            ))}
          </Glass>
        </>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ pieces kept from the prediction view
function PickCta({ m }: { m: MatchDetail }) {
  const t = useTheme();
  const now = useNow(m.status === 'scheduled' ? 1000 : 0);
  const p = m.my_pick;
  const locksIn = new Date(m.start_time).getTime() - now;
  const locked = m.locked || locksIn <= 0;
  const pickText = p ? `${outcomeLabel(p.pick, m.home.short_name, m.away.short_name)}${p.home_score !== null ? ` ${p.home_score}-${p.away_score}` : ''}` : null;
  if (!m.prediction_full && !p && locked) return null;
  if (!locked && !p) {
    return (
      <PressableScale onPress={() => router.push(`/pick/${m.id}`)} accessibilityLabel="Make your pick" scaleTo={0.97} feedback="thud" style={{ marginTop: space.md }}>
        {/* the app's one gradient, as on the Quick Picks card, with white text in both modes */}
        <LinearGradient colors={[...HERO]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, overflow: 'hidden' }}>
          <View style={{ flex: 1 }}>
            <Text v="title" color="#FFFFFF">
              Call it
            </Text>
            <Text v="small" color="rgba(255,255,255,0.88)">
              Pick the result before kick-off · {relative(new Date(m.start_time).getTime(), now).replace('in ', '')} left
            </Text>
          </View>
          <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="hand-pointing-right" size={23} color={HERO[0]} />
          </View>
        </LinearGradient>
      </PressableScale>
    );
  }
  return (
    <Glass style={{ marginTop: space.md }}>
      {p ? (
        <Row style={{ justifyContent: 'space-between', marginBottom: locked ? 0 : space.md }}>
          <View>
            <Text v="tiny" muted>
              Your pick
            </Text>
            <Text v="h3">{pickText}</Text>
          </View>
          <Text v="h3" color={p.status === 'won' ? t.win : p.status === 'lost' ? t.loss : t.textDim}>
            {p.status === 'pending' ? (locked ? 'Locked' : 'Pending') : p.status === 'void' ? 'Void' : `${p.points} pts`}
          </Text>
        </Row>
      ) : null}
      {!locked ? (
        <>
          <Button title={p ? 'Change pick' : 'Make your pick'} icon="hand-pointing-right" onPress={() => router.push(`/pick/${m.id}`)} />
          <Text v="tiny" muted style={{ marginTop: space.sm, textAlign: 'center' }}>
            Locks at kick-off · {relative(new Date(m.start_time).getTime(), now).replace('in ', '')} left · {rulesText(m.scoring, m.has_draws)}
          </Text>
        </>
      ) : !p ? (
        <Row>
          <Icon name="lock-outline" />
          <Text dim>Picks locked at kick-off.</Text>
        </Row>
      ) : null}
    </Glass>
  );
}

function Explanation({ p }: { p: NonNullable<MatchDetail['prediction_full']> }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginTop: space.sm }}>
      <Pressable onPress={() => setOpen(!open)} style={{ minHeight: TAP, flexDirection: 'row', alignItems: 'center', gap: space.sm }} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} color={t.brand} />
        <Text color={t.brand} style={{ fontWeight: '700' }}>
          How this prediction was made
        </Text>
      </Pressable>
      {open ? (
        <View style={{ gap: space.md, borderLeftWidth: 2, borderColor: t.glassBorder, paddingLeft: space.md }}>
          <Text v="small" dim>
            Method: {p.explanation.method}. Explainable statistics, not a black box; the same model is backtested on past results.
          </Text>
          {p.explanation.steps.map((s, i) => (
            <View key={i}>
              <Text v="small" style={{ fontWeight: '700' }}>
                {i + 1}. {s.title}
              </Text>
              <Text v="small" dim>
                {s.detail}
              </Text>
            </View>
          ))}
          <Pressable onPress={() => router.push('/accuracy')} style={{ minHeight: TAP, justifyContent: 'center' }}>
            <Text v="small" color={t.brand} style={{ fontWeight: '700' }}>
              See how accurate the model has been →
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** When line-ups are due: about an hour before kick-off, in the phone's time. */
function lineupsDue(kickoff: string): string {
  return kickoffTime(new Date(Date.parse(kickoff) - LINEUPS_BEFORE_MIN * 60_000).toISOString());
}

/**
 * Football team news. ESPN publishes no injury list for football, so this says what the line-ups
 * show: each team's changes to its starting XI from its previous match.
 */
function FootballTeamNews({ m, news, lineupNote }: { m: MatchDetail; news?: TeamNews; lineupNote: string }) {
  const before = m.status === 'scheduled';
  const out = !!news?.lineups_out;
  return (
    <View>
      {!out && before ? (
        <Text v="small" dim style={{ marginBottom: space.md }}>
          Line-ups are usually named about an hour before kick-off, so around {lineupsDue(m.start_time)}. {lineupNote} Each team's changes from its last match will show here.
        </Text>
      ) : null}
      <TeamNewsBlock name={m.home.short_name} team={m.home} side={news?.home} out={out} />
      <View style={{ height: space.lg }} />
      <TeamNewsBlock name={m.away.short_name} team={m.away} side={news?.away} out={out} />
      <Text v="tiny" muted style={{ marginTop: space.lg }}>
        Our data source doesn't publish injuries or suspensions for football, so the prediction doesn't include them.
      </Text>
    </View>
  );
}

function TeamNewsBlock({ name, team, side, out }: { name: string; team: MatchDetail['home']; side?: TeamNewsSide; out: boolean }) {
  const t = useTheme();
  const last = side?.last ?? null;
  const ch = side?.changes ?? null;
  const when = last ? new Date(last.date).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
  const lastLine = last ? `${last.result ? `${last.result === 'W' ? 'Won' : last.result === 'L' ? 'Lost' : 'Drew'} ${last.score?.replace('-', '–') ?? ''} ` : ''}${last.home ? 'v' : 'at'} ${last.opponent}${last.competition ? ` · ${last.competition}` : ''} · ${when}` : null;
  const count = ch ? ch.in.length : 0;
  return (
    <View>
      <Row style={{ gap: space.sm, marginBottom: space.xs }}>
        <TeamBadge team={team} size={22} />
        <Text v="h3" style={{ flex: 1 }} numberOfLines={1}>
          {name}
        </Text>
        {ch ? (
          <Text v="small" color={count ? t.text : t.textDim} style={{ fontWeight: '600' }}>
            {count ? `${count} change${count === 1 ? '' : 's'}` : 'Unchanged'}
          </Text>
        ) : null}
      </Row>
      {lastLine ? (
        <Text v="small" dim>
          Last match: {lastLine}
        </Text>
      ) : null}
      {ch && count ? (
        <View style={{ marginTop: space.sm, gap: 4 }}>
          <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
            <Text v="small" style={{ width: 34, fontWeight: '600', color: t.win }}>
              In
            </Text>
            <Text v="small" style={{ flex: 1 }}>
              {ch.in.join(', ')}
            </Text>
          </Row>
          <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
            <Text v="small" style={{ width: 34, fontWeight: '600', color: t.loss }}>
              Out
            </Text>
            <Text v="small" style={{ flex: 1 }}>
              {ch.out.map((o) => `${o.name} (${o.bench ? 'bench' : 'not in squad'})`).join(', ')}
            </Text>
          </Row>
        </View>
      ) : ch ? (
        <Text v="small" dim style={{ marginTop: space.xs }}>
          Same starting XI as last time.
        </Text>
      ) : out ? (
        <Text v="small" dim style={{ marginTop: space.xs }}>
          {last ? `No line-up from that match${last.match_id ? '' : ` (${last.competition || 'another competition'})`} to compare with. See Lineups for today's XI.` : "See Lineups for today's XI."}
        </Text>
      ) : null}
    </View>
  );
}

function Injuries({ name, list }: { name: string; list: Injury[] }) {
  const t = useTheme();
  return (
    <View>
      <Text style={{ fontWeight: '700', marginBottom: 4 }}>{name}</Text>
      {list.length ? (
        list.map((i) => (
          <Row key={i.player} style={{ minHeight: 28 }}>
            <View style={{ width: 8, height: 8, borderRadius: radius.pill, backgroundColor: i.status === 'doubtful' ? t.pending : t.live }} />
            <Text v="small" style={{ flex: 1 }}>
              {i.player} <Text v="small" muted>{i.position}</Text>
            </Text>
            <Text v="tiny" dim>
              {i.detail ?? i.status}
            </Text>
          </Row>
        ))
      ) : (
        <Text v="small" dim>
          No reported absences.
        </Text>
      )}
    </View>
  );
}

function Sources({ p, home, away, hasDraws }: { p: NonNullable<MatchDetail['prediction_full']>; home: string; away: string; hasDraws: boolean }) {
  const t = useTheme();
  const list = [...(p.sources ?? [])].sort((a, b) => b.weight - a.weight);
  return (
    <View style={{ gap: space.lg }}>
      {list.map((s) => {
        const pr = s.probs;
        const fav = (['home', 'draw', 'away'] as const).reduce((b, k) => ((pr[k] ?? -1) > (pr[b] ?? -1) ? k : b), 'home');
        return (
          <View key={s.source} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }} gap={space.sm}>
              <Text v="small" style={{ fontWeight: '700', flex: 1 }}>
                {s.label}
              </Text>
              <Text v="tiny" muted>
                weight {Math.round(s.weight * 100)}%
              </Text>
            </Row>
            <Text v="tiny" dim>
              {home} {Math.round((pr.home ?? 0) * 100)}%{hasDraws ? ` · draw ${Math.round((pr.draw ?? 0) * 100)}%` : ''} · {away} {Math.round((pr.away ?? 0) * 100)}% · favours {fav === 'home' ? home : fav === 'away' ? away : 'a draw'}
            </Text>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: alpha(t.text, 0.08), marginTop: 2, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round(s.weight * 100)}%`, height: '100%', backgroundColor: t.brand }} />
            </View>
          </View>
        );
      })}
      <Text v="tiny" muted>
        Weights favour the sources with the better track record on the same past matches.
      </Text>
    </View>
  );
}

/** How the prediction was made (opens), and which model made it when. */
function ModelFooter({ p }: { p: NonNullable<MatchDetail['prediction_full']> }) {
  const t = useTheme();
  return (
    <View style={{ marginTop: space.md, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.glassBorder }}>
      <Explanation p={p} />
      <Text v="tiny" muted style={{ marginTop: space.sm }}>
        {p.call?.source === 'model'
          ? `MK Sports model ${p.model_version} · prediction made ${relative(new Date(p.created_at).getTime())}`
          : p.call?.source === 'device'
            ? `On-device estimate (this match is not in the published model's file) · updated ${relative(new Date(p.created_at).getTime())}`
            : `${p.model} v${p.model_version} · updated ${relative(new Date(p.created_at).getTime())}`}
        {p.trigger === 'team_news' ? ' after team news' : ''}
      </Text>
    </View>
  );
}

export { ErrorBoundary } from '@/components/route-error';
