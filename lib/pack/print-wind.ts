/**
 * The wind in the wrapper's picture. The print is one flat image and stays
 * exactly as drawn: the shader only reads it a little to one side, so the kite
 * pulls on its string, the tail streams, the sun's path on the water breaks up
 * and mends, and the wash runs up the sand. It is the wind that moves the palm
 * (lib/pack/leaves.ts), so the two come and go together.
 *
 * Only the ink moves. The film's folds and its shine belong to the wrapper.
 */
import * as THREE from "three";
import { LEAVES, PRINT_WIND } from "./tunables";

export const printUniforms = {
  /** How much of the wind there is, 0 (as printed) to 1. */
  uPrintWind: { value: 0 },
  uPrintTime: { value: 0 },
  /** The kite: its swing about the hands, its own rock (radians), and the pull along the string. */
  uPrintKite: { value: new THREE.Vector3() },
};

/** The kite pushed by a hand: how far out it is (radians) and how fast it moves. */
export interface Gust {
  x: number;
  v: number;
}

/** Push the kite, and let it swing back over `dt` seconds. */
export function gustOn(g: Gust, push: number, dt: number): void {
  const { period, damping, most } = PRINT_WIND.gust;
  const w = (2 * Math.PI) / period;
  g.v += push - (w * w * g.x + 2 * damping * w * g.v) * dt;
  g.v = THREE.MathUtils.clamp(g.v, -most * w, most * w);
  g.x = THREE.MathUtils.clamp(g.x + g.v * dt, -most, most);
}

/** The kite in the wind at a moment (seconds), and in a hand's gust: swing, rock, pull. */
export function kiteAt(t: number, gust: Gust, out: THREE.Vector3): THREE.Vector3 {
  const wave = (period: number, phase = 0) => Math.sin((2 * Math.PI * t) / period + phase);
  const { breeze, sway, gust: flurry } = LEAVES.periods;
  const force = 0.72 + 0.4 * wave(breeze);
  const { swing, rock, pull } = PRINT_WIND.kite;
  return out.set(
    swing * force * (wave(sway) + 0.45 * wave(flurry)) + gust.x,
    // The kite turns into the swing a little after it, and shivers.
    rock * force * (wave(sway, -0.9) + 0.6 * wave(flurry, -0.7) + 0.16 * wave(0.83)) +
      1.1 * gust.x -
      0.12 * gust.v,
    pull * force * (0.4 + 0.6 * wave(flurry, 1.2)),
  );
}

const f = (n: number): string => n.toFixed(4);
const v2 = ([x, y]: readonly [number, number]): string => `vec2( ${f(x)}, ${f(y)} )`;

// Where things are in the picture, in thousands of the print's own pixels
// (1400 x 2000), from its top left.
const HAND = [0.505, 1.04] as const;
const KITE = [0.998, 0.54] as const;
const TAIL = [
  [0.938, 0.717],
  [0.75, 0.972],
] as const;
const HORIZON = 1.107;

/** `printAt( uv )`: where to read the print for a point of the wrapper. */
export const printShader = () => `
uniform float uPrintWind;
uniform float uPrintTime;
uniform vec3 uPrintKite;
vec2 printTurn( vec2 p, vec2 about, float a ) {
  vec2 d = p - about;
  float c = cos( a );
  float s = sin( a );
  return about + vec2( c * d.x + s * d.y, c * d.y - s * d.x );
}
vec2 printAt( vec2 uv ) {
  if ( uPrintWind <= 0.0 ) return uv;
  vec2 p = vec2( uv.x * 1.4, ( 1.0 - uv.y ) * 2.0 );
  vec2 q = p;
  if ( p.y < ${f(HORIZON)} ) {
    // The sky. The kite and all its string swing about the hands: whole at
    // the kite, less and less down the string. Round them the plain sky gives.
    vec2 line = ${v2([KITE[0] - HAND[0], KITE[1] - HAND[1]])};
    float along = dot( p - ${v2(HAND)}, line ) / dot( line, line );
    float up = smoothstep( 0.0, 0.72, along );
    float side = ( ( p.y - ${f(HAND[1])} ) * line.x - ( p.x - ${f(HAND[0])} ) * line.y ) / length( line );
    float off = abs( side );
    float near = mix( 0.12, 0.15, up );
    float held = up * ( 1.0 - smoothstep( near, near + 0.14, off ) ) * ( 1.0 - smoothstep( 1.22, 1.4, along ) );
    float own = 1.0 - smoothstep( 0.225, 0.36, distance( p, ${v2(KITE)} ) );
    // The tail hangs from the kite's foot and streams: a wave runs down it, wider toward the end.
    vec2 fall = ${v2([TAIL[1][0] - TAIL[0][0], TAIL[1][1] - TAIL[0][1]])};
    float down = clamp( dot( p - ${v2(TAIL[0])}, fall ) / dot( fall, fall ), 0.0, 1.1 );
    float tail = 1.0 - smoothstep( 0.075, 0.16, distance( p, ${v2(TAIL[0])} + fall * down ) );
    // It lies over the string near its end, and the string does not wave with
    // it; nor does the horizon under it.
    float sag = along * ( 0.315 - 0.495 * along + 0.165 * along * along );
    tail *= smoothstep( 0.008, 0.055, abs( side - sag ) ) * ( 1.0 - smoothstep( 0.99, 1.045, p.y ) );
    float stream = sin( 6.6 * down - 3.4 * uPrintTime ) + 0.35 * sin( 11.0 * down - 5.3 * uPrintTime );
    q += normalize( vec2( fall.y, -fall.x ) ) * uPrintWind * ${f(PRINT_WIND.tail)} * down * tail * stream;
    q = printTurn( q, ${v2(KITE)}, uPrintWind * uPrintKite.y * own );
    q = printTurn( q, ${v2(HAND)}, uPrintWind * uPrintKite.x * held );
    q -= normalize( line ) * uPrintWind * uPrintKite.z * held;
  } else {
    // The shore, from where it leaves the rock to the picture's edge.
    float shore = p.x < 1.08 ? mix( 1.605, 1.7, ( p.x - 0.79 ) / 0.29 ) : mix( 1.7, 1.775, ( p.x - 1.08 ) / 0.32 );
    // The water: each row slides on its own, close and quick by the horizon, long and slow by the beach.
    float far = ( p.y - ${f(HORIZON)} ) / 0.62;
    float open = smoothstep( 0.62, 0.8, p.x ) * smoothstep( 0.0, 0.03, far ) * ( 1.0 - smoothstep( shore - 0.06, shore - 0.015, p.y ) );
    float row = 29.0 * log( 1.0 + 3.0 * max( far, 0.0 ) );
    float reach = ${f(PRINT_WIND.water)} * mix( 0.35, 1.0, far );
    q.x += uPrintWind * open * reach * ( sin( row - 1.5 * uPrintTime ) + 0.55 * sin( 1.7 * row + 2.1 * uPrintTime + 7.0 * p.x ) );
    q.y += uPrintWind * open * reach * 0.32 * sin( 9.0 * p.x + 0.6 * row + 1.2 * uPrintTime );
    // The wash: it runs up the sand and draws back.
    float edge = p.y - shore;
    float wash = smoothstep( 0.8, 0.92, p.x ) * smoothstep( -0.05, 0.0, edge ) * ( 1.0 - smoothstep( 0.07, 0.15, edge ) );
    q -= vec2( -0.25, 0.97 ) * uPrintWind * wash * ${f(PRINT_WIND.wash)} * sin( 0.95 * uPrintTime - 2.6 * p.x );
    // The grass on the dune bends from its foot.
    float blade = clamp( ( 1.87 - p.y ) / 0.24, 0.0, 1.0 );
    float grass = smoothstep( 0.68, 0.76, p.x ) * ( 1.0 - smoothstep( 0.96, 1.02, p.x ) ) * smoothstep( 1.56, 1.66, p.y );
    q.x -= uPrintWind * grass * ${f(PRINT_WIND.grass)} * blade * blade * ( uPrintKite.x * ${f(1 / PRINT_WIND.kite.swing)} + 0.35 * sin( 2.9 * uPrintTime + 14.0 * p.x ) );
  }
  return vec2( q.x / 1.4, 1.0 - q.y / 2.0 );
}
`;
