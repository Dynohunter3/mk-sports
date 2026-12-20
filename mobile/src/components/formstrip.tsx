/**
 * The match page's form card: each side's last five results as columns, oldest on the left. Each column shows the
 * date, the opponent's crest and code with home or away, and the score from that team's side in a pill coloured by
 * the result. Upcoming switches the columns to each side's next matches in the same competition.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useApi } from '@/api/cache';
import type { FormGame, NextFixture, NextFixtures, StripTeam, TeamMini } from '@/api/types';
import { teamScore } from '@/lib/formscore';
import { kickoffTime } from '@/lib/format';
import { forWhiteText, light, radius, space, useTheme } from '@/theme/theme';

import { Crest } from './crest';
import { TeamBadge } from './match';
import { Row, Segmented, Text } from './ui';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
const RESULT_WORD = { W: 'Won', D: 'Drew', L: 'Lost' } as const;


/** Older cached responses have no opponent crest: a stand-in from the name so the column still lines up. */
function stripTeam(g: { opponent: string; opponent_team?: StripTeam | null }, fallbackColor: string): StripTeam {
  return g.opponent_team ?? { id: g.opponent, code: g.opponent.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(), short_name: g.opponent, logo: null, color: fallbackColor };
}

type Mode = 'prev' | 'next';

export function FormCard({ matchId, home, away, form }: { matchId: string; home: TeamMini; away: TeamMini; form: { home: FormGame[]; away: FormGame[] } }) {
  const [mode, setMode] = useState<Mode>('prev');
  const next = useApi<NextFixtures>(mode === 'next' ? `/matches/${encodeURIComponent(matchId)}/next` : null, { maxAge: 900 });
  return (
    <View>
      <View style={{ marginBottom: space.md }}>
        <Segmented
          options={[
            { value: 'prev', label: 'Previous' },
            { value: 'next', label: 'Upcoming' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>
      {mode === 'prev' ? (
        <>
          <TeamForm team={home} games={form.home} />
          <View style={{ height: space.lg }} />
          <TeamForm team={away} games={form.away} />
        </>
      ) : next.data ? (
        <>
          <TeamNext team={home} games={next.data.home} />
          <View style={{ height: space.lg }} />
          <TeamNext team={away} games={next.data.away} />
          <Text v="tiny" muted style={{ marginTop: space.md }}>
            {next.data.competition} matches only. Kick-off times are in your time zone.
          </Text>
        </>
      ) : next.error ? (
        <Text v="small" dim>
          Couldn't load the next matches. Pull down to try again.
        </Text>
      ) : (
        <Text v="small" dim>
          Loading the next matches…
        </Text>
      )}
    </View>
  );
}

function TeamHead({ team, right }: { team: TeamMini; right?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
      <Row gap={8} style={{ flexShrink: 1 }}>
        <TeamBadge team={team} size={20} />
        <Text style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
          {team.short_name}
        </Text>
      </Row>
      {right ? (
        <Text v="tiny" dim>
          {right}
        </Text>
      ) : null}
    </Row>
  );
}

function TeamForm({ team, games }: { team: TeamMini; games: FormGame[] }) {
  const t = useTheme();
  const five = games.slice(0, 5).reverse(); // oldest first, newest on the right
  const pts = five.reduce((n, g) => n + (g.result === 'W' ? 3 : g.result === 'D' ? 1 : 0), 0);
  return (
    <View>
      <TeamHead team={team} right={five.length ? `${pts} of ${five.length * 3} pts` : undefined} />
      {five.length ? (
        <Row gap={0} style={{ alignItems: 'flex-start' }}>
          {five.map((g) => {
            const opp = stripTeam(g, t.draw);
            const score = teamScore(g);
            // the same deep result colours in both themes (dark mode's bright red, darkened for white text, went brick-brown)
            const fill = g.result === 'W' ? light.win : g.result === 'L' ? light.loss : light.draw;
            return (
              <Column
                key={g.match_id}
                label={shortDate(g.date)}
                team={opp}
                home={g.home}
                a11y={`${RESULT_WORD[g.result]} ${score} ${g.home ? 'at home to' : 'away at'} ${opp.short_name}, ${shortDate(g.date)}`}
              >
                <View style={[st.pill, { backgroundColor: fill }]}>
                  <Text v="small" color="#FFFFFF" style={st.pillText}>
                    {score}
                  </Text>
                </View>
              </Column>
            );
          })}
        </Row>
      ) : (
        <Text v="small" dim>
          No results yet.
        </Text>
      )}
    </View>
  );
}

function TeamNext({ team, games }: { team: TeamMini; games: NextFixture[] }) {
  const t = useTheme();
  return (
    <View>
      <TeamHead team={team} />
      {games.length ? (
        <Row gap={0} style={{ alignItems: 'flex-start' }}>
          {games.map((g) => {
            const opp = stripTeam(g, t.draw);
            const live = g.status === 'live';
            return (
              <Column key={g.match_id} label={shortDate(g.date)} team={opp} home={g.home} onPress={() => router.push(`/match/${g.match_id}`)} a11y={`${g.home ? 'Home to' : 'Away at'} ${opp.short_name}, ${shortDate(g.date)} ${live ? 'live now' : kickoffTime(g.date)}`}>
                <View style={[st.pill, { backgroundColor: live ? forWhiteText(t.live) : 'transparent', borderWidth: live ? 0 : StyleSheet.hairlineWidth * 2, borderColor: t.glassBorder }]}>
                  <Text v="small" color={live ? '#FFFFFF' : undefined} dim={!live} style={st.pillText}>
                    {live ? 'LIVE' : kickoffTime(g.date)}
                  </Text>
                </View>
              </Column>
            );
          })}
          {/* keep each column the same width when fewer than five are scheduled */}
          {Array.from({ length: Math.max(0, 5 - games.length) }, (_, i) => (
            <View key={i} style={{ flex: 1 }} />
          ))}
        </Row>
      ) : (
        <Text v="small" dim>
          No matches scheduled in this competition yet.
        </Text>
      )}
    </View>
  );
}

function Column({ label, team, home, a11y, onPress, children }: { label: string; team: StripTeam; home: boolean; a11y: string; onPress?: () => void; children: React.ReactNode }) {
  const body = (
    <>
      <Text v="tiny" dim numberOfLines={1}>
        {label}
      </Text>
      <View style={st.crest}>
        <Crest team={{ code: team.code, color: team.color, logo: team.logo, name: team.short_name }} size={26} />
      </View>
      <Text v="tiny" style={{ fontWeight: '600' }} numberOfLines={1}>
        {team.code} <Text v="tiny" dim>({home ? 'H' : 'A'})</Text>
      </Text>
      {children}
    </>
  );
  return onPress ? (
    <Pressable style={st.col} onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={4}>
      {body}
    </Pressable>
  ) : (
    <View style={st.col} accessible accessibilityLabel={a11y}>
      {body}
    </View>
  );
}

const st = StyleSheet.create({
  col: { flex: 1, alignItems: 'center', gap: 5, minWidth: 0 },
  crest: { height: 30, justifyContent: 'center', alignItems: 'center' },
  pill: { marginTop: 1, minWidth: 44, height: 22, paddingHorizontal: 6, borderRadius: radius.sm - 4, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontWeight: '800', fontVariant: ['tabular-nums'], lineHeight: 16 },
});
