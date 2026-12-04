/**
 * Team crests from the data source's image CDN, requested at the size they are drawn (small files) and cached
 * on disk; a crest that fails to load falls back to the team's colours and initials, so a slow network never
 * leaves a blank hole. Players are shown as a shirt in their team's colours.
 */
import { Image } from 'expo-image';
import { memo, useEffect, useState } from 'react';
import { PixelRatio, View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import { FONTS } from '@/theme/fonts';
import { alpha, luminance, mix, onColor, useTheme } from '@/theme/theme';

import { Text } from './ui';

export type CrestTeam = { code: string; color: string; logo?: string | null; name?: string };

/** ESPN's resizer: `/i/...png` at w x h pixels. */
export function sizedImage(url: string, px: number): string {
  const m = /^https:\/\/a\.espncdn\.com(\/i\/[^?#]+\.(?:png|jpg|jpeg))/i.exec(url);
  if (!m) return url;
  return `https://a.espncdn.com/combiner/i?img=${m[1]}&w=${px}&h=${px}`;
}

const pxFor = (size: number) => {
  const want = size * Math.min(3, PixelRatio.get());
  return [40, 64, 96, 128, 200].find((p) => p >= want) ?? 200;
};

function Initials({ team, size }: { team: CrestTeam; size: number }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: team.color, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.glassBorder }}>
      <Text style={{ fontSize: size * 0.34, fontWeight: '800', color: onColor(team.color) }} numberOfLines={1}>
        {team.code.slice(0, 3)}
      </Text>
    </View>
  );
}

/** The team's real crest, drawn on its own (no badge behind it). */
export const Crest = memo(function Crest({ team, size = 28 }: { team: CrestTeam; size?: number; plate?: boolean }) {
  const [stage, setStage] = useState(0); // 0 resized, 1 original, 2 initials
  useEffect(() => setStage(0), [team.logo]);
  if (!team.logo || stage >= 2) {
    return (
      <View accessibilityElementsHidden importantForAccessibility="no">
        <Initials team={team} size={size} />
      </View>
    );
  }
  const inner = size;
  const uri = stage === 0 ? sizedImage(team.logo, pxFor(inner)) : team.logo;
  const tried = stage;
  const img = (
    <Image
      source={{ uri }}
      style={{ width: inner, height: inner }}
      contentFit="contain"
      cachePolicy="disk"
      key={uri}
      recyclingKey={uri}
      transition={120}
      onError={() => setStage((s) => (s === tried ? s + 1 : s))} // one step per failed URL, even if the error fires twice
      accessibilityLabel={team.name ? `${team.name} crest` : undefined}
    />
  );
  return img;
});

/** A shirt in the kit's colours, with the number on it if given. */
export function KitShirt({ size, color, trim, number }: { size: number; color: string; trim: string; number: string | null }) {
  const ink = onColor(color);
  const d = 'M30 8 L42 4 Q50 12 58 4 L70 8 L92 26 L80 42 L72 36 L72 92 Q50 96 28 92 L28 36 L20 42 L8 26 Z';
  // gradient ids are document-wide: one per kit colour, or every shirt would take the first team's colour
  const gid = `shirt-${color.replace('#', '')}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <SvgGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={mix(color, '#FFFFFF', 0.18)} />
          <Stop offset="1" stopColor={mix(color, '#000000', 0.22)} />
        </SvgGradient>
      </Defs>
      <Path d={d} fill={`url(#${gid})`} stroke={alpha('#000000', 0.35)} strokeWidth={2} strokeLinejoin="round" />
      {/* sleeve cuffs and collar in the trim colour */}
      <Path d="M8 26 L20 42 L24 39 L12 23 Z M92 26 L80 42 L76 39 L88 23 Z" fill={trim} opacity={0.95} />
      <Path d="M42 4 Q50 12 58 4 L55 3 Q50 8 45 3 Z" fill={trim} />
      {number ? (
        <SvgText x={50} y={number.length > 1 ? 68 : 69} fontSize={number.length > 1 ? 34 : 38} fontFamily={FONTS.display} fill={ink} textAnchor="middle">
          {number}
        </SvgText>
      ) : null}
    </Svg>
  );
}

/**
 * A player: a shirt in the team's colours with the number on it. Player photos are no longer shown: only some
 * players had one, which made line-ups and squads look unfinished.
 */
export const PlayerShirt = memo(function PlayerShirt({ jersey, color, size = 44, trim }: { jersey: string | null; color: string; size?: number; trim?: string }) {
  const c = /^#[0-9a-f]{6}$/i.test(color) ? color : '#334155';
  // a trim that stands out from the shirt: white on dark kits, dark on light ones
  const edge = trim ?? (luminance(c) > 0.55 ? '#111827' : '#FFFFFF');
  return (
    <View accessibilityElementsHidden importantForAccessibility="no">
      <KitShirt size={size} color={c} trim={edge} number={jersey && /^\d{1,3}$/.test(jersey) ? jersey : null} />
    </View>
  );
});
