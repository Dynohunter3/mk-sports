/** Name, avatar and profile picture: how a player appears in the app and in league tables (stored on this phone). */
import { Image } from 'expo-image';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { invalidate } from '@/api/cache';
import { api } from '@/api/client';
import type { Me } from '@/api/types';
import { useAuth } from '@/auth/auth';
import { notify } from '@/lib/dialogs';
import { pickProfilePhoto } from '@/lib/pickPhoto';
import { alpha, radius, space, TAP, useTheme } from '@/theme/theme';

import { haptic, PressableScale } from './motion';
import { Button, Row, Text } from './ui';

export const AVATARS = ['⚽', '🦁', '🐆', '🦅', '🔥', '⚡', '👑', '🎯', '🚀', '🐐', '🌍', '💎'];

/** The player's picture if they added one, otherwise their emoji avatar. */
export function Avatar({ me, size = 40 }: { me: Pick<Me, 'avatar' | 'photo'> | null | undefined; size?: number }) {
  const t = useTheme();
  if (me?.photo) {
    return <Image source={{ uri: me.photo }} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: t.glassBorder }} contentFit="cover" accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(t.text, 0.08) }}>
      <Text style={{ fontSize: size * 0.5, lineHeight: size * 0.62 }}>{me?.avatar ?? '⚽'}</Text>
    </View>
  );
}

/** Add, change or remove the profile picture. Resolves true if it changed. */
export async function choosePhoto(remove = false): Promise<boolean> {
  try {
    const photo = remove ? null : await pickProfilePhoto();
    if (!remove && !photo) return false; // picker closed
    await api('/me', { method: 'PATCH', body: { photo } });
    invalidate((k) => k.startsWith('/me'));
    haptic.success();
    return true;
  } catch (e) {
    notify('Could not use that photo', e instanceof Error ? e.message : undefined);
    return false;
  }
}

/** The picture with its buttons: used in the profile editor and on the Profile screen. */
export function PhotoControls({ me, onChanged }: { me: Me | null; onChanged?: () => void }) {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const run = async (remove: boolean) => {
    setBusy(true);
    const changed = await choosePhoto(remove);
    if (changed) {
      await auth.refreshMe();
      onChanged?.();
    }
    setBusy(false);
  };
  return (
    <Row gap={space.md}>
      <Avatar me={me} size={64} />
      <View style={{ flex: 1, gap: 6 }}>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          <Button title={me?.photo ? 'Change photo' : 'Add a photo'} icon="image-outline" kind="secondary" onPress={() => run(false)} loading={busy} />
          {me?.photo ? <Button title="Remove" kind="ghost" onPress={() => run(true)} disabled={busy} /> : null}
        </Row>
        <Text v="tiny" muted>
          Your photo stays on this phone. In league tables your friends see your emoji.
        </Text>
      </View>
    </Row>
  );
}

export function fieldStyle(t: ReturnType<typeof useTheme>) {
  // minWidth 0: a web text box won't shrink below its default width otherwise, and pushes the button beside it off the card
  return { flex: 1, minWidth: 0, minHeight: TAP, borderRadius: radius.md, borderWidth: 1, borderColor: t.glassBorder, color: t.text, paddingHorizontal: space.md, backgroundColor: t.surface2, fontSize: 16 } as const;
}

export function ProfileEditor({ me, onSaved }: { me: Me | null; onSaved?: () => void }) {
  const t = useTheme();
  const auth = useAuth();
  const [name, setName] = useState(me && me.display_name !== 'You' ? me.display_name : '');
  const [avatar, setAvatar] = useState(me?.avatar ?? '⚽');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api('/me', { method: 'PATCH', body: { display_name: name.trim(), avatar } });
      await auth.refreshMe();
      invalidate((k) => k.startsWith('/pleagues') || k.startsWith('/me'));
      haptic.success();
      onSaved?.();
    } catch {
      notify('Could not save your profile');
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={{ gap: space.sm }}>
      <PhotoControls me={me} />
      <Row style={{ flexWrap: 'wrap', marginTop: space.xs }} gap={6}>
        {AVATARS.map((a) => (
          <PressableScale key={a} onPress={() => setAvatar(a)} feedback="select" accessibilityLabel={`Avatar ${a}`} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: avatar === a ? t.brand : 'transparent', backgroundColor: avatar === a ? alpha(t.brand, 0.18) : alpha(t.text, 0.06) }}>
            <Text style={{ fontSize: 22 }}>{a}</Text>
          </PressableScale>
        ))}
      </Row>
      <Row>
        <TextInput value={name} onChangeText={setName} maxLength={30} placeholder="Your name" placeholderTextColor={t.textMuted} style={fieldStyle(t)} accessibilityLabel="Your name" />
        <Button title="Save" onPress={save} loading={saving} disabled={name.trim().length < 2} style={{ minWidth: 96 }} />
      </Row>
    </View>
  );
}

