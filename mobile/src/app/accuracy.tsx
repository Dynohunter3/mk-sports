import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { useApi } from '@/api/cache';
import type { Accuracy, AccuracyRow, FootballGroups, LeagueVsBookmakers, OddsSplit, SportVsBookmakers } from '@/api/types';
import { Card, Disclaimer, EmptyState, Icon, Loading, Row, SectionHeader, Segmented, StatusBanner, Text, useEndSpace } from '@/components/ui';
import { pct } from '@/lib/format';
import { radius, space, SPORT_COLORS, useTheme } from '@/theme/theme';
import { ProbabilityQuality, RecordBand } from '@/components/quality';
import { SimTested } from '@/components/forecast';
import { useSimulations } from '@/data/published';

type Source = 'all' | 'live' | 'backtest';

function Bar({ value, color }: { value: number | null; color: string }) {
  const t = useTheme();
  return (
    <View style={{ height: 8, borderRadius: radius.pill, backgroundColor: t.surface2, overflow: 'hidden', flex: 1 }}>
      <View style={{ width: `${Math.round((value ?? 0) * 100)}%`, height: '100%', backgroundColor: color }} />
    </View>
  );
}

function SportCard({ r }: { r: AccuracyRow }) {
  const t = useTheme();
  const color = SPORT_COLORS[r.sport] ?? t.brand;
  return (
    <Card style={{ marginBottom: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text v="h3">{r.name}</Text>
        <Text v="h2" color={color}>
          {pct(r.hit_rate)}
        </Text>
      </Row>
      <Text v="tiny" muted>
        {r.correct} of {r.n} predictions correct · Brier {r.brier?.toFixed(3)} · log loss {r.log_loss?.toFixed(3)}
      </Text>
      <Text v="label" dim style={{ marginTop: space.md, marginBottom: 6 }}>
        By confidence
      </Text>
      {(['high', 'medium', 'low'] as const).map((c) => {
        const b = r.by_confidence[c];
        if (!b) return null;
        return (
          <Row key={c} style={{ minHeight: 28 }}>
            <Text v="small" style={{ width: 64, textTransform: 'capitalize' }}>
              {c}
            </Text>
            <Bar value={b.hit_rate} color={c === 'high' ? t.win : c === 'medium' ? t.pending : t.draw} />
            <Text v="small" style={{ width: 92, textAlign: 'right' }} dim>
              {pct(b.hit_rate)} ({b.n})
            </Text>
          </Row>
        );
      })}
    </Card>
  );
}

const count = (n: number) => n.toLocaleString('en-US');

/** One row per sport: the model next to the bookmakers on the same games. No total across sports. */
function VsBookmakers({ rows, groups }: { rows: SportVsBookmakers[]; groups?: FootballGroups | null }) {
  const t = useTheme();
  const head = (label: string, width?: number) => (
    <Text v="tiny" muted style={width ? { width, textAlign: 'right' } : { flex: 1 }}>
      {label}
    </Text>
  );
  return (
    <Card>
      <Row style={{ minHeight: 28 }}>
        {head('Sport')}
        {head('Games', 58)}
        {head('Model', 54)}
        {head('Bookmakers', 78)}
      </Row>
      {rows.map((r) => {
        const same = r.same_games;
        const all = same && same.n !== r.n ? `All ${count(r.n)} games: model ${pct(r.hit_rate, 1)}. ` : '';
        return (
          <View key={r.sport} style={{ paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: t.surface2 }}>
            <Row>
              <Text v="small" color={SPORT_COLORS[r.sport] ?? t.brand} style={{ flex: 1, fontWeight: '700', paddingRight: space.xs }} numberOfLines={2}>
                {r.label}
              </Text>
              <Text v="small" dim style={{ width: 58, textAlign: 'right' }}>
                {count(same?.n ?? r.n)}
              </Text>
              <Text v="small" style={{ width: 54, textAlign: 'right', fontWeight: '700' }}>
                {pct(same?.model ?? r.hit_rate, 1)}
              </Text>
              <Text v="small" dim style={{ width: 78, textAlign: 'right' }}>
                {same ? pct(same.bookmaker, 1) : '–'}
              </Text>
            </Row>
            <Text v="tiny" muted style={{ marginTop: 2 }}>
              {all}
              {r.period}; graded on {r.graded_on}.{same ? ` Bookmakers: ${r.bookmaker_label}.` : ' No bookmakers’ prices to compare.'}
              {r.measured === 'phone' ? ' Measured on this phone.' : ''}
              {r.note ? ` Model = ${r.note}.` : ''}
            </Text>
          </View>
        );
      })}
      <Text v="tiny" muted style={{ marginTop: space.xs }}>
        Hit rate = share of games where the call came true. Where there are bookmakers’ prices, a row counts only the games that have one, so the model and the bookmakers are graded on exactly the same games. There is no total across sports: a football match has three possible results and a US game two, so a combined figure would mostly show which sports were counted.
      </Text>
      {groups ? <FootballChange g={groups} /> : null}
    </Card>
  );
}

/** Why football's figure fell in 2.11: more leagues are counted, and they are harder for everyone. */
function FootballChange({ g }: { g: FootballGroups }) {
  const t = useTheme();
  const o = g.original_11;
  const a = g.added_9;
  return (
    <View style={{ marginTop: space.sm, padding: space.sm, borderRadius: radius.md, backgroundColor: t.surface2 }}>
      <Text v="small" style={{ fontWeight: '700' }}>
        Why football is lower than before
      </Text>
      <Text v="tiny" dim style={{ marginTop: 2 }}>
        Before version 2.11 the football figure counted only the {o.competitions} original leagues, graded on the most likely outcome (about 52.4%). It now counts all {o.competitions + a.competitions} leagues in the app, graded on the call the app shows, draws included. The {a.competitions} leagues added in version 2.2 (lower divisions, Scotland, Belgium, Greece) are harder to call for everyone: there the model got {pct(a.same_games.model, 1)} right and the bookmakers {pct(a.same_games.bookmaker, 1)} on the same {count(a.same_games.n)} matches. On the {o.competitions} original leagues the model got {pct(o.model, 1)} ({pct(o.same_games.model, 1)} against the bookmakers’ {pct(o.same_games.bookmaker, 1)} on the same matches). The figure fell because harder leagues are now counted, not because the model got worse.
      </Text>
    </View>
  );
}

/** Football per league: the model on every match, and against the bookmakers on the matches with closing odds. */
function FootballLeagues({ rows }: { rows: LeagueVsBookmakers[] }) {
  const t = useTheme();
  return (
    <Card>
      <Row style={{ minHeight: 28 }}>
        <Text v="tiny" muted style={{ flex: 1 }}>
          League (matches)
        </Text>
        <Text v="tiny" muted style={{ width: 54, textAlign: 'right' }}>
          Model
        </Text>
        <Text v="tiny" muted style={{ width: 78, textAlign: 'right' }}>
          Bookmakers
        </Text>
      </Row>
      {rows.map((r) => (
        <Row key={r.key} style={{ minHeight: 34 }}>
          <Text v="small" style={{ flex: 1, paddingVertical: 4, paddingRight: space.sm }} numberOfLines={2}>
            {r.name} <Text v="tiny" muted>{count(r.same_n ?? r.n)}</Text>
          </Text>
          <Text v="small" style={{ width: 54, textAlign: 'right' }}>
            {pct(r.model_same ?? r.hit_rate, 1)}
          </Text>
          <Text v="small" dim style={{ width: 78, textAlign: 'right' }}>
            {r.bookmaker === null ? '–' : pct(r.bookmaker, 1)}
          </Text>
        </Row>
      ))}
      <Text v="tiny" muted style={{ marginTop: space.sm }}>
        Two full past seasons (2024-25 and 2025-26; MLS 2024 and 2025), every match predicted only from earlier data and graded on the call the app shows, draws included. Bookmakers = the favourite in the closing odds, on the same matches; the Champions League has no closing odds in the data.{' '}
        <Text v="tiny" color={t.textMuted}>
          Hit rates only; the probabilities are compared in “How good are the probabilities?”.
        </Text>
      </Text>
    </Card>
  );
}

/** Live, same matches: bookmaker odds fetched just before kick-off against the Tuesday/Friday odds before them. */
function FreshOdds({ s }: { s: OddsSplit }) {
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text v="small">Odds just before kick-off</Text>
        <Text v="small" style={{ fontWeight: '700' }}>
          {pct(s.fresh?.hit_rate, 1)} · RPS {s.fresh?.rps.toFixed(3) ?? '–'}
        </Text>
      </Row>
      <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
        <Text v="small" dim>
          Tuesday/Friday odds
        </Text>
        <Text v="small" dim>
          {pct(s.tue_fri?.hit_rate, 1)} · RPS {s.tue_fri?.rps.toFixed(3) ?? '–'}
        </Text>
      </Row>
      <Text v="tiny" muted style={{ marginTop: space.sm }}>
        {count(s.matches)} graded matches, each predicted twice: with the bookmakers’ odds taken shortly before kick-off, and earlier with the odds collected on Tuesday or Friday. Hit rate of the call shown; RPS measures the probabilities (lower is better). Too few matches to judge until a few hundred are graded.
      </Text>
    </Card>
  );
}

export default function AccuracyScreen() {
  const sims = useSimulations();
  const t = useTheme();
  const endSpace = useEndSpace();
  const [source, setSource] = useState<Source>('all');
  const acc = useApi<Accuracy>(`/accuracy?source=${source}`, { maxAge: 300 });
  const d = acc.data;

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: endSpace }} refreshControl={<RefreshControl refreshing={acc.refreshing} onRefresh={acc.refresh} tintColor={t.brand} />}>
      <Text dim>Every prediction is scored automatically once the final whistle blows. Nothing is hidden: misses count too.</Text>
      {d?.vs_bookmakers?.length && source !== 'live' ? (
        <>
          <SectionHeader title="Model vs bookmakers, by sport" />
          <VsBookmakers rows={d.vs_bookmakers} groups={d.football_groups} />
        </>
      ) : null}
      <View style={{ marginVertical: space.md }}>
        <Segmented
          options={[
            { value: 'all', label: 'All' },
            { value: 'live', label: 'Published live' },
            { value: 'backtest', label: 'Backtest' },
          ]}
          value={source}
          onChange={setSource}
        />
      </View>
      <StatusBanner error={acc.error} offline={acc.offline} updatedAt={acc.updatedAt} onRetry={acc.refresh} />
      {acc.loading ? (
        <Loading />
      ) : !d || (d.sports.length === 0 && !d.vs_bookmakers?.length) ? (
        <EmptyState icon="chart-bell-curve" title="No scored predictions yet" body="Accuracy appears as soon as predicted matches finish." />
      ) : (
        <>
          <Text v="tiny" muted>
            {source === 'live'
              ? 'Live = every forecast published or saved on this phone before kick-off, scored after the final whistle.'
              : source === 'backtest'
                ? 'Backtest = past games, each predicted only from results before it.'
                : 'All = backtest and live together, per sport (sports are never added together).'}
          </Text>
          <SectionHeader title="By sport" />
          {d.sports.map((r) => (
            <SportCard key={r.key} r={r} />
          ))}
          <SectionHeader title="By competition" />
          <Card>
            {d.leagues.map((r) => (
              <Row key={r.key} style={{ minHeight: 40 }}>
                <Text v="small" style={{ width: 130, paddingVertical: 4 }} numberOfLines={2}>
                  {r.name}
                </Text>
                <Bar value={r.hit_rate} color={SPORT_COLORS[r.sport] ?? t.brand} />
                <Text v="small" dim style={{ width: 84, textAlign: 'right' }}>
                  {pct(r.hit_rate)} ({r.n})
                </Text>
              </Row>
            ))}
          </Card>
          {d.football_quality?.record ? <RecordBand r={d.football_quality.record} bookmaker={d.football_quality.live_bookmaker} /> : null}
          {source !== 'live' && d.football_quality ? <ProbabilityQuality q={d.football_quality} /> : null}
          {source !== 'live' && sims?.tested ? (
            <>
              <SectionHeader title="Season forecasts (title, top four, relegation)" />
              <SimTested tested={sims.tested} />
            </>
          ) : null}
          {source !== 'live' && d.football_track ? (
            <>
              <SectionHeader title="Football: how often each call is right" />
              <Card>
                {(
                  [
                    ['Strong calls', d.football_track.tiers.strong, t.win],
                    ['Likely', d.football_track.tiers.likely, t.brand],
                    ['Lean', d.football_track.tiers.lean, t.pending],
                    ['Toss-up', d.football_track.tiers['toss-up'], t.textMuted],
                  ] as const
                ).map(([label, r, color]) =>
                  r ? (
                    <Row key={label} style={{ minHeight: 34 }}>
                      <Text v="small" style={{ width: 96 }}>
                        {label}
                      </Text>
                      <Bar value={r.hit_rate} color={color} />
                      <Text v="small" dim style={{ width: 132, textAlign: 'right' }} numberOfLines={1}>
                        {pct(r.hit_rate)} · {pct(r.share)} of games
                      </Text>
                    </Row>
                  ) : null,
                )}
                <View style={{ height: 1, backgroundColor: t.surface2, marginVertical: space.sm }} />
                {(
                  [
                    ['All matches', d.football_track.all_matches.hit_rate, `bookmakers ${pct(d.football_track.bookmaker.hit_rate)}`],
                    ['Draw calls', d.football_track.draw_calls.hit_rate, `${pct(d.football_track.draw_calls.share)} of games · ${pct(d.football_track.draw_calls.base_rate)} of all games are draws`],
                    ...(d.football_track.draw_note
                      ? [['"Draw is a real possibility"', d.football_track.draw_note.ended_level, `ended level · close draws not called (${pct(d.football_track.draw_note.share)} of games)`] as const]
                      : []),
                    ['Safer call (two outcomes)', d.football_track.double_chance.hit_rate, `strongest ${pct(d.football_track.double_chance.strong.share)}: ${pct(d.football_track.double_chance.strong.hit_rate)}`],
                    ...(d.football_track.over25 ? [['Over/under 2.5 goals', d.football_track.over25.hit_rate, `when 60%+ sure: ${pct(d.football_track.over25.confident.hit_rate)}`] as const] : []),
                    ...(d.football_track.btts ? [['Both teams to score', d.football_track.btts.hit_rate, `when 60%+ sure: ${pct(d.football_track.btts.confident.hit_rate)}`] as const] : []),
                  ] as const
                ).map(([label, v, sub]) => (
                  <View key={label} style={{ marginBottom: space.sm }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text v="small">{label}</Text>
                      <Text v="small" style={{ fontWeight: '700' }}>
                        {pct(v)}
                      </Text>
                    </Row>
                    <Text v="tiny" muted>
                      {sub}
                    </Text>
                  </View>
                ))}
                <Text v="tiny" muted style={{ marginTop: space.xs }}>
                  Measured on two full past seasons, each match predicted only from earlier data. Football has three outcomes and many upsets: across all matches even bookmakers call just over half correctly, so the app shows how strong each call is.
                </Text>
              </Card>
            </>
          ) : null}
          {source !== 'live' && d.football_leagues?.length ? (
            <>
              <SectionHeader title="Football by league: model vs bookmakers" />
              <FootballLeagues rows={d.football_leagues} />
            </>
          ) : null}
          {source !== 'backtest' && d.odds_split && d.odds_split.matches > 0 ? (
            <>
              <SectionHeader title="Football: odds just before kick-off (live)" />
              <FreshOdds s={d.odds_split} />
            </>
          ) : null}
          <SectionHeader title="Latest results vs prediction" />
          <Card>
            {d.recent.map((r) => (
              <Row key={r.match_id} style={{ minHeight: 40 }}>
                <Icon name={r.correct ? 'check-circle' : 'close-circle'} color={r.correct ? t.win : t.loss} />
                <Text v="small" style={{ flex: 1, paddingVertical: 4, paddingRight: space.sm }} numberOfLines={2}>
                  {r.home} {r.score} {r.away}
                </Text>
                <Text v="tiny" dim>
                  AI: {r.predicted === 'home' ? r.home : r.predicted === 'away' ? r.away : 'Draw'} {pct(r.probability)}
                </Text>
              </Row>
            ))}
          </Card>
          <Text v="small" dim style={{ marginTop: space.lg }}>
            {d.football_note ? `Football: ${d.football_note} ` : ''}
            {d.baseline_note}
          </Text>
        </>
      )}
      <Disclaimer />
    </ScrollView>
  );
}

export { ErrorBoundary } from '@/components/route-error';
