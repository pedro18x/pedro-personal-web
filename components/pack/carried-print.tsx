"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { cards } from "@/lib/cards";
import { reverseHeight } from "@/lib/pack/flex";
import { boxToQuad, type Quad } from "@/lib/pack/page-picture";
import type { Rig } from "@/lib/pack/rig";
import { CARD } from "@/lib/pack/tunables";

const HELD = cards.findIndex((card) => card.id === "interests");
const corner = new THREE.Vector3();

/**
 * The kite's page leaves with its half of the sunset held up where the
 * Interests card is (carriedPose, towardCards). That half is the card's
 * reverse until the card has turned to its front: it lies on the real card
 * from the first frame, goes round with it, and is gone edge on. One card
 * turns over; no picture is ever seen through another.
 */
export function CarriedPrint({ rig }: { rig: Rig }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const print = useRef<{ el: HTMLElement; w: number; h: number } | null | undefined>(undefined);
  useFrame(() => {
    if (!rig.souvenir || print.current === null) return;
    if (!print.current) {
      const page = document.querySelector<HTMLElement>(".page-carry.sunset");
      // It is on its reverse once the put-away has it (choreographer), and goes
      // on by itself until the scene has drawn all that comes after it.
      if (!page || rig.drawn || rig.flip[HELD].v < 0.5) return;
      const bay = page.querySelector<HTMLElement>(".bay");
      const el = page.querySelector<HTMLElement>(
        bay?.dataset.side === "left" ? ".coast" : ".beacon",
      );
      if (!bay || !el) return void (print.current = null);
      // Off its page and onto the card: from here only the card moves it. The
      // other half goes on out of the window from where it is.
      const other = el.parentElement!.querySelector<HTMLElement>(`.shore:not(.${el.classList[1]})`);
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left = other?.getBoundingClientRect();
      page.dataset.lifted = "";
      for (const half of [el, other]) {
        if (!half) continue;
        half.style.width = `${w}px`;
        half.style.height = `${h}px`;
      }
      if (other && left) {
        other.style.left = `${left.left}px`;
        other.style.top = `${left.top}px`;
        other.style.scale = `${left.width / w}`;
        other.style.transformOrigin = "0 0";
      }
      el.dataset.held = "";
      print.current = { el, w, h };
    }
    const { el, w, h } = print.current;
    const back = rig.objects.cardBacks[HELD];
    if (!back) return;
    back.updateWorldMatrix(true, false);
    const at = [-1, 1, 1, 1, 1, -1, -1, -1];
    const quad = at.map(() => 0) as Quad;
    for (let i = 0; i < 8; i += 2) {
      const x = (at[i] * CARD.width) / 2;
      const y = (at[i + 1] * CARD.height) / 2;
      corner.set(x, y, reverseHeight(rig.bend[HELD], x, y));
      back.localToWorld(corner).project(camera);
      quad[i] = ((corner.x + 1) / 2) * size.width;
      quad[i + 1] = ((1 - corner.y) / 2) * size.height;
    }
    const [x0, y0, x1, y1, , , x3, y3] = quad;
    // Edge on, or past it: the card shows its front from here.
    if ((x1 - x0) * (y3 - y0) - (y1 - y0) * (x3 - x0) < 2 * h) {
      el.style.visibility = "hidden";
      print.current = null;
      return;
    }
    el.style.transform = boxToQuad(w, h, quad);
  });
  return null;
}
