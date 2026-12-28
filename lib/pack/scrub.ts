import { useEffect, type RefObject } from "react";

/**
 * How far a picture has travelled up the window, as a number its styles follow
 * (--p): 0 as it comes in at the bottom, 1 once it sits a little above the
 * middle. Past 1 it keeps moving, much slower, so nothing stops dead while
 * the page still scrolls. A critically damped spring sits between the wheel
 * and the drawing: a notch of the wheel reads as one glide, never as a jump.
 * For a visitor who asked for less motion the styles leave it finished.
 */
const FROM = 0.84;
const TO = 0.47;
const AFTER = 0.1;
const STIFFNESS = 7.5;

export function useScrub(box: RefObject<HTMLElement>): void {
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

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
      return Math.min(raw, 1) + Math.max(0, raw - 1) * AFTER;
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
      el.style.setProperty("--p", at.toFixed(4));
      frame = settled ? 0 : requestAnimationFrame(step);
      if (settled) before = 0;
    };
    const run = () => {
      if (near && !frame) frame = requestAnimationFrame(step);
    };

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
}
