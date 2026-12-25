/**
 * How often the screen itself shows a new frame. A phone or a browser that
 * saves its battery shows only every other one: 33 ms between any two of
 * them, however little there is to draw. That is not a scene drawn late.
 */

/** Gaps in one reading, and which of the shortest stands for the screen: work in between only makes them longer. */
const GAPS = 20;
const SHORT = 2;

/** `busy`: a gap just now says how long the scene took, not the screen. Returns what stops it. */
export function askPace(busy: () => boolean, answer: (pace: number) => void) {
  const gaps: number[] = [];
  let last = 0;
  let id = requestAnimationFrame(function frame(now) {
    if (last && !busy()) gaps.push(now - last);
    last = now;
    if (gaps.length < GAPS) id = requestAnimationFrame(frame);
    else answer(gaps.sort((a, b) => a - b)[SHORT]);
  });
  return () => cancelAnimationFrame(id);
}

let known = 0;
let tell: ((pace: number) => void) | null = null;
/** ms between two frames, read while the page is still loading. */
export const learnPace = () =>
  askPace(
    () => false,
    (pace) => {
      known = pace;
      tell?.(pace);
    },
  );
/** The scene is often there before the reading is: it hears it then. */
export function whenPaced(hear: (pace: number) => void) {
  if (known) hear(known);
  tell = hear;
  return () => {
    if (tell === hear) tell = null;
  };
}
