import { Alert, Platform } from 'react-native';

import type { CrestTeam } from '@/components/crest';

/**
 * Messages and questions shown over the app. They are drawn in the app's own style by DialogHost
 * (components/dialog-host.tsx, mounted at the root). Until it is mounted (or outside the app's screens), the
 * system's dialog is used instead.
 */
export type DialogLook = {
  /** a team's crest at the top (e.g. following a team) */
  crest?: CrestTeam | null;
  /** an icon at the top, in a tinted circle */
  icon?: string;
};
export type Dialog = {
  id: number;
  title: string;
  message?: string;
  /** buttons: a question has Cancel and this; a message has only this */
  confirmLabel: string;
  cancel: boolean;
  destructive: boolean;
  look: DialogLook;
  done: (ok: boolean) => void;
};

let queue: Dialog[] = [];
let nextId = 1;
let hosts = 0;
const listeners = new Set<(d: Dialog | null) => void>();
const emit = () => listeners.forEach((l) => l(queue[0] ?? null));

/** DialogHost: the dialog to show now (one at a time, in order). Returns the unsubscribe function. */
export function subscribeDialogs(fn: (d: Dialog | null) => void): () => void {
  hosts += 1;
  listeners.add(fn);
  fn(queue[0] ?? null);
  return () => {
    hosts -= 1;
    listeners.delete(fn);
  };
}

/** DialogHost: the shown dialog was answered. */
export function answerDialog(id: number, ok: boolean) {
  const d = queue.find((x) => x.id === id);
  if (!d) return;
  queue = queue.filter((x) => x.id !== id);
  d.done(ok);
  emit();
}

function show(d: Omit<Dialog, 'id'>) {
  queue = [...queue, { ...d, id: nextId++ }];
  emit();
}

export function notify(title: string, message?: string, look: DialogLook = {}) {
  if (!hosts) {
    if (Platform.OS === 'web') window.alert(message ? `${title}\n\n${message}` : title);
    else Alert.alert(title, message);
    return;
  }
  show({ title, message, confirmLabel: 'OK', cancel: false, destructive: false, look, done: () => undefined });
}

export function confirm(title: string, message: string, confirmLabel = 'OK', destructive = false, look: DialogLook = {}): Promise<boolean> {
  if (!hosts) {
    if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
    return new Promise((resolve) =>
      Alert.alert(title, message, [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ]),
    );
  }
  return new Promise((resolve) => show({ title, message, confirmLabel, cancel: true, destructive, look, done: resolve }));
}
