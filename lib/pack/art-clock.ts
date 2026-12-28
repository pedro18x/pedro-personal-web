/** Every loop of art, a card's own and the strip of all five, is this long at this rate. */
export const ART_SECONDS = 8;
export const ART_FPS = 30;

/**
 * Where the art is in its loop. The hand plays one strip of all five
 * pictures and an open card its own larger loop; both hold the same
 * drawing, so both follow one clock and a card can change from one to the
 * other mid-movement. It holds while nothing plays: the art goes on from
 * the frame it stopped at.
 */
export interface ArtClock {
  readonly running: boolean;
  /** Seconds played, laps included. */
  readonly time: number;
  /** Starts it, from the frame that is now on screen. No effect while it runs. */
  run: (at: number) => void;
  hold: () => void;
  /** Back to the loop's first frame, held there. */
  rewind: () => void;
  /** Seconds from a place in the loop to where the clock is, the short way round. */
  ahead: (at: number) => number;
}

export function createArtClock(now: () => number = () => performance.now()): ArtClock {
  let held = 0;
  let since: number | null = null;
  const clock: ArtClock = {
    get running() {
      return since !== null;
    },
    get time() {
      return since === null ? held : held + (now() - since) / 1000;
    },
    run(at) {
      if (since !== null) return;
      held = Math.max(0, held - clock.ahead(at));
      since = now();
    },
    hold() {
      held = clock.time;
      since = null;
    },
    rewind() {
      held = 0;
      since = null;
    },
    ahead(at) {
      const lap = (((clock.time - at) % ART_SECONDS) + ART_SECONDS) % ART_SECONDS;
      return lap > ART_SECONDS / 2 ? lap - ART_SECONDS : lap;
    },
  };
  return clock;
}
