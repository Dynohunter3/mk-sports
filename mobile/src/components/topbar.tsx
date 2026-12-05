/**
 * The app's screen header: a round back (or close) button and the title in the display font. Used by screens that
 * draw their own header (My game, Survivor) and, through the stack's `header` option, by every screen that shows
 * the stack header (Predictions, Model accuracy, Settings, Profile, the pick sheets), so they all look the same.
 */
import { router } from 'expo-router';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alpha, space, useTheme } from '@/theme/theme';

import { PressableScale } from './motion';
import { FitText, Icon, Row } from './ui';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function TopBar({ title, close = false }: { title: string; close?: boolean }) {
  const t = useTheme();
  return (
    <Row style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }} gap={space.md}>
      <PressableScale
        onPress={goBack}
        accessibilityRole="button"
        accessibilityLabel={close ? 'Close' : 'Back'}
        style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(t.text, 0.08) }}
      >
        <Icon name={close ? 'close' : 'arrow-left'} size={22} color={t.text} />
      </PressableScale>
      <FitText v="title" size={30} min={20} upper oneLine numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
        {title}
      </FitText>
    </Row>
  );
}

/** For the stack's `header` option: the top bar below the status bar (an iPhone sheet has no status bar above it). */
export function StackTopBar({ title, modal }: { title: string; modal: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const sheet = modal && Platform.OS === 'ios';
  return (
    <View style={{ backgroundColor: t.bg, paddingTop: sheet ? space.sm : insets.top }}>
      <TopBar title={title} close={modal} />
    </View>
  );
}
