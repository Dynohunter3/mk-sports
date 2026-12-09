/**
 * The start-up animation's choreography ("kick-off"), worked out as plain numbers so it can be tested.
 *
 * Every moving part is an interpolation of ONE clock (milliseconds since the start), which runs as a single native
 * animation. Nothing can drift out of step when the JS thread is busy loading the app, and the ball's path is real
 * physics sampled every frame rather than a chain of timed steps.
 *
 * The story: the ball rolls in from the left along the swoosh, flicks up off its tip, drops onto the K where it sits
 * in the logo, and bounces to rest. On landing the floodlights come on, the logo flashes and sparks fly; then the
 * name comes in letter by letter.
 *
 * Coordinates are dp inside the 160 dp splash box (origin top left, y down); times are ms from the start.
 */

export const BOX = 160; // the system splash image size (app.json: expo-splash-screen imageWidth)
export const MARK = BOX * 0.9; // the mark inside it (scripts/render-brand.js: splash-icon scale 0.9)
const PAD = (BOX - MARK) / 2;
const UNIT = (0.78 * MARK) / 100; // one unit of the mark's inner drawing (translate(9 10) scale(0.78)) in dp

/** A point of branding/mark.svg's inner drawing, in dp inside the box. */
export const toBox = (x: number, y: number) => ({
  x: PAD + ((9 + 0.78 * x) * MARK) / 100,
  y: PAD + ((10 + 0.78 * y) * MARK) / 100,
});

export const BALL_R = 7.5 * UNIT; // the logo's ball: circle cx 104, cy 16, r 7.5
export const REST = toBox(104, 16);
export const LIFT = -30; // how far the logo rises to make room for the name

export const T_ROLL = 380; // off-screen left to the tip of the swoosh
const T_FLIGHT = 330; // off the tip, up and down onto the K
export const T_IMPACT = T_ROLL + T_FLIGHT;
const APEX = 44; // how far above its resting place the ball flies
const DRIFT = 11; // the flight bows out to the right, clear of the K's arm
const RESTITUTION = 0.45; // each bounce keeps this share of the speed
const STEP = 16; // one frame

export type Track = { inputRange: number[]; outputRange: number[] };
export type Easing = (u: number) => number;

export const linear: Easing = (u) => u;
export const outCubic: Easing = (u) => 1 - (1 - u) ** 3;
export const outQuad: Easing = (u) => 1 - (1 - u) ** 2;
export const inQuad: Easing = (u) => u * u;
export const inOutQuad: Easing = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

/** A keyframe track: [time, value] pairs, with optional eased segments sampled into extra frames. */
export function track(...parts: ([number, number] | [number, number, number, number, Easing])[]): Track {
  const points: [number, number][] = [];
  for (const p of parts) {
    if (p.length === 2) {
      points.push(p);
      continue;
    }
    const [t0, t1, v0, v1, ease] = p;
    const n = Math.max(2, Math.ceil((t1 - t0) / STEP));
    for (let i = 0; i <= n; i++) points.push([t0 + ((t1 - t0) * i) / n, v0 + (v1 - v0) * ease(i / n)]);
  }
  return fromPoints(points);
}

// sorted, strictly increasing times (native interpolation requires it); a repeated time keeps its last value
function fromPoints(points: [number, number][]): Track {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const inputRange: number[] = [];
  const outputRange: number[] = [];
  for (const [t, v] of sorted) {
    if (inputRange.length && t - inputRange[inputRange.length - 1] < 0.5) {
      outputRange[outputRange.length - 1] = round(v);
      continue;
    }
    inputRange.push(round(t));
    outputRange.push(round(v));
  }
  return { inputRange, outputRange };
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** The value of a track at time t, held flat before the first and after the last keyframe (as 'clamp' does). */
export function valueAt(tr: Track, t: number): number {
  const { inputRange: x, outputRange: y } = tr;
  if (t <= x[0]) return y[0];
  if (t >= x[x.length - 1]) return y[y.length - 1];
  let i = 1;
  while (x[i] < t) i++;
  return y[i - 1] + ((y[i] - y[i - 1]) * (t - x[i - 1])) / (x[i] - x[i - 1]);
}

/** A track delayed by `lag` ms (a ghost following the ball). */
export const lagged = (tr: Track, lag: number): Track => ({
  inputRange: tr.inputRange.map((t) => round(t + lag)),
  outputRange: tr.outputRange,
});

// the swoosh's upper edge, left to right: mark.svg's second curve, reversed
const SW = [toBox(2, 88), toBox(38, 94), toBox(76, 92), toBox(100, 76)];

function swooshAt(u: number) {
  const m = 1 - u;
  const [a, b, c, d] = SW;
  const x = m * m * m * a.x + 3 * m * m * u * b.x + 3 * m * u * u * c.x + u * u * u * d.x;
  const y = m * m * m * a.y + 3 * m * m * u * b.y + 3 * m * u * u * c.y + u * u * u * d.y;
  const tx = 3 * m * m * (b.x - a.x) + 6 * m * u * (c.x - b.x) + 3 * u * u * (d.x - c.x);
  const ty = 3 * m * m * (b.y - a.y) + 6 * m * u * (c.y - b.y) + 3 * u * u * (d.y - c.y);
  const len = Math.hypot(tx, ty);
  // the ball's centre sits one radius above the edge, along the upward normal
  return {
    x: x + (ty / len) * BALL_R,
    y: y - (tx / len) * BALL_R,
    tx: tx / len,
    ty: ty / len,
  };
}

export type IntroTimeline = {
  ballX: Track;
  ballY: Track;
  ballRot: Track; // degrees, clockwise
  ballSX: Track; // squash on landing
  ballSY: Track;
  ballWhite: Track; // the plain white logo ball taking over from the patterned one
  ghost: Track; // opacity of the motion trail
  ring: Track; // landing shockwave, 0..1
  ringFade: Track;
  flash: Track; // the logo lit up white
  pop: Track; // logo scale
  glow: Track;
  glowScale: Track;
  beamL: Track;
  beamR: Track;
  spark: Track; // 0..1, sparks flying out
  sparkFade: Track;
  lift: Track; // logo rise, dp
  letters: { opacity: Track; y: Track }[];
  tagline: Track;
  bounces: number[]; // when the ball lands each time
  start: { x: number; y: number };
  end: number; // when everything has finished
};

/** The whole choreography for a screen `screenWidth` dp wide, for a name of `letterCount` letters. */
export function introTimeline(screenWidth: number, letterCount = 8): IntroTimeline {
  // 1. the roll: in from off-screen along the line the swoosh starts on, then along the swoosh to its tip
  const curve: { x: number; y: number; s: number }[] = [];
  let s = 0;
  for (let i = 0; i <= 120; i++) {
    const p = swooshAt(i / 120);
    if (i) s += Math.hypot(p.x - curve[i - 1].x, p.y - curve[i - 1].y);
    curve.push({ x: p.x, y: p.y, s });
  }
  const first = swooshAt(0);
  const startX = -(screenWidth - BOX) / 2 - BALL_R - 8; // just off the left edge of the screen
  const lead = (first.x - startX) / first.tx;
  const start = { x: first.x - first.tx * lead, y: first.y - first.ty * lead };
  const total = lead + s;
  const at = (dist: number) => {
    if (dist <= lead) return { x: start.x + first.tx * dist, y: start.y + first.ty * dist };
    const d = dist - lead;
    let i = 1;
    while (i < curve.length - 1 && curve[i].s < d) i++;
    const a = curve[i - 1];
    const b = curve[i];
    const f = b.s === a.s ? 0 : (d - a.s) / (b.s - a.s);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  };
  // kicked in fast, slowing as it climbs the end of the swoosh
  const KEEP = 0.62;
  const rolled = (t: number) => {
    const u = Math.min(1, t / T_ROLL);
    return total * (KEEP * u + (1 - KEEP) * (1 - (1 - u) ** 2));
  };
  const endSpeed = (total * KEEP) / T_ROLL; // dp per ms at the tip

  // 2. the flight: a parabola from the tip up to the apex and down onto the K
  const tip = at(total);
  const apexY = REST.y - APEX;
  const rise = Math.sqrt(tip.y - apexY);
  const fall = Math.sqrt(REST.y - apexY);
  const g = (2 * (rise + fall) ** 2) / T_FLIGHT ** 2;
  const tRise = Math.sqrt((2 * (tip.y - apexY)) / g);
  const landing = g * (T_FLIGHT - tRise); // speed on landing

  // 3. bounces, each keeping RESTITUTION of the speed, until they are too small to see
  const bounces = [T_IMPACT];
  const hops: { t0: number; v: number; dur: number }[] = [];
  let v = landing * RESTITUTION;
  let t0 = T_IMPACT;
  while ((2 * v) / g >= 34) {
    const dur = (2 * v) / g;
    hops.push({ t0, v, dur });
    t0 += dur;
    bounces.push(t0);
    v *= RESTITUTION;
  }
  const settle = t0;

  const ballAt = (t: number) => {
    if (t <= T_ROLL) return at(rolled(t));
    if (t <= T_IMPACT) {
      const ft = t - T_ROLL;
      const u = ft / T_FLIGHT;
      return {
        x: tip.x + (REST.x - tip.x) * u + DRIFT * Math.sin(Math.PI * u),
        y: tip.y - g * tRise * ft + (g * ft * ft) / 2,
      };
    }
    const hop = hops.find((h) => t < h.t0 + h.dur);
    if (!hop) return { ...REST };
    const ht = t - hop.t0;
    return { x: REST.x, y: REST.y - hop.v * ht + (g * ht * ht) / 2 };
  };
  // squash on each landing, strongest on the first
  const squashAt = (t: number) => {
    let k = 0;
    bounces.forEach((b, i) => {
      const width = i === 0 ? 70 : 44;
      const d = Math.abs(t - b);
      if (d < width / 2) k = Math.max(k, (1 - d / (width / 2)) * 0.24 * RESTITUTION ** i);
    });
    return k;
  };

  // sampled every frame, and past the last landing until its squash has sprung back
  const times: number[] = [];
  for (let t = 0; t < settle + 48; t += STEP) times.push(t);
  times.push(...bounces, T_ROLL, settle + 48);
  const pts = [...new Set(times.map(round))].sort((a, b) => a - b);
  const xs: [number, number][] = [];
  const ys: [number, number][] = [];
  const sx: [number, number][] = [];
  const sy: [number, number][] = [];
  const rot: [number, number][] = [];
  let angle = 0;
  let last = 0;
  let prev = ballAt(0);
  for (const t of pts) {
    const p = ballAt(t);
    const k = squashAt(t);
    // rolling turns it by distance / radius; in the air it keeps spinning, slowing down
    if (t <= T_ROLL) angle += Math.hypot(p.x - prev.x, p.y - prev.y) / BALL_R;
    else {
      const spin = t <= T_IMPACT ? endSpeed / BALL_R : (endSpeed / BALL_R) * 0.25 * Math.max(0, 1 - (t - T_IMPACT) / (settle - T_IMPACT + 1));
      angle += spin * (t - last);
    }
    xs.push([t, p.x]);
    // a squashed ball keeps its bottom where it was
    ys.push([t, p.y + BALL_R * k]);
    sx.push([t, 1 + k * 0.8]);
    sy.push([t, 1 - k]);
    rot.push([t, (angle * 180) / Math.PI]);
    prev = p;
    last = t;
  }

  const I = T_IMPACT;
  const nameAt = I + 70;
  const STAGGER = 34;
  const letters = Array.from({ length: letterCount }, (_, i) => {
    const a = nameAt + i * STAGGER;
    return {
      opacity: track([a, a + 170, 0, 1, outCubic]),
      y: track([a, a + 190, 16, -2.5, outCubic], [a + 190, a + 290, -2.5, 0, inOutQuad]),
    };
  });
  const nameDone = nameAt + (letterCount - 1) * STAGGER + 290;
  const beam = (d: number) => track([I + d, 0], [I + d + 30, 0.95], [I + d + 60, 0.3], [I + d + 95, 1], [I + d + 95, I + d + 520, 1, 0.32, outCubic]);

  return {
    ballX: fromPoints(xs),
    ballY: fromPoints(ys),
    ballRot: fromPoints(rot),
    ballSX: fromPoints(sx),
    ballSY: fromPoints(sy),
    ballWhite: track([I, I + 140, 0, 1, linear]),
    ghost: track([0, 1], [I - 40, 1], [I, 0]),
    ring: track([I, I + 340, 0, 1, outQuad]),
    ringFade: track([I, 0], [I + 25, 0.9], [I + 25, I + 340, 0.9, 0, inQuad]),
    flash: track([I, 0], [I + 50, 0.85], [I + 50, I + 460, 0.85, 0, outCubic]),
    pop: track([I, 1], [I, I + 80, 1, 1.065, outCubic], [I + 80, I + 180, 1.065, 0.985, inOutQuad], [I + 180, I + 280, 0.985, 1, inOutQuad]),
    glow: track([I, 0], [I + 70, 1], [I + 70, I + 620, 1, 0.5, outCubic]),
    glowScale: track([I, I + 620, 0.6, 1.1, outCubic]),
    beamL: beam(0),
    beamR: beam(90),
    spark: track([I, I + 520, 0, 1, outCubic]),
    sparkFade: track([I, 0], [I + 40, 1], [I + 40, I + 520, 1, 0, linear]),
    lift: track([I + 30, I + 530, 0, LIFT, outCubic]),
    letters,
    tagline: track([I + 330, I + 600, 0, 1, outCubic]),
    bounces,
    start,
    end: Math.max(nameDone, I + 620, settle + 48),
  };
}
