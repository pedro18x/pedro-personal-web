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
  words: HTMLElement | null;
  picture: PagePicture;
  /** CSS px per picture px the layer is drawn at. */
  unit: number;
  /** The picture's four corners on the card's own plane. */
  corners: THREE.Vector3[];
  frames: number;
}

const point = new THREE.Vector3();
const { clamp, lerp, smoothstep } = THREE.MathUtils;

const headerImage = () => document.querySelector<HTMLImageElement>(".pack-page .paper-view img");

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
    if (f.words) f.words.style.opacity = "";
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
    root.style.width = `${picture.width * unit}px`;
    root.style.height = `${picture.height * unit}px`;
    const place = (image: HTMLElement, x: number, y: number, w: number, h: number) => {
      Object.assign(image.style, {
        left: `${x * unit}px`,
        top: `${y * unit}px`,
        width: `${w * unit}px`,
        height: `${h * unit}px`,
      });
      root.append(image);
    };
    const { print } = picture;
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
      words: trip.to === 1 ? document.querySelector<HTMLElement>(".pack-page-words") : null,
      picture,
      unit,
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
    const quad = project(mesh, f.corners, camera, size.width, size.height).map((v, i) =>
      lerp(v, end[i], e),
    ) as Quad;
    const { width, height, print } = f.picture;
    const { unit } = f;
    // What the print has past the header's edge is trimmed first. Then the
    // colours come up through the inks, and the card's window opens to the
    // rest of the header's picture, which the print never had.
    const trim = smoothstep(e, 0, 0.5);
    const open = smoothstep(e, 0.34, 0.96);
    const inset = (past: number) => past * (1 - (past < 0 ? trim : open)) * unit;
    const top = inset(print.y);
    const left = inset(print.x);
    const right = inset(width - print.x - print.w);
    const bottom = inset(height - print.y - print.h);
    const round = (CARD.cornerRadius / CARD.width) * print.w * (1 - trim) * unit;
    f.colour.style.opacity = smoothstep(e, 0.08, 0.5).toFixed(3);
    // The header's edges are soft: no ink is left under them when it lands.
    f.inks.style.opacity = (1 - smoothstep(e, 0.55, 0.95)).toFixed(3);
    if (f.words) f.words.style.opacity = smoothstep(e, 0.45, 0.95).toFixed(3);
    // From half way there is only paper underneath. The picture's own paper
    // goes, so it hides neither the writing nor the palm's shade.
    const paper = 1 - smoothstep(e, 0.5, 0.86);
    f.root.style.opacity = (cover.v * paper).toFixed(3);
    f.stain.style.opacity = paper < 1 ? "1" : "0";
    f.root.style.clipPath =
      f.stain.style.clipPath = `inset(${top}px ${right}px ${bottom}px ${left}px round 0 0 ${round}px ${round}px)`;
    f.root.style.transform = f.stain.style.transform = boxToQuad(width * unit, height * unit, quad);
    // The header's own picture goes once this one has been painted over it.
    if (++f.frames === (trip.to === 1 ? 1 : 2)) f.header.style.visibility = "hidden";
    trip.print = cover.v < 1 ? "shown" : "gone";
  });
  return null;
}
