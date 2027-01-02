/** Banner shown when ESPN's data arrives in a shape the app can't read (data/feedhealth.ts). */
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { CONTACT } from '@/data/contact';
import { feedProblems, onFeedHealth, problemLine, reportEmail } from '@/data/feedhealth';
import { radius, space, useTheme } from '@/theme/theme';

export function FeedHealthBanner() {
  const t = useTheme();
  const [found, setFound] = useState(() => feedProblems());
  useEffect(() => onFeedHealth(() => setFound(feedProblems())), []);
  if (!found.length) return null;
  const report = () => {
    const { subject, body } = reportEmail(found, Constants.expoConfig?.version ?? '?', Platform.OS);
    Linking.openURL(`mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`).catch(() => undefined);
  };
  return (
    <View accessibilityRole="alert" style={{ marginTop: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: t.pending, backgroundColor: t.pending + '18', gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
        <Icon name="database-alert-outline" color={t.pending} />
        <Text v="small" style={{ flex: 1 }}>
          {found.every((p) => p.feed === 'teams') ? 'Some teams' : 'Some scores or tables'} may be missing. ESPN sent data MK Sports can't read.
        </Text>
      </View>
      {/* what failed, so a screenshot or the report says where to look */}
      <View style={{ paddingLeft: 32, gap: 2 }}>
        {found.slice(0, 3).map((p) => (
          <Text key={`${p.feed}|${p.where}`} v="tiny" muted>
            {problemLine(p)}
          </Text>
        ))}
        {found.length > 3 ? (
          <Text v="tiny" muted>
            and {found.length - 3} more
          </Text>
        ) : null}
      </View>
      <Pressable onPress={report} accessibilityRole="button" accessibilityLabel="Report the problem by email" hitSlop={8} style={{ alignSelf: 'flex-end' }}>
        <Text v="small" color={t.pending} style={{ fontWeight: '800' }}>
          Report it ›
        </Text>
      </Pressable>
    </View>
  );
}
