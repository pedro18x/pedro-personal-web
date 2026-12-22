import { useEffect, useRef, type RefObject } from "react";

/**
 * How far a picture has travelled up the window, as a number that a drawing
 * follows: 0 as it comes in at the bottom, 1 once it sits a little above the
 * middle. Past 1 it keeps moving, much slower, so nothing stops dead while
 * the page still scrolls. A critically damped spring sits between the wheel
 * and the drawing: a notch of the wheel reads as one glide, never as a jump.
 */
const FROM = 0.84;
const TO = 0.47;
const AFTER = 0.1;
const STIFFNESS = 7.5;

interface ScrubOptions {
  draw: (at: number) => void;
  /** Where the drawing stands for a visitor who asked for less motion. */
  still: number;
  /** The furthest it may go right now (pictures still on their way). */
  limit?: () => number;
}

/** Returns a nudge for when the limit moves without a scroll. */
export function useScrub(
  box: RefObject<HTMLElement>,
  { draw, still, limit }: ScrubOptions,
): () => void {
  const latest = useRef({ draw, still, limit });
  latest.current = { draw, still, limit };
  const wake = useRef(() => {});

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const settle = () =>
        latest.current.draw(Math.min(latest.current.still, latest.current.limit?.() ?? 1));
      wake.current = settle;
      settle();
      return;
    }

    let frame = 0;
    let before = 0;
    let at = Number.NaN;
    let speed = 0;
    let near = false;

    const goal = () => {
      const { top, height } = el.getBoundingClientRect();
      const from = window.innerHeight * FROM;
      const to = window.innerHeight * TO - height / 2;
      const raw = Math.max(0, (from - top) / (from - to));
      const eased = Math.min(raw, 1) + Math.max(0, raw - 1) * AFTER;
      return Math.min(eased, latest.current.limit?.() ?? Infinity);
    };
    const step = (now: number) => {
      const dt = Math.min(0.05, before ? (now - before) / 1000 : 1 / 60);
      before = now;
      const to = goal();
      // The page opened further down: start where the scroll already is.
      if (Number.isNaN(at)) at = to;
      const off = at - to;
      const pull = speed + STIFFNESS * off;
      const fade = Math.exp(-STIFFNESS * dt);
      at = to + (off + pull * dt) * fade;
      speed = (speed - STIFFNESS * pull * dt) * fade;
      const settled = Math.abs(at - to) < 0.0004 && Math.abs(speed) < 0.002;
      if (settled) at = to;
      latest.current.draw(at);
      frame = settled ? 0 : requestAnimationFrame(step);
      if (settled) before = 0;
    };
    const run = () => {
      if (near && !frame) frame = requestAnimationFrame(step);
    };
    wake.current = run;

    const sight = new IntersectionObserver(
      ([entry]) => {
        near = entry.isIntersecting;
        run();
      },
      { rootMargin: "15% 0px" },
    );
    sight.observe(el);
    window.addEventListener("scroll", run, { passive: true });
    window.addEventListener("resize", run);
    return () => {
      sight.disconnect();
      window.removeEventListener("scroll", run);
      window.removeEventListener("resize", run);
      cancelAnimationFrame(frame);
    };
  }, [box]);

  return useRef(() => wake.current()).current;
}
