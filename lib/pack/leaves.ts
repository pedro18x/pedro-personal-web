/**
 * Sun through palm leaves, on the stage and on the pack. Somewhere up and to
 * the right, on the key light's side, a palm moves in the wind, and its shade
 * falls on whatever the key light falls on: the stage behind, and the pack in
 * front of it, a little further along because it stands nearer the light.
 *
 * One frond is drawn once, in code, and kept at three softnesses in one small
 * texture (nothing to download). The shader lays it down a few times, each
 * further from the stage and so larger and softer, and swings each about its
 * own stem: the tip the most, since that is the part the wind has hold of.
 */
import * as THREE from "three";
import { idle } from "./idle";
import { LIGHT } from "./key-light";
import { LEAVES } from "./tunables";

const SIZE = 256;

/** Repeatable, so every visit draws the same frond. */
const random = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** The frond, stem at the left, tip at the right: white on black. */
function drawFrond(c: CanvasRenderingContext2D): void {
  const next = random(41);
  const S = SIZE;
  c.fillStyle = "#000";
  c.fillRect(0, 0, S, S);
  c.fillStyle = "#fff";
  c.strokeStyle = "#fff";
  c.lineCap = "round";
  const rib = (t: number): [number, number] => [(0.07 + 0.8 * t) * S, (0.45 + 0.1 * t * t) * S];
  for (let k = 0; k < 40; k++) {
    const t = k / 40;
    c.lineWidth = S * (0.012 - 0.009 * t);
    c.beginPath();
    c.moveTo(...rib(t));
    c.lineTo(...rib(t + 0.03));
    c.stroke();
  }
  const count = 21;
  for (const side of [-1, 1])
    for (let i = 0; i <= count; i++) {
      const t = 0.16 + (0.84 * (i + (i < count ? 0.45 * next() : 0))) / count;
      const [x, y] = rib(t);
      // Nearly square to the stem at its foot, along it at the tip.
      const lean = (1.2 - 1.02 * t ** 1.2 + 0.1 * (next() - 0.5)) * side + 0.22 * t;
      const length = S * 0.39 * Math.sin(Math.PI * (0.24 + 0.62 * t)) * (0.84 + 0.22 * next());
      const wide = S * 0.0145 * (0.8 + 0.4 * next());
      // Each leaflet hangs: its tip falls back toward the frond's own line.
      const droop = 0.3 + 0.24 * next();
      const at = (u: number, off: number): [number, number] => {
        const a = lean - side * droop * u;
        return [
          x + Math.cos(a) * length * u - Math.sin(a) * off,
          y + Math.sin(a) * length * u + Math.cos(a) * off,
        ];
      };
      c.beginPath();
      c.moveTo(...at(0, 0));
      c.bezierCurveTo(...at(0.25, wide), ...at(0.6, wide), ...at(1, 0));
      c.bezierCurveTo(...at(0.6, -wide), ...at(0.25, -wide), ...at(0, 0));
      c.fill();
    }
}

/** Three passes of a running average each way: as good as a Gaussian, and quick. */
function soften(from: Float32Array, radius: number): Float32Array {
  let a = from.slice();
  let b = new Float32Array(a.length);
  const width = 2 * radius + 1;
  const pass = (step: number, line: number) => {
    for (let j = 0; j < SIZE; j++) {
      let sum = 0;
      const at = (i: number) => (i < 0 || i >= SIZE ? 0 : a[j * line + i * step]);
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < SIZE; i++) {
        b[j * line + i * step] = sum / width;
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
    [a, b] = [b, a];
  };
  for (let k = 0; k < 3; k++) {
    pass(1, SIZE);
    pass(SIZE, 1);
  }
  return a;
}

/**
 * The frond's texture: near the stage, further off, and furthest, in R, G and
 * B. It is drawn as the pack arrives, when the page is busiest, so each
 * softness waits for a moment of its own.
 */
export async function frondTexture(): Promise<THREE.DataTexture> {
  await idle();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  drawFrond(c);
  const { data } = c.getImageData(0, 0, SIZE, SIZE);
  const sharp = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < sharp.length; i++) sharp[i] = data[4 * i];
  const out = new Uint8Array(4 * SIZE * SIZE);
  for (const [channel, radius] of LEAVES.soft.entries()) {
    await idle();
    const layer = soften(sharp, radius);
    // Nothing at the texture's edge, or the shader would draw it out past the leaf.
    for (let i = 0; i < layer.length; i++) {
      const x = i % SIZE;
      const y = (i / SIZE) | 0;
      const rim = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y) / (SIZE / 21);
      out[4 * i + channel] = layer[i] * Math.min(1, rim);
    }
  }
  const t = new THREE.DataTexture(out, SIZE, SIZE, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** One set for the page: the stage and the pack are under the same tree. */
export const leafUniforms = {
  uFrond: { value: null as THREE.Texture | null },
  /** How much of the shade shows, 0 to 1. */
  uLeaves: { value: 0 },
  uLeafTime: { value: 0 },
  /** The stage in view: half its width and half its height (cm), and how far back it stands. */
  uLeafStage: { value: new THREE.Vector3(1, 1, 0) },
};

const f = (n: number): string => n.toFixed(5);

/**
 * Where on the stage the sun's ray through a point of the world would land,
 * in half-heights of the stage. Everything is measured there, so the same
 * leaf falls on the pack and carries on behind it. Straight in the point:
 * worked out at the corners it is right all over.
 */
export const leafSpot = (world: string) =>
  `( ( ${world}.xy - vec2( ${f(LIGHT[0] / LIGHT[2])}, ${f(LIGHT[1] / LIGHT[2])} ) * ( ${world}.z - uLeafStage.z ) ) / uLeafStage.y )`;

/** `leafShade( leafSpot )`: how much of the sun the leaves keep off a point, 0 to 1. */
export const leafShader = () => `
uniform sampler2D uFrond;
uniform float uLeaves;
uniform float uLeafTime;
uniform vec3 uLeafStage;
float leafFrond( vec2 p, vec2 root, float turn, float size, float soft, float phase, float swing ) {
  vec2 d = ( p - root ) / size;
  float out1 = min( length( d ), 1.4 );
  // The wind itself comes and goes.
  float wind = ( 0.72 + 0.4 * sin( uLeafTime * ${f((2 * Math.PI) / LEAVES.periods.breeze)} + 0.5 * phase ) ) * ( sin( uLeafTime * ${f((2 * Math.PI) / LEAVES.periods.sway)} + phase )
    + 0.45 * sin( uLeafTime * ${f((2 * Math.PI) / LEAVES.periods.gust)} + phase * 2.3 ) );
  float flutter = sin( uLeafTime * ${f((2 * Math.PI) / LEAVES.periods.flutter)} + phase + 5.0 * out1 );
  float a = turn + swing * ( wind * ( 0.35 + out1 * out1 ) + 0.14 * flutter * out1 );
  float c = cos( a );
  float s = sin( a );
  vec3 t = texture2D( uFrond, vec2( c * d.x + s * d.y, 0.5 - s * d.x + c * d.y ) ).rgb;
  return soft < 1.0 ? mix( t.r, t.g, soft ) : mix( t.g, t.b, soft - 1.0 );
}
float leafShade( vec2 p ) {
  if ( uLeaves <= 0.0 ) return 0.0;
  float edge = uLeafStage.x / uLeafStage.y;
  float open = 1.0;
${LEAVES.fronds
  .map(
    ({ x, y, turn, size, soft, phase, dark }) =>
      `  open *= 1.0 - ${f(dark)} * leafFrond( p, vec2( ${x < 0 ? "-" : ""}edge + ${f(x < 0 ? x + 1 : x - 1)}, ${f(y)} ), ${f((turn * Math.PI) / 180)}, ${f(size)}, ${f(soft)}, ${f(phase)}, ${f(LEAVES.swing)} );`,
  )
  .join("\n")}
  return uLeaves * ( 1.0 - open );
}
`;
