/** ESPN's resizer: `/i/...png` at w x h pixels. Other URLs are left as they are. */
export function sizedImage(url: string, px: number): string {
  const m = /^https:\/\/a\.espncdn\.com(\/i\/[^?#]+\.(?:png|jpg|jpeg))/i.exec(url);
  if (!m) return url;
  return `https://a.espncdn.com/combiner/i?img=${m[1]}&w=${px}&h=${px}`;
}

/** The sizes images are asked for, so the disk cache is shared between places that draw them a little differently. */
export const PX_STEPS = [48, 64, 96, 128, 160, 200, 256, 320] as const;

/**
 * The pixel size to ask for an image drawn `size` points wide on a screen with this pixel ratio: the real density up to
 * 4x (many large Android phones; capping at 3x left crests soft there), rounded up to the next step.
 */
export function pxStep(size: number, ratio: number): number {
  const want = Math.ceil(size * Math.min(4, Math.max(1, ratio || 1)));
  return PX_STEPS.find((p) => p >= want) ?? PX_STEPS[PX_STEPS.length - 1];
}
