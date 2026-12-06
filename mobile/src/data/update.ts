/**
 * "A new version is out" for the Android app, which is installed from the download page and so never hears about
 * updates otherwise. It asks GitHub for the latest published release (drafts and pre-releases are never "latest"),
 * at most every 12 hours, and offers its MKSports.apk. A notice only appears once the release (and so the APK) is
 * really published. "Later" hides that version; the next one shows again.
 *
 * With notifications allowed, the phone's background check (notify/task.ts) also posts one "new version" alert per
 * release (updateNotice below), so nobody has to open Settings to find out.
 *
 * The iPhone web app updates itself (its service worker fetches each new build), and app-store builds are updated
 * by the store, so this is for Android only.
 */
import { get } from './http';
import { readKV, writeKV } from './kv';
import { SITE } from './pleagues';

export const RELEASES_API = 'https://api.github.com/repos/Dynohunter3/mk-sports/releases/latest';
/** The same JSON, copied to GitHub Pages by the data pipeline every 6 hours. Read first: GitHub's API allows 60
 * requests an hour per address, and many mobile users share one. */
export const RELEASE_COPY = `${SITE}/latest-release.json`;
const CACHE_KEY = 'update:v1';
const DISMISSED_KEY = 'update:dismissed';
/** The version the "new version" alert was last posted for (one alert per release). */
export const NOTIFIED_KEY = 'update:notified';
/** How long a check is reused. The copy on GitHub Pages is a small static file, refreshed when a release is published. */
const MAX_AGE = 3 * 3600 * 1000;

export type Release = { version: string; apkUrl: string; pageUrl: string; publishedAt: string | null };
export type UpdateState = { current: string; latest: Release | null; available: boolean; dismissed: boolean; checkedAt: number | null };

/** "v2.7.0" or "2.7.0" -> [2, 7, 0]; null for anything else. */
export function versionParts(v: string | null | undefined): number[] | null {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec((v ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

/** Is `a` a newer version than `b`? Unreadable versions are never newer. */
export function isNewer(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = versionParts(a);
  const y = versionParts(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** GitHub's release JSON -> what the app needs (null if it isn't a usable published release). */
export function parseRelease(json: any): Release | null {
  if (!json || json.draft || json.prerelease) return null;
  const parts = versionParts(json.tag_name);
  if (!parts) return null;
  // MKSports.apk normally; any APK if it was uploaded under another name (v2.7.0 went up as MKSports.2.apk)
  const assets = ((json.assets ?? []) as any[]).filter((a) => typeof a?.name === 'string' && typeof a.browser_download_url === 'string');
  const apk = assets.find((a) => a.name === 'MKSports.apk') ?? assets.find((a) => /\.apk$/i.test(a.name));
  return {
    version: parts.join('.'),
    // without the APK attached, the download page is the safe place to send people
    apkUrl: apk?.browser_download_url ?? `${SITE}/`,
    pageUrl: typeof json.html_url === 'string' ? json.html_url : `${SITE}/`,
    publishedAt: typeof json.published_at === 'string' ? json.published_at : null,
  };
}

/** The latest release (cached for 12 hours; `force` asks GitHub now). Never throws. */
export async function checkForUpdate(current: string, force = false, now = Date.now()): Promise<UpdateState> {
  const saved = await readKV<{ at: number; release: Release | null }>(CACHE_KEY);
  let latest = saved?.release ?? null;
  let checkedAt = saved?.at ?? null;
  if (force || !saved || now - saved.at > MAX_AGE) {
    for (const url of [RELEASE_COPY, RELEASES_API]) {
      try {
        const found = parseRelease(await get<any>(url, { ttl: 60, retries: 1, timeoutMs: 10000 }));
        if (!found) continue;
        latest = found;
        checkedAt = now;
        await writeKV(CACHE_KEY, { at: now, release: latest });
        break;
      } catch {
        // not there, offline, or GitHub's hourly limit for this network: try the next, else keep what we knew
      }
    }
  }
  const dismissed = (await readKV<string>(DISMISSED_KEY)) === latest?.version;
  return { current, latest, available: !!latest && isNewer(latest.version, current), dismissed, checkedAt };
}

/** "Later": hide this version's notice (a newer one shows again). */
export const dismissUpdate = (version: string) => writeKV(DISMISSED_KEY, version);

/** The "new version" alert to post, or null: once per release, never for a version you chose "Later" on. */
export function updateNotice(state: UpdateState, notified: string | null): { id: string; title: string; body: string } | null {
  const v = state.latest?.version;
  if (!state.available || state.dismissed || !v || notified === v) return null;
  return {
    id: `update:${v}`,
    title: `MK Sports ${v} is out`,
    body: `Tap to download it. It installs over this version (${state.current}) and keeps your picks, points and leagues.`,
  };
}
