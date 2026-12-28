/**
 * What the opening shot does before there is a scene to play it: the page's
 * still of its first frame comes round toward the visitor and closer.
 *
 * The still is a picture, but the pack in it is as good as flat, and a flat
 * thing seen by a camera that moves is the first picture seen in perspective:
 * one plane-to-plane matrix per moment, worked out from the shot's own
 * numbers. So the picture turns as the pack would, on the compositor (loading
 * cannot stall it), and the scene's camera, on the same clock, takes the turn
 * over wherever it has got to (entrance.ts). The pack's shadow lies on the
 * wall behind it, a second flat thing: it has its own picture and its own
 * matrix, or it would ride round with the pack and jump back at the cut.
 *
 * No three.js here: this is in the page's first script.
 */
import { isMobile, packPose, type Viewport } from "./layout";
import { CAMERA, ENTRANCE, MOBILE_MAX_WIDTH, PACK, PACK_REST, WALL } from "./tunables";

type Vec = [number, number, number];

const rad = (d: number): number => (d * Math.PI) / 180;
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const scaled = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: Vec): Vec => scaled(a, 1 / Math.hypot(...a));
const between = (a: Vec, b: Vec, q: number): Vec =>
  [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * q) as Vec;

const P = ENTRANCE.preroll;
/** The window's height at the stage's middle (cm), as the resting camera sees it. */
const WINDOW_CM = 2 * CAMERA.distance * Math.tan(rad(CAMERA.fov / 2));

/** How far the move has got (0 to 1), `t` seconds in. Straight between the CSS's keyframes, as CSS plays it. */
function gone(t: number): number {
  const { quick, slow, share } = P.pace;
  const run = (s: number) =>
    share * (1 - Math.exp(-s / quick)) + (1 - share) * (1 - Math.exp(-s / slow));
  const at = (s: number) => run(s) / run(P.duration);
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

/** A flat thing in the pack's own space: where its origin is, and its two axes. */
type Plane = { o: Vec; x: Vec; y: Vec };

/** Where something is seen from, in the pack's own space; `lens` is window heights per unit of slope. */
type Camera = { eye: Vec; target: Vec; up: Vec; lens: number };

const LENS = 0.5 / Math.tan(rad(CAMERA.fov / 2));

/** The world's axes in the pack's own space, at frame one or at rest, as three.js composes them (X, then Y, then Z). */
function worldAxes(atRest = false): [Vec, Vec, Vec] {
  const { start, drift } = ENTRANCE;
  const off = atRest ? 0 : 1;
  const rx = rad(PACK_REST.rx + off * start.pitch);
  const ry = rad(PACK_REST.ry + off * (start.turn + drift.turn));
  const rz = rad(PACK_REST.rz + off * start.roll);
  const across: Vec = [Math.cos(ry) * Math.cos(rz), -Math.cos(ry) * Math.sin(rz), Math.sin(ry)];
  const up: Vec = [
    Math.sin(rz) * Math.cos(rx) + Math.cos(rz) * Math.sin(rx) * Math.sin(ry),
    Math.cos(rz) * Math.cos(rx) - Math.sin(rz) * Math.sin(rx) * Math.sin(ry),
    -Math.sin(rx) * Math.cos(ry),
  ];
  return [across, up, cross(across, up)];
}

/** The pack's front sheet, in the pack's centimetres. */
const SHEET: Plane = { o: [0, 0, PACK.inflation / 2], x: [1, 0, 0], y: [0, 1, 0] };

/** A point of the stage in the pack's own space, for a pack of scale `s` whose centre is at `centre`. */
function inPack(p: Vec, centre: Vec, s: number, axes: [Vec, Vec, Vec]): Vec {
  const from = [0, 1, 2].map((i) => (p[i] - centre[i]) / s);
  return [0, 1, 2].map(
    (i) => from[0] * axes[0][i] + from[1] * axes[1][i] + from[2] * axes[2][i],
  ) as Vec;
}

/** The wall the shadow falls on (Wall in scene.tsx), in the world's centimetres about the stage's middle. */
function wallFrom(centre: Vec, s: number, axes: [Vec, Vec, Vec]): Plane {
  return {
    o: inPack([0, 0, -WALL.behind * s], centre, s, axes),
    x: scaled(axes[0], 1 / s),
    y: scaled(axes[1], 1 / s),
  };
}
function wall(mobile: boolean): Plane {
  const { start, settle } = ENTRANCE;
  // The pack's scale (packPose): 62 % of the window's height; on a phone its width decides, at about 60 %.
  const s = ((mobile ? 0.6 : 0.62) * WINDOW_CM) / PACK.height;
  // Its place at frame one (applyEntrance).
  const h = PACK.height * s;
  const centre: Vec = [
    start.dx * h,
    PACK_REST.y + (start.dy + settle.drop) * h,
    start.dz + settle.out,
  ];
  return wallFrom(centre, s, worldAxes());
}

/** The first frame's camera, moved on by the preroll. */
function shotCamera(mobile: boolean, zoom: number, turn: number): Camera {
  const cfg = mobile ? ENTRANCE.mobile : ENTRANCE.desktop;
  const { drift } = ENTRANCE;
  const target: Vec = [cfg.target.x - drift.pan, cfg.target.y, cfg.target.z];
  const e = unit([cfg.eye.x, cfg.eye.y, cfg.eye.z]);
  const round: Vec = [
    e[0] * Math.cos(turn) - e[2] * Math.sin(turn),
    e[1],
    e[0] * Math.sin(turn) + e[2] * Math.cos(turn),
  ];
  const away = cfg.distance * PACK.height * (1 - drift.dolly);
  return {
    eye: [0, 1, 2].map((i) => target[i] + round[i] * away) as Vec,
    target,
    up: worldAxes()[1],
    lens: LENS * zoom,
  };
}

/**
 * What a camera makes of a flat thing: the matrix from (x, y, 1) in its
 * centimetres to window heights from the middle, y down.
 */
function toScreen(plane: Plane, { eye, target, up, lens }: Camera): Vec[] {
  const forward = unit([0, 1, 2].map((i) => target[i] - eye[i]) as Vec);
  const right = unit(cross(forward, up));
  const above = cross(right, forward);
  const o = [0, 1, 2].map((i) => plane.o[i] - eye[i]) as Vec;
  return [scaled(right, lens), scaled(above, -lens), forward].map(
    (axis) => [dot(axis, plane.x), dot(axis, plane.y), dot(axis, o)] as Vec,
  );
}

const times = (a: Vec[], b: Vec[]): Vec[] =>
  a.map((r) => [0, 1, 2].map((c) => r[0] * b[0][c] + r[1] * b[1][c] + r[2] * b[2][c]) as Vec);

function inverse([a, b, c]: Vec[]): Vec[] {
  const columns = [cross(b, c), cross(c, a), cross(a, b)];
  const d = dot(a, columns[0]);
  return [0, 1, 2].map((r) => columns.map((v) => v[r] / d) as Vec);
}

/**
 * A matrix on the screen (window heights from the middle), as CSS about the
 * window's centre. A length in a matrix can only be pixels, so what depends on
 * the window's height stands outside: the shift in svh, and the perspective as
 * a slope seen from one window height away.
 */
function asCss(h: Vec[]): string {
  const w = h[2][2];
  const [[a, c, x], [b, d, y], [g, k]] = h.map((r) => r.map((v) => v / w));
  const n = (v: number) => +v.toFixed(5);
  return (
    `translate(${n(x * 100)}svh,${n(y * 100)}svh)` +
    `matrix(${n(a - x * g)},${n(b - y * g)},${n(c - x * k)},${n(d - y * k)},0,0)` +
    `perspective(100svh)matrix3d(1,0,${n(-g)},0,0,1,${n(-k)},0,0,0,1,0,0,0,0,1)`
  );
}

/** The still of the pack as `camera` would see it: it is a picture of the shot's first frame. */
const stillFrom = (camera: Camera, mobile: boolean): string =>
  asCss(times(toScreen(SHEET, camera), inverse(toScreen(SHEET, shotCamera(mobile, 1, 0)))));

/**
 * The shadow's picture on `plane`, as `camera` would see it. It is of the wall
 * seen straight on, laid out at the stage's own scale, so one picture serves
 * both compositions.
 */
const LAID: Vec[] = [
  [1 / WINDOW_CM, 0, 0],
  [0, -1 / WINDOW_CM, 0],
  [0, 0, 1],
];
const shadeFrom = (camera: Camera, plane: Plane): string =>
  asCss(times(toScreen(plane, camera), inverse(LAID)));

/** What the still was taken from, in the pack's own space: the eye, and the sheet it is a picture of. */
export const stillView = (mobile: boolean): { eye: Vec; sheet: number } => ({
  eye: shotCamera(mobile, 1, 0).eye,
  sheet: SHEET.o[2],
});

const cameraAt = (t: number, mobile: boolean): Camera => {
  const { zoom, turn } = prerollAt(t, mobile);
  return shotCamera(mobile, zoom, turn);
};

/**
 * How far the settled pack's picture is into its float (seconds), on a load
 * so slow that it stands in for the scene; null without one. The live pack
 * takes the float over from here (the sway in scene.tsx, on the same waves).
 */
export function floatedFor(): number | null {
  const run = document
    .querySelector(".pack-poster-rest")
    ?.getAnimations()
    .find((a) => a instanceof CSSAnimation && a.animationName === "pack-wait-float");
  const now = Number(run?.currentTime ?? NaN) / 1000 - P.settle;
  return Number.isNaN(now) ? null : Math.max(0, now);
}

/**
 * From the end of the still's move to the settled pack, as keyframes for the
 * still and for its shadow: the camera goes round to its resting place, for a
 * load so slow that the settled pack's picture has to take over (slowLoad).
 */
export function settleKeyframes(vp: Viewport): { still: Keyframe[]; shade: Keyframe[] } {
  const mobile = isMobile(vp);
  const { s, x, y, z } = packPose(vp);
  const axes = worldAxes(true);
  const place = (p: Vec) => inPack(p, [x, y, z], s, axes);
  const from = cameraAt(P.duration, mobile);
  const to: Camera = {
    eye: place([0, 0, CAMERA.distance]),
    target: place([0, 0, 0]),
    up: axes[1],
    lens: LENS,
  };
  const [near, far] = [wall(mobile), wallFrom([x, y, z], s, axes)];
  const frames = Array.from({ length: 13 }, (_, i) => {
    const q = i / 12;
    const camera: Camera = {
      eye: between(from.eye, to.eye, q),
      target: between(from.target, to.target, q),
      up: between(from.up, to.up, q),
      lens: from.lens + (to.lens - from.lens) * q,
    };
    const plane: Plane = {
      o: between(near.o, far.o, q),
      x: between(near.x, far.x, q),
      y: between(near.y, far.y, q),
    };
    return [{ transform: stillFrom(camera, mobile) }, { transform: shadeFrom(camera, plane) }];
  });
  return { still: frames.map((f) => f[0]), shade: frames.map((f) => f[1]) };
}

/**
 * The shadow at frame one, rendered by the scene from straight ahead with the
 * pack left out. In the page itself: it has to be there with the pack.
 * `left`, `top`, `width` and `height` are its place on the wall (cm).
 */
const SHADE = {
  left: -5,
  top: 6,
  width: 8.5,
  height: 14.5,
  src: "data:image/webp;base64,UklGRuIDAABXRUJQVlA4WAoAAAAQAAAAZQAArQAAQUxQSFADAAARf2CQbaRDWN8f9yEiIof8XKCYbZuVOMNU4JgKGFKBQyoQ0kCErUBMAxFTAdqBmAYipoE9NeChglMayGIFWS6/GZjv+8g5/39dEf2H4Ehy3KbZ9GJJOzcn9Bec38MhRIeXrhBCSla7QrhSKiV7Hcbpyr5SQeB7fMJUKhhGcajlqlINgmiUpIaCB7c/GEZJms1qsiBVAHOW53M+BdQRzOJ+OU8TJqEfTTKYu7pSMOwMR9lidX887cFpEmnJDIaTbHW3e7qc9/eFoZKCzGiyKLan5wp8MAzADgnYyfK7Y1nB4LKrd1a66lE2S2Iyu/JUVQ3m07EpiYXucRJ5rho8Paxr9jpU7MaGRLAKGnZn4zhUXk8QqCzjctqtl1ofpzB4qpBiA8JVwMZOdTnX1J8Ux/YK0trfhZ1BlK4ApPk0CX0Uo0yD86GYp3EA21hw7h9gCQon1Xm/huJ7Ag12aQnbvFQllHGoeqxc9vf5NPZ5qaBF0K1DarE8o7kYG571PwEPHduZezvKbo/cDN8v7ghUJySTK+SHl63gtECvBV7/IPg2BAc3SL5WJGIrrhmfJD4gUNEk35AwDh3rMa2+PFIgHu1OC7xqA+/HIGyBd/aTzcEYwKUUBVR+aEiRgw+2VvKDzs8qP2787wjWMBBtwpsf1GA7PxigLlvs+RGlC3rk/LTy482PGTlOK5HDwBxNSWCNTqkte34k2Yp+dfhp3TZ+lMj5IVLq4xQP79VBGVDz44U9ctpIqVH26ecQOfEvLXIkmc+oyAk037jfmwCHb9wpZTTMBAa8kSMHLeACOZxTakphzimRGwT9YaJbVkQfWl0oKYVADqCFQkwp6xNVYJQSyeMSBbTRBLZPJSml7C2UyaIAKSllb/uDYQJLIOG9ib24xlKuxUeOveilms9oELqNou80iKVGS2SwkcUFG11UsDHYTG7AYXN+GHBa1qFbNHje1aC7KLZHw/L0sDSDjaKwWJ52a/PMMZiYwrxfzlMyTrfR/e6+yKfjEGDz/n5d5LM0Dr0rHA60qyKfz9Ik8r2Ow+MwSRez2TRN4tCXV1jsa9M0SaLQ93pX+EySKAoDJQE+oyAIfOX1hOPwqfSQUnQcRqUxBFQ+XdkTMKByqofz/5rhAFZQOCBsAAAA0AcAnQEqZgCuAD/N5vBzP7gzLKBoA/A5iWlu4XVQ8IAd1osHHIIatnygh9qGpP9bL35w15blzEE8u7WEslBxyZxr0hanioAA/v3Jz++bkwKxkxAeA8ixUPoh3sI7zmverX0JQW2Z2OxDAAAA",
};

/**
 * The still's arrival and its way in, as CSS, from `ENTRANCE.appear` and
 * `ENTRANCE.preroll`. Declared together, in the poster's own markup, so the
 * two start on the same frame, and held on their first frame until the image
 * is in (`html[data-pack-still]`, set by STILL_READY_JS).
 */
export const PREROLL_CSS = (() => {
  const a = ENTRANCE.appear;
  const track = (name: string, at: (camera: Camera) => string, mobile: boolean) =>
    `@keyframes ${name}{${P.knots
      .map((t) => `${(t / P.duration) * 100}%{transform:${at(cameraAt(t, mobile))}}`)
      .join("")}}`;
  const keyframes = (mobile: boolean) =>
    track("pack-preroll", (camera) => stillFrom(camera, mobile), mobile) +
    track("pack-preroll-shade", (camera) => shadeFrom(camera, wall(mobile)), mobile);
  const svh = (cm: number) => `${+((cm / WINDOW_CM) * 100).toFixed(3)}svh`;
  return (
    keyframes(false) +
    `@media(max-width:${MOBILE_MAX_WIDTH - 1}px){${keyframes(true)}}` +
    `.pack-poster-motion img{animation:pack-preroll ${P.duration}s linear both}` +
    `.pack-poster-shade{left:calc(50% + ${svh(SHADE.left)});top:calc(50svh - ${svh(SHADE.top)});` +
    `width:${svh(SHADE.width)};height:${svh(SHADE.height)};` +
    `transform-origin:${svh(-SHADE.left)} ${svh(SHADE.top)};` +
    `background:url(${SHADE.src}) 0 0/100% 100%;animation:pack-preroll-shade ${P.duration}s linear both}` +
    `@keyframes pack-focus{from{filter:blur(${a.blur}px)}to{filter:blur(0)}}` +
    // (Not from nothing at all: a browser takes the first thing it paints for the page's picture.)
    `@keyframes pack-fade{from{opacity:.01}to{opacity:1}}` +
    `@keyframes pack-rise{from{translate:0 ${a.rise.from * 100}svh}to{translate:0 0}}` +
    `.pack-poster-motion{animation:pack-focus ${a.duration}s cubic-bezier(${a.ease.join(",")}) both,` +
    `pack-fade ${+(a.duration * a.fade).toFixed(3)}s linear both,` +
    `pack-rise ${a.rise.duration}s cubic-bezier(${a.rise.ease.join(",")}) both}` +
    `html:not([data-pack-still]) .pack-poster-motion,html:not([data-pack-still]) .pack-poster-motion :is(img,span){animation-play-state:paused}`
  );
})();
