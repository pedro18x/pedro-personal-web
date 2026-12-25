/**
 * The wind in the picture the five cards make. The print stays exactly as
 * drawn: the shader only reads it a little to one side (as on the pack's
 * front, lib/pack/print-wind.ts), so the palms bend, the grass gives, the
 * water runs, the boat leans and the lamp swings. A small map printed from
 * the same drawing says how far each point gives (red), how much it flutters
 * (green) and where the water is (blue).
 *
 * The wind is the kite's: it blows to the side the kite is on, and what the
 * kite passes answers it. Whoever leads the kite is the wind.
 *
 * Everything is in the drawing's own units, y down, the horizon at 432: the
 * middle card is 560 by 782 of them with its left edge at 1120.
 */
import * as THREE from "three";
import { HAND, createKite, loopKite, stepKite, type Kite, type Sky } from "./kite";
import { COAST_WIND } from "./tunables";

export interface Point {
  x: number;
  y: number;
}

/** Where the middle card's print starts, and the hands that hold the string in it. */
export const FIGURE = { x: 1120, hand: { x: 201.67, y: 407.19 } };
/** How far apart the springs stand along the drawing. */
const STEP = 560;
const SPRINGS = 6;

export const coastUniforms = {
  /** 0 as printed, 1 with all its wind. */
  uCoast: { value: 0 },
  uCoastTime: { value: 0 },
  /** How far the wind bends things at each spring along the drawing, left to right negative to positive. */
  uCoastBend: { value: new Array<number>(SPRINGS).fill(0) },
  uCoastMap: { value: null as THREE.Texture | null },
  /** The boat: its foot (x, y), its lean (radians) and how high it rides. */
  uCoastBoat: { value: new THREE.Vector4(0, -9999, 0, 0) },
  /** The hanging lamp: where its cord is fixed (x, y), its swing (radians), its size. */
  uCoastLamp: { value: new THREE.Vector4(0, -9999, 0, 1) },
  /** The lighthouse: its lamp (x, y), how bright it burns past the print, its size. */
  uCoastBeacon: { value: new THREE.Vector4(0, -9999, 0, 1) },
  /** How far in from a card's edge its picture starts. */
  uCoastInset: { value: 8 },
};

/** Where each thing is in the two cuts of the drawing. */
const SCENE = {
  wide: { boat: [1915, 540, 1], lamp: [2620, 204, 1], beacon: [819, 230, 1], inset: 8 },
  tall: { boat: [1813, 596, 1.19], lamp: [1752, 783, 1.01], beacon: [938, 238, 1.36], inset: 5 },
} as const;

/** The corner of a card's print in the drawing. */
export function tileCorner(i: number, tall: boolean, out: THREE.Vector2): THREE.Vector2 {
  if (!tall) return out.set(i * STEP, 0);
  if (i === 2) return out.set(FIGURE.x, 0);
  return out.set(840 + (i > 2 ? STEP : 0), i === 1 || i === 4 ? 391 : -391);
}

/** The kite of the Interests card flies here too, at the picture's size. */
const SCALE = 1.58;
export const toKite = (x: number, y: number): Point => ({
  x: (x - FIGURE.hand.x) / SCALE + HAND.x,
  y: (y - FIGURE.hand.y) / SCALE + HAND.y,
});
export const fromKite = (p: Point, out: Point): Point => {
  out.x = (p.x - HAND.x) * SCALE + FIGURE.hand.x;
  out.y = (p.y - HAND.y) * SCALE + FIGURE.hand.y;
  return out;
};
const skyOf = (home: Point, from: Point, to: Point, top: number): Sky => ({
  home,
  x0: from.x,
  x1: to.x,
  y0: from.y,
  y1: to.y,
  top,
  pace: 1.7,
  wide: true,
});
/** The whole sky of each cut, in the middle card's units. */
const SKY = {
  // Clear of the boat: the tail streams to the right of the kite and hangs to the mast's height.
  wide: skyOf(toKite(630, 128), toKite(-1060, 85), toKite(1620, 345), toKite(0, 70).y),
  tall: skyOf(toKite(538, -176), toKite(-215, -310), toKite(775, 335), toKite(0, -320).y),
};
export const coastKite = (tall: boolean): Kite => createKite(false, tall ? SKY.tall : SKY.wide);
export { loopKite, stepKite, type Kite };

const span = THREE.MathUtils.smoothstep;

export interface Flight extends Point {
  /** The nose's bearing: 0 up, clockwise, radians. */
  a: number;
  /** How much of the wind there is, 0 to 1. */
  wind: number;
}
/**
 * The opening's flight, in the middle card's units: where the kite is at `t`
 * of the cards' turn. In the tall print the wind carries it into the upper
 * right sky. Wide, the same gust takes it across the fold above the boat. It
 * turns into the wind early enough to land before the stock rolls.
 */
export function coastFlight(
  t: number,
  breeze: { x: number; y: number; time: number },
  tall: boolean,
  out: Flight,
): Flight {
  const wind = span(t, 0.26, 0.525) * (1 - span(t, 0.526, 0.765));
  const drift = Math.sin((t - 0.38) * 16 + breeze.time * 2.65) * wind;
  out.wind = wind;
  out.x = 396 + (tall ? 142 : 234) * wind + drift * 51 + 171 * breeze.x;
  out.y = 206 - (tall ? 382 : 78) * wind - 15 * drift + (tall ? 96 : 31) * breeze.y;
  out.a = 0.27 + 0.19 * wind + 0.16 * drift + 0.39 * breeze.x;
  return out;
}

interface Spring {
  x: number;
  v: number;
}
export interface CoastWind {
  bend: Spring[];
  boat: Spring;
  lamp: Spring;
  /** Which way it blows and how hard, -1 to 1, following the kite. */
  blows: number;
  /** Where the kite was last, to know how fast it passes. */
  last: Point | null;
  /** Gusts let loose by a press: where, and how long ago (seconds). */
  gusts: { x: number; age: number }[];
}
const rest = (): Spring => ({ x: 0, v: 0 });
export const createCoastWind = (): CoastWind => ({
  bend: Array.from({ length: SPRINGS }, rest),
  boat: rest(),
  lamp: rest(),
  blows: 0,
  last: null,
  gusts: [],
});

function spring(s: Spring, to: number, period: number, damping: number, dt: number): void {
  const w = (2 * Math.PI) / period;
  s.v += (w * w * (to - s.x) - 2 * damping * w * s.v) * dt;
  s.x += s.v * dt;
}
const near = (d: number, reach: number): number => Math.exp(-((d / reach) ** 2));

/**
 * One frame of it. `kite` is the middle of the sail in the drawing's units,
 * `strength` how much of the wind there is (0 leaves the print as it is).
 */
export function stepCoastWind(
  w: CoastWind,
  kite: Point,
  strength: number,
  tall: boolean,
  seconds: number,
): void {
  const dt = Math.min(seconds, 0.05);
  const u = coastUniforms;
  const { palm, boat, lamp } = COAST_WIND;
  u.uCoast.value = strength;
  u.uCoastTime.value += dt;
  const t = u.uCoastTime.value;
  const vx = w.last && dt ? (kite.x - w.last.x) / dt : 0;
  (w.last ??= { x: 0, y: 0 }).x = kite.x;
  w.last.y = kite.y;
  const side = THREE.MathUtils.clamp((kite.x - FIGURE.x - FIGURE.hand.x) / 420, -1, 1);
  w.blows += (side - w.blows) * (1 - Math.exp(-dt * 2.2));
  const passes = THREE.MathUtils.clamp(vx / 900, -1.6, 1.6);
  for (const g of w.gusts) g.age += dt;
  while (w.gusts.length && w.gusts[0].age > 2.4) w.gusts.shift();

  // The gust a press lets loose runs out along the picture from where it was.
  const gustAt = (x: number) => {
    let push = 0;
    for (const g of w.gusts) {
      const late = g.age - Math.abs(x - g.x) / 1500;
      if (late > 0 && late < 0.42)
        push += (x >= g.x ? 1 : -1) * Math.sin((late / 0.42) * Math.PI) * near(x - g.x, 1700);
    }
    return push;
  };
  const steps = Math.max(1, Math.ceil(dt * 120));
  const h = dt / steps;
  w.bend.forEach((s, i) => {
    const x = i * STEP;
    const by = near(kite.x - x, 520);
    // The breeze itself comes and goes, and crosses from left to right.
    const breathes =
      0.66 + 0.24 * Math.sin(t * 0.83 - i * 0.9) + 0.16 * Math.sin(t * 1.71 - i * 1.7);
    const to = w.blows * breathes * (0.55 + 0.4 * by) + passes * by * 0.9 + gustAt(x) * 2.6;
    for (let k = 0; k < steps; k++) spring(s, to, palm.period, palm.damping, h);
    u.uCoastBend.value[i] = s.x;
  });
  const at = SCENE[tall ? "tall" : "wide"];
  const blowsAt = (x: number) =>
    w.blows * 0.5 + (passes * 0.8 + w.blows * 0.35) * near(kite.x - x, 460) + gustAt(x) * 2;
  const swell = 0.35 * Math.sin(t * 1.13) + 0.2 * Math.sin(t * 1.87 + 1);
  for (let k = 0; k < steps; k++) {
    spring(w.boat, blowsAt(at.boat[0]) + swell, boat.period, boat.damping, h);
    spring(w.lamp, blowsAt(at.lamp[0]) + 0.3 * swell, lamp.period, lamp.damping, h);
  }
  u.uCoastBoat.value.set(
    at.boat[0],
    at.boat[1],
    w.boat.x * boat.lean,
    boat.bob * Math.sin(t * 1.4),
  );
  u.uCoastLamp.value.set(at.lamp[0], at.lamp[1], w.lamp.x * lamp.swing, at.lamp[2]);
  // Two short flashes and a wait, as lighthouses do.
  const turn = t % COAST_WIND.beacon.every;
  const flash = (from: number) => {
    const s = (turn - from) / 0.55;
    return s > 0 && s < 1 ? Math.sin(s * Math.PI) ** 2 : 0;
  };
  u.uCoastBeacon.value.set(
    at.beacon[0],
    at.beacon[1],
    (flash(1.2) + flash(2.05)) * COAST_WIND.beacon.glow,
    at.beacon[2],
  );
  u.uCoastInset.value = at.inset;
}

/** Back to the still print: nothing is left over for the next time. */
export function calmCoast(w: CoastWind): void {
  coastUniforms.uCoast.value = 0;
  coastUniforms.uCoastBend.value.fill(0);
  for (const s of [...w.bend, w.boat, w.lamp]) s.x = s.v = 0;
  w.blows = 0;
  w.last = null;
  w.gusts.length = 0;
}

const f = (n: number): string => n.toFixed(4);

/**
 * `coastAt( uv )`: where to read the print for a point of a card's back, and
 * `coastLight( color )`: the lighthouse's flash. `uCoastTile` is the card's
 * corner in the drawing and its place in the strip.
 */
export const coastShader = (): string => `
uniform float uCoast;
uniform float uCoastTime;
uniform float uCoastBend[${SPRINGS}];
uniform sampler2D uCoastMap;
uniform vec4 uCoastBoat;
uniform vec4 uCoastLamp;
uniform vec4 uCoastBeacon;
uniform float uCoastInset;
uniform vec3 uCoastTile;
vec2 coastTurn( vec2 p, vec2 about, float a ) {
  vec2 d = p - about;
  float c = cos( a );
  float s = sin( a );
  return about + vec2( c * d.x + s * d.y, c * d.y - s * d.x );
}
// How far outside the card's picture a point is, and which way out.
float coastEdge( vec2 at, out vec2 way ) {
  vec2 c = at - vec2( 280.0, 391.0 );
  vec2 d = abs( c ) - ( vec2( 280.0, 391.0 ) - uCoastInset - 22.0 );
  vec2 o = max( d, 0.0 );
  way = ( o.x + o.y > 0.0 ? normalize( o ) : ( d.x > d.y ? vec2( 1.0, 0.0 ) : vec2( 0.0, 1.0 ) ) ) * sign( c );
  return length( o ) + min( max( d.x, d.y ), 0.0 ) - 22.0;
}
vec2 coastAt( vec2 uv ) {
  if ( uCoast <= 0.0 || uCoastTile.z < 0.0 ) return uv;
  vec2 at = vec2( ( uv.x * 5.0 - uCoastTile.z ) * 560.0, ( 1.0 - uv.y ) * 782.0 );
  vec2 way;
  // The card's own edge never moves.
  if ( coastEdge( at, way ) > -2.5 ) return uv;
  vec3 gives = texture2D( uCoastMap, uv ).rgb;
  vec2 p = at + uCoastTile.xy;
  vec2 q = p;
  float along = clamp( p.x / ${f(STEP)}, 0.0, ${f(SPRINGS - 1.001)} );
  int i = int( along );
  float bend = mix( uCoastBend[ i ], uCoastBend[ i + 1 ], smoothstep( 0.0, 1.0, fract( along ) ) );
  // What stands in the wind: it bends from its foot, dips as it bends, and its ends flutter.
  float stir = 0.45 + min( abs( bend ), 1.6 );
  float beat = 4.9 * uCoastTime - 0.021 * p.x;
  q.x -= gives.r * bend * ${f(COAST_WIND.palm.bend)};
  q.y -= gives.r * bend * bend * ${f(COAST_WIND.palm.dip)};
  q -= gives.g * stir * ${f(COAST_WIND.palm.flutter)} *
    vec2( sin( beat + 0.034 * p.y ), 0.8 * sin( 1.31 * beat + 0.047 * p.x + 0.02 * p.y ) );
  // The boat leans about its foot and rides the swell; the water by it does not pull at it.
  float size = uCoastBoat.y > 550.0 ? 1.19 : 1.0;
  vec2 hull = ( p - uCoastBoat.xy ) / size;
  float aboard = ( 1.0 - smoothstep( 0.72, 1.12, length( ( hull - vec2( 4.0, -72.0 ) ) / vec2( 118.0, 118.0 ) ) ) ) * ( 1.0 - smoothstep( 6.0, 26.0, hull.y ) );
  q = mix( q, coastTurn( p, uCoastBoat.xy, uCoastBoat.z ) + vec2( 0.0, uCoastBoat.w ), aboard );
  // The water: each row slides on its own, short and quick by the horizon, long and slow close by.
  float open = gives.b * ( 1.0 - aboard );
  float row = 23.0 * log( 1.0 + 0.0085 * max( p.y - 432.0, 0.0 ) );
  q.x += open * ${f(COAST_WIND.water)} * ( sin( row * 2.2 - 1.7 * uCoastTime ) + 0.55 * sin( 3.7 * row + 2.3 * uCoastTime + 0.0065 * p.x ) + 0.5 * bend );
  q.y += open * ${f(COAST_WIND.water * 0.34)} * sin( 0.021 * p.x + 1.4 * row + 1.3 * uCoastTime );
  // The lamp hangs from its cord.
  vec2 cord = ( p - uCoastLamp.xy ) / uCoastLamp.w;
  float hung = smoothstep( 0.0, 14.0, cord.y ) * ( 1.0 - smoothstep( 140.0, 158.0, cord.y ) ) *
    ( 1.0 - smoothstep( 44.0, 62.0, abs( cord.x ) ) );
  q = coastTurn( q, uCoastLamp.xy, uCoastLamp.z * hung );
  // What would be read from past the picture's edge is read back inside it.
  q = p + ( q - p ) * uCoast - uCoastTile.xy;
  float over = coastEdge( q, way ) + 3.0;
  if ( over > 0.0 ) q -= way * 2.0 * over;
  return vec2( ( q.x / 560.0 + uCoastTile.z ) / 5.0, 1.0 - q.y / 782.0 );
}
vec3 coastLight( vec3 ink, vec2 uv ) {
  if ( uCoast * uCoastBeacon.z <= 0.0 || uCoastTile.z < 0.0 ) return ink;
  vec2 p = vec2( ( uv.x * 5.0 - uCoastTile.z ) * 560.0, ( 1.0 - uv.y ) * 782.0 );
  vec2 way;
  if ( coastEdge( p, way ) > -2.5 ) return ink;
  float d = length( ( p + uCoastTile.xy - uCoastBeacon.xy ) / uCoastBeacon.w );
  float glow = exp( -d * d / 380.0 ) + 0.42 * exp( -d / 46.0 );
  return ink + vec3( 1.0, 0.78, 0.3 ) * glow * uCoast * uCoastBeacon.z * ( 0.35 + 0.65 * dot( ink, vec3( 0.33 ) ) );
}
`;
