import { Platform, Share } from 'react-native';

/**
 * What became of a share:
 * - shared: the share sheet opened (and wasn't dismissed with an error);
 * - cancelled: the person closed it;
 * - copied: no share sheet in this browser, so the text was copied instead;
 * - blocked: the browser refused, which Safari does unless sharing starts right after a tap (not after waiting
 *   for the server);
 * - failed: anything else.
 */
export type ShareOutcome = 'shared' | 'cancelled' | 'copied' | 'blocked' | 'failed';

/** Classify a failed share (exported for tests). */
export function shareFailure(e: unknown): 'cancelled' | 'blocked' | 'failed' {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'AbortError') return 'cancelled';
  if (name === 'NotAllowedError') return 'blocked';
  return 'failed';
}

/**
 * Share text with the system share sheet. On the web, call it as the first thing a tap does (no awaiting the
 * server before it), or Safari refuses.
 */
export async function shareText(message: string, title?: string): Promise<ShareOutcome> {
  try {
    await Share.share(title ? { message, title } : { message });
    return 'shared';
  } catch (e) {
    const why = shareFailure(e);
    if (why !== 'cancelled' && Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(message);
        return 'copied';
      } catch {
        // Safari refuses the clipboard for the same reason as the share sheet
      }
    }
    return why;
  }
}
