/**
 * The "My team" home-screen widget (react-native-android-widget primitives, not React Native views: Android
 * LinearLayouts, so children are only as big as their content unless they have flex or match_parent).
 *
 * A card in your team's colour with soft glows (an SVG drawn at the widget's size), the two crests on white
 * discs, the score or kick-off time in the app's display face, and a footer: the AI's call and the last result
 * before a match, a progress line during it. Tapping opens the match; the clock in the corner refreshes.
 */
import { FlexWidget, ImageWidget, OverlapWidget, SvgWidget, TextWidget } from 'react-native-android-widget';

import { forWhiteText, mix, onColor } from '@/theme/color';

import { backdropSvg, BRAND, INK, LIVE, progressSvg, type WidgetSize } from './art';
import type { Result, WidgetMatch, WidgetState, WidgetTeam } from './data';

export type { WidgetSize };

type Hex = `#${string}`;
const WHITE: Hex = '#FFFFFF';
const DIM: Hex = '#FFFFFFB8';
const FAINT: Hex = '#FFFFFF80';
const VIOLET: Hex = '#6D3FE0';
// bundled into the APK's assets by the widget plugin (app.json); Android falls back to the system font without them
const DISPLAY = 'BarlowCondensed_800ExtraBold';
const SEMI = 'BarlowCondensed_600SemiBold';
const RESULT: Record<Result, Hex> = { W: '#16A34A', D: '#64748B', L: '#DC2626' };

const REFRESH_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24"><path fill="#FFFFFF" fill-opacity="0.75" d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>`;

function Crest({ t, size }: { t: WidgetTeam; size: number }) {
  return (
    <FlexWidget style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.logo ? WHITE : (t.color as Hex), alignItems: 'center', justifyContent: 'center' }}>
      {t.logo ? (
        <ImageWidget image={t.logo as `https:${string}`} imageWidth={Math.round(size * 0.7)} imageHeight={Math.round(size * 0.7)} />
      ) : (
        <TextWidget text={t.code} style={{ fontSize: size * 0.3, fontFamily: DISPLAY, color: onColor(t.color) as Hex }} />
      )}
    </FlexWidget>
  );
}

function Side({ t, crest, tall }: { t: WidgetTeam; crest: number; tall: boolean }) {
  return (
    // width 0 + flex: both sides get the same width (with wrap_content, Android shares out only the space left
    // after each name, and a long name would push the score off centre)
    <FlexWidget style={{ width: 0, flex: 1, flexDirection: 'column', alignItems: 'center' }}>
      <Crest t={t} size={crest} />
      <TextWidget text={(t.name || t.code).toUpperCase()} maxLines={1} truncate="END" style={{ fontSize: tall ? 17 : 15, fontFamily: DISPLAY, letterSpacing: 0.4, color: t.fav ? WHITE : DIM, marginTop: tall ? 6 : 5 }} />
      {/* your team: a short brand-green line under the name */}
      <FlexWidget style={{ width: 18, height: 3, borderRadius: 2, marginTop: 2, backgroundColor: t.fav ? BRAND : '#00000000' }} />
    </FlexWidget>
  );
}

function Pill({ text, bg, color = WHITE, dot }: { text: string; bg: Hex; color?: Hex; dot?: boolean }) {
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: bg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
      {dot ? <FlexWidget style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: WHITE, marginRight: 5 }} /> : null}
      <TextWidget text={text} maxLines={1} style={{ fontSize: 12, fontFamily: SEMI, letterSpacing: 0.8, color }} />
    </FlexWidget>
  );
}

function ResultChip({ r }: { r: Result }) {
  return (
    <FlexWidget style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: RESULT[r], alignItems: 'center', justifyContent: 'center' }}>
      <TextWidget text={r} style={{ fontSize: 12, fontFamily: DISPLAY, color: WHITE }} />
    </FlexWidget>
  );
}

function Refresh({ updated }: { updated: string }) {
  return (
    <FlexWidget clickAction="REFRESH" style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingVertical: 2 }}>
      <SvgWidget svg={REFRESH_ICON} style={{ width: 12, height: 12 }} />
      <TextWidget text={updated} style={{ fontSize: 11, color: FAINT, marginLeft: 4 }} />
    </FlexWidget>
  );
}

function Centre({ s, roomy, tall }: { s: WidgetMatch; roomy: boolean; tall: boolean }) {
  if (s.kind === 'next') {
    return (
      <FlexWidget style={{ flexDirection: 'column', alignItems: 'center', paddingHorizontal: 6 }}>
        <TextWidget text={s.when.toUpperCase()} maxLines={1} style={{ fontSize: tall ? 13 : 12, fontFamily: SEMI, letterSpacing: 1, color: DIM }} />
        <TextWidget text={s.time ?? 'TBC'} style={{ fontSize: tall ? 42 : roomy ? 34 : 28, fontFamily: DISPLAY, color: WHITE }} />
      </FlexWidget>
    );
  }
  return (
    <FlexWidget style={{ flexDirection: 'column', alignItems: 'center', paddingHorizontal: 6 }}>
      <TextWidget text={`${s.home.score ?? 0}–${s.away.score ?? 0}`} style={{ fontSize: tall ? 48 : roomy ? 40 : 32, fontFamily: DISPLAY, color: WHITE }} />
      {s.kind === 'live' && s.progress !== null ? <SvgWidget svg={progressSvg(s.progress)} style={{ width: 96, height: 10, marginTop: 2 }} /> : null}
    </FlexWidget>
  );
}

function Footer({ s, wide }: { s: WidgetMatch; wide: boolean }) {
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
      {s.kind === 'next' && s.ai ? <Pill text={`AI  ${s.ai.text} · ${s.ai.pct}%`} bg={VIOLET} /> : null}
      {s.kind === 'next' && s.last && (wide || !s.ai) ? (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginLeft: s.ai ? 8 : 0 }}>
          {s.last.result ? <ResultChip r={s.last.result} /> : null}
          <TextWidget text={s.last.text} maxLines={1} style={{ fontSize: 12, color: DIM, marginLeft: s.last.result ? 5 : 0 }} />
        </FlexWidget>
      ) : null}
      {s.kind !== 'next' ? <TextWidget text={s.kind === 'live' ? 'Live match centre ›' : 'Match report ›'} style={{ fontSize: 12, color: DIM }} /> : null}
      <FlexWidget style={{ flex: 1 }} />
      <Refresh updated={s.updated} />
    </FlexWidget>
  );
}

function Card({ color, size, accent, mark, click, children }: { color: string; size: WidgetSize | null; accent?: string; mark?: boolean; click: { clickAction: string; clickActionData?: Record<string, unknown> }; children: any }) {
  const content = (
    <FlexWidget {...click} style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, ...(size ? {} : { backgroundGradient: { from: forWhiteText(mix(color, '#000000', 0.2), 4.5) as Hex, to: INK, orientation: 'TL_BR' as const }, borderRadius: 24 }) }}>
      {children}
    </FlexWidget>
  );
  if (!size) return content;
  return (
    <OverlapWidget style={{ width: 'match_parent', height: 'match_parent' }}>
      <SvgWidget svg={backdropSvg(color, size, accent, mark)} style={{ width: Math.round(size.width), height: Math.round(size.height) }} />
      {content}
    </OverlapWidget>
  );
}

export function MyTeamWidget({ s, size = null }: { s: WidgetState; size?: WidgetSize | null }) {
  const roomy = !size || size.height >= 140;
  // a big widget (4×2 on a large phone is about 400×210 dp): larger crests and time instead of empty space
  const tall = !!size && size.height >= 180;
  const crest = tall ? 58 : roomy ? 46 : 36;
  const wide = !size || size.width >= 300;
  if (s.kind === 'none') {
    const msg =
      s.reason === 'no_team' ? 'Choose your team to see its live score and next match here.' : s.reason === 'unsupported' ? "Your team's matches can't be shown here yet." : "Couldn't load your team's matches.";
    const action = s.reason === 'offline' ? 'Tap to try again' : s.reason === 'no_team' ? 'Choose your team' : 'Open MK Sports';
    return (
      <Card color="#2A1B78" size={size} mark click={s.reason === 'offline' ? { clickAction: 'REFRESH' } : { clickAction: 'OPEN_APP' }}>
        <TextWidget text="MK SPORTS" style={{ fontSize: roomy ? 22 : 18, fontFamily: DISPLAY, letterSpacing: 1, color: BRAND }} />
        <TextWidget text={msg} maxLines={roomy ? 3 : 2} style={{ fontSize: 13, color: WHITE, marginTop: 4, marginRight: 40 }} />
        <FlexWidget style={{ flex: 1 }} />
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pill text={action.toUpperCase()} bg={BRAND} color={INK} />
          {s.reason === 'offline' ? <Refresh updated={s.updated} /> : null}
        </FlexWidget>
      </Card>
    );
  }
  const live = s.kind === 'live';
  const fav = s.home.fav ? s.home : s.away.fav ? s.away : s.home;
  const status = live ? <Pill text={`LIVE ${s.when}`} bg={LIVE} dot /> : s.kind === 'last' ? <Pill text="FULL TIME" bg="#FFFFFF2E" /> : <Pill text="NEXT MATCH" bg="#FFFFFF2E" />;
  return (
    <Card color={fav.color} size={size} accent={live ? LIVE : BRAND} click={{ clickAction: 'OPEN_URI', clickActionData: { uri: `mksports://match/${s.matchId}` } }}>
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
        <TextWidget text={s.competition.toUpperCase()} maxLines={1} truncate="END" style={{ fontSize: 13, fontFamily: SEMI, letterSpacing: 1, color: DIM }} />
        <FlexWidget style={{ flex: 1 }} />
        {s.kind === 'last' && s.result ? (
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
            <ResultChip r={s.result} />
            <FlexWidget style={{ width: 6, height: 1 }} />
            {status}
          </FlexWidget>
        ) : (
          status
        )}
      </FlexWidget>
      <FlexWidget style={{ width: 'match_parent', flex: 1, flexDirection: 'row', alignItems: 'center' }}>
        <Side t={s.home} crest={crest} tall={tall} />
        <Centre s={s} roomy={roomy} tall={tall} />
        <Side t={s.away} crest={crest} tall={tall} />
      </FlexWidget>
      {roomy ? <Footer s={s} wide={wide} /> : null}
    </Card>
  );
}
