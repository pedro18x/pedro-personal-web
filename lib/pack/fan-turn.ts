/**
 * Turning a phone's hand from card to card. The hand has one place, in cards
 * and fractions of a card, and every card's pose follows from it: an arrow, a
 * finger and a finger letting go all move that one number, so the two cards
 * changing places always draw apart, change depth and close up together, from
 * wherever the hand was and at the speed it had.
 */
import gsap from "gsap";
import { fanAt, fanTravel, handPose, type Pose, type Viewport } from "./layout";
import { settling } from "./release";
import type { Rig } from "./rig";
import { EASE, TIMING } from "./tunables";

const KEYS = ["x", "y", "z", "rx", "ry", "rz", "s"] as const;

/** Every card where the hand has it, and what is left of where it was taken from. */
export function placeFan(rig: Rig, vp: Viewport): void {
  const { at, left, off } = rig.fan;
  rig.cards.forEach((card, k) => {
    const place = handPose(vp, k, at);
    for (const key of KEYS) card[key] = place[key] + (off[k]?.[key] ?? 0) * left;
  });
}

/** Take the hand at `at`, with every card still where it is: nothing jumps. */
export function takeFan(rig: Rig, vp: Viewport, at: number): void {
  const { fan } = rig;
  gsap.killTweensOf(fan);
  rig.cards.forEach((card) => gsap.killTweensOf(card, KEYS.join(",")));
  fan.at = at;
  fan.left = 1;
  fan.off = rig.cards.map((card, k) => {
    const place = handPose(vp, k, at);
    const off = { ...place };
    for (const key of KEYS) off[key] = card[key] - place[key];
    return off satisfies Pose;
  });
}

/** The hand at rest on a card. */
export function restFan(rig: Rig, at: number): void {
  gsap.killTweensOf(rig.fan);
  Object.assign(rig.fan, { at, v: 0, left: 0, off: [] });
}

/** How much of the longest way, two cards, it is from the middle card to card `to`. */
const share = (to: number) => Math.abs(to - 2) / 2;

/** The hand setting off for card `to`, `left` seconds before the deal has landed on the middle one. */
export function runIn(rig: Rig, left: number, to = 0): void {
  const { lead } = TIMING.fanRun;
  const speed = Math.sign(to - 2) * TIMING.fanRun.speed * (0.2 + 0.8 * share(to));
  const t = Math.max(0, lead - left);
  rig.fan.at = 2 + (speed * t * t) / (2 * lead);
  rig.fan.v = (speed * t) / lead;
}

/** How long it then takes to come to rest on it (seconds). */
export const runFor = (to: number): number => TIMING.fanRun.duration * (0.5 + 0.5 * share(to));

/** A finger's speed (CSS px a second along its way) as the hand's, in cards a second. */
export function fanSpeed(vp: Viewport, at: number, px: number): number {
  const step = 0.02;
  const slope = (fanTravel(vp, at + step) - fanTravel(vp, at - step)) / (2 * step);
  return px / slope;
}

/** Where the hand is with a finger `px` further on from `from`. */
export const fanFrom = (vp: Viewport, from: number, px: number): number =>
  fanAt(vp, fanTravel(vp, from) + px);

/**
 * Turn the hand to card `to`. `direct` slides every card straight to its
 * place instead, for reduced motion.
 */
export function turnFan(
  rig: Rig,
  view: () => Viewport,
  to: number,
  { duration, direct, onUpdate }: { duration: number; direct: boolean; onUpdate: () => void },
): gsap.core.Tween {
  const { fan } = rig;
  takeFan(rig, view(), direct ? to : fan.at);
  const way = to - fan.at;
  const speed = Math.abs(way) < 1e-3 ? 0 : (fan.v * duration) / way;
  let last = fan.at;
  let then = 0;
  const proxy = gsap.to(fan, {
    at: to,
    duration,
    // From rest it takes the weight at once; caught or let go on its way, it
    // carries on at the speed it had.
    ease: Math.abs(speed) < 0.05 ? EASE.travel : settling(speed),
    onUpdate: () => {
      const now = proxy.time();
      if (now > then) fan.v = (fan.at - last) / (now - then);
      last = fan.at;
      then = now;
      fan.left = 1 - EASE.travel(proxy.progress());
      placeFan(rig, view());
      onUpdate();
    },
    onComplete: () => {
      fan.v = 0;
    },
  });
  return proxy;
}
