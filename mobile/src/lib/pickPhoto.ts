/** Choosing the profile picture (lib/photo.ts has the rules). */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { centreSquare, isProfilePhoto, PHOTO_PREFIX, PHOTO_PX } from './photo';

/**
 * Opens the photo picker (phones let the player frame a square; the web picker can't, so the centre is used).
 * Resolves to a data URI, or null if the player closed the picker. Must be called straight from a tap (web).
 */
export async function pickProfilePhoto(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  let ctx = ImageManipulator.manipulate(a.uri);
  if (a.width > 0 && a.height > 0 && a.width !== a.height) ctx = ctx.crop(centreSquare(a.width, a.height));
  const ref = await ctx.resize({ width: PHOTO_PX, height: PHOTO_PX }).renderAsync();
  const out = await ref.saveAsync({ compress: 0.75, format: SaveFormat.JPEG, base64: true });
  if (!out.base64) throw new Error('The photo could not be read');
  const uri = PHOTO_PREFIX + out.base64;
  if (!isProfilePhoto(uri)) throw new Error('The photo could not be used');
  return uri;
}
