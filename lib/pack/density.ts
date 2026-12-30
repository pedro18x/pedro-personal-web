/**
 * How many pixels the scene is drawn at per CSS pixel. A phone's screen has
 * three; drawn at half of that, the print on an open card is visibly softer
 * than the page's own type beside it. A plain monitor has one: drawn at that,
 * small type on the pack breaks up and its cut edges step, where two drawn
 * for each one shown come out clean. So the scene starts where nearly every
 * device keeps up, goes a step finer once a run of frames has come in on
 * time, and a step coarser when they do not. It only ever goes back once: a
 * device that was too slow for a step is not asked again. Unless the screen
 * turns out to be what was slow: then it takes back what it gave up.
 */

/** ms: a frame later than this missed its turn on a 60 Hz screen. */
const LATE = 21;
/** A slower screen (lib/pack/pace.ts) has its own: this many times the gap it always has. */
const OVER = 1.3;
/** Finer than the screen itself is a luxury: there a fast one gets every frame it can show, or it is taken back. */
const MISSED = 1.5;
/** Frames in one reading, and the share of them that may be late. */
const RUN = 24;
const SLACK = 0.3;
/** Readings in a row on time before a step finer: the first ones hold uploads. */
const PROOF = 2;

export interface Density {
  value: number;
  /** One gap between two frames drawn back to back, ms. True when `value` changed. */
  sample: (gap: number) => boolean;
  /** The screen's own gap between two frames, ms. True when `value` changed. */
  pace: (gap: number) => boolean;
}

export function createDensity(screen: number, phone: boolean): Density {
  const native = Math.max(1, screen);
  const own = Math.min(2, native);
  const steps = phone
    ? [...new Set([1.5, 2, 2.5].map((s) => Math.min(s, native)))]
    : [...new Set([1, 1.5, 2, own])].sort((a, b) => a - b);
  // A computer starts at its screen's own density.
  const start = phone ? Math.min(1, steps.length - 1) : steps.indexOf(own);
  let at = start;
  let top = steps.length - 1;
  let limit = LATE;
  let fine = LATE;
  let frames = 0;
  let late = 0;
  let proven = 0;
  const density: Density = {
    value: steps[at],
    sample(gap) {
      // A stall (a tab coming back, a texture landing) says nothing about drawing.
      if (gap > 250) return false;
      frames++;
      if (gap > (steps[at] > native ? Math.min(fine, limit) : limit)) late++;
      if (frames < RUN) return false;
      const slow = late > RUN * SLACK;
      frames = late = 0;
      if (slow) {
        proven = 0;
        if (at === 0) return false;
        at--;
        top = at;
      } else {
        if (at >= top || ++proven < PROOF) return false;
        proven = 0;
        at++;
      }
      density.value = steps[at];
      return true;
    },
    pace(gap) {
      fine = gap * MISSED;
      if (gap * OVER <= limit) return false;
      limit = gap * OVER;
      frames = late = proven = 0;
      top = steps.length - 1;
      if (at >= start) return false;
      at = start;
      density.value = steps[at];
      return true;
    },
  };
  return density;
}
