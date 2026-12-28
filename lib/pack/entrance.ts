/**
 * The opening scene: discover the object. One continuous shot that begins
 * with the whole pack at three quarters and turns to the interactive framing.
 *
 * The scene is driven by four parameters on the rig (`rig.entrance`): the
 * first beat's drift, the reveal, the weight of the settle and the grazing
 * light's sweep. The timeline tweens those; `applyEntrance` turns them into
 * one composition every frame: the pack's pose, the camera's position and
 * target, the shadow softness, the studio reflection's rotation and the
 * grazing light. Nothing else writes those while the scene plays, and the
 * same function serves a resize, a scrub in development and the early
 * settle a deliberate input asks for.
 *
 * The shot starts before the scene can render: the page's still of frame
 * one comes into focus (`ENTRANCE.appear`), round toward the visitor and
 * closer (`ENTRANCE.preroll`, preroll.ts). The camera follows that
 * animation's own clock (`preroll`), so the cut to the live scene lands on
 * the same pixels mid-move, and everything the scene adds (the turn, the
 * light, the pull-back) eases in from rest there.
 */
import * as THREE from "three";
import { isMobile, packPose, stackPose, type Viewport } from "./layout";
import { prerollAt, stillView } from "./preroll";
import type { EntranceParams, Rig } from "./rig";
import { CAMERA, ENTRANCE, IDLE, PACK } from "./tunables";

const deg = (d: number): number => (d * Math.PI) / 180;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

export type EntranceBeat = keyof typeof ENTRANCE.beats;

/** The camera that every interactive phase uses: the product camera, on axis. */
export function restCamera(rig: Rig): void {
  const c = rig.camera;
  c.x = 0;
  c.y = 0;
  c.z = CAMERA.distance;
  c.tx = 0;
  c.ty = 0;
  c.tz = 0;
}

const euler = new THREE.Euler();
const rot = new THREE.Quaternion();
const corner = new THREE.Vector3();
const eye = new THREE.Vector3();
const target = new THREE.Vector3();
const toRest = new THREE.Vector3(0, 0, 1);
const upAxis = new THREE.Vector3(0, 1, 0);
const normal = new THREE.Vector3();
const view = new THREE.Vector3();
const light = new THREE.Vector3();

/** Places the grazing light at rest: a faint rim on the strip. */
export function restGraze(rig: Rig): void {
  const r = ENTRANCE.graze.restDirection;
  const len = Math.hypot(r.x, r.y, r.z);
  rig.graze.x = (r.x / len) * 12;
  rig.graze.y = (r.y / len) * 12;
  rig.graze.z = (r.z / len) * 12;
  rig.graze.gain = ENTRANCE.graze.rest;
}

/**
 * Composes the scene for the rig's current parameters and viewport. Called
 * by the timeline every frame, by a resize, and once for the first frame.
 */
export function applyEntrance(rig: Rig, vp: Viewport): void {
  const p = rig.entrance;
  const rest = packPose(vp);
  const cfg = isMobile(vp) ? ENTRANCE.mobile : ENTRANCE.desktop;
  const S = ENTRANCE.start;
  const u = clamp01(p.u);
  const w = clamp01(p.w);
  const d = clamp01(p.d);
  const H = PACK.height * rest.s;

  // The pack: from its turned, lifted start to the pose it settles from,
  // then the settle itself: down to rest height, in to the wall, one nod.
  const back = 1 - u;
  const lift = 1 - w;
  const nod = -deg(ENTRANCE.settle.nod) * Math.sin(Math.PI * w) * (1 - 0.45 * w);
  const pose = rig.pack;
  pose.x = rest.x + back * S.dx * H;
  pose.y = rest.y + back * S.dy * H + lift * ENTRANCE.settle.drop * H;
  pose.z = rest.z + back * S.dz + lift * ENTRANCE.settle.out;
  pose.rx = rest.rx + back * deg(S.pitch) + nod;
  pose.ry = rest.ry + back * deg(S.turn) + (1 - d) * deg(ENTRANCE.drift.turn);
  pose.rz = rest.rz + back * deg(S.roll);
  pose.s = rest.s;
  rig.cards.forEach((c, i) => Object.assign(c, stackPose(i, pose)));

  // The camera: frame the whole floating pack first, then move around its
  // folded side toward the interactive axis. Distance changes in log space
  // so the dolly has a consistent perceived pace on each aspect ratio.
  euler.set(pose.rx, pose.ry, pose.rz);
  rot.setFromEuler(euler);
  corner
    .set(cfg.target.x - ENTRANCE.drift.pan * (1 - d), cfg.target.y, cfg.target.z)
    .multiplyScalar(rest.s)
    .applyQuaternion(rot);
  corner.x += pose.x;
  corner.y += pose.y;
  corner.z += pose.z;
  // Linear in u: the timeline's ease-out already brings the move to rest at
  // the hand-over, and a smoothstep here would restart it from stillness.
  target.copy(corner).multiplyScalar(1 - u);
  // (Already some of the way round to the face: the still's own turn, on its
  // clock. The lerp takes it in, so there is nothing to hand back.)
  eye
    .set(cfg.eye.x, cfg.eye.y, cfg.eye.z)
    .normalize()
    .applyAxisAngle(upAxis, -(preroll(rig, vp)?.turn ?? 0))
    .applyQuaternion(rot);
  eye.lerp(toRest, u).normalize();
  // A shallow arc carries the camera round with the turn, so the front opens
  // from the first frame.
  // Its position and velocity vanish at both ends, preserving the first composition and
  // the hand-over. The small crane move gives the pull-back depth without roll.
  const arc = Math.sin(Math.PI * u) ** 2;
  eye.applyAxisAngle(upAxis, deg(ENTRANCE.arc.yaw) * arc);
  const near = cfg.distance * H * (1 - ENTRANCE.drift.dolly * (1 - d));
  const dist = Math.exp(Math.log(near) + (Math.log(CAMERA.distance) - Math.log(near)) * u);
  const c = rig.camera;
  c.tx = target.x;
  c.ty = target.y;
  c.tz = target.z;
  c.x = target.x + eye.x * dist;
  c.y = target.y + eye.y * dist + ENTRANCE.arc.lift * H * arc;
  c.z = target.z + eye.z * dist;

  // Shadow: wide while the pack floats off the wall, tightening as it lands.
  const sh = ENTRANCE.shadow;
  rig.shadowSoft = sh.lifted * lift + (sh.start - sh.lifted) * back;
  // The studio reflection: turned away at frame one, it swings through the
  // light beat (the tall panel's reflection slides across the crimp and
  // down the pouch) and settles as the front comes round.
  const g = clamp01(p.g);
  const swing = Math.sin(Math.PI * g) * deg(ENTRANCE.env.sweep);
  rig.envSpin = deg(ENTRANCE.env.spin) * back - swing * (1 - u);
  // The grazing light. A highlight sits where the surface's normal halves
  // the angle between the eye and the light, so the light is placed at the
  // eye's mirror image about a normal that pitches from the crimp's ridges
  // down to the pouch's face over the sweep: the highlight follows the
  // geometry because the geometry is what places it. Its gain rises and
  // falls once, then eases to the faint rim it keeps.
  const gz = ENTRANCE.graze;
  const tilt = deg(gz.tilt.from + (gz.tilt.to - gz.tilt.from) * g);
  const across = deg(gz.across.from + (gz.across.to - gz.across.from) * g);
  normal
    .set(Math.sin(across) * Math.cos(tilt), Math.sin(tilt), Math.cos(across) * Math.cos(tilt))
    .applyQuaternion(rot)
    .normalize();
  view.set(c.x - corner.x, c.y - corner.y, c.z - corner.z).normalize();
  light
    .copy(normal)
    .multiplyScalar(2 * normal.dot(view))
    .sub(view)
    .normalize();
  const env = Math.pow(Math.sin(Math.PI * g), 1.3);
  const settled = smooth((g - 0.85) / 0.15);
  const r = gz.restDirection;
  const rl = Math.hypot(r.x, r.y, r.z);
  // (The rest position is the one restGraze sets, so the hand-over changes nothing.)
  rig.graze.x = (corner.x + light.x * 12) * (1 - settled) + (r.x / rl) * 12 * settled;
  rig.graze.y = (corner.y + light.y * 12) * (1 - settled) + (r.y / rl) * 12 * settled;
  rig.graze.z = (corner.z + light.z * 12) * (1 - settled) + (r.z / rl) * 12 * settled;
  rig.graze.gain = gz.rest * settled + gz.peak * env;
}

/** Parameters at the first frame; the camera follows the still's own move from here. */
export function primeEntrance(rig: Rig, vp: Viewport): void {
  rig.entrance.d = 0;
  rig.entrance.u = 0;
  rig.entrance.w = 0;
  rig.entrance.g = 0;
  rig.preroll = true;
  applyEntrance(rig, vp);
}

/** Parameters at the end: the interactive pose and camera. */
export function finishEntrance(rig: Rig, vp: Viewport): void {
  rig.entrance.d = 1;
  rig.entrance.u = 1;
  rig.entrance.w = 1;
  rig.entrance.g = 1;
  rig.preroll = false;
  applyEntrance(rig, vp);
  restCamera(rig);
  restGraze(rig);
}

/** The still's move: the CSS animation on the poster (see PREROLL_CSS). */
let still: Animation | null = null;

/**
 * Seconds into the still's move, on the document's animation clock (the one
 * CSS samples each frame with), or null when the shot does not carry it:
 * reduced motion hides the still, and pages that skip the shot never use it.
 */
function stillClock(rig: Rig): number | null {
  if (!rig.preroll || typeof document === "undefined") return null;
  still ??=
    document
      .querySelector(".pack-poster-motion img")
      ?.getAnimations()
      .find((a) => a instanceof CSSAnimation && a.animationName === "pack-preroll") ?? null;
  const now = document.timeline.currentTime;
  const start = still?.startTime;
  if (now === null || start === null || start === undefined) return null;
  return (Number(now) - Number(start)) / 1000;
}

/** Where that move has got to. */
function preroll(rig: Rig, vp: Viewport): ReturnType<typeof prerollAt> | null {
  const t = stillClock(rig);
  return t === null ? null : prerollAt(t, isMobile(vp));
}

/**
 * The camera's lens zoom while the shot carries the still's move: the
 * still's own curve at this frame's time, so the cut changes no pixel, then
 * handed back to 1 in step with the reveal, as the dolly is (in log space, so
 * the two are one growth): on a curve of its own it held the pack back half
 * way and let it swell again at the end.
 */
export function entranceZoom(rig: Rig, vp: Viewport): number {
  const zoom = preroll(rig, vp)?.zoom ?? 1;
  return zoom ** (1 - clamp01(rig.entrance.u));
}

/** How far below its place the still has the pack by now (share of the window's height), handed back as the zoom is. */
export function entranceRise(rig: Rig): number {
  const { from, duration } = ENTRANCE.appear.rise;
  const t = stillClock(rig);
  if (t === null || t >= duration) return 0;
  return from * (1 - riseEase(t / duration)) * (1 - clamp01(rig.entrance.u));
}

const bend = new THREE.Matrix4();
const toPack = new THREE.Matrix4();

/**
 * The still is flat and the pack is not. Once the still has come some way
 * round, what is printed on the pouch's full middle would be up to 7 px (on a
 * laptop) from where the still has it: two kites, for as long as the cut takes.
 * So the scene takes over drawn as the still draws it, each point brought to
 * the still's sheet along its line to the eye the still was taken from, and
 * the pack gets its depth back as the reveal turns it. Only where things land
 * in the picture: the light is worked out on the pack's true shape.
 *
 * `camera.projectionMatrix` is changed in place, for the pack at `pack`. False
 * when there is nothing to do.
 */
export function drawAsStill(
  rig: Rig,
  vp: Viewport,
  pack: THREE.Object3D,
  camera: THREE.Camera,
): boolean {
  if (!preroll(rig, vp)) return false;
  // (Not quite all of it: what is in front has to stay in front, and closer
  // than this the pouch and its lining show through one another at the edges.)
  const flat = 0.94 * (1 - clamp01(rig.entrance.u)) ** 2;
  if (flat <= 0) return false;
  const { eye: e, sheet } = stillView(isMobile(vp));
  const k = flat / (e[2] - sheet);
  const o = k * sheet;
  bend.set(1, 0, -k * e[0], o * e[0], 0, 1, -k * e[1], o * e[1], 0, 0, 1 - k * e[2], o * e[2], 0, 0, -k, 1 + o); // prettier-ignore
  camera.updateMatrixWorld();
  pack.updateWorldMatrix(true, false);
  toPack.copy(pack.matrixWorld).invert().multiply(camera.matrixWorld);
  camera.projectionMatrix
    .multiply(camera.matrixWorldInverse)
    .multiply(pack.matrixWorld)
    .multiply(bend)
    .multiply(toPack);
  return true;
}

/**
 * cubic-bezier(x1, y1, x2, y2) as a GSAP ease: solves x for t by Newton's
 * method (the curves used here are monotonic), then returns y.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const bez = (t: number, a: number, b: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  const slope = (t: number, a: number, b: number) =>
    3 * a * (1 - t) ** 2 + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let k = 0; k < 8; k++) {
      const dx = bez(t, x1, x2) - x;
      const d = slope(t, x1, x2);
      if (Math.abs(dx) < 1e-6 || d === 0) break;
      t -= dx / d;
    }
    return bez(t, y1, y2);
  };
}

const riseEase = cubicBezier(...ENTRANCE.appear.rise.ease);

export interface EntranceHooks {
  onUpdate: () => void;
  onBeat: (beat: EntranceBeat) => void;
  onDone: () => void;
}

/**
 * Adds the opening scene to a timeline, beat by beat, and returns it. The
 * timeline is the only writer of `rig.entrance`; every frame composes the
 * scene from those values, for the window as it is by then (`view`).
 */
export function buildEntrance(
  timeline: gsap.core.Timeline,
  rig: Rig,
  view: () => Viewport,
  hooks: EntranceHooks,
): gsap.core.Timeline {
  const B = ENTRANCE.beats;
  const e = rig.entrance;
  e.d = 0;
  e.u = 0;
  e.w = 0;
  e.g = 0;
  for (const k of PARAMS) speed[k] = 0;
  let last = { ...e, t: 0 };
  const apply = () => {
    const t = timeline.time();
    const dt = (t - last.t) / timeline.timeScale();
    if (dt > 0) {
      for (const k of PARAMS) speed[k] = (e[k] - last[k]) / dt;
      last = { ...e, t };
    }
    applyEntrance(rig, view());
    hooks.onUpdate();
  };
  for (const beat of Object.keys(B) as EntranceBeat[]) {
    timeline.addLabel(beat, B[beat]);
    if (beat !== "material") timeline.call(() => hooks.onBeat(beat), undefined, beat);
  }
  // Beat 1: the drift, easing in under the still's move.
  timeline.to(e, { d: 1, duration: ENTRANCE.driftDuration, ease: "sine.inOut" }, "material");
  // Beat 2: the light crosses the crimp as the view changes.
  timeline.to(e, { g: 1, duration: ENTRANCE.lightDuration, ease: "sine.inOut" }, "light");
  // Beat 3: the reveal, one continuous pull-back.
  timeline.to(
    e,
    { u: 1, duration: ENTRANCE.revealDuration, ease: cubicBezier(...ENTRANCE.revealEase) },
    "reveal",
  );
  // Beat 4: weight, under the turn's glide, so the pack drops onto the wall
  // while the camera is still closing in and lands in one move. The resting
  // sway fades in under it (its own beat), so the pack never comes to a dead
  // stop.
  timeline.to(e, { w: 1, duration: ENTRANCE.weightDuration, ease: "sine.inOut" }, "weight");
  rig.idle.v = 0;
  timeline.to(
    rig.idle,
    { v: 1, duration: Math.min(IDLE.fadeIn, B.ready - B.sway), ease: "sine.inOut" },
    "sway",
  );
  timeline.eventCallback("onUpdate", apply);
  timeline.call(
    () => {
      finishEntrance(rig, view());
      hooks.onUpdate();
      hooks.onDone();
    },
    undefined,
    "ready",
  );
  apply();
  return timeline;
}

const PARAMS = ["d", "u", "w", "g"] as const;
/** How fast each parameter moves (per second), kept for a press that cuts the shot short. */
const speed: EntranceParams = { d: 0, u: 0, w: 0, g: 0 };

/**
 * A deliberate input finishes the scene from wherever it is: every
 * parameter goes on to its end value at the speed it had, picks up and comes
 * to rest, all together, so the camera, the pack and the light arrive at the
 * interactive composition as one movement. Begun again part way (a tear, an
 * opening) with the time that is left, it is the same movement still.
 */
export function settleEntrance(
  timeline: gsap.core.Timeline,
  rig: Rig,
  view: () => Viewport,
  duration: number,
  onUpdate: () => void,
): void {
  const e = rig.entrance;
  // What is left of each: s^3 (a + b s), s running from 1 to 0. Its value and
  // speed are the parameter's at s = 1, and it stops without a jolt at 0.
  const left = PARAMS.map((k) => {
    const rest = 1 - e[k];
    const v = Math.min(speed[k] * duration, 3 * rest);
    return { k, a: 4 * rest - v, b: v - 3 * rest };
  });
  const clock = { s: 1 };
  timeline.to(
    clock,
    {
      s: 0,
      duration,
      ease: "none",
      onUpdate: () => {
        const { s } = clock;
        for (const { k, a, b } of left) {
          e[k] = 1 - s ** 3 * (a + b * s);
          speed[k] = (s ** 2 * (3 * a + 4 * b * s)) / duration;
        }
        applyEntrance(rig, view());
        onUpdate();
      },
      onComplete: () => {
        finishEntrance(rig, view());
        onUpdate();
      },
    },
    0,
  );
}
