/** A competition's table with its views (Short, Full, Form), home and away tables, places and the week's movement. */
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { StandingRow, TeamMini } from '@/api/types';
import { Glass } from '@/components/glass';
import { StandingsTable, TableLegend, type TableView } from '@/components/match';
import { Text } from '@/components/ui';
import { LEAGUE_BY_SLUG } from '@/data/leagues';
import { tableExtras, type TableExtras } from '@/data/tableextras';
import { seasonStart } from '@/data/playerxg';
import { seasonLabel, type Venue } from '@/data/tables';
import { alpha, cardShadow, DarkSurface, forWhiteText, mix, radius, space, useTheme, vivid } from '@/theme/theme';

/** Movement, home/away and form for a table (null until worked out, or when they aren't available). */
export function useTableExtras(league: string, rows: StandingRow[] | undefined) {
  const [extras, setExtras] = useState<TableExtras | null>(null);
  useEffect(() => {
    let alive = true;
    setExtras(null);
    if (rows?.length)
      tableExtras(league, rows)
        .then((x) => alive && setExtras(x))
        .catch(() => alive && setExtras(null));
    return () => {
      alive = false;
    };
  }, [league, rows]);
  return extras;
}

/** Equal segments in a rounded track; the chosen one is lifted in the competition's colour. */
export function PillSwitch<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    // light mode: a neutral grey track with the chosen segment lifted in white (a tinted track looked washed out)
    <View style={{ flexDirection: 'row', padding: 4, borderRadius: radius.lg, backgroundColor: t.mode === 'dark' ? alpha(t.brand, 0.1) : t.surface2, borderWidth: t.mode === 'dark' ? 1 : 0, borderColor: alpha(t.brand, 0.18) }} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[{ flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: on ? (t.mode === 'dark' ? alpha('#000000', 0.35) : t.surface) : 'transparent', borderWidth: on && t.mode === 'dark' ? 1 : 0, borderColor: alpha(t.brand, 0.3) }, on && cardShadow(t)]}
          >
            <Text v="small" color={on ? t.text : t.textDim} style={{ fontWeight: on ? '900' : '700' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const VIEWS: { value: TableView; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'full', label: 'Full' },
  { value: 'form', label: 'Form' },
];
const VENUES: { value: Venue; label: string }[] = [
  { value: 'all', label: 'Home & away' },
  { value: 'home', label: 'Home' },
  { value: 'away', label: 'Away' },
];

export function LeagueTableView({ league, rows, highlight = [], onTeam }: { league: string; rows: StandingRow[]; highlight?: string[]; onTeam?: (team: TeamMini) => void }) {
  const sport = LEAGUE_BY_SLUG[league]?.sport ?? 'football';
  const football = sport === 'football';
  const [view, setView] = useState<TableView>('short');
  const [venue, setVenue] = useState<Venue>('all');
  const extras = useTableExtras(league, rows);
  const v = extras ? venue : 'all';
  const shown = v === 'home' ? extras!.home! : v === 'away' ? extras!.away! : rows;
  return (
    <View style={{ gap: space.md }}>
      {football ? <PillSwitch options={VIEWS} value={view} onChange={setView} /> : null}
      {/* home and away tables only when the results on the phone agree with the official table */}
      {extras ? <PillSwitch options={VENUES} value={venue} onChange={setVenue} /> : null}
      <Glass padded={false} style={{ paddingVertical: space.xs, paddingHorizontal: space.sm }}>
        <StandingsTable rows={shown} sport={sport} view={view} movement={v === 'all' ? extras?.movement : null} form={extras?.form} zones={v === 'all'} highlight={highlight} onTeam={onTeam} />
      </Glass>
      {v === 'all' ? (
        <TableLegend rows={rows} movement={!!extras?.movement} />
      ) : (
        <Text v="tiny" muted style={{ paddingHorizontal: space.xs }}>
          {v === 'home' ? 'Home' : 'Away'} games only, worked out from this season's results. Places are decided by the full table.
        </Text>
      )}
    </View>
  );
}

/** The season as the competition counts it: "2026/27" across two years, "2026" within one (MLS, NFL, MLB). */
export function competitionSeason(league: string, now = Date.now()): string {
  const lg = LEAGUE_BY_SLUG[league];
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  if (!lg) return String(y);
  if (lg.sport === 'football') return league === 'usa.1' ? String(y) : seasonLabel(seasonStart(league, now), true);
  if (lg.sport === 'basketball' || lg.sport === 'ice-hockey') return seasonLabel(Date.UTC(m >= 8 ? y : y - 1, 9, 1), true);
  if (lg.sport === 'american-football') return String(m >= 2 ? y : y - 1);
  return String(y);
}

/** The top of a competition's page: its colours, our own diagonal bands, its name and the season. */
export function CompetitionBanner({ league }: { league: string }) {
  const t = useTheme();
  const lg = LEAGUE_BY_SLUG[league];
  if (!lg) return null;
  const th = lg.theme;
  // deep at the top left, where the white text sits; lighter towards the competition's accent at the right. Light mode
  // stays in the competition's own hue, brighter at the right: blending towards the accent went grey in the middle.
  const from = forWhiteText(th.primary, 7);
  const to = forWhiteText(t.mode === 'light' ? vivid(th.primary, 0.42) : mix(th.primary, th.accent, 0.38), 3);
  return (
    <View style={{ borderRadius: radius.xl, overflow: 'hidden', marginTop: space.md }}>
      <LinearGradient colors={[from, to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingHorizontal: space.lg, paddingVertical: space.xl, minHeight: 140, justifyContent: 'flex-end' }}>
        {[
          { right: -40, w: 70, o: 0.1 },
          { right: 46, w: 34, o: 0.07 },
          { right: 104, w: 18, o: 0.06 },
        ].map((b) => (
          <View key={b.right} pointerEvents="none" style={{ position: 'absolute', top: -80, right: b.right, width: b.w, height: 340, backgroundColor: `rgba(255,255,255,${b.o})`, transform: [{ rotate: '24deg' }] }} />
        ))}
        {/* light mode: a white glow (the accent over the competition's colour went grey) */}
        <View pointerEvents="none" style={{ position: 'absolute', left: -50, bottom: -70, width: 180, height: 180, borderRadius: 90, backgroundColor: t.mode === 'light' ? 'rgba(255,255,255,0.1)' : alpha(th.accent, 0.16) }} />
        <DarkSurface>
          <Text v="label" color="rgba(255,255,255,0.78)">
            {[lg.region, lg.country].filter(Boolean).join(' · ')}
          </Text>
          <Text v="title" color="#FFFFFF" style={{ marginTop: 2 }} numberOfLines={2}>
            {lg.name}
          </Text>
          <View style={{ flexDirection: 'row', marginTop: space.sm }}>
            <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.25)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}>
              <Text v="small" color="#FFFFFF" style={{ fontWeight: '800' }}>
                Season {competitionSeason(league)}
              </Text>
            </View>
          </View>
        </DarkSurface>
      </LinearGradient>
      {t.mode === 'light' ? null : <View pointerEvents="none" style={{ ...absoluteFill, borderRadius: radius.xl, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }} />}
    </View>
  );
}
const absoluteFill = { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0 };
