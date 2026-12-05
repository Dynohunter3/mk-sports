/**
 * Survivor (data/survivor.ts): one team a week to win; never the same team twice in a run; a draw, a defeat or a
 * week without a pick ends it. The AI plays alongside, on the same weeks and matches. Free: no money, no prizes.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { AccessibilityInfo, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { invalidate, useApi } from '@/api/cache';
import { api } from '@/api/client';
import type { SurvivorOption, SurvivorOptions, SurvivorSummary, SvPick, SvRunSummary, SvTeam, TeamMini } from '@/api/types';
import { useAuth } from '@/auth/auth';
import { Backdrop, Glass } from '@/components/glass';
import { TeamBadge } from '@/components/match';
import { Confetti, FadeIn, haptic, Pop, PressableScale } from '@/components/motion';
import { TopBar } from '@/components/topbar';
import { Button, Chip, ChipRow, Disclaimer, EmptyState, Icon, Loading, Row, SectionHeader, StatusBanner, Text } from '@/components/ui';
import { ListSkeleton } from '@/components/skeletons';
import { dayLabel, kickoffTime, pct } from '@/lib/format';
import { type ChainCell, runChain } from '@/lib/runchain';
import { alpha, radius, space, TAP, useTheme } from '@/theme/theme';

const mini = (x: SvTeam): TeamMini => ({ id: x.id, name: x.name, short_name: x.name, code: x.code, color: x.color, logo: x.logo });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** "w/c 30 Nov" for an ISO week ("2026-W49"). */
function weekLabel(wk: string) {
  const m = /^(\d{4})-W(\d{2})$/.exec(wk);
  if (!m) return wk;
  const jan4 = Date.UTC(Number(m[1]), 0, 4);
  const mon = jan4 - ((new Date(jan4).getUTCDay() || 7) - 1) * 86_400_000 + (Number(m[2]) - 1) * 7 * 86_400_000;
  return `w/c ${new Date(mon).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
}

function endText(e: { reason: 'lost' | 'draw' | 'missed'; week: string } | null, who: 'You' | 'The AI') {
  if (!e) return null;
  return e.reason === 'missed' ? `${who} went out ${weekLabel(e.week)}: no pick that week.` : `${who} went out ${weekLabel(e.week)}: ${e.reason === 'draw' ? 'a draw' : 'a defeat'}.`;
}

function resultLine(p: SvPick) {
  const vs = `${p.side === 'home' ? 'v' : 'at'} ${p.opponent.name}`;
  if (p.status === 'pending') return `${vs} · ${dayLabel(new Date(p.kickoff))} ${kickoffTime(p.kickoff)}`;
  if (p.status === 'void') return `${vs} · called off`;
  const [h, a] = p.score ?? [0, 0];
  const [mine, theirs] = p.side === 'home' ? [h, a] : [a, h];
  return `${vs} · ${mine > theirs ? 'won' : mine === theirs ? 'drew' : 'lost'} ${mine}–${theirs}`;
}

function StatusIcon({ s, size = 20 }: { s: SvPick['status']; size?: number }) {
  const t = useTheme();
  const [name, color] = s === 'won' ? ['check-circle', t.win] : s === 'lost' ? ['close-circle', t.loss] : s === 'void' ? ['minus-circle-outline', t.textMuted] : ['clock-outline', t.pending];
  return <Icon name={name} size={size} color={color} />;
}

/** One week of the run: your pick and the AI's. */
function WeekRow({ wk, mine, ai }: { wk: string; mine: SvPick | null; ai: SvPick | null }) {
  const t = useTheme();
  return (
    <Glass style={{ marginBottom: space.sm }}>
      <Text v="tiny" muted style={{ fontWeight: '800', marginBottom: 6 }}>
        {weekLabel(wk).toUpperCase()}
      </Text>
      {mine ? (
        <Row gap={space.sm}>
          <TeamBadge team={mini(mine.team)} size={28} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800' }} numberOfLines={1}>
              {mine.team.name}
            </Text>
            <Text v="tiny" dim numberOfLines={1}>
              {resultLine(mine)}
            </Text>
          </View>
          <StatusIcon s={mine.status} />
        </Row>
      ) : (
        <Text v="small" dim>
          No pick
        </Text>
      )}
      {ai ? (
        <Row gap={space.sm} style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderColor: t.border }}>
          <Icon name="robot-outline" size={18} color={t.hot} />
          <Text v="small" dim style={{ flex: 1 }} numberOfLines={1}>
            AI: {ai.team.name} {ai.prob !== null ? `(${pct(ai.prob)})` : ''} · {resultLine(ai).replace(/ · (Today|Tomorrow|\w{3}).*$/, '')}
          </Text>
          <StatusIcon s={ai.status} size={16} />
        </Row>
      ) : null}
    </Glass>
  );
}

/** A week of the timeline: the team's crest with a mark for how it went, or a gap. */
function Bead({ x, wk }: { x: ChainCell<SvPick>; wk: string }) {
  const t = useTheme();
  if (!x) return <View style={{ width: 30, height: 30 }} />;
  if (x === 'missed')
    return (
      <View accessibilityLabel={`${weekLabel(wk)}: no pick`} style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center' }}>
        <Text v="tiny" color="#fff" style={{ fontWeight: '800' }}>
          –
        </Text>
      </View>
    );
  const [icon, color, word] =
    x.status === 'won' ? ['check', t.win, 'won'] : x.status === 'lost' ? ['close', t.loss, x.score && x.score[0] === x.score[1] ? 'drew' : 'lost'] : x.status === 'void' ? ['minus', t.textMuted, 'called off'] : ['clock-outline', t.pending, 'to play'];
  return (
    <View accessibilityLabel={`${weekLabel(wk)}: ${x.team.name}, ${word}`} style={{ width: 30, height: 30 }}>
      <View style={{ opacity: x.status === 'lost' || x.status === 'void' ? 0.6 : 1 }}>
        <TeamBadge team={mini(x.team)} size={30} />
      </View>
      <View style={{ position: 'absolute', right: -4, bottom: -4, width: 16, height: 16, borderRadius: 8, backgroundColor: color, borderWidth: 1.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={10} color="#fff" />
      </View>
    </View>
  );
}

/** The run so far: your teams above the AI's, one column per week, oldest first. */
function RunChain({ run }: { run: NonNullable<SurvivorSummary['run']> }) {
  // as many weeks as fit beside the label column (38): 38 per week; before the first layout, guess from the window
  // less the screen's and the hero's padding (64)
  const { width } = useWindowDimensions();
  const [inner, setInner] = useState(0);
  const fit = Math.max(4, Math.min(12, Math.floor(((inner || width - 64) - 38 + 8) / 38)));
  const c = runChain(run.picks, run.ai, run.ended, run.ai_ended, fit);
  if (!c.weeks.length) return null;
  const line = (label: string, cells: ChainCell<SvPick>[]) => {
    // the thread runs from the first week with a pick to the last (30 px beads, 8 px apart)
    const first = cells.findIndex(Boolean);
    const last = cells.length - 1 - [...cells].reverse().findIndex(Boolean);
    return (
      <Row gap={space.sm} style={{ marginTop: 8 }}>
        <Text v="tiny" color="rgba(255,255,255,0.85)" numberOfLines={1} style={{ width: 30, fontWeight: '800' }}>
          {label}
        </Text>
        <View style={{ flex: 1, flexDirection: 'row', gap: 8 }}>
          {last > first ? <View style={{ position: 'absolute', left: first * 38 + 15, width: (last - first) * 38, top: 14.5, height: 1.5, backgroundColor: 'rgba(255,255,255,0.45)' }} /> : null}
          {cells.map((x, i) => (
            <Bead key={c.weeks[i]} x={x} wk={c.weeks[i]} />
          ))}
        </View>
      </Row>
    );
  };
  return (
    <View onLayout={(e) => setInner(Math.round(e.nativeEvent.layout.width))} style={{ marginTop: space.md, paddingTop: space.sm, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }}>
      <Text v="tiny" color="rgba(255,255,255,0.8)" style={{ fontWeight: '800' }}>
        {c.hidden ? `THE RUN · LATEST ${c.weeks.length} OF ${c.weeks.length + c.hidden} WEEKS` : 'THE RUN, WEEK BY WEEK'}
      </Text>
      {line('YOU', c.mine)}
      {line('AI', c.ai)}
    </View>
  );
}

/** A match in the picker: both teams as buttons with the model's chance of each winning. */
function OptionRow({ m, chosen, busy, onPick }: { m: SurvivorOption; chosen: string | null; busy: boolean; onPick: (side: 'home' | 'away') => void }) {
  const t = useTheme();
  const side = (s: 'home' | 'away') => {
    const team = m[s];
    const used = m.used[s];
    const isChosen = chosen === team.id;
    const p = m.chance?.[s] ?? null;
    return (
      <PressableScale
        key={s}
        onPress={used || busy ? undefined : () => onPick(s)}
        disabled={!!used || busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!used, selected: isChosen }}
        accessibilityLabel={`${team.name}${s === 'home' ? ' at home' : ' away'} to beat ${m[s === 'home' ? 'away' : 'home'].name}${p !== null ? `, the AI gives ${pct(p)}` : ''}${used ? `, already used ${weekLabel(used)}` : ''}`}
        scaleTo={0.96}
        style={{
          flex: 1,
          minHeight: TAP + 28,
          borderRadius: radius.md,
          padding: space.sm,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          borderWidth: isChosen ? 2 : 1,
          borderColor: isChosen ? t.brand : t.glassBorder,
          backgroundColor: isChosen ? alpha(t.brand, 0.16) : alpha(team.color, t.mode === 'light' ? 0.06 : 0.12),
          opacity: used ? 0.4 : 1,
        }}
      >
        <TeamBadge team={team} size={34} />
        <Text style={{ fontWeight: '800', textAlign: 'center' }} numberOfLines={1}>
          {team.short_name}
        </Text>
        <Text v="tiny" dim style={{ textAlign: 'center' }}>
          {used ? `used ${weekLabel(used)}` : p !== null ? `${pct(p)} to win` : 'no AI chance'}
        </Text>
      </PressableScale>
    );
  };
  return (
    <Glass style={{ marginBottom: space.sm }}>
      <Text v="tiny" muted style={{ fontWeight: '700', marginBottom: 6 }}>
        {kickoffTime(m.start_time)} · {m.league.short_name}
      </Text>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        {side('home')}
        <View style={{ justifyContent: 'center' }}>
          <Text v="tiny" muted>
            v
          </Text>
        </View>
        {side('away')}
      </Row>
    </Glass>
  );
}

function RunLine({ r }: { r: SvRunSummary }) {
  const t = useTheme();
  return (
    <Row gap={space.sm} style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: t.border }}>
      <Icon name={r.verdict === 'you' ? 'trophy' : r.verdict === 'ai' ? 'robot' : 'shield-outline'} size={18} color={r.verdict === 'you' ? t.gold : r.verdict === 'ai' ? t.hot : t.textMuted} />
      <Text v="small" style={{ flex: 1 }}>
        {weekLabel(r.started)}: {plural(r.weeks, 'week')} · AI {r.ai_weeks}
      </Text>
      <Text v="tiny" dim>
        {r.verdict === 'you' ? 'you lasted longer' : r.verdict === 'ai' ? 'the AI lasted longer' : r.verdict === 'level' ? 'level' : ''}
      </Text>
    </Row>
  );
}

export default function SurvivorScreen() {
  const t = useTheme();
  const { me, acceptConsent } = useAuth();
  const s = useApi<SurvivorSummary>('/survivor', { maxAge: 15 });
  const [picking, setPicking] = useState(false);
  const d = s.data;
  const showPicker = !!d && (picking || !d.this_week);
  const opts = useApi<SurvivorOptions>(showPicker ? '/survivor/options' : null, { maxAge: 120 });
  const [league, setLeague] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [burst, setBurst] = useState(0);

  const pick = async (m: SurvivorOption, side: 'home' | 'away') => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ pick: SvPick; ai: SvPick | null; started: boolean }>('/survivor/pick', { method: 'PUT', body: { match_id: m.id, side } });
      haptic.success();
      if (r.started) setBurst((b) => b + 1);
      AccessibilityInfo.announceForAccessibility(`Survivor pick: ${r.pick.team.name}.` + (r.ai ? ` The AI picked ${r.ai.team.name}.` : ''));
      setPicking(false);
      invalidate((k) => k.startsWith('/survivor') || k.startsWith('/me') || k.startsWith('/pleagues'));
      s.refresh();
    } catch (e) {
      haptic.warn();
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api('/survivor/pick', { method: 'DELETE' });
      invalidate((k) => k.startsWith('/survivor') || k.startsWith('/me') || k.startsWith('/pleagues'));
      s.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove');
    } finally {
      setBusy(false);
    }
  };

  const weeks = useMemo(() => {
    const run = d?.run;
    if (!run) return [];
    // the current week is shown above while its pick is open; the run lists the weeks before it
    const current = d?.alive && d.this_week ? d.week : null;
    const keys = [...new Set([...run.picks, ...run.ai].map((p) => p.week))].filter((wk) => wk !== current).sort().reverse();
    const pickOf = (list: SvPick[], wk: string) => list.find((p) => p.week === wk && p.status !== 'void') ?? list.find((p) => p.week === wk) ?? null;
    return keys.map((wk) => ({ wk, mine: pickOf(run.picks, wk), ai: pickOf(run.ai, wk) }));
  }, [d?.run, d?.alive, d?.this_week, d?.week]);

  const items = (opts.data?.items ?? []).filter((m) => !league || m.league.id === league);
  const byDay = useMemo(() => {
    const out = new Map<string, SurvivorOption[]>();
    for (const m of items) {
      const k = `${dayLabel(new Date(m.start_time))} · ${new Date(m.start_time).toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
      out.set(k, [...(out.get(k) ?? []), m]);
    }
    return [...out.entries()];
  }, [items]);

  if (s.loading && !d)
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Backdrop height={420} />
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <TopBar title="SURVIVOR" />
          <ListSkeleton hero chips={false} rows={3} height={96} />
        </SafeAreaView>
      </View>
    );
  const run = d?.run;
  const alive = !!d?.alive;
  const tw = d?.this_week ?? null;
  const twLocked = tw ? Date.now() >= Date.parse(tw.kickoff) : false;
  const deadline = d ? new Date(Date.parse(d.week_ends) - 60_000) : null;

  const hero = (
    <FadeIn>
      <LinearGradient colors={[t.accent2, t.brand]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: space.lg, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -30, top: -30, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.10)' }} />
        <Row gap={space.md}>
          <Icon name={alive ? 'shield-check' : 'shield-outline'} size={44} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text v="display" color="#fff">
              {alive && run ? (run.weeks ? `STILL IN · ${plural(run.weeks, 'WEEK')}` : 'WEEK 1 · GAME ON') : run ? 'OUT' : 'SURVIVOR'}
            </Text>
            <Text v="small" color="rgba(255,255,255,0.9)">
              {alive
                ? run?.weeks
                  ? `${plural(run.weeks, 'week')} survived. Keep going: one team this week.`
                  : 'Your run has started. Win this week to survive.'
                : run
                  ? endText(run.ended, 'You')
                  : 'One team a week to win. Never the same team twice. Last one standing.'}
            </Text>
          </View>
        </Row>
        {run ? (
          <Row style={{ justifyContent: 'center', marginTop: space.md }} gap={space.lg}>
            <View style={{ alignItems: 'center' }}>
              <Text v="tiny" color="rgba(255,255,255,0.8)" style={{ fontWeight: '800' }}>
                YOU
              </Text>
              <Text v="hero" color="#fff" style={{ fontSize: 48, lineHeight: 52 }}>
                {run.weeks}
              </Text>
              <Text v="tiny" color="rgba(255,255,255,0.8)">
                {run.alive ? 'still in' : 'out'}
              </Text>
            </View>
            <Text v="display" color="rgba(255,255,255,0.6)">
              –
            </Text>
            <View style={{ alignItems: 'center' }}>
              <Text v="tiny" color="rgba(255,255,255,0.8)" style={{ fontWeight: '800' }}>
                AI
              </Text>
              <Text v="hero" color="#fff" style={{ fontSize: 48, lineHeight: 52 }}>
                {run.ai_weeks}
              </Text>
              <Text v="tiny" color="rgba(255,255,255,0.8)">
                {run.ai_alive ? 'still in' : 'out'}
              </Text>
            </View>
          </Row>
        ) : null}
        {run && (run.verdict || run.ai_ended) ? (
          <Text v="small" color="#fff" style={{ textAlign: 'center', marginTop: 4, fontWeight: '700' }}>
            {run.verdict === 'you' ? 'You outlasted the AI!' : run.verdict === 'ai' ? 'The AI outlasted you this time.' : run.verdict === 'level' ? 'You and the AI lasted as long as each other.' : endText(run.ai_ended, 'The AI')}
          </Text>
        ) : null}
        {run ? <RunChain run={run} /> : null}
      </LinearGradient>
    </FadeIn>
  );

  let body: React.ReactNode;
  if (me && !me.consented) {
    body = (
      <View style={{ marginTop: space.lg }}>
        <Text dim style={{ textAlign: 'center' }}>
          Free to play: no money, no prizes, just bragging rights. Predictions are for entertainment, not betting advice.
        </Text>
        <Button title="I agree, let's play" onPress={() => acceptConsent(false)} style={{ marginTop: space.lg }} />
      </View>
    );
  } else {
    body = (
      <>
        {/* this week */}
        <SectionHeader title={`This week · ${weekLabel(d?.week ?? '')}`} icon="calendar-week" color={t.brand} />
        {tw && !picking ? (
          <Pop>
            <Glass>
              <Row gap={space.md}>
                <TeamBadge team={mini(tw.team)} size={52} plate />
                <View style={{ flex: 1 }}>
                  <Text v="title">{tw.team.name.toUpperCase()}</Text>
                  <Text v="small" dim>
                    to win {tw.side === 'home' ? 'v' : 'at'} {tw.opponent.name}
                  </Text>
                  <Text v="tiny" muted style={{ marginTop: 2 }}>
                    {dayLabel(new Date(tw.kickoff))} {kickoffTime(tw.kickoff)}
                    {tw.prob !== null ? ` · the AI gives ${pct(tw.prob)}` : ''}
                  </Text>
                </View>
                <StatusIcon s={tw.status} size={26} />
              </Row>
              {d?.ai_this_week ? (
                <Row gap={space.sm} style={{ marginTop: space.md, paddingTop: space.sm, borderTopWidth: 1, borderColor: t.border }}>
                  <Icon name="robot-outline" size={20} color={t.hot} />
                  <Text v="small" dim style={{ flex: 1 }}>
                    The AI picked {d.ai_this_week.team.name}
                    {d.ai_this_week.prob !== null ? ` (${pct(d.ai_this_week.prob)} to win)` : ''}.
                  </Text>
                </Row>
              ) : run && !run.ai_alive ? null : (
                <Text v="tiny" muted style={{ marginTop: space.sm }}>
                  The AI had no prediction to pick from this week.
                </Text>
              )}
              {!twLocked ? (
                <Row gap={space.sm} style={{ marginTop: space.md }}>
                  <Button title="Change" icon="swap-horizontal" kind="secondary" onPress={() => setPicking(true)} style={{ flex: 1 }} disabled={busy} />
                  <Button title="Remove" icon="close" kind="ghost" onPress={remove} style={{ flex: 1 }} disabled={busy} />
                </Row>
              ) : (
                <Text v="tiny" muted style={{ marginTop: space.sm }}>
                  Locked at kick-off.
                </Text>
              )}
            </Glass>
          </Pop>
        ) : null}

        {showPicker ? (
          <View>
            <Glass>
              <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
                <Icon name="information-outline" size={18} color={t.textMuted} style={{ marginTop: 1 }} />
                <Text v="small" dim style={{ flex: 1 }}>
                  {alive
                    ? `Pick one team to win this week${deadline ? `, before ${dayLabel(deadline)} ${kickoffTime(deadline.toISOString())}` : ''}. You can change it until it kicks off.`
                    : "Pick one team to win this week to start a run. The AI starts its own run on this week's matches."}{' '}
                  The percentages are the model&apos;s chance of each team winning.
                </Text>
              </Row>
            </Glass>
            {picking ? <Button title="Keep my pick" kind="ghost" onPress={() => setPicking(false)} style={{ marginTop: space.sm }} /> : null}
            {error ? (
              <Text v="small" color={t.loss} style={{ marginTop: space.sm }}>
                {error}
              </Text>
            ) : null}
            {opts.data?.leagues.length ? (
              <View style={{ marginTop: space.sm }}>
                <ChipRow>
                  <Chip label="All" selected={!league} onPress={() => setLeague(null)} />
                  {opts.data.leagues.map((l) => (
                    <Chip key={l.slug} label={l.short_name} badge={String(l.n)} selected={league === l.slug} onPress={() => setLeague(league === l.slug ? null : l.slug)} />
                  ))}
                </ChipRow>
              </View>
            ) : null}
            {opts.loading && !opts.data ? (
              <Loading label="Finding this week's matches…" />
            ) : opts.error && !opts.data ? (
              <EmptyState icon="wifi-off" title="Can't load this week's matches" body={opts.error} action="Try again" onAction={opts.refresh} />
            ) : !items.length ? (
              <EmptyState icon="calendar-blank" title="No matches left this week" body="Every match this week has kicked off. The next week opens on Monday." />
            ) : (
              byDay.map(([day, list]) => (
                <View key={day}>
                  <SectionHeader title={day} icon="calendar" />
                  {list.map((m) => (
                    <OptionRow key={m.id} m={m} chosen={tw && tw.matchId === m.id ? tw.team.id : null} busy={busy} onPick={(side) => pick(m, side)} />
                  ))}
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* this run, week by week */}
        {weeks.length ? (
          <>
            <SectionHeader title={alive ? 'This run' : 'Last run'} icon="shield-half-full" color={t.accent2} />
            {weeks.map((w) => (
              <WeekRow key={w.wk} {...w} />
            ))}
          </>
        ) : null}

        {/* the record */}
        {d && (d.best > 0 || d.history.length) ? (
          <Glass style={{ marginTop: space.md }}>
            <Row style={{ justifyContent: 'space-around' }}>
              <View style={{ alignItems: 'center' }}>
                <Text v="h2">{d.best}</Text>
                <Text v="tiny" muted>
                  best run
                </Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text v="h2">{d.runs}</Text>
                <Text v="tiny" muted>
                  {d.runs === 1 ? 'run' : 'runs'}
                </Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text v="h2">
                  {d.beat_ai}–{d.lost_to_ai}
                </Text>
                <Text v="tiny" muted>
                  vs the AI
                </Text>
              </View>
            </Row>
            {d.history.length ? (
              <View style={{ marginTop: space.sm }}>
                {d.history.map((r) => (
                  <RunLine key={r.id} r={r} />
                ))}
              </View>
            ) : null}
          </Glass>
        ) : null}

        <SectionHeader title="How it works" icon="help-circle-outline" />
        <Glass>
          {[
            ['calendar-week', 'Each week (Monday to Sunday) pick one football team to win.'],
            ['shield-check', 'A win and you survive to the next week.'],
            ['close-octagon-outline', 'A draw, a defeat or a week with no pick ends your run.'],
            ['repeat-off', "You can't pick the same team twice in a run."],
            ['calendar-remove-outline', 'A match called off doesn\'t count: pick again, or survive the week if there isn\'t time.'],
            ['robot-outline', 'The AI plays too: when you pick, it takes the team the model rates most likely to win among those it hasn\'t used.'],
            ['account-group', 'Your run shows in your private leagues, so friends can see who lasts longest.'],
          ].map(([icon, text]) => (
            <Row key={icon} gap={space.sm} style={{ alignItems: 'flex-start', marginBottom: 8 }}>
              <Icon name={icon} size={18} color={t.brand} style={{ marginTop: 1 }} />
              <Text v="small" dim style={{ flex: 1 }}>
                {text}
              </Text>
            </Row>
          ))}
        </Glass>
        <Button title="Private leagues" icon="account-group" kind="secondary" onPress={() => router.push('/private-leagues')} style={{ marginTop: space.md }} />
        <View style={{ marginTop: space.md }}>
          <Disclaimer compact />
        </View>
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Backdrop height={420} />
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <TopBar title="SURVIVOR" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xxl }} refreshControl={<RefreshControl refreshing={s.refreshing} onRefresh={() => (s.refresh(), opts.refresh())} tintColor={t.brand} />}>
          {hero}
          <StatusBanner error={s.error} offline={s.offline} updatedAt={s.updatedAt} onRetry={s.refresh} />
          {body}
        </ScrollView>
      </SafeAreaView>
      <Confetti burst={burst} colors={[t.brand, t.accent2, t.gold]} />
    </View>
  );
}

export { ErrorBoundary } from '@/components/route-error';
