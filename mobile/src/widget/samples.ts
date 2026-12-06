/** Sample matches for the widget preview screen: your team (if chosen) against a made-up opponent. */
import type { FavouriteTeam } from '@/state/prefs';

import type { WidgetMatch, WidgetState, WidgetTeam } from './data';
import { smallLogo } from './data';

const clockNow = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function sampleStates(fav: FavouriteTeam | null | undefined) {
  const mine: WidgetTeam = fav
    ? { id: fav.id, code: fav.code.toUpperCase().slice(0, 4), name: fav.short_name || fav.name, color: fav.color, score: null, logo: smallLogo(fav.logo), fav: true }
    : { id: 'ars', code: 'ARS', name: 'Arsenal', color: '#EF0107', score: null, logo: null, fav: true };
  const other: WidgetTeam = { id: 'opp', code: mine.code === 'MCI' ? 'TOT' : 'MCI', name: mine.code === 'MCI' ? 'Tottenham' : 'Man City', color: '#6CABDD', score: null, logo: null, fav: false };
  const base: Omit<WidgetMatch, 'kind'> = {
    matchId: 'sample',
    competition: 'Premier League',
    when: '',
    time: null,
    progress: null,
    home: mine,
    away: other,
    result: null,
    last: null,
    ai: null,
    updated: clockNow(),
  };
  const next: WidgetState = {
    ...base,
    kind: 'next',
    when: 'Sat 13 Dec',
    day: 'Saturday 13 December',
    time: '17:30',
    ai: { text: `${mine.code} win`, pct: 52, team: mine.name },
    last: { text: `${other.code} 2–2 ${mine.code}`, result: 'D', spoken: `${other.name} 2, ${mine.name} 2` },
  };
  const live_match: WidgetState = { ...base, kind: 'live', when: "63'", progress: 63 / 90, home: { ...mine, score: '1' }, away: { ...other, score: '0' } };
  const full_time: WidgetState = { ...base, kind: 'last', when: 'Full time', home: { ...other, score: '1' }, away: { ...mine, score: '2' }, result: 'W' };
  const no_team: WidgetState = { kind: 'none', reason: 'no_team', updated: clockNow() };
  return { next, live_match, full_time, no_team };
}
