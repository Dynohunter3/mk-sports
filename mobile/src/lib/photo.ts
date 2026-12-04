/**
 * The player's own profile picture: chosen from the phone's photos, cut to a square and shrunk to a small JPEG
 * (about 20 KB), kept in the game profile on this phone. It is never sent anywhere: league tables show the
 * emoji avatar to friends. The picker itself is in pickPhoto.ts (native modules); this file has none, for the tests.
 */
export const PHOTO_PX = 256;
export const PHOTO_PREFIX = 'data:image/jpeg;base64,';
/** a 256 px JPEG is far below this; anything larger isn't one of ours */
export const PHOTO_MAX_CHARS = 200_000;

export function isProfilePhoto(v: unknown): v is string {
  return typeof v === 'string' && v.startsWith(PHOTO_PREFIX) && v.length > PHOTO_PREFIX.length + 100 && v.length <= PHOTO_MAX_CHARS;
}

/** The centred square of a w x h picture. */
export function centreSquare(w: number, h: number) {
  const side = Math.min(w, h);
  return { originX: Math.floor((w - side) / 2), originY: Math.floor((h - side) / 2), width: side, height: side };
}
