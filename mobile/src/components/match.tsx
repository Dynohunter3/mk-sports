import { router } from 'expo-router';
import { Fragment, memo } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import type { CallTier, Confidence, MatchCard as MatchCardT, PredictionMini, StandingRow, TeamMini } from '@/api/types';
import { dayLabel, kickoffTime, pct } from '@/lib/format';
import { alpha, cardShadow, forWhiteText, leagueColors, light, matchColors, onColor, type Palette, pastel, radius, readable, space, SPORT_COLORS, TAP, textOn, useTheme } from '@/theme/theme';

import { Crest } from './crest';
import { CountUp, PressableScale, PulseDot, PulseGlow, useGrow } from './motion';
import { FitText, Icon, Row, Text } from './ui';

/** Team crest (official logo from the data source; colours + initials while it loads or if it can't). */
export const TeamBadge = memo(function TeamBadge({ team, size = 28, plate }: { team: TeamMini; size?: number; plate?: boolean }) {
  return <Crest team={{ code: team.code, color: team.color, logo: team.logo, name: team.name }} size={size} plate={plate} />;
});

/** "FT", "FT (OT)", "F/10" ... from the clock the API sends for finished games. */
export function finalLabel(clock: string | null): string {
  if (!clock || clock === 'FT') return 'FT';
  if (clock === 'FT/OT') return 'FT (OT)';
  if (clock === 'FT/SO') return 'FT (SO)';
  if (clock === 'AET' || clock === 'Pens' || clock.startsWith('F/')) return clock;
  return 'FT';
}

const TIER_TEXT: Record<CallTier, string> = { strong: 'Strong', likely: 'Likely', lean: 'Lean', 'toss-up': 'Toss-up' };
/**
 * A small status pill: in light mode a clean pastel with no outline (a see-through tint with an outline looked muddy),
 * its text darkened where needed to stay readable on it; in dark mode the colour see-through with an outline.
 */
function pillLook(t: Palette, color: string, outline = color + '88') {
  if (t.mode === 'dark') return { box: { borderColor: outline, backgroundColor: color + '1A' }, fg: color };
  const backgroundColor = pastel(color, 0.95);
  return { box: { borderColor: 'transparent', backgroundColor }, fg: textOn(color, backgroundColor) };
}

/** How strong the call is (from the pick's probability; each tier's backtest hit rate is on the Accuracy screen). */
export function TierPill({ tier }: { tier: CallTier }) {
  const t = useTheme();
  const color = tier === 'strong' ? t.win : tier === 'likely' ? t.brand : tier === 'lean' ? t.pending : t.textMuted;
  const bars = tier === 'strong' ? 3 : tier === 'likely' ? 2 : tier === 'lean' ? 1 : 0;
  const look = pillLook(t, color);
  return (
    <View style={[s.pill, look.box]} accessibilityLabel={`${TIER_TEXT[tier]} call`}>
      <View style={{ flexDirection: 'row', gap: 2, alignItems: 'flex-end' }}>
        {[1, 2, 3].map((i) => (
          <View key={i} style={{ width: 3, height: 4 + i * 3, borderRadius: 1, backgroundColor: i <= bars ? color : color + '40' }} />
        ))}
      </View>
      <Text v="tiny" color={look.fg} style={{ fontWeight: '700' }}>
        {TIER_TEXT[tier]}
      </Text>
    </View>
  );
}

/** The call on a card: "Draw" gets its own colour so draw calls stand out. */
export function CallBadge({ p, home, away }: { p: PredictionMini; home: string; away: string }) {
  const t = useTheme();
  const draw = p.pick === 'draw';
  const c = draw ? t.accent2 : t.brand;
  const solid = t.mode === 'light'; // light mode: a solid tag
  return (
    <Row gap={6} style={{ flexShrink: 1 }}>
      <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, borderWidth: 1, borderColor: solid ? c : alpha(c, 0.7), backgroundColor: solid ? c : draw ? alpha(c, 0.15) : undefined }}>
        <Text v="tiny" color={solid ? onColor(c) : c} style={{ fontWeight: '900' }}>
          {draw ? 'DRAW' : 'AI'}
        </Text>
      </View>
      <Text v="small" style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={2}>
        {p.pick === 'home' ? home : p.pick === 'away' ? away : 'Draw'} · {pct(p.pick === 'home' ? p.home : p.pick === 'away' ? p.away : p.draw)}
        {p.draw_note && !draw ? ' · draw possible' : ''}
      </Text>
    </Row>
  );
}

export function ConfidencePill({ level }: { level: Confidence }) {
  const t = useTheme();
  const color = level === 'high' ? t.win : level === 'medium' ? t.pending : t.draw;
  const bars = level === 'high' ? 3 : level === 'medium' ? 2 : 1;
  const look = pillLook(t, color);
  return (
    <View style={[s.pill, look.box]} accessibilityLabel={`${level} confidence`}>
      <View style={{ flexDirection: 'row', gap: 2, alignItems: 'flex-end' }}>
        {[1, 2, 3].map((i) => (
          <View key={i} style={{ width: 3, height: 4 + i * 3, borderRadius: 1, backgroundColor: i <= bars ? color : color + '40' }} />
        ))}
      </View>
      <Text v="tiny" color={look.fg} style={{ fontWeight: '700', textTransform: 'capitalize' }}>
        {level}
      </Text>
    </View>
  );
}

/** Home / draw / away probability bar. */
/** Home / draw / away chances as one bar in the teams' own colours; it fills in when it appears. */
export function ProbabilityBar({
  p,
  home,
  away,
  height = 8,
  showLabels = true,
  colors,
}: {
  p: Pick<PredictionMini, 'home' | 'draw' | 'away'>;
  home: string;
  away: string;
  height?: number;
  showLabels?: boolean;
  /** the two teams' colours (made readable and distinct); default: the app's palette */
  colors?: [string | null | undefined, string | null | undefined];
}) {
  const t = useTheme();
  const [hc, ac] = colors ? matchColors(colors[0], colors[1], t) : [t.brand, t.pending];
  const grow = useGrow(80);
  const segs: { key: string; v: number; color: string; label: string }[] = [
    { key: 'home', v: p.home, color: hc, label: home },
    ...(p.draw !== null && p.draw !== undefined ? [{ key: 'draw', v: p.draw, color: t.draw, label: 'Draw' }] : []),
    { key: 'away', v: p.away, color: ac, label: away },
  ];
  const total = segs.reduce((x, y) => x + Math.max(y.v, 0.02), 0);
  return (
    <View accessible accessibilityLabel={segs.map((x) => `${x.label} ${pct(x.v)}`).join(', ')}>
      <View style={{ flexDirection: 'row', height, borderRadius: height / 2, overflow: 'hidden', gap: 2, backgroundColor: alpha(t.text, 0.06) }}>
        {segs.map((x) => (
          <Animated.View
            key={x.key}
            style={{
              width: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${(Math.max(x.v, 0.02) / total) * 100}%`] }),
              flexShrink: 1,
              backgroundColor: x.color,
              borderRadius: height / 2,
            }}
          />
        ))}
      </View>
      {showLabels ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
          {segs.map((x, i) => (
            <View key={x.key} style={{ flex: 1, alignItems: i === 0 ? 'flex-start' : i === segs.length - 1 ? 'flex-end' : 'center' }}>
              <CountUp
                value={Math.round(x.v * 100)}
                delay={150}
                render={(v) => (
                  <Text v="score" color={x.color} style={{ fontSize: 26, lineHeight: 29 }}>
                    {Math.round(v)}%
                  </Text>
                )}
              />
              <Text v="tiny" dim numberOfLines={1} style={{ fontWeight: '700' }}>
                {x.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function StatusChip({ m }: { m: Pick<MatchCardT, 'status' | 'clock' | 'start_time'> }) {
  const t = useTheme();
  if (m.status === 'live') {
    return (
      <Row gap={0}>
        <PulseDot color={t.live} size={7} />
        <Text v="small" color={t.live} style={{ fontWeight: '900' }}>
          {m.clock ?? 'LIVE'}
        </Text>
      </Row>
    );
  }
  if (m.status === 'finished') return <Text v="small" muted style={{ fontWeight: '700' }}>{finalLabel(m.clock)}</Text>;
  if (m.status === 'postponed') return <Text v="small" color={t.pending}>Postponed</Text>;
  if (m.status === 'cancelled') return <Text v="small" color={t.loss}>Cancelled</Text>;
  const d = new Date(m.start_time);
  const label = dayLabel(d);
  return (
    <Text v="small" dim style={{ fontWeight: '600' }}>
      {label === 'Today' ? kickoffTime(m.start_time) : `${label} · ${kickoffTime(m.start_time)}`}
    </Text>
  );
}

/** The match's state as a pill: solid red LIVE with the minute, a quiet FT, or the kick-off (just the day with `dayOnly`). */
export function StatusPill({ m, dayOnly }: { m: Pick<MatchCardT, 'status' | 'clock' | 'start_time'>; dayOnly?: boolean }) {
  const t = useTheme();
  if (m.status === 'live') {
    return (
      <View style={[s.statusPill, { backgroundColor: forWhiteText(t.live, 4.5), paddingLeft: 3 }]} accessibilityLabel={`Live, ${m.clock ?? ''}`}>
        <PulseDot color="#FFFFFF" size={4} />
        <Text v="tiny" color="#FFFFFF" style={{ fontWeight: '900', letterSpacing: 0.4 }}>
          {m.clock ?? 'LIVE'}
        </Text>
      </View>
    );
  }
  const day = dayLabel(new Date(m.start_time));
  const [label, color] =
    m.status === 'finished'
      ? [finalLabel(m.clock), t.textDim]
      : m.status === 'postponed'
        ? ['Postponed', t.pending]
        : m.status === 'cancelled'
          ? ['Cancelled', t.loss]
          : [dayOnly ? day : day === 'Today' ? kickoffTime(m.start_time) : `${day} · ${kickoffTime(m.start_time)}`, t.textDim];
  return (
    <View style={[s.statusPill, { backgroundColor: alpha(t.text, t.mode === 'dark' ? 0.1 : 0.07) }]}>
      <Text v="tiny" color={color} style={{ fontWeight: '800', letterSpacing: 0.4 }}>
        {label}
      </Text>
    </View>
  );
}

function PickTag({ m }: { m: MatchCardT }) {
  const t = useTheme();
  const p = m.my_pick;
  if (!p) return null;
  const color = p.status === 'won' ? t.win : p.status === 'lost' ? t.loss : p.status === 'void' ? t.draw : t.brand;
  const what = p.pick === 'home' ? m.home.code : p.pick === 'away' ? m.away.code : 'Draw';
  const score = p.home_score !== null && p.away_score !== null ? ` ${p.home_score}-${p.away_score}` : '';
  const pts = p.status === 'won' || p.status === 'lost' ? ` · ${p.points} pts` : '';
  const look = pillLook(t, color, color);
  return (
    <View style={[s.pickTag, look.box]}>
      <Icon name={p.status === 'won' ? 'check' : p.status === 'lost' ? 'close' : 'hand-pointing-right'} size={12} color={look.fg} />
      <Text v="tiny" color={look.fg} style={{ fontWeight: '700' }}>
        {what}
        {score}
        {pts}
      </Text>
    </View>
  );
}

/** One row in any match list: home name + crest | score | crest + away name, scorers below. */
export const MatchRow = memo(function MatchRow({ m, showLeague = true }: { m: MatchCardT; showLeague?: boolean }) {
  const t = useTheme();
  const lc = leagueColors(m.league.id);
  // the league's dot: its bright accent on dark, its deep colour on white (a neon dot vanished on white)
  const accent = (t.mode === 'light' ? lc?.primary : lc?.accent) ?? SPORT_COLORS[m.sport] ?? t.brand;
  const [hc, ac] = matchColors(m.home.color, m.away.color, t);
  const started = m.status === 'live' || m.status === 'finished';
  const live = m.status === 'live';
  const hs = m.home_score ?? 0;
  const as = m.away_score ?? 0;
  const homeLead = started && hs > as;
  const awayLead = started && as > hs;
  // basketball and other high scores ("112–110") need a wider, smaller score than football's "1–0", or it wraps
  const scoreLen = String(hs).length + String(as).length;
  const midW = !started || scoreLen <= 3 ? 74 : scoreLen <= 4 ? 86 : 104;
  const scoreSize = scoreLen <= 3 ? 30 : scoreLen <= 4 ? 27 : 24;
  const p = m.prediction;
  const goals = m.goals ?? [];
  const scorers = (side: 'home' | 'away') =>
    goals
      .filter((g) => g.side === side && g.player)
      .slice(0, 4)
      .map((g, i) => (
        <Row key={`${side}-${i}`} gap={4} style={{ justifyContent: side === 'home' ? 'flex-end' : 'flex-start', flexDirection: side === 'home' ? 'row' : 'row-reverse' }}>
          {/* short of room, the surname gives way ("Frimpo… 25' (og)"): the minute and the og/penalty mark always show */}
          <Row gap={3} style={{ flexShrink: 1 }}>
            <Text v="tiny" dim numberOfLines={1} style={{ flexShrink: 1 }}>
              {g.player!.split(' ').slice(-1)[0]}
            </Text>
            <Text v="tiny" dim numberOfLines={1} style={{ flexShrink: 0 }}>
              {`${g.clock ?? ''}${g.type === 'own_goal' ? ' (og)' : g.type === 'penalty_goal' ? ' (p)' : ''}`.trim()}
            </Text>
          </Row>
          <Icon name="soccer" size={11} color={t.textMuted} />
        </Row>
      ));
  const center = started ? (
    <Text v="score" style={{ fontSize: scoreSize, lineHeight: scoreSize + 4 }} color={live ? t.brand : t.text} numberOfLines={1} accessibilityLabel={`${hs} to ${as}`}>
      {hs}–{as}
    </Text>
  ) : (
    <Text v="h2" style={{ fontSize: 22, lineHeight: 26, textAlign: 'center' }}>
      {kickoffTime(m.start_time)}
    </Text>
  );
  return (
    <PressableScale
      onPress={() => router.push(`/match/${m.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${m.home.name} versus ${m.away.name}`}
      scaleTo={0.975}
      style={[s.row, { backgroundColor: t.glass, borderColor: live ? alpha(t.live, 0.65) : t.glassBorder }, cardShadow(t)]}
    >
      {/* dark mode: a glow of each team's colour from its side; light mode cards stay clean white (the pale wash looked faded) */}
      {t.mode === 'dark' ? (
        <LinearGradient
          pointerEvents="none"
          colors={[alpha(hc, 0.24), alpha(hc, 0), alpha(ac, 0), alpha(ac, 0.24)]}
          locations={[0, 0.38, 0.62, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {/* each team's colour along its half of the top edge */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 3, flexDirection: 'row' }}>
        <View style={{ flex: 1, backgroundColor: hc }} />
        <View style={{ flex: 1, backgroundColor: ac }} />
      </View>
      <Row style={{ justifyContent: 'center', marginBottom: 6 }} gap={6}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
        {showLeague ? (
          <Text v="tiny" muted numberOfLines={1} style={{ fontWeight: '800', flexShrink: 1, letterSpacing: 0.4, textTransform: 'uppercase' }}>
            {m.league.short_name}
            {m.round ? ` · ${m.round}` : ''}
          </Text>
        ) : m.round ? (
          <Text v="tiny" muted numberOfLines={1}>
            {m.round}
          </Text>
        ) : null}
      </Row>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Row style={{ flex: 1, justifyContent: 'flex-end', minWidth: 0 }} gap={6}>
          <FitText v="h2" size={m.home.short_name.length > 12 ? 16 : 18} color={awayLead ? t.textDim : t.text} style={{ flex: 1, textAlign: 'right' }} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
            {m.home.short_name}
          </FitText>
          <TeamBadge team={m.home} size={32} />
        </Row>
        <View style={{ width: midW, alignItems: 'center' }}>{center}</View>
        <Row style={{ flex: 1, minWidth: 0 }} gap={6}>
          <TeamBadge team={m.away} size={32} />
          <FitText v="h2" size={m.away.short_name.length > 12 ? 16 : 18} color={homeLead ? t.textDim : t.text} style={{ flex: 1 }} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
            {m.away.short_name}
          </FitText>
        </Row>
      </View>
      <View style={{ flexDirection: 'row', marginTop: 6 }}>
        <View style={{ flex: 1, gap: 2, paddingRight: 6 }}>{scorers('home')}</View>
        <View style={{ width: midW, alignItems: 'center' }}>
          <StatusPill m={m} dayOnly />
        </View>
        <View style={{ flex: 1, gap: 2, paddingLeft: 6 }}>{scorers('away')}</View>
      </View>
      {!started && p ? (
        <View style={{ marginTop: space.sm }}>
          <ProbabilityBar p={p} home={m.home.code} away={m.away.code} height={6} showLabels={false} colors={[m.home.color, m.away.color]} />
          <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
            <CallBadge p={p} home={m.home.short_name} away={m.away.short_name} />
            {p.tier ? <TierPill tier={p.tier} /> : <ConfidencePill level={p.confidence} />}
          </Row>
        </View>
      ) : null}
      <PickTag m={m} />
    </PressableScale>
  );
});

export function FormPills({ results }: { results: string }) {
  // deep result colours in both themes, so the white letter reads
  return (
    <Row gap={4}>
      {results.split('').map((r, i) => (
        <View key={i} style={[s.form, { backgroundColor: r === 'W' ? light.win : r === 'L' ? light.loss : light.draw }]}>
          <Text v="tiny" color="#fff" style={{ fontWeight: '800' }}>
            {r}
          </Text>
        </View>
      ))}
    </Row>
  );
}

type Col = { label: string; value: (r: StandingRow) => string | number; bold?: boolean; width?: number };
const signedDiff = (r: StandingRow) => {
  const d = r.points_for - r.points_against;
  return d > 0 ? `+${d}` : d;
};
const pctText = (r: StandingRow) => (r.win_pct === null || r.win_pct === undefined ? '' : r.win_pct.toFixed(3).replace(/^0/, ''));

export function columnsFor(sport: string | undefined, compact = false): Col[] {
  switch (sport) {
    case 'basketball':
    case 'baseball':
      return [
        { label: 'W', value: (r) => r.won },
        { label: 'L', value: (r) => r.lost },
        { label: 'PCT', value: pctText, bold: true, width: 40 },
        ...(compact ? [] : [{ label: 'GB', value: (r: StandingRow) => r.games_behind ?? '-', width: 34 }]),
      ];
    case 'american-football':
      return [
        { label: 'W', value: (r) => r.won },
        { label: 'L', value: (r) => r.lost },
        { label: 'T', value: (r) => r.drawn },
        { label: 'PCT', value: pctText, bold: true, width: 40 },
        ...(compact ? [] : [{ label: 'DIFF', value: signedDiff, width: 40 }]),
      ];
    case 'ice-hockey':
      return [
        { label: 'GP', value: (r) => r.played },
        { label: 'W', value: (r) => r.won },
        { label: 'L', value: (r) => r.lost },
        { label: 'OTL', value: (r) => r.ot_losses ?? 0, width: 32 },
        { label: 'PTS', value: (r) => r.points, bold: true, width: 32 },
      ];
    default:
      return [
        { label: 'P', value: (r) => r.played },
        { label: 'W', value: (r) => r.won },
        { label: 'D', value: (r) => r.drawn },
        { label: 'L', value: (r) => r.lost },
        { label: 'GD', value: signedDiff, width: 32 },
        { label: 'Pts', value: (r) => r.points, bold: true, width: 32 },
      ];
  }
}

export type TableView = 'short' | 'full' | 'form';

/** Football columns for each view (the reference: short = P W GD Pts; full adds D L GF GA; form shows the last five). */
function footballColumns(view: TableView): Col[] {
  if (view === 'full')
    return [
      { label: 'P', value: (r) => r.played, width: 22 },
      { label: 'W', value: (r) => r.won, width: 22 },
      { label: 'D', value: (r) => r.drawn, width: 22 },
      { label: 'L', value: (r) => r.lost, width: 22 },
      { label: 'GF', value: (r) => r.points_for, width: 24 },
      { label: 'GA', value: (r) => r.points_against, width: 24 },
      { label: 'GD', value: signedDiff, width: 28 },
      { label: 'Pts', value: (r) => `${r.points}${r.deduction ? '*' : ''}`, bold: true, width: 30 },
    ];
  if (view === 'form') return [{ label: 'Pts', value: (r) => `${r.points}${r.deduction ? '*' : ''}`, bold: true, width: 30 }];
  return [
    { label: 'P', value: (r) => r.played, width: 26 },
    { label: 'W', value: (r) => r.won, width: 26 },
    { label: 'GD', value: signedDiff, width: 32 },
    { label: 'Pts', value: (r) => `${r.points}${r.deduction ? '*' : ''}`, bold: true, width: 34 },
  ];
}

const FORM_OF = (r: StandingRow, form?: Record<string, string[]>): string[] => form?.[r.team.id] ?? (r.form ? r.form.split('').reverse() : []);

/**
 * A league table: the competition's places as a coloured bar beside each position (ESPN's own rules, see
 * data/tables.ts), the change in position over the last week, the club, and the columns for the view. Your team's
 * row breathes in its colour.
 */
/** Room left of the position number for the zone bar. */
const BAR_GAP = 7;

export function StandingsTable({
  rows,
  highlight = [],
  sport = 'football',
  compact = false,
  onTeam,
  view = 'short',
  movement,
  form,
  zones = true,
}: {
  rows: StandingRow[];
  highlight?: string[];
  sport?: string;
  compact?: boolean;
  hasDraws?: boolean;
  onTeam?: (team: TeamMini) => void;
  view?: TableView;
  movement?: Map<string, number> | null;
  form?: Record<string, string[]>;
  zones?: boolean;
}) {
  const t = useTheme();
  let shown = rows;
  if (compact && highlight.length) {
    const keep = new Set<number>(); // row indexes
    rows.forEach((r, i) => {
      if (highlight.includes(r.team.id)) [i - 2, i - 1, i, i + 1, i + 2].forEach((j) => j >= 0 && j < rows.length && keep.add(j));
    });
    shown = rows.filter((_, i) => keep.has(i));
  }
  const football = sport === 'football';
  const v: TableView = compact ? 'short' : view;
  const cols = football ? footballColumns(v) : columnsFor(sport, compact);
  const showForm = football && v === 'form';
  const moves = !compact && movement ? movement : null;
  return (
    <View>
      <Row style={s.tableHead} gap={0}>
        <Text v="tiny" muted style={{ width: (moves ? 38 : 24) + BAR_GAP, paddingLeft: BAR_GAP, textAlign: 'center' }}>
          Pos
        </Text>
        <Text v="tiny" muted style={{ flex: 1, paddingLeft: 30 }}>
          Club
        </Text>
        {cols.map((c) => (
          <Text key={c.label} v="tiny" muted style={[s.tableCell, c.width ? { width: c.width } : null]}>
            {c.label}
          </Text>
        ))}
        {showForm ? (
          <Text v="tiny" muted style={{ width: 5 * 19, textAlign: 'center' }}>
            Last 5
          </Text>
        ) : null}
      </Row>
      {shown.map((r, idx) => {
        const on = highlight.includes(r.team.id);
        const glow = on ? readable(r.team.color, t, t.brand) : null;
        const zone = zones ? r.zone : null;
        const mv = moves?.get(r.team.id);
        const rowBody = (
          <Row style={[s.tableRow, { borderColor: t.glassBorder }, (idx === 0 || (r.group && shown[idx - 1]?.group !== r.group)) && { borderTopWidth: 0 }, on && { borderRadius: 10, overflow: 'hidden' }]} gap={0}>
            {glow ? <PulseGlow color={glow} /> : null}
            {/* a thin bar down the left edge in the colour of the place (Champions League, promotion, relegation...);
                rows in the same zone line up into one stripe */}
            {zone ? <View style={[s.zoneBar, { backgroundColor: zone.color }]} /> : null}
            <Text v="small" style={{ width: 24, marginLeft: BAR_GAP, textAlign: 'center', fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {r.position}
            </Text>
            {moves ? (
              <View style={{ width: 14, alignItems: 'center' }} accessibilityLabel={mv ? `${mv > 0 ? 'up' : 'down'} ${Math.abs(mv)} this week` : undefined}>
                {mv ? <Icon name={mv > 0 ? 'menu-up' : 'menu-down'} size={18} color={mv > 0 ? t.win : t.loss} /> : <View style={{ width: 5, height: 1.5, borderRadius: 1, backgroundColor: alpha(t.text, 0.25) }} />}
              </View>
            ) : null}
            <Row style={{ flex: 1, marginLeft: 6 }} gap={8}>
              <TeamBadge team={r.team} size={22} />
              <Text v="small" numberOfLines={1} style={{ flexShrink: 1, fontWeight: on ? '900' : '700' }}>
                {/* the full view's eight columns leave room for the three-letter code only */}
                {football && v === 'full' ? r.team.code : r.team.short_name}
              </Text>
              {glow ? <PulseDot color={glow} size={6} /> : null}
              <View style={{ flex: 1 }} />
            </Row>
            {cols.map((c) => (
              <Text key={c.label} v="small" style={[s.tableCell, c.width ? { width: c.width } : null, c.bold ? { fontWeight: '900' } : { color: t.textDim }]}>
                {String(c.value(r))}
              </Text>
            ))}
            {showForm ? (
              <Row gap={3} style={{ width: 5 * 19, justifyContent: 'flex-end' }}>
                {FORM_OF(r, form)
                  .slice(-5)
                  .map((x, i) => (
                    <View key={i} style={[s.formPill, { backgroundColor: x === 'W' ? light.win : x === 'L' ? light.loss : light.draw }]}>
                      <Text v="tiny" color="#FFFFFF" style={{ fontWeight: '900', fontSize: 9, lineHeight: 11 }}>
                        {x}
                      </Text>
                    </View>
                  ))}
              </Row>
            ) : null}
          </Row>
        );
        return (
          <Fragment key={r.team.id}>
            {r.group && (idx === 0 || shown[idx - 1].group !== r.group) ? (
              <Text v="label" dim style={{ marginTop: idx ? space.lg : 2, marginBottom: 4 }}>
                {r.group}
              </Text>
            ) : null}
            {onTeam ? (
              <Pressable onPress={() => onTeam(r.team)} accessibilityRole="button" accessibilityLabel={`${r.team.name}, position ${r.position}${zone ? `, ${zone.label}` : ''}`}>
                {rowBody}
              </Pressable>
            ) : (
              rowBody
            )}
          </Fragment>
        );
      })}
    </View>
  );
}

/** Under a table: what each colour means, the arrows, and any points deductions. */
export function TableLegend({ rows, movement }: { rows: StandingRow[]; movement?: boolean }) {
  const t = useTheme();
  const zones: { label: string; color: string }[] = [];
  for (const r of rows) if (r.zone && !zones.some((z) => z.label.toLowerCase() === r.zone!.label.toLowerCase())) zones.push(r.zone);
  const docked = rows.filter((r) => r.deduction);
  if (!zones.length && !movement && !docked.length) return null;
  return (
    <View style={{ marginTop: space.md, gap: 6, paddingHorizontal: space.xs }}>
      {zones.length ? (
        <Row style={{ flexWrap: 'wrap', columnGap: space.md, rowGap: 6 }} gap={0}>
          {zones.map((z) => (
            <Row key={z.label} gap={6}>
              <View style={{ width: 3, height: 13, borderRadius: 1.5, backgroundColor: z.color }} />
              <Text v="tiny" dim>
                {z.label}
              </Text>
            </Row>
          ))}
        </Row>
      ) : null}
      {movement ? (
        <Row gap={4}>
          <Icon name="menu-up" size={16} color={t.win} />
          <Icon name="menu-down" size={16} color={t.loss} />
          <Text v="tiny" muted>
            places gained or lost in the last 7 days
          </Text>
        </Row>
      ) : null}
      {docked.map((r) => (
        <Text key={r.team.id} v="tiny" muted>
          * {r.team.short_name}: {r.deduction} point{r.deduction === 1 ? '' : 's'} deducted
        </Text>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 8, height: 22, borderRadius: 11 },
  row: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth * 2, padding: space.md, marginBottom: space.sm, minHeight: TAP + 24, overflow: 'hidden' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1 },
  pickTag: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: space.sm, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1 },
  form: { width: 20, height: 20, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  tableHead: { paddingVertical: 8 },
  tableRow: { paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, minHeight: 42 },
  zoneBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, borderRadius: 1.5 },
  tableCell: { width: 26, textAlign: 'center' },
  formPill: { width: 16, height: 16, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
});
