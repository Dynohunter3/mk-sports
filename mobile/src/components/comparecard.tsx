/**
 * The match page's team comparison: both sides' league season so far, side by side (home on the left). Each line
 * shows the two numbers with a bar for each; the better side's number is bold and its bar green. Football league
 * matches only, from matches played before kick-off (data/compare.ts).
 */
import { useState } from 'react';
import { View } from 'react-native';

import type { MatchDetail } from '@/api/types';
import { useTeamCompare } from '@/data/compare';
import { ordinal } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { alpha, space, useTheme } from '@/theme/theme';

import { Glass } from './glass';
import { TeamBadge } from './match';
import { Button, Row, SectionHeader, Text } from './ui';

type Better = 'high' | 'low';
type Line = { label: string; home: string; away: string; hv: number | null; av: number | null; better: Better; subHome?: string; subAway?: string };

const per = (n: number, games: number) => (games ? n / games : 0);
const two = (x: number) => x.toFixed(2);
const wdl = (r: { w: number; d: number; l: number }) => `${r.w}W ${r.d}D ${r.l}L`;

/** Both teams' places in the table, when it is the table they go into this match with. */
function positions(m: MatchDetail): [number, number] | null {
  if (m.status !== 'scheduled') return null;
  const h = m.standings.find((r) => r.team.id === m.home.id);
  const a = m.standings.find((r) => r.team.id === m.away.id);
  if (!h || !a || (h.group ?? null) !== (a.group ?? null)) return null;
  return [h.position, a.position];
}

export function TeamCompare({ m }: { m: MatchDetail }) {
  const { prefs } = usePrefs();
  const [asked, setAsked] = useState(false);
  const c = useTeamCompare(m, !prefs.dataSaver || asked);
  if (!c.data) return null;
  const { home: h, away: a } = c.data;
  const pos = positions(m);
  const lines: Line[] = [];
  if (pos) lines.push({ label: 'League position', home: ordinal(pos[0]), away: ordinal(pos[1]), hv: null, av: null, better: 'low' });
  const ppg = [per(h.points, h.played), per(a.points, a.played)];
  lines.push({ label: 'Points per game', home: two(ppg[0]), away: two(ppg[1]), hv: ppg[0], av: ppg[1], better: 'high', subHome: wdl(h.record), subAway: wdl(a.record) });
  const gf = [per(h.goalsFor, h.played), per(a.goalsFor, a.played)];
  lines.push({ label: 'Goals per game', home: two(gf[0]), away: two(gf[1]), hv: gf[0], av: gf[1], better: 'high' });
  const ga = [per(h.goalsAgainst, h.played), per(a.goalsAgainst, a.played)];
  lines.push({ label: 'Conceded per game', home: two(ga[0]), away: two(ga[1]), hv: ga[0], av: ga[1], better: 'low' });
  lines.push({
    label: 'Clean sheets',
    home: String(h.cleanSheets),
    away: String(a.cleanSheets),
    hv: per(h.cleanSheets, h.played),
    av: per(a.cleanSheets, a.played),
    better: 'high',
    subHome: `of ${h.played}`,
    subAway: `of ${a.played}`,
  });
  if (c.xg) {
    const xf = [per(c.xg.home.xgFor, c.xg.home.matches), per(c.xg.away.xgFor, c.xg.away.matches)];
    const xa = [per(c.xg.home.xgAgainst, c.xg.home.matches), per(c.xg.away.xgAgainst, c.xg.away.matches)];
    lines.push({ label: 'xG per game', home: two(xf[0]), away: two(xf[1]), hv: xf[0], av: xf[1], better: 'high' });
    lines.push({ label: 'xG against per game', home: two(xa[0]), away: two(xa[1]), hv: xa[0], av: xa[1], better: 'low' });
  }
  if (h.venue.played && a.venue.played) {
    const v = [per(h.venue.points, h.venue.played), per(a.venue.points, a.venue.played)];
    lines.push({ label: 'Points per game at home / away', home: two(v[0]), away: two(v[1]), hv: v[0], av: v[1], better: 'high', subHome: wdl(h.venue), subAway: wdl(a.venue) });
  }
  const partial = c.xg && (c.xg.home.matches < c.counted.home || c.xg.away.matches < c.counted.away);
  return (
    <>
      <SectionHeader title="Team comparison" icon="compare-horizontal" />
      <Glass>
        <Row style={{ marginBottom: space.md }}>
          <Row gap={8} style={{ flex: 1 }}>
            <TeamBadge team={m.home} size={22} />
            <Text v="small" numberOfLines={1} style={{ flexShrink: 1, fontWeight: '700' }}>
              {m.home.short_name}
            </Text>
          </Row>
          <Row gap={8} style={{ flex: 1, justifyContent: 'flex-end' }}>
            <Text v="small" numberOfLines={1} style={{ flexShrink: 1, fontWeight: '700', textAlign: 'right' }}>
              {m.away.short_name}
            </Text>
            <TeamBadge team={m.away} size={22} />
          </Row>
        </Row>
        {lines.map((l) => (
          <CompareLine key={l.label} l={l} homeName={m.home.short_name} awayName={m.away.short_name} />
        ))}
        {c.xgLoading ? (
          <Text v="tiny" muted style={{ textAlign: 'center', marginBottom: space.sm }}>
            Working out xG…
          </Text>
        ) : c.xgToFetch > 0 ? (
          <View style={{ marginBottom: space.md }}>
            <Button title="Add xG" icon="download" kind="secondary" onPress={() => setAsked(true)} />
            <Text v="tiny" muted style={{ textAlign: 'center', marginTop: 4 }}>
              Data saver is on: this downloads {c.xgToFetch} match {c.xgToFetch === 1 ? 'report' : 'reports'} once.
            </Text>
          </View>
        ) : null}
        <Text v="tiny" muted>
          League matches this season before kick-off: {m.home.short_name} {c.counted.home}, {m.away.short_name} {c.counted.away}.
          {c.xg ? ` xG is MK Sports’ estimate from where each shot was taken${partial ? `, from ${c.xg.home.matches} and ${c.xg.away.matches} of those matches (shot positions missing in the rest)` : ''}.` : ''}
        </Text>
      </Glass>
    </>
  );
}

function CompareLine({ l, homeName, awayName }: { l: Line; homeName: string; awayName: string }) {
  const t = useTheme();
  const both = l.hv !== null && l.av !== null;
  const hBetter = both && (l.better === 'high' ? l.hv! > l.av! : l.hv! < l.av!);
  const aBetter = both && (l.better === 'high' ? l.av! > l.hv! : l.av! < l.hv!);
  // for the position line there are no bars: the lower place is the better one
  const posH = !both && l.better === 'low' && parseInt(l.home, 10) < parseInt(l.away, 10);
  const posA = !both && l.better === 'low' && parseInt(l.away, 10) < parseInt(l.home, 10);
  const hy = hBetter || posH;
  const ay = aBetter || posA;
  const tot = (l.hv ?? 0) + (l.av ?? 0) || 1;
  const bar = (v: number, better: boolean, side: 'home' | 'away') => (
    <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: alpha(t.text, 0.07), alignItems: side === 'home' ? 'flex-end' : 'flex-start', overflow: 'hidden' }}>
      <View style={{ width: `${(100 * Math.max(0, v)) / tot}%`, height: 5, borderRadius: 3, backgroundColor: better ? t.brand : alpha(t.text, 0.24) }} />
    </View>
  );
  const said = (name: string, v: string, sub?: string) => `${name} ${v}${sub ? `, ${sub}` : ''}`;
  return (
    <View style={{ marginBottom: space.md }} accessible accessibilityLabel={`${l.label}: ${said(homeName, l.home, l.subHome)}; ${said(awayName, l.away, l.subAway)}`}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ minWidth: 64 }}>
          <Text v="mono" color={hy ? t.text : t.textDim} style={{ fontWeight: hy ? '800' : '600' }}>
            {l.home}
          </Text>
          {l.subHome ? (
            <Text v="tiny" muted>
              {l.subHome}
            </Text>
          ) : null}
        </View>
        <Text v="small" dim numberOfLines={2} style={{ flex: 1, textAlign: 'center', fontWeight: '600' }}>
          {l.label}
        </Text>
        <View style={{ minWidth: 64, alignItems: 'flex-end' }}>
          <Text v="mono" color={ay ? t.text : t.textDim} style={{ fontWeight: ay ? '800' : '600', textAlign: 'right' }}>
            {l.away}
          </Text>
          {l.subAway ? (
            <Text v="tiny" muted style={{ textAlign: 'right' }}>
              {l.subAway}
            </Text>
          ) : null}
        </View>
      </Row>
      {both ? (
        <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>
          {bar(l.hv!, hBetter, 'home')}
          {bar(l.av!, aBetter, 'away')}
        </View>
      ) : null}
    </View>
  );
}
