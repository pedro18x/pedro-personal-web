import { useEffect, type RefObject } from "react";

/** How fast a picture follows the pointer: a critically damped spring, per second. */
const STIFFNESS = 11;
/** A finger that stays this long (ms) is pressing, not setting off to scroll. */
const PRESS = 90;

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * A project's picture answers the pointer: --mx and --my run from -1 to 1
 * across it and --on from 0 to 1 while its link, the name and the picture, is
 * pointed at, pressed or focused from the keyboard. What moves by them is up to
 * the styles.
 */
export function useLean(box: RefObject<HTMLElement>) {
  useEffect(() => {
    const el = box.current;
    const entry = el?.closest("article");
    if (!el || !entry || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const springs = ["--mx", "--my", "--on"].map((name) => ({ name, v: 0, to: 0, speed: 0 }));
    const [mx, my, on] = springs;
    let frame = 0;
    let before = 0;
    let press: ReturnType<typeof setTimeout> | undefined;

    const step = (now: number) => {
      const dt = Math.min(0.05, before ? (now - before) / 1000 : 1 / 60);
      before = now;
      const fade = Math.exp(-STIFFNESS * dt);
      let moving = false;
      for (const s of springs) {
        const off = s.v - s.to;
        const pull = s.speed + STIFFNESS * off;
        s.v = s.to + (off + pull * dt) * fade;
        s.speed = (s.speed - STIFFNESS * pull * dt) * fade;
        if (Math.abs(s.v - s.to) < 0.0008 && Math.abs(s.speed) < 0.004) {
          s.v = s.to;
          s.speed = 0;
        } else moving = true;
        el.style.setProperty(s.name, s.v.toFixed(4));
      }
      frame = moving ? requestAnimationFrame(step) : 0;
      if (!moving) before = 0;
    };
    const run = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      mx.to = clamp(((e.clientX - r.left) / r.width) * 2 - 1);
      my.to = clamp(((e.clientY - r.top) / r.height) * 2 - 1);
      // Nothing to travel from: it sets off from where it is pointed at.
      if (on.v < 0.01) [mx.v, my.v] = [mx.to, my.to];
    };
    const onLink = (e: PointerEvent) => e.target instanceof Element && !!e.target.closest("a");
    const point = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && !on.to) return;
      if (!onLink(e)) {
        if (on.to) leave();
        return;
      }
      at(e);
      on.to = 1;
      run();
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || !onLink(e)) return;
      clearTimeout(press);
      press = setTimeout(() => {
        at(e);
        on.to = 1;
        run();
      }, PRESS);
    };
    const leave = () => {
      clearTimeout(press);
      mx.to = my.to = on.to = 0;
      run();
    };
    const focus = (e: FocusEvent) => {
      if (!(e.target as Element).matches(":focus-visible")) return;
      on.to = 1;
      run();
    };
    const lift = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") leave();
    };

    entry.addEventListener("pointermove", point);
    entry.addEventListener("pointerdown", down);
    entry.addEventListener("pointerup", lift);
    entry.addEventListener("pointercancel", leave);
    entry.addEventListener("pointerleave", leave);
    entry.addEventListener("focusin", focus);
    entry.addEventListener("focusout", leave);
    return () => {
      clearTimeout(press);
      cancelAnimationFrame(frame);
      entry.removeEventListener("pointermove", point);
      entry.removeEventListener("pointerdown", down);
      entry.removeEventListener("pointerup", lift);
      entry.removeEventListener("pointercancel", leave);
      entry.removeEventListener("pointerleave", leave);
      entry.removeEventListener("focusin", focus);
      entry.removeEventListener("focusout", leave);
    };
  }, [box]);
}
