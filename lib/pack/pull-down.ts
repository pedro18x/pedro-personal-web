/**
 * Putting the open card back by hand on a touch screen: a finger that sets off
 * down the card carries it, one to one, while the hand comes in from either
 * side to take it. Let go low, or flicked, it goes back; let go early, it
 * returns to where it was held.
 */
import { CAMERA } from "./tunables";
import { handPose, oneCardHand, recededPose, worldPerPx, type Pose, type Viewport } from "./layout";

const PULL = {
  /** How much further down than across a finger must set off to carry the card and not turn it. */
  steeper: 1.2,
  /** Let go this far down (CSS px, or this share of a short screen), it goes back. */
  far: 104,
  farShare: 0.18,
  /** Or let go moving down at least this fast (px/s), once it has come this far. */
  flick: 420,
  flickFrom: 14,
  /** Pulled up there is nowhere to go: it gives this much at most (px), ever more slowly. */
  give: 34,
  /** How far the hand comes in, and the card toward it, by the time it is far enough. */
  meet: 0.42,
};

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export const setsOffDown = (dx: number, dy: number) => Math.abs(dy) > Math.abs(dx) * PULL.steeper;

/** `dy` in CSS px down the screen, `speed` in px/s. */
export const putsBack = (vp: Viewport, dy: number, speed: number) =>
  speed > PULL.flick
    ? dy > PULL.flickFrom
    : speed > -PULL.flick / 3 && dy > Math.min(PULL.far, vp.height * PULL.farShare);

/** One pixel under the finger, in world units at the card's own depth. */
export const pxAt = (vp: Viewport, z: number) =>
  (worldPerPx(vp) * (CAMERA.distance - z)) / CAMERA.distance;

/** Every card's pose with card `i` pulled `dy` px from `from`; null leaves a card where it is. */
export function pulledPoses(
  vp: Viewport,
  count: number,
  i: number,
  from: Pose,
  dy: number,
): (Pose | null)[] {
  const near = Math.min(1, Math.max(0, dy) / Math.min(PULL.far, vp.height * PULL.farShare) / 1.4);
  const met = PULL.meet * near * (2 - near);
  return Array.from({ length: count }, (_, j) => {
    if (j !== i) {
      if (!oneCardHand(vp)) return null;
      const away = recededPose(vp, j, i);
      const hand = handPose(vp, j, i);
      return {
        ...away,
        x: mix(away.x, hand.x, met),
        y: mix(away.y, hand.y, met),
        z: mix(away.z, hand.z, met),
        rz: mix(away.rz, hand.rz, met),
        s: mix(away.s, hand.s, met),
      };
    }
    const hand = handPose(vp, i, i);
    const z = mix(from.z, hand.z, met * 0.5);
    const down = dy > 0 ? dy : -PULL.give * (1 - Math.exp(dy / (PULL.give * 3)));
    return {
      ...from,
      y: from.y - down * pxAt(vp, z),
      z,
      s: mix(from.s, hand.s, met * 0.5),
    };
  });
}
