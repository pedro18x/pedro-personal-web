import { TUG } from "./tunables";

/**
 * The pack in a hand that has its seal and pulls some other way than the seam
 * tears: it gives after the finger, less the further that goes, turns about
 * the place it is held by, and springs back once let go. World cm, y up.
 */
export interface Tug {
  /** Where the hand has the pack from rest, and how fast that changes. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where the finger wants it. */
  tx: number;
  ty: number;
  /** The place it is held by, from the pack's middle. */
  at: { x: number; y: number };
}

export const tug = (): Tug => ({ x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, at: { x: 0, y: 0 } });

const give = (pull: number) => (TUG.most * pull) / (Math.abs(pull) + TUG.soft);

/**
 * A finger that has come `dx`, `dy` since it took the seal. Along the seam the
 * strip follows it, so only the other ways move the pack, and they stop as the
 * seam (`torn`, 0..1) comes apart.
 */
export function pullTug(t: Tug, dx: number, dy: number, torn: number): void {
  const k = Math.min(1, torn / TUG.until);
  const whole = 1 - k * k * (3 - 2 * k);
  t.tx = give(Math.min(0, dx)) * whole;
  t.ty = give(dy) * whole;
}

export function dropTug(t: Tug): void {
  t.tx = t.ty = 0;
}

/** One frame of it. True while it still moves. */
export function stepTug(t: Tug, dt: number, held: boolean, calm: boolean): boolean {
  const { spring, damping } = held ? TUG.held : TUG.back;
  const share = calm ? 1 : damping;
  // Small steps: a slow frame must not throw a stiff spring.
  const steps = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    t.vx += ((t.tx - t.x) * spring * spring - 2 * share * spring * t.vx) * h;
    t.vy += ((t.ty - t.y) * spring * spring - 2 * share * spring * t.vy) * h;
    t.x += t.vx * h;
    t.y += t.vy * h;
  }
  const off = Math.hypot(t.tx - t.x, t.ty - t.y);
  if (off > 1e-3 || Math.hypot(t.vx, t.vy) > 1e-2) return true;
  t.x = t.tx;
  t.y = t.ty;
  t.vx = t.vy = 0;
  return false;
}
