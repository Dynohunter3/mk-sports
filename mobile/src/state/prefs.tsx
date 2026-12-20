import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { setDisabledSources } from '@/data/predict';
import { readJSON, writeJSON } from '@/lib/storage';

import { PREFS_KEY } from './prefsKey';

/** The user's one favourite team: prioritised on Home and in its own tab. */
export type FavouriteTeam = { id: string; name: string; short_name: string; code: string; color: string; logo: string | null; sport: string; leagues: string[] };

export type Prefs = {
  onboarded: boolean;
  favoriteTeam: FavouriteTeam | null;
  /** League chip selected on Home (null = all of the user's competitions). */
  homeLeague: string | null;
  sports: string[];
  leagues: string[];
  teams: string[];
  theme: 'dark' | 'light' | 'system';
  /** vibration feedback on taps, picks and celebrations */
  haptics: boolean;
  /** animations (off = calmer, also follows the system's reduce-motion setting) */
  motion: boolean;
  /** Pauses automatic refreshing to save mobile data. */
  dataSaver: boolean;
  showAiOnPickScreen: boolean;
  /** Include betting-market consensus in forecasts (prices are never shown). */
  useMarket: boolean;
  /** Notification types (all off until the user turns them on and grants permission). */
  /** updates: "new version" alerts (Android); unset means on */
  notify: { matchAlerts: boolean; reminders: boolean; pickResults: boolean; liveTracking?: boolean; updates?: boolean };
  /** Matches with the bell on (alerts even when it's not your team). */
  followed: string[];
  /** Teams followed with the bell on their page: every match of theirs alerts like My team's (src/notify/watching.ts). */
  followedTeams?: FavouriteTeam[];
  /** Alerts sent by MK Sports' server (live leagues), all off until turned on: see src/live/push.ts. */
  liveAlerts?: { kickoff: boolean; results: boolean; league: boolean };
  /** Anonymous crash and error reports to MK Sports' server (src/lib/crash.ts); unset means on. */
  crashReports?: boolean;
};

const DEFAULTS: Prefs = {
  onboarded: false,
  favoriteTeam: null,
  homeLeague: null,
  sports: [],
  leagues: [],
  teams: [],
  theme: 'dark',
  haptics: true,
  motion: true,
  dataSaver: false,
  // hidden until asked for (Settings, or Show on a pick screen), so people make their own call first; settings saved
  // before this default changed (19 Dec 2026) keep what they had: an untouched switch looks the same as a chosen one
  showAiOnPickScreen: false,
  useMarket: true,
  notify: { matchAlerts: false, reminders: false, pickResults: false },
  followed: [],
};

const KEY = PREFS_KEY;

type Ctx = { prefs: Prefs; ready: boolean; update: (patch: Partial<Prefs>) => void };
const PrefsCtx = createContext<Ctx>({ prefs: DEFAULTS, ready: false, update: () => undefined });

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    readJSON<Partial<Prefs>>(KEY).then((saved) => {
      if (saved) setPrefs({ ...DEFAULTS, ...saved, notify: { ...DEFAULTS.notify, ...(saved.notify ?? {}) } });
      setReady(true);
    });
  }, []);

  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((cur) => {
      const next = { ...cur, ...patch };
      writeJSON(KEY, next);
      return next;
    });
  }, []);

  useEffect(() => setDisabledSources(prefs.useMarket ? [] : ['market']), [prefs.useMarket]);

  const value = useMemo(() => ({ prefs, ready, update }), [prefs, ready, update]);
  return <PrefsCtx.Provider value={value}>{children}</PrefsCtx.Provider>;
}

export const usePrefs = () => useContext(PrefsCtx);
