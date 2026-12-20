/** The app's text face (Figtree) in each weight; kept apart from theme/fonts, which loads the font files, so tests can use it. */
export const SANS = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  heavy: 'Figtree_800ExtraBold',
} as const;

type Weight = string | number | undefined | null;

/** The Figtree file for a font weight. */
export function sansFace(weight: Weight): string {
  const w = weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : Number(weight) || 400;
  if (w >= 800) return SANS.heavy;
  if (w >= 700) return SANS.bold;
  if (w >= 600) return SANS.semibold;
  if (w >= 500) return SANS.medium;
  return SANS.regular;
}

/**
 * A weight written into a component's style, one step lighter and never above bold: the screens were written for a
 * heavier face, where 800 and 900 were everyday emphasis; in Figtree they read as shouting ("everything is bold").
 * Only the big variants (hero) use ExtraBold.
 */
export function calmWeight(weight: Weight): number {
  const w = weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : Number(weight) || 400;
  if (w >= 800) return 700;
  if (w >= 700) return 600;
  return w;
}
