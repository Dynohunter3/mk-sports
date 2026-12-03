/** The one-time explanation before anything goes to the server. */
import { api } from '@/api/client';
import { confirm } from '@/lib/dialogs';

import * as live from './sync';

export const LIVE_EXPLAINED =
  "Live tables and server alerts use MK Sports' server (Supabase). It keeps a random ID for this phone (no email or phone number), your league name, avatar and points, the leagues you're in, and the matches you pick; with alerts on, also this phone's push address and the matches you follow. Your league-mates see your name, avatar and points. You can delete it all in Settings.";

export async function askLiveConsent(): Promise<boolean> {
  if (!live.liveAvailable()) return false;
  if (await live.hasConsent()) return true;
  if (!(await confirm('Turn on live leagues?', LIVE_EXPLAINED, 'Turn on'))) return false;
  await api('/live/consent', { method: 'POST' });
  return true;
}
