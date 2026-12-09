/**
 * The short "kick-off" animation between the system splash screen and the app (about 1.3 s, once per cold start).
 *
 * Its first frame is the system splash exactly: the same navy, and the MK mark without its ball at the same size
 * (a 160 dp image, branding/mark.svg drawn at 90% in it) in the centre of the screen, so taking over from the system
 * splash is invisible. Then a football rolls in along the swoosh, flicks up off its tip and drops onto the K, where
 * it becomes the logo's white ball; as it lands the floodlights come on, the logo flashes and sparks fly, and the
 * name comes in letter by letter. The choreography is in lib/introTimeline.ts: every moving part is driven by one
 * clock running as a single native animation, so nothing drifts out of step while the app loads.
 *
 * It waits for saved settings and fonts before moving (the frame is still the splash, so the wait doesn't show),
 * and leaves as soon as the app is ready and the animation has played: the logo and name fade first, then the navy,
 * so nothing is left floating over the app. With animations turned off in Settings, or the phone's reduce-motion
 * setting on, the ball simply appears and the intro fades out.
 */
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient as SvgGradient, Path, Polygon, RadialGradient, Stop } from 'react-native-svg';

import { BALL_R, BOX, introTimeline, type IntroTimeline, lagged, LIFT, MARK, REST, type Track } from '@/lib/introTimeline';
import { FONTS } from '@/theme/fonts';
import { BRAND } from '@/theme/theme';

const native = Platform.OS !== 'web';
const PAD = (BOX - MARK) / 2;
const NAME = ['M', 'K', ' ', 'S', 'P', 'O', 'R', 'T', 'S'];
const LETTERS = NAME.filter((c) => c !== ' ');
const LIGHT = '#EAF8FF';

/**
 * Hides whatever is showing before the app draws: the system splash on a phone, the static logo in index.html on
 * the web. Called by the intro once its identical first frame is on screen, and as a fallback by the root layout and
 * the error screen.
 */
export function hideSplash() {
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') document.getElementById('mk-splash')?.remove();
    return;
  }
  SplashScreen.hideAsync().catch(() => undefined);
}

// sparks thrown up from the landing: direction (degrees, 0 = right, -90 = up), distance (dp), size, colour
const SPARKS: [number, number, number, string][] = [
  [-172, 40, 5, BRAND.green],
  [-150, 52, 4, '#FFFFFF'],
  [-128, 60, 6, BRAND.cyan],
  [-106, 54, 4, '#FFFFFF'],
  [-86, 64, 5, BRAND.green],
  [-64, 56, 4, BRAND.cyan],
  [-42, 50, 6, '#FFFFFF'],
  [-20, 44, 4, BRAND.green],
  [4, 34, 5, BRAND.cyan],
];

function Mark({ fill }: { fill?: string }) {
  const paint = fill ?? 'url(#introMk)';
  return (
    <Svg width={MARK} height={MARK} viewBox="0 0 100 100">
      {fill ? null : (
        <Defs>
          <SvgGradient id="introMk" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={BRAND.green} />
            <Stop offset="1" stopColor={BRAND.cyan} />
          </SvgGradient>
        </Defs>
      )}
      <G transform="translate(9 10) scale(0.78)">
        <G transform="translate(13 0) skewX(-10)" fill={paint}>
          <Path d="M8 74 L8 28 L19.5 28 L30 45 L40.5 28 L52 28 L52 74 L41 74 L41 47.5 L30 64 L19 47.5 L19 74 Z" />
          <Path d="M58 74 L58 28 L69 28 L69 46 L81 28 L94 28 L77.5 51 L95 74 L82 74 L69 56.5 L69 74 Z" />
        </G>
        <Path d="M2 88 C 34 99, 72 96, 100 76 C 76 92, 38 94, 2 88 Z" fill={paint} />
      </G>
    </Svg>
  );
}

const pentagon = (cx: number, cy: number, r: number, rot: number) =>
  Array.from({ length: 5 }, (_, i) => {
    const a = ((rot + i * 72) * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');

/** A classic black-and-white football: a pentagon in the middle, seams out to five more around the edge. */
function Football() {
  const size = BALL_R * 2;
  return (
    <Svg width={size} height={size} viewBox="-10 -10 20 20">
      <Defs>
        <RadialGradient id="introBallShade" cx="-3" cy="-4" r="16" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#C9D3E0" />
        </RadialGradient>
        <ClipPath id="introBallClip">
          <Circle r={9.6} />
        </ClipPath>
      </Defs>
      <Circle r={10} fill="url(#introBallShade)" />
      <G clipPath="url(#introBallClip)" fill="#141B2D" stroke="#141B2D" strokeWidth={0.9} strokeLinejoin="round">
        <Polygon points={pentagon(0, 0, 3.7, -90)} />
        {[0, 1, 2, 3, 4].map((k) => {
          const a = ((-90 + k * 72) * Math.PI) / 180;
          const c = Math.cos(a);
          const s = Math.sin(a);
          return (
            <G key={k}>
              <Path d={`M${(3.7 * c).toFixed(2)} ${(3.7 * s).toFixed(2)} L${(7 * c).toFixed(2)} ${(7 * s).toFixed(2)}`} fill="none" />
              <Polygon points={pentagon(10.6 * c, 10.6 * s, 3.6, -90 + k * 72 + 180)} />
            </G>
          );
        })}
      </G>
    </Svg>
  );
}

/** One floodlight: a flare at the lamp and a soft beam reaching past the logo. */
function Beam({ id, from, to }: { id: string; from: { x: number; y: number }; to: { x: number; y: number } }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) * 1.35;
  const ux = dx / Math.hypot(dx, dy);
  const uy = dy / Math.hypot(dx, dy);
  const end = { x: from.x + ux * len, y: from.y + uy * len };
  const cone = (spread: number) => {
    const w = len * Math.tan((spread * Math.PI) / 180);
    const p = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;
    return [
      p(from.x - uy * 2, from.y + ux * 2),
      p(end.x - uy * w, end.y + ux * w),
      p(end.x + uy * w, end.y - ux * w),
      p(from.x + uy * 2, from.y - ux * 2),
    ].join(' ');
  };
  return (
    <>
      <Defs>
        <SvgGradient id={`${id}w`} gradientUnits="userSpaceOnUse" x1={from.x} y1={from.y} x2={end.x} y2={end.y}>
          <Stop offset="0" stopColor={LIGHT} stopOpacity={0.4} />
          <Stop offset="0.6" stopColor={LIGHT} stopOpacity={0.08} />
          <Stop offset="1" stopColor={LIGHT} stopOpacity={0} />
        </SvgGradient>
        <SvgGradient id={`${id}n`} gradientUnits="userSpaceOnUse" x1={from.x} y1={from.y} x2={end.x} y2={end.y}>
          <Stop offset="0" stopColor={LIGHT} stopOpacity={0.55} />
          <Stop offset="0.65" stopColor={LIGHT} stopOpacity={0.1} />
          <Stop offset="1" stopColor={LIGHT} stopOpacity={0} />
        </SvgGradient>
        <RadialGradient id={`${id}f`} cx={from.x} cy={from.y} r={34} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.95} />
          <Stop offset="0.3" stopColor={LIGHT} stopOpacity={0.45} />
          <Stop offset="1" stopColor={LIGHT} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Polygon points={cone(15)} fill={`url(#${id}w)`} />
      <Polygon points={cone(6)} fill={`url(#${id}n)`} />
      <Circle cx={from.x} cy={from.y} r={34} fill={`url(#${id}f)`} />
      <Ellipse cx={from.x} cy={from.y} rx={30} ry={1.4} fill="#FFFFFF" opacity={0.6} />
      <Circle cx={from.x} cy={from.y} r={4} fill="#FFFFFF" />
    </>
  );
}

export function IntroSplash({ start, ready, animate, onDone }: { start: boolean; ready: boolean; animate: boolean; onDone: () => void }) {
  const screen = useWindowDimensions();
  const [size, setSize] = useState({
    width: screen.width,
    height: screen.height,
  });
  const clock = useRef(new Animated.Value(0)).current; // ms since the start of the animation
  const out = useRef(new Animated.Value(0)).current; // 0..1 exit
  const [played, setPlayed] = useState(false);
  const [mode, setMode] = useState<'wait' | 'full' | 'still'>('wait');
  const leaving = useRef(false);
  const hidden = useRef(false);
  // worked out once: the ball's way in depends on the screen width, and must not change halfway through
  const [tl] = useState(() => introTimeline(screen.width, LETTERS.length));
  // every animated value is made once; the intro re-renders often while the app loads underneath it
  const a = useMemo(() => motion(clock, out, tl), [clock, out, tl]);

  // decide once settings are known: the full intro, or a plain fade for reduced motion
  useEffect(() => {
    if (!start || mode !== 'wait') return;
    let alive = true;
    (async () => {
      const reduce = await AccessibilityInfo.isReduceMotionEnabled?.().catch(() => false);
      if (alive) setMode(animate && !reduce ? 'full' : 'still');
    })();
    return () => {
      alive = false;
    };
  }, [start, animate, mode]);

  useEffect(() => {
    if (mode === 'still') {
      setPlayed(true);
      return;
    }
    if (mode !== 'full') return;
    Animated.timing(clock, {
      toValue: tl.end,
      duration: tl.end,
      easing: Easing.linear,
      useNativeDriver: native,
    }).start(({ finished }) => finished && setPlayed(true));
    // in case the end is never reported (a web tab in the background gets no animation frames)
    const id = setTimeout(() => setPlayed(true), tl.end + 600);
    return () => clearTimeout(id);
  }, [mode, clock, tl]);

  // leave once the animation has played and the app underneath is ready
  useEffect(() => {
    if (!played || !ready || leaving.current) return;
    leaving.current = true;
    Animated.timing(out, {
      toValue: 1,
      duration: mode === 'full' ? 380 : 240,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: native,
    }).start(() => onDone());
  }, [played, ready, mode, out, onDone]);

  // the floodlights hang high on either side and aim at where the logo ends up
  const centre = { x: size.width / 2, y: size.height / 2 + LIFT };
  const reach = Math.min(size.width * 0.42, 210);
  const lampY = Math.max(36, centre.y - 300);

  return (
    <View
      pointerEvents={played && ready ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, styles.root]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width && height && (width !== size.width || height !== size.height)) setSize({ width, height });
        if (hidden.current) return;
        hidden.current = true;
        // whatever showed before the app (the system splash, or the web page's static logo) is hidden once this
        // identical frame has been drawn (two frames after layout), so a slow phone never shows a blank screen
        requestAnimationFrame(() => requestAnimationFrame(hideSplash));
      }}
      accessible
      accessibilityLabel="MK Sports"
    >
      {/* leaving: the logo and name fade first, then the navy, so nothing is left floating over the app */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.ink, { opacity: a.inkOpacity }]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: a.contentOpacity, transform: [{ scale: a.contentScale }] }]}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: a.beamL }]}>
          <Svg width={size.width} height={size.height}>
            <Beam id="introBeamL" from={{ x: centre.x - reach, y: lampY }} to={centre} />
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: a.beamR }]}>
          <Svg width={size.width} height={size.height}>
            <Beam id="introBeamR" from={{ x: centre.x + reach, y: lampY }} to={centre} />
          </Svg>
        </Animated.View>
        <View style={styles.centre}>
          <View style={styles.slot}>
            <Animated.View style={[styles.stage, { transform: [{ translateY: a.lift }, { scale: a.pop }] }]}>
              <Animated.View style={[styles.glow, { opacity: a.glow, transform: [{ scale: a.glowScale }] }]}>
                <Svg width={GLOW} height={GLOW}>
                  <Defs>
                    <RadialGradient id="introGlow" cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} gradientUnits="userSpaceOnUse">
                      <Stop offset="0" stopColor={BRAND.green} stopOpacity={0.34} />
                      <Stop offset="0.45" stopColor={BRAND.cyan} stopOpacity={0.12} />
                      <Stop offset="1" stopColor={BRAND.cyan} stopOpacity={0} />
                    </RadialGradient>
                  </Defs>
                  <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#introGlow)" />
                </Svg>
              </Animated.View>
              <View style={styles.mark}>
                <Mark />
              </View>
              <Animated.View style={[styles.mark, { opacity: a.flash }]}>
                <Mark fill="#FFFFFF" />
              </Animated.View>
              <Animated.View
                style={[
                  styles.ring,
                  {
                    opacity: a.ringOpacity,
                    transform: [{ scale: a.ringScale }],
                  },
                ]}
              />
              {a.sparks.map((s, i) => (
                <Animated.View key={i} style={s} />
              ))}
              {a.ghosts.map((s, i) => (
                <Animated.View key={i} style={s} />
              ))}
              {mode === 'still' ? (
                // reduced motion: the ball is simply in its place
                <View
                  style={[
                    styles.ball,
                    {
                      transform: [{ translateX: REST.x }, { translateY: REST.y }],
                    },
                  ]}
                >
                  <View style={styles.white} />
                </View>
              ) : (
                <Animated.View
                  style={[
                    styles.ball,
                    {
                      transform: [{ translateX: a.ballX }, { translateY: a.ballY }, { scaleX: a.ballSX }, { scaleY: a.ballSY }],
                    },
                  ]}
                >
                  {/* rolling turns the pattern; the squash above stays upright */}
                  <Animated.View style={{ transform: [{ rotate: a.ballRot }] }}>
                    <Football />
                  </Animated.View>
                  <Animated.View style={[styles.white, { opacity: a.ballWhite }]} />
                </Animated.View>
              )}
            </Animated.View>
            <View style={styles.name}>
              <View style={styles.letters}>
                {NAME.map((c, i) =>
                  c === ' ' ? (
                    <View key={i} style={styles.space} />
                  ) : (
                    <Animated.Text
                      key={i}
                      style={[styles.letter, i > 2 && { color: BRAND.green }, a.letters[NAME.slice(0, i).filter((x) => x !== ' ').length]]}
                    >
                      {c}
                    </Animated.Text>
                  ),
                )}
              </View>
              <Animated.View style={a.tagline}>
                <Text style={styles.tag}>Scores · Predictions · Play</Text>
              </Animated.View>
            </View>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

/** Every animated value of the intro, made from the one clock (and the exit). */
function motion(clock: Animated.Value, out: Animated.Value, tl: IntroTimeline) {
  const at = (tr: Track) => clock.interpolate({ ...tr, extrapolate: 'clamp' });
  const spark = at(tl.spark);
  const sparkFade = at(tl.sparkFade);
  const ghost = at(tl.ghost);
  return {
    inkOpacity: out.interpolate({
      inputRange: [0, 0.35, 1],
      outputRange: [1, 1, 0],
    }),
    contentOpacity: out.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [1, 0, 0],
    }),
    contentScale: out.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0.96],
    }),
    beamL: at(tl.beamL),
    beamR: at(tl.beamR),
    lift: at(tl.lift),
    pop: at(tl.pop),
    glow: at(tl.glow),
    glowScale: at(tl.glowScale),
    flash: at(tl.flash),
    ringOpacity: at(tl.ringFade),
    ringScale: at(tl.ring).interpolate({ inputRange: [0, 1], outputRange: [0.3, 2.7] }),
    ballX: at(tl.ballX),
    ballY: at(tl.ballY),
    ballSX: at(tl.ballSX),
    ballSY: at(tl.ballSY),
    ballRot: clock.interpolate({
      inputRange: tl.ballRot.inputRange,
      outputRange: tl.ballRot.outputRange.map((v) => `${v}deg`),
      extrapolate: 'clamp',
    }),
    ballWhite: at(tl.ballWhite),
    // a faint trail: copies of the ball a moment behind it
    ghosts: [
      [48, 0.12],
      [24, 0.24],
    ].map(([lag, strength]) => ({
      ...styles.white,
      left: -BALL_R,
      top: -BALL_R,
      opacity: Animated.multiply(ghost, strength),
      transform: [{ translateX: at(lagged(tl.ballX, lag)) }, { translateY: at(lagged(tl.ballY, lag)) }, { scale: 1 - lag / 200 }],
    })),
    sparks: SPARKS.map(([angle, dist, dot, colour]) => {
      const r = (angle * Math.PI) / 180;
      return {
        position: 'absolute' as const,
        left: REST.x - dot / 2,
        top: REST.y + BALL_R * 0.5 - dot / 2,
        width: dot,
        height: dot,
        borderRadius: dot / 2,
        backgroundColor: colour,
        opacity: sparkFade,
        transform: [
          {
            translateX: spark.interpolate({
              inputRange: [0, 1],
              outputRange: [0, Math.cos(r) * dist],
            }),
          },
          {
            translateY: spark.interpolate({
              inputRange: [0, 1],
              outputRange: [0, Math.sin(r) * dist],
            }),
          },
          {
            scale: spark.interpolate({
              inputRange: [0, 1],
              outputRange: [1, 0.35],
            }),
          },
        ],
      };
    }),
    letters: tl.letters.map((l) => ({
      opacity: at(l.opacity),
      transform: [{ translateY: at(l.y) }],
    })),
    tagline: (() => {
      const v = at(tl.tagline);
      return {
        opacity: v,
        transform: [
          {
            translateY: v.interpolate({
              inputRange: [0, 1],
              outputRange: [6, 0],
            }),
          },
        ],
      };
    })(),
  };
}

const GLOW = 320;

const styles = StyleSheet.create({
  // overflow hidden: the ball starts off-screen and the name block is wider than a narrow phone; clipped to the
  // screen, neither can make the page scroll
  root: { zIndex: 1000, elevation: 1000, overflow: 'hidden' },
  ink: { backgroundColor: BRAND.ink },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  slot: { width: BOX, height: BOX },
  stage: { position: 'absolute', left: 0, top: 0, width: BOX, height: BOX },
  mark: {
    position: 'absolute',
    left: PAD,
    top: PAD,
    width: MARK,
    height: MARK,
  },
  glow: {
    position: 'absolute',
    left: BOX / 2 - GLOW / 2,
    top: BOX / 2 - GLOW / 2,
    width: GLOW,
    height: GLOW,
  },
  ring: {
    position: 'absolute',
    left: REST.x - 32,
    top: REST.y - 32,
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  ball: {
    position: 'absolute',
    left: -BALL_R,
    top: -BALL_R,
    width: BALL_R * 2,
    height: BALL_R * 2,
  },
  white: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: BALL_R * 2,
    height: BALL_R * 2,
    borderRadius: BALL_R,
    backgroundColor: '#FFFFFF',
  },
  space: { width: 12 },
  name: {
    position: 'absolute',
    top: BOX + LIFT - 18,
    left: -120,
    width: BOX + 240,
    alignItems: 'center',
  },
  letters: { flexDirection: 'row', alignItems: 'flex-end' },
  letter: {
    fontFamily: FONTS.display,
    fontSize: 34,
    marginHorizontal: 2.5,
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  tag: {
    marginTop: 4,
    fontSize: 12,
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    color: 'rgba(238,243,250,0.6)',
    fontWeight: '600',
  },
});
