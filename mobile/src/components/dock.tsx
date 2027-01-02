/**
 * The floating dock's scroll link: tab screens report how far their list has scrolled, and the dock shrinks while
 * you scroll down to read and grows back when you scroll up (rules in lib/dock). Outside the tabs (a team page
 * pushed on top, for example) there is no dock, and the hook does nothing.
 */
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { Animated, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DOCK_START, dockAfterScroll, type DockScroll, dockSpaceFor } from '@/lib/dock';

import { motionEnabled } from './motion';

type Dock = {
  /** 0 = full size, 1 = compact. Drives transforms and opacity only, so it runs on the native driver. */
  compact: Animated.Value;
  scrolled: (y: number) => void;
  /** Back to full size, and forget the last position (a tab switch shows a different list). */
  reset: () => void;
};

const DockContext = createContext<Dock | null>(null);

export function DockProvider({ children }: { children: ReactNode }) {
  const compact = useRef(new Animated.Value(0)).current;
  const state = useRef<DockScroll>(DOCK_START);
  const show = useCallback(
    (on: boolean) => {
      Animated.spring(compact, { toValue: on ? 1 : 0, useNativeDriver: true, speed: 16, bounciness: on ? 0 : 7 }).start();
    },
    [compact],
  );
  const scrolled = useCallback(
    (y: number) => {
      const was = state.current.compact;
      const next = dockAfterScroll(state.current, y);
      state.current = next;
      // with reduced motion the dock keeps its size
      if (next.compact !== was && (motionEnabled() || !next.compact)) show(next.compact);
    },
    [show],
  );
  const reset = useCallback(() => {
    const was = state.current.compact;
    state.current = DOCK_START;
    if (was) show(false);
  }, [show]);
  const value = useMemo(() => ({ compact, scrolled, reset }), [compact, scrolled, reset]);
  return <DockContext.Provider value={value}>{children}</DockContext.Provider>;
}

export const useDock = () => useContext(DockContext);

/** Bottom padding for a tab screen's list: room for the dock and the phone's own bar under it. */
export const useDockSpace = () => dockSpaceFor(useSafeAreaInsets().bottom);

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

/**
 * Props for a tab screen's list: `<FlatList {...useDockScroll()} … />`. `also` is the screen's own scroll handler,
 * if it has one; it is called at most every quarter second, as before.
 */
export function useDockScroll(also?: (e: ScrollEvent) => void) {
  const dock = useDock();
  const alsoRef = useRef(also);
  const lastAlso = useRef(0);
  useEffect(() => {
    alsoRef.current = also;
  }, [also]);
  return useMemo(
    () => ({
      onScroll: (e: ScrollEvent) => {
        dock?.scrolled(e.nativeEvent.contentOffset.y);
        const now = Date.now();
        if (alsoRef.current && now - lastAlso.current >= 250) {
          lastAlso.current = now;
          alsoRef.current(e);
        }
      },
      scrollEventThrottle: dock ? 16 : 250,
    }),
    [dock],
  );
}
