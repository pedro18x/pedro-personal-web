/**
 * Trackball spin helpers for the pack. Lives apart from rig.ts so that three.js
 * is only loaded with the scene chunk.
 */
import * as THREE from "three";
import type { Rig } from "./rig";
import { SPIN } from "./tunables";

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();

/** Give the rig its quaternion once the scene module is loaded. Idempotent. */
export function ensureSpin(rig: Rig): void {
  if (!rig.packSpin) rig.packSpin = new THREE.Quaternion();
}

/** Rotate the pack's spin by screen-space angles (radians): ax about X, ay about Y. */
export function spinBy(rig: Rig, ax: number, ay: number): void {
  tmpQ.setFromAxisAngle(AXIS_Y, ay);
  rig.packSpin.premultiply(tmpQ);
  tmpQ.setFromAxisAngle(AXIS_X, ax);
  rig.packSpin.premultiply(tmpQ);
}

/** The pack in a hand, or square: no momentum, no face to come to. */
export function stillSpin(rig: Rig): void {
  rig.packVel.x = rig.packVel.y = rig.packVel.z = 0;
  rig.packFace = null;
}

const FACES = {
  front: new THREE.Quaternion(),
  back: new THREE.Quaternion().setFromAxisAngle(AXIS_Y, Math.PI),
};
/** Turn `q` by the angular velocity `v` over `dt` seconds. */
const turnBy = (q: THREE.Quaternion, v: { x: number; y: number; z: number }, dt: number) => {
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed < 1e-6) return;
  tmpV.set(v.x / speed, v.y / speed, v.z / speed);
  q.premultiply(tmpQ.setFromAxisAngle(tmpV, speed * dt)).normalize();
};
const ahead = new THREE.Quaternion();
const left = new THREE.Quaternion();

/**
 * A pack let go turned: its momentum carries it, and as that runs low it
 * comes round to the face it was turning to, upright, on a spring. Left where
 * the momentum ended it stood edge-on for good, with no picture and no seal
 * to pull. `pace` hurries the spring (reduced motion). Returns whether it is
 * still moving.
 */
export function stepSpin(rig: Rig, dt: number, decay: number, pace = 1): boolean {
  const { packVel: v, packSpin: q } = rig;
  const speed = Math.hypot(v.x, v.y, v.z);
  if (!rig.packFace) {
    if (speed > SPIN.caught) {
      turnBy(q, v, dt);
      const keep = Math.exp(-decay * dt);
      v.x *= keep;
      v.y *= keep;
      return true;
    }
    if (speed === 0 && Math.abs(q.w) > 0.999999) return false;
    // Which way it faces once what is left of the momentum has turned it.
    turnBy(ahead.copy(q), v, SPIN.look);
    rig.packFace = tmpV.set(0, 0, 1).applyQuaternion(ahead).z > SPIN.backFrom ? "front" : "back";
  }
  const face = FACES[rig.packFace];
  const rate = SPIN.spring * pace;
  let moving = true;
  for (let i = 0; i < 4; i++) {
    const h = dt / 4;
    left.copy(q).invert().premultiply(face);
    const sign = left.w < 0 ? -1 : 1;
    const sin = Math.hypot(left.x, left.y, left.z);
    const angle = 2 * Math.atan2(sin, Math.abs(left.w));
    const pull = sin < 1e-7 ? 0 : (sign * angle * rate * rate) / sin;
    const drag = 2 * SPIN.damping * rate;
    v.x += (left.x * pull - v.x * drag) * h;
    v.y += (left.y * pull - v.y * drag) * h;
    v.z += (left.z * pull - v.z * drag) * h;
    turnBy(q, v, h);
    moving = angle > 0.002 || Math.hypot(v.x, v.y, v.z) > 0.01;
  }
  if (moving) return true;
  q.copy(face);
  v.x = v.y = v.z = 0;
  // On its back it stays caught, so it is not measured again until it is taken.
  return false;
}

/** Dot of the pack's forward axis with the camera axis: 1 = squarely facing the viewer. */
export function packFacing(rig: Rig): number {
  return tmpV.set(0, 0, 1).applyQuaternion(rig.packSpin).z;
}
