/**
 * A card held where no pointer hovers (a phone, a tablet). Under a mouse the
 * open card leans toward the pointer, and its light and its finish move with
 * it. In a hand it has three things to answer instead, each within the pointer
 * tilt's own range, and together never far past it (`limitHeld`):
 *
 *  - a finger on it: the scene's handlers lean it toward the touch;
 *  - the device turning in the hand: the card turns with it, and comes level
 *    again while the device is held still (`turnHold`, `easeHold`);
 *  - neither: a slow sway, so the light keeps moving over the print. It gives
 *    way to a finger or a turn made on purpose at once, and drifts back as the
 *    card comes level. A hand's tremor and a sensor's noise are no such turn:
 *    what counts is how far the card has been turned, never how fast.
 *
 * Paused, the last two stop: the card comes level and stays there, and only a
 * finger moves it (`stillHold`).
 *
 * The device's turn is read from two orientation samples as one rotation in
 * the device's own frame (`deviceQuat`, then flex.ts's `turnBetween`), never
 * from the three angles apart: held upright those swing through each other while the device
 * barely moves. Pure numbers, no three.
 */
import type { Quat } from "./flex";
import { HOLD, TILT } from "./tunables";

const RAD = Math.PI / 180;

export interface Hold {
  /** True on a device with no pointer to hover with: its open card is held. */
  on: boolean;
  /** A finger is on the open card. */
  touched: boolean;
  /** The device's turn the card still shows, radians about the screen's x and y: a sum that eases to nothing. */
  tx: number;
  ty: number;
  /** When that sum was last brought up to date, ms on the page's clock. */
  at: number;
  /** The same turn as drawn: limited to the tilt's range and damped. */
  x: number;
  y: number;
  /** 0..1 how free the card is to sway. */
  free: number;
  /** The sway's own clock, seconds. */
  clock: number;
}

export const hold = (): Hold => ({
  on: false,
  touched: false,
  tx: 0,
  ty: 0,
  at: 0,
  x: 0,
  y: 0,
  free: 1,
  clock: 0,
});

/**
 * A device orientation as a unit quaternion (x, y, z, w): alpha about z,
 * then beta about the turned x, then gamma about the turned y, in degrees,
 * as the deviceorientation event gives them.
 */
export function deviceQuat(alpha: number, beta: number, gamma: number, out: Quat): Quat {
  const cz = Math.cos((alpha * RAD) / 2);
  const sz = Math.sin((alpha * RAD) / 2);
  const cx = Math.cos((beta * RAD) / 2);
  const sx = Math.sin((beta * RAD) / 2);
  const cy = Math.cos((gamma * RAD) / 2);
  const sy = Math.sin((gamma * RAD) / 2);
  out[0] = sx * cy * cz - cx * sy * sz;
  out[1] = cx * sy * cz + sx * cy * sz;
  out[2] = cx * cy * sz + sx * sy * cz;
  out[3] = cx * cy * cz - sx * sy * sz;
  return out;
}

/** What is left of the device's turn at `now`: held still, the card comes level. */
export function easeHold(h: Hold, now: number): void {
  const dt = Math.max(0, now - h.at) / 1000;
  h.at = now;
  if (dt === 0) return;
  const left = Math.exp(-dt / HOLD.ease);
  h.tx *= left;
  h.ty *= left;
}

/**
 * The device turned by (`dx`, `dy`) radians about its own x and y axes, with
 * the page drawn at `angle` degrees to the device (0 upright, 90 and 270 on
 * its sides). The card turns the same way: the top of the device toward the
 * eye brings the top of the card toward it.
 */
export function turnHold(h: Hold, dx: number, dy: number, angle: number, now: number): void {
  easeHold(h, now);
  // The device's axes as the page's: its x is the page's right when upright.
  const c = Math.cos(angle * RAD);
  const s = Math.sin(angle * RAD);
  h.tx += (dx * c - dy * s) * HOLD.gain;
  h.ty += (dx * s + dy * c) * HOLD.gain;
}

/** Nothing of the device's turn is left: the card is level and free to sway from the start. */
export function restHold(h: Hold): void {
  h.tx = h.ty = h.x = h.y = 0;
  h.clock = 0;
  h.free = 1;
}

/**
 * The same frame while the page is paused: the sway and the device's turn run
 * out where they are, and the card is level. False once it is, and nothing is
 * left to draw.
 */
export function stillHold(
  h: Hold,
  now: number,
  dt: number,
  out: { x: number; y: number },
): boolean {
  h.tx = h.ty = 0;
  stepHold(h, now, dt, out, HOLD.stillRate);
  if (h.free > 0.002 || Math.hypot(h.x, h.y) > 0.0002) return true;
  h.free = h.x = h.y = out.x = out.y = 0;
  return false;
}

const limit = (v: number, max: number): number => max * Math.tanh(v / max);

/**
 * A finger's lean and the hand's own motion added up (radians): as it is up
 * to the pointer tilt's range, and past that ever more slowly, to HOLD.over
 * degrees more at the very most. A finger on a corner of a device that is
 * turning never tips the card further than that.
 */
export function limitHeld(sum: number): number {
  const max = TILT.card * RAD;
  const a = Math.abs(sum);
  if (a <= max) return sum;
  const over = HOLD.over * RAD;
  return Math.sign(sum) * (max + over * Math.tanh((a - max) / over));
}
const smooth01 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * One frame of the held card, `dt` seconds on: writes the tilt it adds
 * (radians about x and y) into `out`. The device's turn is limited to the
 * pointer tilt's range and damped; the sway starts level and never repeats
 * (two unrelated periods on each axis).
 */
export function stepHold(
  h: Hold,
  now: number,
  dt: number,
  out: { x: number; y: number },
  stopping = 0,
): { x: number; y: number } {
  easeHold(h, now);
  const max = TILT.card * RAD;
  const k = 1 - Math.exp(-HOLD.follow * dt);
  h.x += (limit(h.tx, max) - h.x) * k;
  h.y += (limit(h.ty, max) - h.y) * k;
  // The sway has the card to itself up to HOLD.tremor of turn, and none of
  // it from twice that.
  const turned = Math.hypot(h.tx, h.ty) / RAD;
  const room = h.touched || stopping ? 0 : 1 - smooth01(turned / HOLD.tremor - 1);
  const rate = room < h.free ? stopping || HOLD.yieldRate : HOLD.returnRate;
  h.free += (room - h.free) * (1 - Math.exp(-rate * dt));
  h.clock += dt;
  const wave = (period: number) => Math.sin((2 * Math.PI * h.clock) / period);
  const P = HOLD.periods;
  const main = 1 - HOLD.fine;
  out.x = h.x + h.free * HOLD.pitch * RAD * (main * wave(P.pitch) + HOLD.fine * wave(P.pitchFine));
  out.y = h.y + h.free * HOLD.yaw * RAD * (main * wave(P.yaw) + HOLD.fine * wave(P.yawFine));
  return out;
}
