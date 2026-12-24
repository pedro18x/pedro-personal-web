import { PACK, TEAR, TIMING } from "./tunables";

const { bite, biteBy, creep, rip, gather } = TEAR.pull;

/**
 * The automatic pull: the corner parts at once, the seal holds against the
 * hand for a beat, then gives and rips across, faster the further it goes. A
 * tear already moving under a finger keeps its own speed.
 */
export const pullSeal = (t: number) =>
  bite * (1 - (1 - Math.min(1, t / biteBy)) ** 3) +
  creep * t +
  (1 - bite - creep) * Math.max(0, (t - rip) / (1 - rip)) ** gather;

/** The pull's pace as it starts, in its own length per its own time. */
const setOff = (3 * bite) / biteBy + creep;

/**
 * Where a tap's pull starts: the corner already in the hand and moving at the
 * pull's own first pace, its target the right distance ahead, so the seam
 * parts on the first frame. From rest just off the edge, the hand spent the
 * first three frames reaching the film.
 */
export function sealGrip(run: number, end: number) {
  const x = -PACK.width / 2 + TEAR.bite;
  const speed = (setOff * (end - x)) / (run + (2 * setOff) / TEAR.handFollow);
  return { x, speed, target: x + (2 * speed) / TEAR.handFollow };
}

/**
 * The rest of a tear let go part way: on at the pace the hand had it, `pace`
 * in the pull's own length per its own time, and gathering. One held still
 * gets a small push.
 */
export const pullOn = (pace: number) => {
  const first = Math.min(1, Math.max(0.3, pace));
  return (t: number) => first * t + (1 - first) * t * t;
};

/** When (s) a pull that crosses as `ease` comes to `edge`, the seam's end. */
export function sealRelease(run: number, edge: number, ease: (t: number) => number): number {
  let from = 0;
  let to = 1;
  for (let i = 0; i < 40; i++) {
    const crossing = (from + to) / 2;
    if (ease(crossing) < edge) from = crossing;
    else to = crossing;
  }
  return Math.min(run, (run * (from + to)) / 2 + 2 / TEAR.handFollow);
}

// Times are seconds from stack lift. The pose parameter covers much less
// distance per second while the artwork lines up. Blend the two speeds over
// a few frames either side so the kite never hits a change of gear.
const { spread, sky, deal } = TIMING.coast;
const ramp = 0.16;
const drift = (0.58 - 0.5) / sky;
const speed = (length: number, duration: number) =>
  (length - drift * ramp * 0.5) / (duration - ramp * 0.5);
const outward = speed(0.5, spread);
const intoHand = speed(1 - 0.58, deal);

// Distance from the aligned print, integrating a linear change of speed.
function travel(t: number, rate: number) {
  const rampTime = Math.min(t, ramp);
  return rate * (t - rampTime) + rampTime * (drift + ((rate - drift) * 0.5 * rampTime) / ramp);
}

export const COAST = {
  // Halfway through withdrawal the foil has tipped clear of the print.
  fall: (TIMING.coast.drop + 0.225 / outward) / 2,
  clear: 0.225 / outward,
  aligned: spread,
  hold: spread + sky * 0.35,
  /** Where the picture stays when the hand is joined again. */
  joined: spread + sky / 2,
  gather: spread + sky,
  riffle: spread + sky + deal - (1 - 0.735) / intoHand,
  duration: spread + sky + deal,
};

/**
 * The opening's own time against the timeline's: the picture's slow stretch
 * takes `longer` than it does on a later opening, everything else its usual.
 */
export const coastClock = (longer: number) => {
  const { aligned, gather, duration } = COAST;
  const slow = sky / (sky + longer);
  return {
    duration: duration + longer,
    at: (t: number) =>
      t <= aligned ? t : t < gather + longer ? aligned + (t - aligned) * slow : t - longer,
    when: (s: number) =>
      s <= aligned ? s : s < gather ? aligned + (s - aligned) / slow : s + longer,
  };
};

// A slow frame can cross the whole hold window. Stop at the first
// eligible instant in the interval, never before the last frame shown.
export function coastHoldAt(previous: number, next: number) {
  if (next < COAST.hold || previous > COAST.gather) return null;
  return Math.max(previous, COAST.hold);
}

export function openingAt(seconds: number): number {
  if (seconds <= 0) return 0;
  if (seconds >= COAST.duration) return 1;
  if (seconds < spread) return 0.5 - travel(spread - seconds, outward);
  if (seconds < COAST.gather) return 0.5 + drift * (seconds - spread);
  return 0.58 + travel(seconds - COAST.gather, intoHand);
}

/** When the cards on their way into the hand have come as far as `u`. */
export const dealtBy = (u: number): number =>
  u <= 0.58 ? COAST.gather : COAST.duration - (1 - u) / intoHand;
