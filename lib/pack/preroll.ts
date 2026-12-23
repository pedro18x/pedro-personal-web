/**
 * What the opening shot does before there is a scene to play it: the page's
 * still of its first frame comes round toward the visitor and closer.
 *
 * The still is a picture, but the pack in it is as good as flat, and a flat
 * thing seen by a camera that moves is the first picture seen in perspective:
 * one plane-to-plane matrix per moment, worked out from the shot's own
 * numbers. So the picture turns as the pack would, on the compositor (loading
 * cannot stall it), and the scene's camera, on the same clock, takes the turn
 * over wherever it has got to (entrance.ts).
 *
 * No three.js here: this is in the page's first script.
 */
import { CAMERA, ENTRANCE, MOBILE_MAX_WIDTH, PACK, PACK_REST } from "./tunables";

type Vec = [number, number, number];

const rad = (d: number): number => (d * Math.PI) / 180;
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

const P = ENTRANCE.preroll;

/** How far the move has got (0 to 1), `t` seconds in. Straight between the CSS's keyframes, as CSS plays it. */
function gone(t: number): number {
  const at = (s: number) => (1 - Math.exp(-s / P.pace)) / (1 - Math.exp(-P.duration / P.pace));
  const { knots } = P;
  const i = knots.findIndex((k) => k > t);
  if (i < 0) return 1;
  if (i === 0) return 0;
  const [a, b] = [knots[i - 1], knots[i]];
  return at(a) + ((at(b) - at(a)) * (t - a)) / (b - a);
}

/** The lens and the camera's way round the pack (radians, toward its face), `t` seconds in. */
export function prerollAt(t: number, mobile: boolean): { zoom: number; turn: number } {
  const p = mobile ? P.mobile : P.desktop;
  const q = gone(t);
  return { zoom: p.zoom.from + (p.zoom.to - p.zoom.from) * q, turn: rad(p.turn) * q };
}

/**
 * The first frame's camera, moved on by the preroll, as the matrix from the
 * pack's front sheet to the screen: (x, y, 1) in the pack's centimetres to
 * window heights from the middle, y down. Everything in the pack's own space.
 */
function sheetToScreen(mobile: boolean, zoom: number, turn: number): Vec[] {
  const cfg = mobile ? ENTRANCE.mobile : ENTRANCE.desktop;
  const { start, drift } = ENTRANCE;
  // The pack's axes in the world, as three.js composes them (X, then Y, then Z): the world's up in them.
  const rx = rad(PACK_REST.rx + start.pitch);
  const ry = rad(PACK_REST.ry + start.turn + drift.turn);
  const rz = rad(PACK_REST.rz + start.roll);
  const up: Vec = [
    Math.sin(rz) * Math.cos(rx) + Math.cos(rz) * Math.sin(rx) * Math.sin(ry),
    Math.cos(rz) * Math.cos(rx) - Math.sin(rz) * Math.sin(rx) * Math.sin(ry),
    -Math.sin(rx) * Math.cos(ry),
  ];
  const target: Vec = [cfg.target.x - drift.pan, cfg.target.y, cfg.target.z];
  const e = unit([cfg.eye.x, cfg.eye.y, cfg.eye.z]);
  const eye: Vec = [
    e[0] * Math.cos(turn) - e[2] * Math.sin(turn),
    e[1],
    e[0] * Math.sin(turn) + e[2] * Math.cos(turn),
  ];
  const away = cfg.distance * PACK.height * (1 - drift.dolly);
  const forward: Vec = [-eye[0], -eye[1], -eye[2]];
  const right = unit(cross(forward, up));
  const above = cross(right, forward);
  const lens = (0.5 / Math.tan(rad(CAMERA.fov / 2))) * zoom;
  // From the camera to the sheet's own origin.
  const o: Vec = [
    -target[0] - eye[0] * away,
    -target[1] - eye[1] * away,
    PACK.inflation / 2 - target[2] - eye[2] * away,
  ];
  return [
    [right[0] * lens, right[1] * lens, dot(right, o) * lens],
    [-above[0] * lens, -above[1] * lens, -dot(above, o) * lens],
    [forward[0], forward[1], dot(forward, o)],
  ];
}

const times = (a: Vec[], b: Vec[]): Vec[] =>
  a.map((r) => [0, 1, 2].map((c) => r[0] * b[0][c] + r[1] * b[1][c] + r[2] * b[2][c]) as Vec);

function inverse([a, b, c]: Vec[]): Vec[] {
  const columns = [cross(b, c), cross(c, a), cross(a, b)];
  const d = dot(a, columns[0]);
  return [0, 1, 2].map((r) => columns.map((v) => v[r] / d) as Vec);
}

/**
 * The still at `t` seconds, as CSS about the window's centre. A length in a
 * matrix can only be pixels, so what depends on the window's height stands
 * outside: the shift in svh, and the perspective as a slope seen from one
 * window height away.
 */
export function prerollTransform(t: number, mobile: boolean): string {
  const first = sheetToScreen(mobile, 1, 0);
  const { zoom, turn } = prerollAt(t, mobile);
  const h = times(sheetToScreen(mobile, zoom, turn), inverse(first));
  const w = h[2][2];
  const [[a, c, x], [b, d, y], [g, k]] = h.map((r) => r.map((v) => v / w));
  const n = (v: number) => +v.toFixed(5);
  return (
    `translate(${n(x * 100)}svh,${n(y * 100)}svh)` +
    `matrix(${n(a - x * g)},${n(b - y * g)},${n(c - x * k)},${n(d - y * k)},0,0)` +
    `perspective(100svh)matrix3d(1,0,${n(-g)},0,0,1,${n(-k)},0,0,0,1,0,0,0,0,1)`
  );
}

/**
 * The still's arrival and its way in, as CSS, from `ENTRANCE.appear` and
 * `ENTRANCE.preroll`. Declared together, in the poster's own markup, so the
 * two start on the same frame, and held on their first frame until the image
 * is in (`html[data-pack-still]`, set by STILL_READY_JS).
 */
export const PREROLL_CSS = (() => {
  const a = ENTRANCE.appear;
  const keyframes = (mobile: boolean) =>
    `@keyframes pack-preroll{${P.knots
      .map((t) => `${(t / P.duration) * 100}%{transform:${prerollTransform(t, mobile)}}`)
      .join("")}}`;
  return (
    keyframes(false) +
    `@media(max-width:${MOBILE_MAX_WIDTH - 1}px){${keyframes(true)}}` +
    `.pack-poster-motion img{animation:pack-preroll ${P.duration}s linear both}` +
    `@keyframes pack-focus{from{filter:blur(${a.blur}px)}to{filter:blur(0)}}` +
    `.pack-poster-motion{animation:pack-focus ${a.duration}s cubic-bezier(${a.ease.join(",")}) both}` +
    `html:not([data-pack-still]) .pack-poster-motion,html:not([data-pack-still]) .pack-poster-motion img{animation-play-state:paused}`
  );
})();
