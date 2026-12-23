"use client";

import { useFrame } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { boxToQuad, PAGE_PICTURE, type PagePicture, type Quad } from "@/lib/pack/page-picture";
import type { Rig } from "@/lib/pack/rig";
import { CARD } from "@/lib/pack/tunables";

interface Flight {
  root: HTMLDivElement;
  /** The same picture as ink on the page: see .page-stain. */
  stain: HTMLDivElement;
  /** The header's own picture, hidden while this one stands in for it. */
  header: HTMLImageElement;
  /** Where the header's picture was last seen: a leaving page drops it mid-trip. */
  seen: DOMRect;
  inks: HTMLCanvasElement;
  colour: HTMLImageElement;
  /** The page's writing, which comes in as the picture clears it. */
  words: Words | null;
  picture: PagePicture;
  /** CSS px per picture px the layer is drawn at. */
  unit: number;
  /** How far the print reaches past the header's picture, in the layer's px. */
  past: { right: number; bottom: number };
  /** The picture's four corners on the card's own plane. */
  corners: THREE.Vector3[];
  frames: number;
}

interface Words {
  root: HTMLElement;
  /** Each piece of the page, and whether it stands right beside the header's picture. */
  blocks: { el: HTMLElement; box: DOMRect; beside: boolean }[];
  from: DOMRect;
  /** The header, for the line the picture comes to stand on. */
  line: HTMLElement | null;
}

const point = new THREE.Vector3();
const { clamp, lerp, smoothstep } = THREE.MathUtils;

export const headerImage = () =>
  document.querySelector<HTMLImageElement>(".pack-page .paper-view img");

/** How far in from its edges the picture is soft half way home, in widths of the print. */
const SOFT = 0.2;
/** A mask that comes up over `soft` px inside `from` and goes again before `to`. */
const mist = (way: "right" | "bottom", from: number, to: number, soft: number) => {
  const ramp = [0, 0.16, 0.5, 0.84, 1];
  const up = ramp.map((a, i) => `rgb(0 0 0 / ${a}) ${from + (soft * i) / 4}px`);
  const down = ramp.map((a, i) => `rgb(0 0 0 / ${a}) ${to - (soft * i) / 4}px`).reverse();
  return `linear-gradient(to ${way}, ${[...up, ...down].join()}) intersect`;
};

/** Px between two boxes; less than none where they overlap. */
const apart = (a: Edges, b: Edges) =>
  Math.max(b.left - a.right, a.left - b.right, a.top - b.bottom, b.top - a.bottom);

type Edges = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/** Writing this close to the picture's place waits for it to land: it would be passed over again. */
const BESIDE = 28;

/** The title, the intro, the links and the page under them, each to come in by itself. */
function pageWords(from: DOMRect): Words | null {
  const root = document.querySelector<HTMLElement>(".pack-page-words");
  if (!root) return null;
  const blocks = [
    ...root.querySelectorAll<HTMLElement>(
      ".paper-title, .paper-lede, .pack-page-words > div > :not(header)",
    ),
  ].map((el) => {
    // The writing itself, not its column: a short title is clear long before.
    const range = document.createRange();
    range.selectNodeContents(el);
    const box = range.getBoundingClientRect();
    return { el, box, beside: apart(box, from) < BESIDE };
  });
  return { root, blocks, from, line: root.querySelector<HTMLElement>(".paper-intro") };
}

/** The picture's corners on the card, reaching past the card where the picture is wider. */
function cornersOnCard(picture: PagePicture, scene: HTMLCanvasElement): THREE.Vector3[] {
  const { print, width, height } = picture;
  const tall = (CARD.width * scene.height) / scene.width;
  const at = (x: number, y: number) =>
    new THREE.Vector3(
      ((x - print.x) / print.w - 0.5) * CARD.width,
      -CARD.height / 2 + tall * (1 - (y - print.y) / print.h),
      0,
    );
  return [at(0, 0), at(width, 0), at(width, height), at(0, height)];
}

function project(
  mesh: THREE.Object3D,
  corners: THREE.Vector3[],
  camera: THREE.Camera,
  w: number,
  h: number,
) {
  return corners.flatMap((corner) => {
    point.copy(corner).applyMatrix4(mesh.matrixWorld).project(camera);
    return [((point.x + 1) / 2) * w, ((1 - point.y) / 2) * h];
  }) as Quad;
}

/**
 * Carries a card's printed picture to its page's header and back. It is one
 * layer over the page: the reverse's own print, laid exactly on the live
 * card in perspective, with the header's colours coming up through it as it
 * leaves. The card's paper is clean while the picture is away.
 */
export function PagePictureFlight({
  rig,
  backs,
}: {
  rig: Rig;
  backs: THREE.CanvasTexture[] | undefined;
}) {
  const flight = useRef<Flight | null>(null);

  const land = () => {
    const f = flight.current;
    if (!f) return;
    // It arrived as this very picture: the header has no entrance to add.
    f.header.dataset.landed = "";
    f.header.style.visibility = "";
    if (f.words) {
      const { root, blocks, line } = f.words;
      for (const el of [root, ...blocks.map((b) => b.el)]) el.style.opacity = "";
      line?.style.removeProperty("border-color");
    }
    f.root.remove();
    f.stain.remove();
    flight.current = null;
  };
  useEffect(() => land, []);

  const lift = (): Flight | null => {
    const trip = rig.picture;
    const layer = rig.objects.picture;
    const header = headerImage();
    const inks = backs?.[trip.index]?.userData.print as HTMLCanvasElement | undefined;
    if (!layer || !inks || !header?.complete || !header.naturalWidth) return null;
    const seen = header.getBoundingClientRect();
    // Scrolled out of sight: there is nothing for the eye to follow.
    if (!seen.width || seen.bottom <= 0) return null;
    const picture = PAGE_PICTURE[trip.route];
    // Drawn at about the size it has on the card, so it is never enlarged from a small layer.
    const unit = Math.min(3, Math.max(1, (seen.width / picture.width) * 2));
    const root = document.createElement("div");
    root.className = "page-picture";
    // Room for the print where it is larger than the header's picture: what is
    // past the layer's own box a mask would cut off.
    const { print } = picture;
    const past = {
      right: Math.max(0, print.x + print.w - picture.width) * unit,
      bottom: Math.max(0, print.y + print.h - picture.height) * unit,
    };
    root.style.width = `${picture.width * unit + past.right}px`;
    root.style.height = `${picture.height * unit + past.bottom}px`;
    const place = (image: HTMLElement, x: number, y: number, w: number, h: number) => {
      Object.assign(image.style, {
        left: `${x * unit}px`,
        top: `${y * unit}px`,
        width: `${w * unit}px`,
        height: `${h * unit}px`,
      });
      root.append(image);
    };
    place(inks, print.x, print.y, print.w, print.h);
    const colour = new Image();
    colour.alt = "";
    colour.decoding = "sync";
    colour.src = header.currentSrc || header.src;
    place(colour, 0, 0, picture.width, picture.height);
    layer.append(root);
    const stain = root.cloneNode(false) as HTMLDivElement;
    stain.classList.add("page-stain");
    stain.append(colour.cloneNode());
    layer.before(stain);
    return {
      root,
      stain,
      header,
      seen,
      inks,
      colour,
      words: trip.to === 1 ? pageWords(seen) : null,
      picture,
      unit,
      past,
      corners: cornersOnCard(picture, inks),
      frames: 0,
    };
  };

  // After the cards are posed (it follows them in the tree), so the picture
  // and the card under it are drawn from the same frame.
  useFrame(({ camera, size }) => {
    const trip = rig.picture;
    const { at, cover } = trip;
    const onCard = at.v <= 0 && cover.v <= 0;
    const onPage = at.v >= 1;
    if (onCard || onPage) {
      land();
      trip.print = onPage ? "gone" : "ink";
      return;
    }
    const f = (flight.current ??= lift());
    if (!f) {
      trip.print = "ink";
      // The page or a picture has not loaded: give it the lift-off, then let
      // the page come in without it.
      if (trip.to === 0 || at.v > 0.02) {
        gsap.killTweensOf([at, cover]);
        at.v = cover.v = 0;
      }
      return;
    }
    const mesh = rig.objects.cardBacks[trip.index];
    if (!mesh) return;
    mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    if (f.header.isConnected) f.seen = f.header.getBoundingClientRect();
    const to = f.seen;
    const end = [to.left, to.top, to.right, to.top, to.right, to.bottom, to.left, to.bottom];
    const e = clamp(at.v, 0, 1);
    const { width, height, print } = f.picture;
    const { unit, past } = f;
    const card = project(mesh, f.corners, camera, size.width, size.height);
    const quad = card.map((v, i) => lerp(v, end[i], e)) as Quad;
    // On the way back it is over the card before it is down on it: ahead to
    // the side, so the paper it belongs to is always under it.
    if (trip.to === 0) {
      const ahead = (e - e * e) * (to.right - (card[2] + card[4]) / 2);
      for (let i = 0; i < 8; i += 2) quad[i] -= ahead;
    }
    // What the print has past the header's edge is trimmed first. Then the
    // colours come up through the inks, and the card's window opens to the
    // rest of the header's picture, which the print never had.
    const trim = smoothstep(e, 0, 0.5);
    const open = smoothstep(e, 0.34, 0.96);
    const inset = (past: number) => past * (1 - (past < 0 ? trim : open)) * unit;
    const top = inset(print.y);
    const left = inset(print.x);
    let right = inset(width - print.x - print.w);
    if (trip.to === 0) {
      // The print's right edge is the card's: nothing hangs past it.
      const l = (quad[0] + quad[6]) / 2;
      const r = (quad[2] + quad[4]) / 2;
      const cardL = (card[0] + card[6]) / 2;
      const cardR = (card[2] + card[4]) / 2;
      const edge = lerp(cardL, cardR, (print.x + print.w) / width);
      right = Math.max(right, ((r - edge) / (r - l)) * width * unit);
    }
    const bottom = inset(height - print.y - print.h);
    const round = (CARD.cornerRadius / CARD.width) * print.w * (1 - trim) * unit;
    f.colour.style.opacity = smoothstep(e, 0.08, 0.5).toFixed(3);
    // The header's edges are soft: no ink is left under them when it lands.
    f.inks.style.opacity = (1 - smoothstep(e, 0.55, 0.95)).toFixed(3);
    if (f.words) {
      const { root, blocks, from, line } = f.words;
      root.style.opacity = smoothstep(e, 0.36, 0.8).toFixed(3);
      // What is left of the picture on the screen, and the page's scroll since.
      const px = (quad[2] - quad[0]) / (width * unit);
      const py = (quad[7] - quad[1]) / (height * unit);
      const r = quad[2] - right * px;
      // Its left end is a mist by then: writing reads through that.
      const l = lerp(quad[0] + left * px, r, 0.14 * open);
      const t = quad[1] + top * py;
      const b = quad[7] - bottom * py;
      const scrolled = to.top - from.top;
      const home = smoothstep(e, 0.92, 0.995);
      if (line) line.style.borderColor = `rgb(173 181 174 / ${smoothstep(e, 0.8, 1).toFixed(3)})`;
      const now = { left: l, right: r, top: t - scrolled, bottom: b - scrolled };
      for (const { el, box, beside } of blocks) {
        const clear = beside ? 0 : smoothstep(apart(box, now), -8, 6);
        el.style.opacity = Math.max(home, clear).toFixed(3);
      }
    }
    // From half way there is only paper underneath. The picture's own paper
    // goes, so it hides neither the writing nor the palm's shade.
    const paper = 1 - smoothstep(e, 0.5, 0.86);
    f.root.style.opacity = (cover.v * paper).toFixed(3);
    f.stain.style.opacity = paper < 1 ? "1" : "0";
    f.root.style.clipPath =
      f.stain.style.clipPath = `inset(${top}px ${right + past.right}px ${bottom + past.bottom}px ${left}px round 0 0 ${round}px ${round}px)`;
    // The header's own mist is trimmed off by then: on the way back the
    // picture stays soft at its edges until they are the card's.
    if (trip.to === 0) {
      const soft = SOFT * print.w * unit * smoothstep(e, 0, 0.4) * (1 - smoothstep(e, 0.7, 1));
      const mask = [
        mist("right", left, width * unit - right, soft),
        mist("bottom", top, height * unit - bottom, soft),
      ].join();
      f.root.style.mask = f.stain.style.mask = soft > 0.5 ? mask : "none";
    }
    f.root.style.transform = f.stain.style.transform = boxToQuad(width * unit, height * unit, quad);
    // The header's own picture goes once this one has been painted over it.
    if (++f.frames === (trip.to === 1 ? 1 : 2)) f.header.style.visibility = "hidden";
    trip.print = cover.v < 1 ? "shown" : "gone";
  });
  return null;
}
