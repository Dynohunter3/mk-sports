/** Line-ups (both teams on one pitch) and a shot map. */
import { memo, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import type { Lineup, LineupPlayer, PlayerShot, Shot, ShotOutcome } from '@/api/types';
import { xgFor } from '@/engine/xg';
import { alpha, luminance, mix, useTheme } from '@/theme/theme';

import { Crest, KitShirt } from './crest';
import { Icon, Row, Text } from './ui';

/** Two kit colours that can be told apart on the pitch. */
export function kitColors(home: string, away: string): [string, string] {
  const dist = (a: string, b: string) => {
    const x = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [p, q] = [x(a), x(b)];
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  };
  const ok = (c: string) => /^#[0-9a-f]{6}$/i.test(c);
  const h = ok(home) ? home : '#2563EB';
  let a = ok(away) ? away : '#F8FAFC';
  if (dist(h, a) < 90) a = luminance(h) > 0.5 ? '#111827' : '#F8FAFC';
  return [h, a];
}

// ------------------------------------------------------------------ player cards
const lastName = (p: LineupPlayer) => {
  const parts = p.short.split(' ');
  return parts.length > 1 && parts[0].endsWith('.') ? parts.slice(1).join(' ') : p.short;
};

/**
 * One player: a shirt in the kit's colours, then "number Name" on one line. What happened to him sits
 * small around the picture: the minute he went off, a card, goals and assists. His xG shows only when asked.
 */
const PlayerToken = memo(function PlayerToken({ p, kit, trim, size, width, team, league, showXg, onPress }: { p: LineupPlayer; kit: string; trim: string; size: number; width: number; team: string; league?: string; showXg: boolean; onPress: (p: LineupPlayer) => void }) {
  const t = useTheme();
  const label = [
    p.name,
    p.jersey ? `number ${p.jersey}` : '',
    p.goals ? `${p.goals} goal${p.goals > 1 ? 's' : ''}` : '',
    p.assists ? `${p.assists} assist${p.assists > 1 ? 's' : ''}` : '',
    p.yellow ? 'booked' : '',
    p.red ? 'sent off' : '',
    p.subbedOut !== null ? `substituted ${p.subbedOut}` : '',
    p.xg ? `${p.xg.toFixed(2)} expected goals` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const markBg = t.mode === 'dark' ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.92)';
  return (
    <Pressable onPress={() => onPress(p)} accessibilityRole="button" accessibilityLabel={label} style={{ alignItems: 'center', width }} hitSlop={4}>
      <View style={{ width: size, height: size }}>
        <KitShirt size={size} color={kit} trim={trim} number={null} />
        {p.subbedOut !== null ? (
          <View style={[ps.sub, { backgroundColor: markBg }]}>
            <Text style={ps.subText} color={t.text}>
              {p.subbedOut || 'off'}
            </Text>
            <Icon name="arrow-left" size={11} color="#EF4444" />
          </View>
        ) : null}
        {p.yellow || p.red ? <View style={[ps.card, { backgroundColor: p.red ? '#EF4444' : '#FACC15' }]} /> : null}
        <View style={ps.events}>
          {p.goals || p.ownGoals ? (
            <View style={[ps.event, { backgroundColor: markBg }]}>
              <Icon name="soccer" size={12} color={p.goals ? t.text : '#EF4444'} />
              {(p.goals || p.ownGoals) > 1 ? <Text style={ps.count} color={t.text}>{p.goals || p.ownGoals}</Text> : null}
            </View>
          ) : null}
          {p.assists ? (
            <View style={[ps.event, { backgroundColor: markBg }]}>
              <Icon name="shoe-cleat" size={12} color={t.text} />
              {p.assists > 1 ? <Text style={ps.count} color={t.text}>{p.assists}</Text> : null}
            </View>
          ) : null}
        </View>
      </View>
      {/* long names in a row of four shrink a little to fit rather than being cut off (phones; the web cuts) */}
      <Text style={ps.name} color={t.text} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
        {p.jersey ? <Text style={ps.number} color={t.textDim}>{p.jersey} </Text> : null}
        {lastName(p)}
      </Text>
      {showXg && p.xg !== undefined && p.xg >= 0.01 ? (
        <Text style={ps.xg} color={t.textDim}>
          {p.xg.toFixed(2)} xG
        </Text>
      ) : null}
    </Pressable>
  );
});

// ------------------------------------------------------------------ the pitch
/** Full markings at real proportions (a 68 x 105 m pitch) in thin lines, on a flat surface in the competition's colour. */
function PitchSvg({ w, h, line }: { w: number; h: number; line: string }) {
  const m = 2; // the touchlines run along the card's edge
  const W = w - 2 * m;
  const u = W / 68; // one metre
  const sw = 1.2;
  const cx = w / 2;
  const box = (top: boolean) => {
    const y0 = top ? m : h - m;
    const dir = top ? 1 : -1;
    const pa = { w: 40.32 * u, d: 16.5 * u };
    const ga = { w: 18.32 * u, d: 5.5 * u };
    const spot = y0 + dir * 11 * u;
    const r = 9.15 * u;
    const edge = y0 + dir * pa.d;
    const dy = Math.abs(edge - spot);
    const dx = Math.sqrt(Math.max(0, r * r - dy * dy));
    return (
      <G key={top ? 't' : 'b'}>
        <Rect x={cx - pa.w / 2} y={top ? y0 : y0 - pa.d} width={pa.w} height={pa.d} stroke={line} strokeWidth={sw} fill="none" />
        <Rect x={cx - ga.w / 2} y={top ? y0 : y0 - ga.d} width={ga.w} height={ga.d} stroke={line} strokeWidth={sw} fill="none" />
        <Path d={`M ${cx - dx} ${edge} A ${r} ${r} 0 0 ${top ? 0 : 1} ${cx + dx} ${edge}`} stroke={line} strokeWidth={sw} fill="none" />
      </G>
    );
  };
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Rect x={m} y={m} width={W} height={h - 2 * m} stroke={line} strokeWidth={sw} fill="none" rx={14} />
      <Line x1={m} x2={w - m} y1={h / 2} y2={h / 2} stroke={line} strokeWidth={sw} />
      <Circle cx={cx} cy={h / 2} r={9.15 * u} stroke={line} strokeWidth={sw} fill="none" />
      <Circle cx={cx} cy={h / 2} r={2.2} fill={line} />
      {box(true)}
      {box(false)}
    </Svg>
  );
}

type Side = { lineup: Lineup; team: { short_name: string; code: string; color: string; logo?: string | null }; kit: string; trim: string };

/** Above or below the pitch: the club, its kit colour and its formation. */
function TeamHeader({ s }: { s: Side }) {
  const t = useTheme();
  return (
    <Row gap={10} style={{ paddingVertical: 10, paddingHorizontal: 4 }}>
      <Crest team={s.team} size={26} />
      <Text v="h3" numberOfLines={1} style={{ flexShrink: 1 }}>
        {s.team.short_name}
      </Text>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.kit, borderWidth: 1.5, borderColor: alpha(t.text, 0.25) }} accessibilityLabel="kit colour" />
      <View style={{ flex: 1 }} />
      {s.lineup.formation ? (
        <Text v="h3" color={t.textDim} style={{ fontVariant: ['tabular-nums'] }}>
          {s.lineup.formation}
        </Text>
      ) : null}
    </Row>
  );
}

/**
 * Both line-ups on one pitch: the home side from the top goal, the away side from the bottom, each player in his
 * formation line. The pitch takes the competition's colour, and the clubs' names and formations sit above and below.
 */
export function MatchPitch({ home, away, onPlayer, league, showXg = false }: { home: Side; away: Side; onPlayer: (p: LineupPlayer) => void; league?: string; showXg?: boolean }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const size = w < 360 ? 46 : 54;
  const block = size + 26 + (showXg ? 14 : 0); // picture, name line, xG line
  const gap = 16;
  const pad = 22; // from the goal line to the keeper
  const mid = 30; // room either side of the halfway line
  const rows = Math.max(home.lineup.rows.length, away.lineup.rows.length, 4);
  const halfH = pad + rows * block + (rows - 1) * gap + mid;
  const h = 2 * halfH;
  const place = (i: number, n: number, top: boolean) => {
    const frac = n > 1 ? i / (n - 1) : 0;
    const span = halfH - pad - mid - block;
    return top ? pad + frac * span : h - pad - block - frac * span;
  };
  const renderSide = (s: Side, top: boolean) => {
    const n = s.lineup.rows.length;
    const most = Math.max(1, ...s.lineup.rows.map((r) => r.length));
    const width = Math.min(size + 48, (w - 12) / most);
    return s.lineup.rows.map((row, i) => (
      <View key={`${s.lineup.side}-${i}`} style={{ position: 'absolute', left: 6, right: 6, top: place(i, n, top), flexDirection: 'row', justifyContent: 'space-evenly' }}>
        {/* the home side faces the viewer, so its left is on the right */}
        {(top ? [...row].reverse() : row).map((p) => (
          <PlayerToken key={p.id || p.name} p={p} kit={s.kit} trim={s.trim} size={size} width={width} team={s.lineup.teamId} league={league} showXg={showXg} onPress={onPlayer} />
        ))}
      </View>
    ));
  };
  // a flat surface in the competition's colour: deep in dark mode, a pale tint in light mode
  const surface = t.mode === 'dark' ? mix(t.heroFrom, '#05070F', 0.62) : mix(t.heroFrom, '#FFFFFF', 0.9);
  const line = t.mode === 'dark' ? 'rgba(255,255,255,0.13)' : alpha(t.heroFrom, 0.22);
  return (
    <View>
      <TeamHeader s={home} />
      <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ borderRadius: 16, overflow: 'hidden', height: w ? h : 640, backgroundColor: surface }}>
        {w ? <PitchSvg w={w} h={h} line={line} /> : null}
        {w ? (
          <>
            {renderSide(home, true)}
            {renderSide(away, false)}
          </>
        ) : null}
      </View>
      <TeamHeader s={away} />
    </View>
  );
}

/** Attempts plotted on one half (both teams attacking the top goal), dot size = xG. */
export function ShotMap({ shots, homeColor, awayColor, homeName, awayName }: { shots: Shot[]; homeColor: string; awayColor: string; homeName: string; awayName: string }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const h = w * 0.72;
  const [hc, ac] = kitColors(homeColor, awayColor);
  const located = shots.filter((s) => s.x !== null && s.y !== null);
  return (
    <View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: h || 220, borderRadius: 14, overflow: 'hidden', backgroundColor: t.pitch }}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { margin: 6, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)', borderTopWidth: 1.5 }]} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '20%', right: '20%', top: 6, height: '31%', borderWidth: 1.5, borderTopWidth: 0, borderColor: 'rgba(255,255,255,0.35)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '37%', right: '37%', top: 6, height: '10.5%', borderWidth: 1.5, borderTopWidth: 0, borderColor: 'rgba(255,255,255,0.35)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '45%', right: '45%', top: 0, height: 6, backgroundColor: 'rgba(255,255,255,0.8)' }} />
        {w
          ? located.map((s, i) => {
              const p = shotSpot(s, w, h);
              const xg = xgFor(s.x!, s.y!, s.penalty);
              const d = 8 + Math.sqrt(xg) * 26;
              const c = s.side === 'home' ? hc : ac;
              return (
                <View
                  key={i}
                  style={{ position: 'absolute', left: p.left - d / 2, top: p.top - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: s.goal ? c : alpha(c, 0.35), borderWidth: s.goal ? 2 : 1.5, borderColor: s.goal ? '#FFFFFF' : c }}
                />
              );
            })
          : null}
      </View>
      <Row style={{ justifyContent: 'center', marginTop: 8 }} gap={14}>
        {(
          [
            [homeName, hc],
            [awayName, ac],
          ] as const
        ).map(([n, c]) => (
          <Row key={n} gap={6}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c, borderWidth: 1, borderColor: t.glassBorder }} />
            <Text v="tiny" dim>
              {n}
            </Text>
          </Row>
        ))}
        <Row gap={6}>
          <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: t.textMuted }} />
          <Text v="tiny" dim>
            goal · bigger = higher xG
          </Text>
        </Row>
      </Row>
    </View>
  );
}

/** Where a shot sits on a half pitch of width w and height h (attacking the top goal): distance from the goal line as a share of half the pitch, and width share. */
function shotSpot(s: { x: number | null; y: number | null }, w: number, h: number) {
  const unit = s.x! <= 1 && s.y! <= 1;
  const dx = unit ? s.x! : (100 - s.x!) / 50;
  const yf = unit ? s.y! : s.y! / 100;
  return { left: yf * w, top: Math.min(1, dx) * h };
}

/** How each outcome is drawn on a player's shot map: filled for on target, a ring for off target, dashed if blocked. */
export function shotMarker(outcome: ShotOutcome): { fill: string; border: string; dashed: boolean; ink: string } {
  if (outcome === 'goal') return { fill: '#FFFFFF', border: '#FFFFFF', dashed: false, ink: '#0B1430' };
  if (outcome === 'saved') return { fill: 'rgba(255,255,255,0.45)', border: '#FFFFFF', dashed: false, ink: '#0B1430' };
  if (outcome === 'blocked') return { fill: 'rgba(0,0,0,0.25)', border: 'rgba(255,255,255,0.85)', dashed: true, ink: '#FFFFFF' };
  return { fill: 'rgba(0,0,0,0.25)', border: '#FFFFFF', dashed: false, ink: '#FFFFFF' };
}

/**
 * One player's attempts on a half pitch, numbered in the order taken so they match the list underneath.
 * Size is the chance's xG; shots without a recorded position are left off (the list still has them).
 */
export function PlayerShotMap({ shots }: { shots: PlayerShot[] }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const h = w * 0.72;
  const located = shots.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => s.x !== null && s.y !== null);
  const line = 'rgba(255,255,255,0.35)';
  return (
    <View>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={`Shot map: ${located.length} of ${shots.length} shots with a recorded position`}
        style={{ height: h || 220, borderRadius: 14, overflow: 'hidden', backgroundColor: t.pitch }}
      >
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { margin: 6, borderWidth: 1.5, borderColor: line }]} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '20%', right: '20%', top: 6, height: '31%', borderWidth: 1.5, borderTopWidth: 0, borderColor: line }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '37%', right: '37%', top: 6, height: '10.5%', borderWidth: 1.5, borderTopWidth: 0, borderColor: line }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: '45%', right: '45%', top: 0, height: 6, backgroundColor: 'rgba(255,255,255,0.8)' }} />
        {w
          ? located.map(({ s, n }) => {
              const p = shotSpot(s, w, h);
              const d = 18 + Math.sqrt(s.xg ?? 0) * 22;
              const mk = shotMarker(s.outcome);
              return (
                <View
                  key={n}
                  style={{ position: 'absolute', left: p.left - d / 2, top: p.top - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: mk.fill, borderWidth: 2, borderColor: mk.border, borderStyle: mk.dashed ? 'dashed' : 'solid', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text v="tiny" color={mk.ink} style={{ fontSize: 10, lineHeight: 12, fontWeight: '900', fontVariant: ['tabular-nums'] }}>
                    {n}
                  </Text>
                </View>
              );
            })
          : null}
      </View>
      <Row style={{ justifyContent: 'center', flexWrap: 'wrap', marginTop: 8, rowGap: 4 }} gap={12}>
        {(['goal', 'saved', 'off_target', 'blocked'] as const).map((o) => {
          const mk = shotMarker(o);
          return (
            <Row key={o} gap={5}>
              <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: o === 'goal' || o === 'saved' ? t.textMuted : 'transparent', opacity: o === 'saved' ? 0.55 : 1, borderWidth: 1.5, borderColor: t.textMuted, borderStyle: mk.dashed ? 'dashed' : 'solid' }} />
              <Text v="tiny" dim>
                {o === 'goal' ? 'Goal' : o === 'saved' ? 'Saved' : o === 'off_target' ? 'Off target' : 'Blocked'}
              </Text>
            </Row>
          );
        })}
        <Text v="tiny" dim>
          bigger = higher xG
        </Text>
      </Row>
    </View>
  );
}

const ps = StyleSheet.create({
  sub: { position: 'absolute', left: -16, top: -6, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, height: 17, borderRadius: 9 },
  subText: { fontSize: 10, fontWeight: '800', fontVariant: ['tabular-nums'] },
  card: { position: 'absolute', left: -2, bottom: 2, width: 9, height: 12, borderRadius: 2 },
  events: { position: 'absolute', right: -12, bottom: -2, gap: 2, alignItems: 'flex-start' },
  event: { flexDirection: 'row', alignItems: 'center', gap: 1, height: 18, minWidth: 18, paddingHorizontal: 3, borderRadius: 9, justifyContent: 'center' },
  count: { fontSize: 10, fontWeight: '900' },
  name: { fontSize: 12.5, fontWeight: '800', marginTop: 6, textAlign: 'center', lineHeight: 16, alignSelf: 'stretch' },
  number: { fontSize: 12, fontWeight: '600' },
  xg: { fontSize: 10.5, fontWeight: '700', marginTop: 1, fontVariant: ['tabular-nums'] },
});
