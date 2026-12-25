"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import type { Rig } from "@/lib/pack/rig";

/**
 * Keep pulling the torn strip, or hold the stage during the reveal. The
 * printed leaves wait for release, but there is still wind in the sail.
 * Steer relative to the press so taking hold never jumps the sail. Letting go
 * sends the cards on into the hand, and so does a short press on the picture.
 *
 * `joined`: the hand has been joined into the picture again and it stays up.
 * The wind is the visitor's then (use-coast-wind.ts).
 */
export function useCoastHold(
  rig: Rig,
  active: boolean,
  timeline: RefObject<gsap.core.Timeline>,
  joined: boolean,
) {
  const input = useRef({
    id: -1,
    x: 0,
    y: 0,
    originX: 0,
    originY: 0,
    held: false,
    /** The press came down on the picture itself: letting go is meant for it. */
    on: false,
    /** The visitor has seen it: the cards turn over now (choreographer.tsx). */
    go: false,
  });
  const invalidate = useThree((s) => s.invalidate);
  // Listen before the opening starts so the same drag can keep its grip
  // after the strip and its hit plane have gone.
  useEffect(() => {
    const grip = input.current;
    const pictureUp = () => active && rig.transfer >= 0.5 && rig.transfer < 0.58;
    const aim = (e: PointerEvent) => {
      if (e.pointerId !== grip.id) return;
      grip.x = Math.max(-1, Math.min(1, (2.5 * (e.clientX - grip.originX)) / innerWidth));
      grip.y = Math.max(-1, Math.min(1, (2.5 * (e.clientY - grip.originY)) / innerHeight));
    };
    const press = (e: PointerEvent) => {
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        !(e.target instanceof Element) ||
        !e.target.closest(".pack-canvas")
      )
        return;
      grip.id = e.pointerId;
      grip.originX = e.clientX;
      grip.originY = e.clientY;
      grip.x = grip.y = 0;
      grip.on = pictureUp();
    };
    const release = () => {
      grip.id = -1;
      grip.on = false;
      if (grip.held) {
        grip.held = false;
        timeline.current?.resume();
        invalidate();
      }
    };
    const letGo = () => {
      grip.go = grip.held || grip.on;
      release();
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== grip.id) return;
      if (e.type === "pointerup") letGo();
      else release();
    };
    const key = (e: KeyboardEvent) => {
      if (e.code === "Escape" || e.code === "Enter") {
        if (e.repeat) return;
        grip.on ||= pictureUp();
        return letGo();
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      // Enter updates the page before the canvas. The fading invitation
      // can still own focus for the first Space, even on that first frame.
      if (e.target instanceof HTMLButtonElement) {
        if (!e.target.closest('[data-phase="opening"] [data-row="sealed"]')) return;
      } else if (!active && !document.querySelector('main[data-phase="opening"]')) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) {
          grip.id = -2;
          grip.x = grip.y = 0;
          grip.on = pictureUp();
        }
      }
      if (grip.id !== -2) return;
      if (e.code === "ArrowLeft") grip.x = Math.max(-1, grip.x - 0.25);
      if (e.code === "ArrowRight") grip.x = Math.min(1, grip.x + 0.25);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && grip.id === -2) letGo();
    };
    const events = new AbortController();
    const opts = { capture: true, signal: events.signal };
    window.addEventListener("pointerdown", press, opts);
    window.addEventListener("pointermove", aim, opts);
    window.addEventListener("pointerup", end, opts);
    window.addEventListener("pointercancel", end, opts);
    window.addEventListener("keydown", key, opts);
    window.addEventListener("keyup", up, opts);
    // The invitation blurs on the next tear. Only leaving the window releases the grip.
    window.addEventListener("blur", release, { signal: events.signal });
    document.addEventListener("visibilitychange", release, opts);
    return () => {
      events.abort();
      if (grip.held) release();
    };
  }, [rig, active, timeline, invalidate]);

  useFrame((_, dt) => {
    const grip = input.current;
    const breeze = rig.wind;
    if (joined) return;
    if ((!active && !breeze.time) || !rig.transfer) {
      breeze.x = breeze.y = breeze.time = 0;
      return;
    }
    if (!grip.held && !breeze.time) return;
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * (grip.held ? 10 : 23));
    if (grip.held) breeze.time += dt;
    breeze.x += ((grip.held ? grip.x : 0) - breeze.x) * k;
    breeze.y += ((grip.held ? grip.y : 0) - breeze.y) * k;
    invalidate();
  }, -1);
  return input;
}
