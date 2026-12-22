/**
 * Procedural studios: equirectangular maps built on the CPU and filtered by
 * PMREM. Three presets share one room description:
 *
 * - "cards": the dark studio the card finishes were tuned against (warm
 *   key, cool fill, thin coloured strips in the reflection cone, nothing
 *   pure white), kept exactly as approved.
 * - "pouch": a high-key product studio for the metallised film on the white
 *   stage: a bright room, two large soft panels whose highlights slide
 *   across the face as the pack turns, and narrow black flags whose
 *   reflections are the crisp dark lines that make foil read as foil. A rim
 *   behind the pack draws the crimps and folded sides. No coloured light.
 * - "special": the cards' studio plus one narrow warm sweep, so the Special
 *   Rare's emboss and edge catch a single controlled highlight as it tilts.
 *
 * Browser-only (needs a renderer).
 */
import * as THREE from "three";

const W = 512;
const H = 256;

interface Streak {
  /** Longitude (0..1 around) and latitude (0 top .. 1 bottom) of the centre. */
  u: number;
  v: number;
  /** Half-widths in the same units. */
  su: number;
  sv: number;
  /** Tilt of the streak in radians (0 = horizontal). */
  rot: number;
  color: [number, number, number];
  /** Linear intensity at the centre; negative for a black flag. */
  gain: number;
}

export type StudioPreset = "cards" | "pouch" | "special";

/*
 * Equirect longitude: +x → u .5, +z (towards the camera) → u .75, −x → u 1.
 * A card facing the camera reflects u ≈ .75, v ≈ .5; a ±14° tilt sweeps
 * about ±.08 around that point, so everything interesting lives there.
 */
const CARD_STREAKS: Streak[] = [
  // Warm key: a tall softbox up-left of the camera.
  { u: 0.69, v: 0.36, su: 0.028, sv: 0.13, rot: 0.3, color: [1.0, 0.93, 0.82], gain: 0.7 },
  // Cool fill: wide, dim, low-right.
  { u: 0.83, v: 0.62, su: 0.06, sv: 0.09, rot: -0.3, color: [0.72, 0.8, 0.95], gain: 0.55 },
  // Thin coloured strips crossing the reflection cone: the holographic bands.
  { u: 0.76, v: 0.47, su: 0.2, sv: 0.009, rot: 0.55, color: [0.5, 0.92, 0.8], gain: 1.7 },
  { u: 0.73, v: 0.55, su: 0.18, sv: 0.007, rot: 0.5, color: [1.0, 0.7, 0.35], gain: 1.6 },
  { u: 0.8, v: 0.42, su: 0.16, sv: 0.007, rot: 0.6, color: [0.7, 0.5, 1.0], gain: 1.5 },
  { u: 0.7, v: 0.6, su: 0.14, sv: 0.006, rot: 0.45, color: [1.0, 0.45, 0.6], gain: 1.2 },
  { u: 0.85, v: 0.5, su: 0.12, sv: 0.006, rot: 0.7, color: [0.55, 0.75, 1.0], gain: 1.1 },
  // A soft rim behind the card for the edges and the pouch's crimps.
  { u: 0.25, v: 0.5, su: 0.1, sv: 0.04, rot: 0, color: [0.9, 0.9, 0.88], gain: 0.5 },
];

/** One narrow warm sweep through the cone, steeper than the coloured strips. */
const SPECIAL_SWEEP: Streak = {
  u: 0.745,
  v: 0.5,
  su: 0.22,
  sv: 0.014,
  rot: 1.05,
  color: [1.0, 0.96, 0.86],
  gain: 2.4,
};

const POUCH_STREAKS: Streak[] = [
  // Overhead box: the sheen across the upper face; short and soft-edged, so
  // the pillow's curve breaks its reflection up instead of drawing a bar.
  { u: 0.745, v: 0.3, su: 0.085, sv: 0.07, rot: 0.08, color: [1.0, 0.99, 0.97], gain: 1.35 },
  // Tall key panel left of the camera: the long soft highlight that slides
  // across the laminate (broad, so it reads as a band and not a line).
  { u: 0.705, v: 0.5, su: 0.04, sv: 0.3, rot: 0.05, color: [1.0, 0.99, 0.97], gain: 1.7 },
  // A soft panel right of the camera, where the front faces at rest: the
  // broad sheen across the front's upper half as it sways.
  { u: 0.84, v: 0.42, su: 0.06, sv: 0.16, rot: 0.1, color: [1.0, 0.99, 0.97], gain: 0.95 },
  // Black flags (negative gain) around the camera: wide, soft dark cards
  // whose reflections give the film's gloss its contrast.
  { u: 0.775, v: 0.56, su: 0.03, sv: 0.22, rot: -0.04, color: [1, 1, 1], gain: -0.24 },
  { u: 0.64, v: 0.48, su: 0.045, sv: 0.3, rot: 0.03, color: [1, 1, 1], gain: -0.28 },
  { u: 0.75, v: 0.63, su: 0.26, sv: 0.018, rot: 0.02, color: [1, 1, 1], gain: -0.34 },
  // Rim panel behind the pack: edge light on the crimps and folded sides.
  { u: 0.25, v: 0.42, su: 0.05, sv: 0.18, rot: 0, color: [1.0, 1.0, 1.0], gain: 1.5 },
];

function room(preset: StudioPreset, v: number): [number, number, number] {
  const ceiling = Math.max(0, 0.5 - v) * 2;
  const floor = Math.max(0, v - 0.5) * 2;
  if (preset === "pouch") {
    // A bright high-key room, brightest overhead, a soft grey floor: the
    // foil reads silver and the flags cut the dark lines into it.
    const l = v < 0.5 ? 0.66 + 0.28 * Math.pow(ceiling, 0.7) : 0.66 - 0.14 * Math.pow(floor, 0.8);
    return [l, l * 0.998, l * 0.99];
  }
  // Dim graphite ceiling, a slightly warmer floor, darkest at the horizon.
  return [
    0.045 + 0.06 * ceiling + 0.05 * floor,
    0.047 + 0.06 * ceiling + 0.045 * floor,
    0.05 + 0.07 * ceiling + 0.04 * floor,
  ];
}

/**
 * Fills the equirect: the room gradient, then each streak only inside its
 * footprint. A streak is a super-gaussian, exp(-q^1.6) with q the squared
 * distance in its own rotated, scaled frame (flat top, soft shoulders, like
 * a diffuser); longitude wraps, so a streak near u = 0 continues past u = 1.
 * Filling only the footprint instead of every pixel for every streak takes
 * the three presets from about 103 ms to 4.5 ms; the largest difference is
 * 2.7e-7, below float precision.
 */
function fillStudio(preset: StudioPreset): Float32Array {
  const streaks =
    preset === "pouch"
      ? POUCH_STREAKS
      : preset === "special"
        ? [...CARD_STREAKS, SPECIAL_SWEEP]
        : CARD_STREAKS;
  const data = new Float32Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    const [r, g, b] = room(preset, (j + 0.5) / H);
    for (let i = 0; i < W; i++) {
      const o = (j * W + i) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 1;
    }
  }
  // exp(-q^1.6) < 1e-7 beyond q = 5.7: the footprint is the ellipse at radius 2.4.
  const R = 2.4;
  for (const s of streaks) {
    const c = Math.cos(s.rot);
    const n = Math.sin(s.rot);
    const eu = R * Math.hypot(s.su * c, s.sv * n);
    const ev = R * Math.hypot(s.su * n, s.sv * c);
    const j0 = Math.max(0, Math.floor((s.v - ev) * H - 0.5));
    const j1 = Math.min(H - 1, Math.ceil((s.v + ev) * H - 0.5));
    const iu = Math.ceil(eu * W) + 1;
    const ic = Math.round(s.u * W - 0.5);
    const span = Math.min(W, 2 * iu + 1);
    const isu = 1 / s.su;
    const isv = 1 / s.sv;
    for (let j = j0; j <= j1; j++) {
      const dv = (j + 0.5) / H - s.v;
      for (let k = 0; k < span; k++) {
        const i = (((ic - iu + k) % W) + W) % W;
        let du = (i + 0.5) / W - s.u;
        if (du > 0.5) du -= 1;
        if (du < -0.5) du += 1;
        const x = (du * c + dv * n) * isu;
        const y = (-du * n + dv * c) * isv;
        const q = x * x + y * y;
        if (q > 5.7) continue;
        const a = (q === 0 ? 1 : Math.exp(-Math.exp(1.6 * Math.log(q)))) * s.gain;
        const o = (j * W + i) * 4;
        // A negative gain is a flag: it takes light away, never below black.
        data[o] = Math.max(0, data[o] + s.color[0] * a);
        data[o + 1] = Math.max(0, data[o + 1] + s.color[1] * a);
        data[o + 2] = Math.max(0, data[o + 2] + s.color[2] * a);
      }
    }
  }
  return data;
}

/**
 * The studio as half floats. Phones cannot filter 32-bit float textures: an
 * iPhone reads one as black, and every metal and film on the page reflected
 * an unlit room.
 */
function halved(data: Float32Array): Uint16Array {
  const out = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = THREE.DataUtils.toHalfFloat(data[i]);
  return out;
}

/** Builds one PMREM-filtered environment. Caller disposes. */
export function buildStudioEnvironment(
  pmrem: THREE.PMREMGenerator,
  preset: StudioPreset = "cards",
): THREE.Texture {
  const tex = new THREE.DataTexture(
    halved(fillStudio(preset)),
    W,
    H,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const env = pmrem.fromEquirectangular(tex).texture;
  tex.dispose();
  return env;
}
