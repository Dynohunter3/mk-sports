/**
 * Messages and questions (lib/dialogs.ts: notify, confirm) drawn in the app's style instead of the system's plain
 * dialog: a card on the app's surface with the team's crest or an icon, the app's type, and its own buttons.
 * Mounted once at the root. Back, or a tap outside, answers "Cancel" (or closes a message).
 */
import { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';

import { answerDialog, type Dialog, subscribeDialogs } from '@/lib/dialogs';
import { radius, space, useTheme } from '@/theme/theme';

import { Crest } from './crest';
import { Pop } from './motion';
import { Button, IconCircle, Row, Text } from './ui';

export function DialogView({ d, onAnswer }: { d: Dialog; onAnswer: (ok: boolean) => void }) {
  const t = useTheme();
  const { crest, icon } = d.look;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
      <Pressable onPress={() => onAnswer(false)} accessibilityRole="button" accessibilityLabel={d.cancel ? 'Cancel' : 'Close'} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(2,6,16,0.62)' }} />
      <Pop key={d.id} style={{ width: '100%', maxWidth: 400 }}>
        <View
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={{
            backgroundColor: t.surface,
            borderRadius: radius.xl,
            borderWidth: t.mode === 'dark' ? 1 : 0,
            borderColor: t.glassBorder,
            paddingHorizontal: space.lg,
            paddingTop: space.xl,
            paddingBottom: space.lg,
            alignItems: 'center',
            gap: space.sm,
            shadowColor: '#000',
            shadowOpacity: 0.35,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 12 },
            elevation: 12,
          }}
        >
          {crest ? (
            <View style={{ marginBottom: space.xs }}>
              <Crest team={crest} size={60} />
            </View>
          ) : icon || d.destructive ? (
            <View style={{ marginBottom: space.xs }}>
              <IconCircle name={icon ?? 'alert-outline'} size={52} color={d.destructive ? t.live : t.brand} />
            </View>
          ) : null}
          <Text v="h2" style={{ textAlign: 'center' }}>
            {d.title}
          </Text>
          {d.message ? (
            <Text dim style={{ textAlign: 'center' }}>
              {d.message}
            </Text>
          ) : null}
          <Row gap={space.sm} style={{ alignSelf: 'stretch', marginTop: space.md }}>
            {d.cancel ? <Button title="Cancel" kind="secondary" onPress={() => onAnswer(false)} style={{ flex: 1 }} /> : null}
            <Button title={d.confirmLabel} kind={d.destructive ? 'danger' : 'primary'} onPress={() => onAnswer(true)} style={{ flex: 1 }} />
          </Row>
        </View>
      </Pop>
    </View>
  );
}

export function DialogHost() {
  const [d, setD] = useState<Dialog | null>(null);
  useEffect(() => subscribeDialogs(setD), []);
  if (!d) return null;
  const answer = (ok: boolean) => answerDialog(d.id, ok);
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => answer(false)}>
      <DialogView d={d} onAnswer={answer} />
    </Modal>
  );
}
