"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Rig } from "@/lib/pack/rig";
import type { PackState } from "@/lib/pack/state";
import { CARD, GESTURE } from "@/lib/pack/tunables";

const ray = new THREE.Raycaster();
const near = new THREE.Ray();
const from = new THREE.Matrix4();
const face = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const at = new THREE.Vector3();
const ndc = new THREE.Vector2();

/** The card at a place in the window as the stage is drawn now, if it is its front that shows there. */
function frontAt(rig: Rig, camera: THREE.Camera, x: number, y: number): number | null {
  ray.setFromCamera(ndc.set((2 * x) / innerWidth - 1, 1 - (2 * y) / innerHeight), camera);
  let least = Infinity;
  let found: number | null = null;
  rig.objects.cardFlipGroups.forEach((card, i) => {
    if (!card || rig.opacity[i].v < 0.5) return;
    near.copy(ray.ray).applyMatrix4(from.copy(card.matrixWorld).invert());
    if (!near.intersectPlane(face, at)) return;
    if (Math.abs(at.x) > CARD.width / 2 || Math.abs(at.y) > CARD.height / 2) return;
    const far = at.applyMatrix4(card.matrixWorld).distanceTo(ray.ray.origin);
    if (far >= least) return;
    least = far;
    found = near.direction.z < -0.5 ? i : null;
  });
  return found;
}

/**
 * The hand as it lands (out of the pack, out of the joined picture, back from
 * the list) takes no pointer yet, but its cards may lie face up already. A
 * press on one is kept: the card comes up there and then, and is picked as
 * soon as the hand can be touched. A mouse that has moved onto a card by then
 * has it, without another move.
 */
export function useEarlyPick(
  rig: Rig,
  state: PackState,
  /** The list is still handing the cards back. */
  shut: boolean,
  /** A page is open over the hand: no press is meant for the cards. */
  pageUp: boolean,
  hand: {
    raise: (index: number) => void;
    lower: (index: number) => void;
    pick: (index: number) => void;
    point: (index: number) => void;
  },
) {
  const camera = useThree((s) => s.camera);
  const { phase } = state;
  const landing =
    !pageUp &&
    (phase === "opening" || (phase === "joined" && !!state.parting) || (phase === "hand" && shut));
  const ready = !pageUp && phase === "hand" && !shut;
  const now = useRef({ landing, ready, hand });
  now.current = { landing, ready, hand };
  /** The press that is down, the card a tap has taken, and where a mouse has gone since. */
  const press = useRef<{ id: number; index: number; x: number; y: number } | null>(null);
  const taken = useRef<number | null>(null);
  const mouse = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!now.current.landing || !e.isPrimary || e.button !== 0 || taken.current !== null) return;
      // In the wrapper still: a second press on the pack is meant for the pack.
      if (rig.withdraw < 1) return;
      if (e.ctrlKey && navigator.platform.startsWith("Mac")) return;
      if (e.target instanceof Element && e.target.closest("a, button, input, textarea")) return;
      const index = frontAt(rig, camera, e.clientX, e.clientY);
      if (index === null) return;
      press.current = { id: e.pointerId, index, x: e.clientX, y: e.clientY };
      now.current.hand.raise(index);
    };
    const end = (e: PointerEvent) => {
      const p = press.current;
      if (!p || p.id !== e.pointerId) return;
      press.current = null;
      const slid = Math.hypot(e.clientX - p.x, e.clientY - p.y) > GESTURE.dragThreshold;
      const { landing, ready, hand } = now.current;
      if (e.type === "pointercancel" || slid || !(landing || ready)) hand.lower(p.index);
      else if (ready) hand.pick(p.index);
      else taken.current = p.index;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !now.current.landing) return;
      if (e.movementX || e.movementY) mouse.current = { x: e.clientX, y: e.clientY };
    };
    const events = new AbortController();
    const opts = { capture: true, passive: true, signal: events.signal };
    window.addEventListener("pointerdown", down, opts);
    window.addEventListener("pointerup", end, opts);
    window.addEventListener("pointercancel", end, opts);
    window.addEventListener("pointermove", move, opts);
    return () => events.abort();
  }, [rig, camera]);

  useEffect(() => {
    if (landing) return;
    const index = taken.current;
    const { current: resting } = mouse;
    taken.current = mouse.current = null;
    if (!ready) return;
    if (index !== null) return now.current.hand.pick(index);
    if (!resting || press.current) return;
    const under = frontAt(rig, camera, resting.x, resting.y);
    if (under !== null) now.current.hand.point(under);
  }, [landing, ready, rig, camera]);
}
