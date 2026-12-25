"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  FIGURE,
  calmCoast,
  coastFlight,
  coastKite,
  createCoastWind,
  fromKite,
  loopKite,
  stepCoastWind,
  stepKite,
  toKite,
  type Flight,
  type Kite,
  type Point,
} from "@/lib/pack/coast-wind";
import { portraitCoast } from "@/lib/pack/layout";
import type { Rig } from "@/lib/pack/rig";
import { CARD, COAST_WIND } from "@/lib/pack/tunables";

/** The arrow keys lead it too: this fast, in the kite's own units a second, and it goes home this long after the last one (s). */
const KEYS = { pace: 760, stay: 1.6 };
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
/** A finger covers what it leads: the kite flies this far above it, in the print's units. */
const ABOVE_FINGER = 96;
const ray = new THREE.Vector3();
const flight: Flight = { x: 0, y: 0, a: 0, wind: 0 };
const kiteAt: Point = { x: 0, y: 0 };

/**
 * The wind in the picture the five cards make. It gets up with the opening's
 * own flight and goes with it. When the hand is joined again (`joined`) the
 * picture stays up and the kite is the visitor's: it follows the mouse, the
 * finger or the arrow keys across all five cards, and a press sends it round a
 * loop and lets a gust go. `still`: the artwork is paused, and the wind waits but for what a
 * press or a finger asks of the kite.
 */
export function useCoastWind(
  rig: Rig,
  joined: boolean,
  still: boolean,
  reducedMotion: boolean,
  onLoop: () => void,
) {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const invalidate = useThree((s) => s.invalidate);
  const wind = useRef(createCoastWind());
  /** Where the pointer is on the canvas (-1 to 1, y up), while it leads. */
  const hand = useRef<{ x: number; y: number; finger: boolean } | null>(null);
  /** The arrows held down, where they have led the kite to, and how long it stays there. */
  const keys = useRef({ down: new Set<string>(), at: null as Point | null, stay: 0 });
  const loop = useRef(onLoop);
  loop.current = onLoop;

  useEffect(() => {
    if (!joined) return;
    let from: Point | null = null;
    const held = keys.current;
    const letGo = () => held.down.clear();
    const key = (e: KeyboardEvent) => {
      if (!ARROWS[e.key]) return;
      if (e.type === "keyup") {
        held.down.delete(e.key);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !rig.coast.kite) return;
      // A window zoomed in on scrolls with them.
      if (document.documentElement.dataset.zoomed !== undefined) return;
      e.preventDefault();
      held.down.add(e.key);
      hand.current = null;
      invalidate();
    };
    const aim = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      held.at = null;
      const on = e.target instanceof Element && e.target.closest(".pack-canvas");
      const box = canvas.getBoundingClientRect();
      hand.current = on
        ? {
            x: ((e.clientX - box.left) / box.width) * 2 - 1,
            y: 1 - ((e.clientY - box.top) / box.height) * 2,
            finger: e.pointerType === "touch",
          }
        : null;
      invalidate();
    };
    const press = (e: PointerEvent) => {
      from = { x: e.clientX, y: e.clientY };
      aim(e);
    };
    // A finger that lifts, or a mouse that leaves the window, lets the kite go.
    const leave = (e: PointerEvent) => {
      if (e.type === "pointerup" && e.pointerType === "mouse") return;
      hand.current = null;
      invalidate();
    };
    const click = (e: MouseEvent) => {
      const kite = rig.coast.kite;
      if (!kite || rig.coast.mix < 0.5) return;
      if (!(e.target instanceof Element) || !e.target.closest(".pack-canvas")) return;
      // A press that travelled was leading it.
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) >= 8) return;
      if (!loopKite(kite)) return;
      wind.current.gusts.push({ x: fromKite(kite, kiteAt).x + FIGURE.x, age: 0 });
      loop.current();
      invalidate();
    };
    const events = new AbortController();
    const opts = { capture: true, signal: events.signal };
    window.addEventListener("pointermove", aim, opts);
    window.addEventListener("pointerdown", press, opts);
    window.addEventListener("pointerup", leave, opts);
    window.addEventListener("pointercancel", leave, opts);
    window.addEventListener("click", click, opts);
    window.addEventListener("keydown", key, opts);
    window.addEventListener("keyup", key, opts);
    window.addEventListener("blur", letGo, { signal: events.signal });
    document.documentElement.addEventListener("pointerleave", leave, { signal: events.signal });
    return () => {
      events.abort();
      hand.current = null;
      letGo();
      held.at = null;
    };
  }, [joined, canvas, invalidate, rig]);

  /** The point of the middle card's print under the pointer, in the kite's units. */
  const leadAt = (): Point | null => {
    const at = hand.current;
    if (!at) return null;
    const card = rig.cards[2];
    ray.set(at.x, at.y, 0.5).unproject(camera).sub(camera.position);
    const far = (card.z - camera.position.z) / ray.z;
    const unit = (card.s * CARD.width) / 560;
    const x = (camera.position.x + ray.x * far - card.x) / unit + 280;
    const y = 391 - (camera.position.y + ray.y * far - card.y) / unit;
    return toKite(x, y - (at.finger ? ABOVE_FINGER : 0));
  };

  /** The arrows move the point the kite follows, from where it flies. */
  const keyed = (kite: Kite, dt: number): Point | null => {
    const held = keys.current;
    if (held.down.size) {
      const at = (held.at ??= { x: kite.x, y: kite.y });
      const { x0, x1, y0, y1 } = kite.sky;
      let x = 0;
      let y = 0;
      for (const name of held.down) {
        x += ARROWS[name][0];
        y += ARROWS[name][1];
      }
      const step = (KEYS.pace * dt) / (Math.hypot(x, y) || 1);
      at.x = THREE.MathUtils.clamp(at.x + x * step, x0, x1);
      at.y = THREE.MathUtils.clamp(at.y + y * step, y0, y1);
      held.stay = KEYS.stay;
    } else if (held.at && (held.stay -= dt) <= 0) held.at = null;
    return held.at;
  };

  const cut = useRef<boolean | null>(null);
  useFrame(({ size }, seconds) => {
    const { coast, transfer } = rig;
    if (reducedMotion || transfer <= 0 || transfer >= 0.999) {
      if (coast.kite || wind.current.last) {
        coast.kite = null;
        coast.mix = 0;
        calmCoast(wind.current);
      }
      return;
    }
    const dt = Math.min(seconds, 0.05);
    const tall = portraitCoast(size);
    coastFlight(transfer, rig.wind, tall, flight);
    // The hands take the kite over as the picture comes to rest.
    const taken = joined && flight.wind > 0.8;
    if (taken && (!coast.kite || cut.current !== tall)) {
      coast.kite = coastKite(tall);
      cut.current = tall;
    }
    const finger = !!hand.current?.finger;
    const byKeys = joined && coast.kite ? keyed(coast.kite, dt) : null;
    const asked = finger || !!byKeys || !!coast.kite?.loop || wind.current.gusts.length > 0;
    if (still && joined && coast.mix >= 1 && !asked) return;
    coast.mix = THREE.MathUtils.clamp(
      coast.mix + (taken ? dt / COAST_WIND.take : -dt / COAST_WIND.give),
      0,
      1,
    );
    const led = joined && (!still || finger);
    if (coast.kite) stepKite(coast.kite, { lead: byKeys ?? (led ? leadAt() : null), sway: 0 }, dt);
    if (joined) rig.wind.time += dt;
    const mix = coast.mix * coast.mix * (3 - 2 * coast.mix);
    kiteAt.x = flight.x;
    kiteAt.y = flight.y;
    if (coast.kite && mix) {
      const { x, y } = fromKite(coast.kite, kiteAt);
      kiteAt.x = THREE.MathUtils.lerp(flight.x, x, mix);
      kiteAt.y = THREE.MathUtils.lerp(flight.y, y, mix);
    }
    kiteAt.x += FIGURE.x;
    stepCoastWind(wind.current, kiteAt, THREE.MathUtils.lerp(flight.wind, 1, mix), tall, dt);
    if (joined || coast.mix) invalidate();
  }, -1);
}
