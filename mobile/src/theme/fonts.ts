/**
 * Type: Figtree (SIL Open Font License) for all of the app's text, in five weights, each imported from its own file.
 * Android can't pair a custom family with fontWeight, and a browser would fake the bold, so every weight is its own
 * family and `sansFace()` picks it (the Text component does this for every piece of text).
 *
 * Barlow Condensed (also OFL) stays for the MK SPORTS wordmark, the start-up animation and the home-screen widget
 * (whose own copies of the files are packaged by app.json); the widget's Configure screen previews it.
 */
import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { BarlowCondensed_800ExtraBold } from '@expo-google-fonts/barlow-condensed/800ExtraBold';
import { BarlowCondensed_800ExtraBold_Italic } from '@expo-google-fonts/barlow-condensed/800ExtraBold_Italic';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold';

export const FONT_FILES = {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_800ExtraBold,
  BarlowCondensed_600SemiBold,
  BarlowCondensed_800ExtraBold,
  BarlowCondensed_800ExtraBold_Italic,
};

export { calmWeight, SANS, sansFace } from '@/lib/faces';

/** The wordmark's condensed sports face (and the widget's). */
export const FONTS = {
  display: 'BarlowCondensed_800ExtraBold',
  displayItalic: 'BarlowCondensed_800ExtraBold_Italic',
  displaySemi: 'BarlowCondensed_600SemiBold',
};
