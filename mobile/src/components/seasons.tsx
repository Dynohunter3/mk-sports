/**
 * Past seasons on a competition's page: the season chosen (null = the current one) and a sheet to choose it.
 * Seasons are the ones ESPN keeps for the competition (football only), newest first.
 */
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApi } from '@/api/cache';
import type { LeagueSeasons, SeasonChoice } from '@/api/types';
import { Icon, Text } from '@/components/ui';
import { LEAGUE_BY_SLUG } from '@/data/leagues';
import { alpha, onColor, radius, space, useTheme } from '@/theme/theme';

import type { BannerSeason } from './leaguetable';

export type SeasonState = {
  /** the past season shown, or null for the current one */
  past: SeasonChoice | null;
  /** query value for the API (`season=2024`), or null for the current season */
  year: number | null;
  banner: BannerSeason | undefined;
  sheet: React.ReactNode;
  /** under the banner while a past season is shown: which season, and a way back to the current one */
  note: React.ReactNode;
};

export function useSeasonChoice(league: string, currentLabel: string): SeasonState {
  const lg = LEAGUE_BY_SLUG[league];
  const offered = lg?.sport === 'football' && lg?.format === 'match';
  const list = useApi<LeagueSeasons>(offered ? `/leagues/${league}/seasons` : null, { maxAge: 6 * 3600 });
  const [year, setYear] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setYear(null);
    setOpen(false);
  }, [league]);
  const seasons = list.data?.seasons ?? [];
  const current = list.data?.current ?? null;
  const past = year !== null && year !== current ? seasons.find((s) => s.year === year) ?? null : null;
  const choosable = seasons.length > 1;
  const banner = useMemo<BannerSeason | undefined>(
    () => (choosable ? { label: past?.label ?? currentLabel, past: !!past, onPress: () => setOpen(true) } : undefined),
    [choosable, past, currentLabel],
  );
  const sheet = choosable ? (
    <SeasonSheet
      visible={open}
      seasons={seasons}
      current={current}
      chosen={past?.year ?? current}
      onChoose={(y) => {
        setYear(y === current ? null : y);
        setOpen(false);
      }}
      onClose={() => setOpen(false)}
    />
  ) : null;
  const note = past ? <PastSeasonBar label={past.label} current={currentLabel} onBack={() => setYear(null)} /> : null;
  return { past, year: past?.year ?? null, banner, sheet, note };
}

function PastSeasonBar({ label, current, onBack }: { label: string; current: string; onBack: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, paddingLeft: space.md, paddingRight: 6, paddingVertical: 6, borderRadius: radius.lg, backgroundColor: alpha(t.brand, 0.1), borderWidth: 1, borderColor: alpha(t.brand, 0.25) }}>
      <Icon name="history" size={18} color={t.brand} />
      <Text v="small" style={{ flex: 1, fontWeight: '700' }} numberOfLines={2}>
        Showing the {label} season
      </Text>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={`Back to the current season, ${current}`} hitSlop={6} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: t.brand }}>
        <Text v="small" color={onColor(t.brand)} style={{ fontWeight: '800' }}>
          Back to {current}
        </Text>
      </Pressable>
    </View>
  );
}

function SeasonSheet({ visible, seasons, current, chosen, onChoose, onClose }: { visible: boolean; seasons: SeasonChoice[]; current: number | null; chosen: number | null; onChoose: (year: number) => void; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} onRequestClose={onClose} animationType="slide" transparent statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }} />
        <View style={{ maxHeight: '78%', backgroundColor: t.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingBottom: insets.bottom + space.md, borderWidth: t.mode === 'dark' ? 1 : 0, borderColor: t.glassBorder }}>
          <View style={{ alignItems: 'center', paddingTop: 10 }}>
            <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: alpha(t.text, 0.2) }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }}>
            <Text v="h2">Season</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={12}>
              <Icon name="close" size={24} color={t.textDim} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg }}>
            {seasons.map((s, i) => {
              const on = s.year === chosen;
              return (
                <Pressable
                  key={s.year}
                  onPress={() => onChoose(s.year)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Season ${s.label}${s.year === current ? ', current' : ''}`}
                  style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, borderTopWidth: i ? 1 : 0, borderColor: t.glassBorder }}
                >
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <Text v="h2" color={on ? t.brand : t.text} style={{ fontSize: 21, lineHeight: 25 }}>
                      {s.label}
                    </Text>
                    {s.year === current ? (
                      <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: alpha(t.brand, 0.14) }}>
                        <Text v="tiny" color={t.brand} style={{ fontWeight: '800' }}>
                          Current
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? t.brand : alpha(t.text, 0.35), alignItems: 'center', justifyContent: 'center' }}>
                    {on ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.brand }} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
