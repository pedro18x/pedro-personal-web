import type { Vec3 } from "./rig";
import { PACK, TEAR } from "./tunables";

/**
 * Where a finger that took the strip at `from` and is at `to` has the hand,
 * which was at `rest`. Taken in the middle, it catches the finger up by the
 * strip's far end, so a drag to there tears it all.
 */
export function tearReach(from: number, to: number, rest: number): number {
  const { over, ahead } = TEAR.reach;
  const behind = from - rest;
  const left = PACK.width / 2 - from;
  const k = Math.max(0, Math.min(1, (to - from) / Math.max(over, Math.min(left, behind * 1.5))));
  return to - behind + Math.max(0, behind + ahead) * k * k * (3 - 2 * k);
}

/**
 * How far along the seam a finger that has come `dx`, `dy` from `from` pulls
 * it. At the seal the corner peels up as well as along. Further in, a pull
 * across the seam does not tear the corner at its other end.
 */
export function alongSeam(from: number, dx: number, dy: number): number {
  const { peel } = TEAR.reach;
  const smooth = (v: number) => {
    const u = Math.max(0, Math.min(1, v));
    return u * u * (3 - 2 * u);
  };
  const seal = 1 - smooth((from + PACK.width / 2) / (PACK.width * peel.within) - 0.5);
  const across = 0.3 * Math.abs(dy) * (1 - seal) * (1 - smooth(dx / 2.5));
  const up = peel.most * smooth(dy / peel.over) * seal * smooth(1 + dx / 1.5);
  return dx <= 0 ? dx + up : Math.max(0, dx - across) + up;
}

/** Exact critically damped step. The pouch owns both position and velocity. */
export function followTearHand(
  hand: Vec3,
  velocity: Vec3,
  target: Vec3,
  dt: number,
  response: number,
): boolean {
  const decay = Math.exp(-response * dt);
  let moving = false;
  for (const axis of ["x", "y", "z"] as const) {
    const offset = hand[axis] - target[axis];
    const carry = velocity[axis] + response * offset;
    hand[axis] = target[axis] + (offset + carry * dt) * decay;
    velocity[axis] = (velocity[axis] - response * carry * dt) * decay;
    if (Math.abs(hand[axis] - target[axis]) > 1e-4 || Math.abs(velocity[axis]) > 1e-3) {
      moving = true;
    } else {
      hand[axis] = target[axis];
      velocity[axis] = 0;
    }
  }
  return moving;
}
