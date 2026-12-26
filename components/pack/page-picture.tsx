"use client";

import { useFrame } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  boxToQuad,
  DESK,
  heldOnDesk,
  PAGE_PICTURE,
  type PagePicture,
  type PictureTrip,
  type Quad,
} from "@/lib/pack/page-picture";
import type { Rig } from "@/lib/pack/rig";
import { CARD, PAGE_TRIP, UNSEEN } from "@/lib/pack/tunables";
import { headerPicture, pictureUnit, takeStain } from "./page-stain";
import { titleFlight } from "./page-title";
import { scratchOff, strokeIn } from "./picture-wipe";

interface Flight {
  root: HTMLDivElement;
  /** The same picture as ink on the page: see .page-stain. */
  stain: HTMLDivElement;
  /** The header's own picture, hidden while this one stands in for it. */
  header: HTMLImageElement;
  /** Where the header's picture was last seen: a leaving page drops it mid-trip. */
  seen: DOMRect;
  inks: HTMLCanvasElement;
  /** Takes the front's art off where the header's picture is bare paper. */
  scratch: ReturnType<typeof scratchOff> | undefined;
  /** The header's picture coming up through them, and how it is laid there stroke by stroke. */
  colour: HTMLElement;
  lay: ((there: number, top?: number) => void) | undefined;
  /** The page's writing, which comes in as the picture clears it. */
  words: Words | null;
  picture: PagePicture;
  /** The card it left, and as what (PictureTrip.as). */
  index: number;
  as: PictureTrip["as"];
  /** Where the travelling print lies on it: the reverse's, or the card's front. */
  print: PagePicture["print"];
  /** The front's label, plate and border, over its art until it is close. */
  frame: HTMLCanvasElement | null;
  /** Its own shadow, until it lies down in the page. */
  shade: HTMLDivElement | null;
  /** How much larger it is half way: what it set out with, turned round or not. */
  close: number;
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
  /** Each piece of the page, and since when the picture is past it for good (ms). */
  blocks: { el: HTMLElement; box: DOMRect; since: number | null }[];
  from: DOMRect;
  /** The header, for the line the picture comes to stand on. */
  line: HTMLElement | null;
}

const point = new THREE.Vector3();
const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Px between the held card and the window's edge. */
const CLEAR = 12;
/** Px it gives as it comes up to its place, so it does not stop dead there. */
const SOFT = 10;
/** Px between two boxes; less than none where they overlap. */
const apart = (a: Edges, b: Edges) =>
  Math.max(b.left - a.right, a.left - b.right, a.top - b.bottom, b.top - a.bottom);

type Edges = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/** The left end and the top of the header's picture thin out to a few loose strokes (their share of it). */
const LOOSE = { left: 0.04, top: 0.05 };
/** How far down the art is in strokes there, on its way (its share of it). */
const STROKES = 0.2;
/** Writing comes in over this once the picture is past it, and the page under the intro this long after the intro (ms). */
const WORDS_IN = 150;
const BODY_AFTER = 30;
/** It starts while this much of the picture is still over it: that is gone before there is anything to read (px). */
const PASSING = 10;
/** How far the art is off the header's loose strokes, `e` of the way there. */
const bare = (e: number) => clamp((e - 0.46) / 0.36, 0, 1);
/** Off a card held up it is gone by the time the picture opens past it: both have the one top edge. */
const bareHeld = (e: number) => clamp((e - 0.3) / 0.24, 0, 1);
/**
 * How near the picture can still come to `box` on its way from `now` to `end`:
 * its top is up before its left end is out of the way, so all between counts.
 * Its strokes are solid until they are `loose` (0 to 1); beside small writing
 * (`fine`) they always are. Those that stay over the box for good are part
 * of the page: they hold nothing up.
 */
const nearest = (box: Edges, now: Edges, end: Edges, loose: number, fine: boolean) => {
  const solid = (at: Edges, share: number) => ({
    left: lerp(at.left, at.right, fine ? 0 : LOOSE.left * share),
    right: at.right,
    top: lerp(at.top, at.bottom, LOOSE.top * share),
    bottom: at.bottom,
  });
  const from = solid(now, loose);
  const to = solid(end, 1);
  const swept = {
    left: Math.min(from.left, to.left),
    right: Math.max(from.right, to.right),
    top: Math.min(from.top, to.top),
    bottom: Math.max(from.bottom, to.bottom),
  };
  return apart(box, swept) - Math.min(0, apart(box, to));
};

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
    return { el, box: range.getBoundingClientRect(), since: null };
  });
  return { root, blocks, from, line: root.querySelector<HTMLElement>(".paper-intro") };
}

/** Where the picture's corners are while the card on the desk's monitor, or in the hand, carries it. */
function cornersInHand(
  { front, width, height }: PagePicture,
  { x, y, w, turn }: ReturnType<typeof heldOnDesk>,
  corners: THREE.Vector3[],
) {
  const unit = CARD.width / DESK.width;
  const tall = (w * CARD.height) / CARD.width;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  corners.forEach((corner, i) => {
    const across = (((i === 1 || i === 2 ? width : 0) - front.x) / front.w - 0.5) * w;
    const down = (((i > 1 ? height : 0) - front.y) / front.h - 0.5) * tall;
    const px = x + across * cos - down * sin;
    const py = y + across * sin + down * cos;
    corner.set(px * unit - CARD.width / 2, -CARD.height / 2 + (DESK.height - py) * unit, 0);
  });
}

/** The front's art, or what is printed over it, drawn once for its trip. */
function frontPrint(rig: Rig, index: number, only: "art" | "frame") {
  const print = rig.objects.printCard[index];
  if (!print) return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 756;
  canvas.height = Math.round((756 * CARD.height) / CARD.width);
  // Art that is still on the way makes no trip: the page opens without it.
  return print(canvas, only) || only === "frame" ? canvas : undefined;
}

/** The picture's corners on the front of its card. */
function cornersOnFront({ front, width, height }: PagePicture): THREE.Vector3[] {
  const at = (x: number, y: number) =>
    new THREE.Vector3(
      ((x - front.x) / front.w - 0.5) * CARD.width,
      (0.5 - (y - front.y) / front.h) * CARD.height,
      CARD.thickness / 2,
    );
  return [at(0, 0), at(width, 0), at(width, height), at(0, height)];
}

/** The picture's corners on the card's reverse, reaching past the card where the picture is wider. */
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
  up: number,
) {
  return corners.flatMap((corner) => {
    point.copy(corner).applyMatrix4(mesh.matrixWorld);
    point.y += up;
    point.project(camera);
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
  const title = useMemo(() => titleFlight(rig), [rig]);
  useEffect(() => () => title.end(), [title]);

  const land = () => {
    const f = flight.current;
    if (!f) return;
    // It arrived as this very picture: the header has no entrance to add.
    f.header.dataset.landed = "";
    f.header.style.visibility = "";
    if (f.words) {
      const { root, blocks, line } = f.words;
      for (const el of [root, ...blocks.map((b) => b.el)]) {
        const from = +el.style.opacity;
        el.style.opacity = "";
        // What has only begun to come in goes on by itself.
        if (from < 1)
          el.animate([{ opacity: from }, { opacity: 1 }], {
            duration: (1 - from) * WORDS_IN,
            easing: "ease-out",
          });
      }
      line?.style.removeProperty("border-color");
    }
    f.root.remove();
    f.stain.remove();
    f.shade?.remove();
    flight.current = null;
  };
  useEffect(() => land, []);

  const lift = (): Flight | null => {
    const trip = rig.picture;
    const layer = rig.objects.picture;
    const header = headerPicture();
    if (!layer || !header) return null;
    const seen = header.getBoundingClientRect();
    const picture = PAGE_PICTURE[trip.route];
    const { as } = trip;
    const front = as === "print" ? undefined : picture.front;
    const inks = front
      ? frontPrint(rig, trip.index, "art")
      : (backs?.[trip.index]?.userData.print as HTMLCanvasElement | undefined);
    if (!inks) return null;
    const unit = pictureUnit(seen.width, trip.route);
    const root = document.createElement("div");
    root.className = "page-picture";
    // Room for the print where it is larger than the header's picture: what is
    // past the layer's own box a mask would cut off.
    const print = front ?? picture.print;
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
    const whole = new Image();
    whole.alt = "";
    whole.decoding = "sync";
    whole.src = header.currentSrc || header.src;
    const laid = as === "held" ? null : strokeIn(header);
    const colour = laid?.canvas ?? whole;
    place(colour, 0, 0, picture.width, picture.height);
    layer.append(root);
    const stain = takeStain(layer, header, trip.route);
    let shade: HTMLDivElement | null = null;
    const frame = (front && frontPrint(rig, trip.index, "frame")) || null;
    if (front && frame) {
      place(frame, print.x, print.y, print.w, print.h);
      shade = document.createElement("div");
      shade.className = "page-picture";
      shade.style.width = root.style.width;
      shade.style.height = root.style.height;
      const card = document.createElement("i");
      card.style.boxShadow =
        as === "held"
          ? `0 ${0.14 * print.w * unit}px ${0.24 * print.w * unit}px #05091b8c`
          : `${-0.02 * print.w * unit}px ${0.045 * print.w * unit}px ${0.09 * print.w * unit}px #2b332a4d`;
      layer.prepend(shade);
      shade.append(card);
    }
    const px = inks.width / print.w;
    return {
      root,
      stain,
      header,
      seen,
      inks,
      scratch:
        front &&
        scratchOff(inks, header, {
          x: -print.x * px,
          y: -print.y * px,
          w: picture.width * px,
          h: picture.height * px,
        }),
      colour,
      lay: laid?.paint,
      words: trip.to === 1 ? pageWords(seen) : null,
      picture,
      index: trip.index,
      as,
      print,
      frame,
      shade,
      close:
        as === "front"
          ? PAGE_TRIP.front.close
          : PAGE_TRIP.held[trip.to === 1 ? "close" : "closeBack"],
      unit,
      past,
      corners:
        as === "held"
          ? Array.from({ length: 4 }, () => new THREE.Vector3())
          : as === "front"
            ? cornersOnFront(picture)
            : cornersOnCard(picture, inks),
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
    const held = trip.as === "held";
    if (onCard || onPage) {
      land();
      // The hand works on the reverse's own print: it stays until the page has it.
      const desk = held && (trip.to === 1 || rig.reach.v > 0);
      const leaving = trip.to === 1 && trip.print === "shown";
      trip.print = onPage ? "gone" : desk || leaving ? "shown" : "ink";
      trip.out = false;
      return;
    }
    // Another card was called while the last one was in the air.
    if (flight.current && (flight.current.index !== trip.index || flight.current.as !== trip.as))
      land();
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
    const mesh =
      f.as === "front" ? rig.objects.cardFlipGroups[trip.index] : rig.objects.cardBacks[trip.index];
    if (!mesh) return;
    mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    // Called back while its page was closing: that is a page of its own, and
    // its picture waits for this one like any other's.
    const own = trip.to === 1 && headerPicture();
    if (own && own !== f.header) {
      f.header = own;
      f.frames = 0;
    }
    if (f.header.isConnected) f.seen = f.header.getBoundingClientRect();
    const to = f.seen;
    const end = [to.left, to.top, to.right, to.top, to.right, to.bottom, to.left, to.bottom];
    const e = clamp(at.v, 0, 1);
    const { width, height } = f.picture;
    const { unit, past, print, shade } = f;
    if (held)
      cornersInHand(f.picture, heldOnDesk(rig.reach.v, rig.lastPick === trip.index), f.corners);
    // From where its card has it, wherever that has dropped to since.
    const up = held ? rig.fallen.v : 0;
    const card = project(mesh, f.corners, camera, size.width, size.height, up);
    const quad = card.map((v, i) => lerp(v, end[i], e)) as Quad;
    // Where its left end is on the straight way there, and how large it is.
    const straight = { left: Math.min(quad[0], quad[6]), px: (quad[2] - quad[0]) / (width * unit) };
    if (shade) {
      // Handed over to the reader: it comes close on its way, about its own middle.
      const grow = 1 + f.close * Math.sin(Math.PI * e);
      const u = (print.x + print.w / 2) / width;
      const v = (print.y + print.h / 2) / height;
      for (const axis of [0, 1]) {
        const top = lerp(quad[axis], quad[2 + axis], u);
        const foot = lerp(quad[6 + axis], quad[4 + axis], u);
        const middle = lerp(top, foot, v);
        for (let i = axis; i < 8; i += 2) quad[i] = middle + (quad[i] - middle) * grow;
      }
      // Whole on a narrow screen: its own right edge keeps clear of the window's,
      // one that lies past it among the others as it sets off.
      const edge = (print.x + print.w) / width;
      const over =
        lerp((quad[0] + quad[6]) / 2, (quad[2] + quad[4]) / 2, edge) - size.width + CLEAR;
      const back = over * (f.as === "front" ? smoothstep(e, 0, 0.3) : 1);
      if (over > 0) for (let i = 0; i < 8; i += 2) quad[i] -= back;
    }
    // What the print has past the header's edge is trimmed first. Then the
    // colours come up through the inks, and the card's window opens to the
    // rest of the header's picture, which the print never had.
    // A card held up is cut down to the window its picture has between its
    // plates, and that opens to the whole header: solid paper all the way.
    const front = f.as === "front";
    const trim = front
      ? smoothstep(e, 0.1, 0.42)
      : shade
        ? smoothstep(e, 0.22, 0.5)
        : smoothstep(e, 0, 0.34);
    const open = front
      ? smoothstep(e, 0.42, 0.96)
      : shade
        ? smoothstep(e, 0.5, 0.94)
        : smoothstep(e, 0.34, 0.96);
    const tint = front
      ? smoothstep(e, f.lay ? 0.14 : 0.3, 0.62)
      : shade
        ? smoothstep(e, 0.28, 0.58)
        : smoothstep(e, f.lay ? 0.2 : 0.08, f.lay ? 0.64 : 0.5);
    const inset = (past: number, window = past < 0 ? 0 : past) =>
      lerp(past, Math.max(0, window), trim) * (1 - open) * unit;
    const { window } = f.picture.front;
    const cut = (from: number, to: number, share: number) =>
      shade ? from + (to - from) * share : undefined;
    // The reverse's print ends in loose strokes at its top, and that edge goes up
    // ahead: it is the header's own by the time the paper is gone from under it.
    const top = shade
      ? inset(print.y, cut(print.y, print.y + print.h, window.top))
      : print.y * (1 - smoothstep(e, 0.24, 0.56)) * unit;
    const left = inset(print.x, cut(print.x, print.x + print.w, window.left));
    const right = inset(
      width - print.x - print.w,
      cut(width - print.x - print.w, width - print.x, 1 - window.right),
    );
    const bottom = inset(
      height - print.y - print.h,
      cut(height - print.y - print.h, height - print.y, 1 - window.bottom),
    );
    // Still larger than the header's it would open past its place there, over the
    // writing beside it: it comes up to that place and is large to the other side.
    // A card that lies left of its page's picture has that way to go all the same,
    // most of it early: the writing it crosses comes in behind it.
    if (shade) {
      const px = (quad[2] - quad[0]) / (width * unit);
      const ahead =
        Math.max(0, to.left - straight.left - left * straight.px) * (1 - smoothstep(e, 0.15, 0.85));
      const beyond = to.left - Math.min(quad[0], quad[6]) - left * px - ahead;
      const room = size.width - CLEAR - Math.max(quad[2], quad[4]) + right * px;
      if (beyond > 0 && room > 0) {
        const aside = Math.min(room, (beyond * beyond) / (beyond + SOFT));
        for (let i = 0; i < 8; i += 2) quad[i] += aside;
      }
    }
    // One off a reverse is larger than its place too, and would come up over the
    // writing above it on a phone: it comes up to that place and no further.
    else {
      const py = (quad[7] - quad[1]) / (height * unit);
      const high = to.top - Math.min(quad[1], quad[3]) - top * py;
      const down = high > 0 ? ((high * high) / (high + SOFT)) * smoothstep(e, 0, 0.3) : 0;
      for (let i = 1; i < 8; i += 2) quad[i] += down;
    }
    const round = (CARD.cornerRadius / CARD.width) * print.w * (1 - trim) * unit;
    if (f.lay) f.lay(tint, shade ? 0 : top / (height * unit));
    else f.colour.style.opacity = tint.toFixed(3);
    // The reverse's print thins out into bare paper at its top: the colours start as softly.
    if (!shade && !f.lay) {
      const sky = smoothstep(e, 0.22, 0.56);
      f.colour.style.maskImage =
        sky < 1 ? `linear-gradient(rgb(0 0 0 / ${sky.toFixed(3)}), #000 45%)` : "";
    }
    if (f.frame) f.frame.style.opacity = trim < 1 ? "1" : "0";
    // The header's edges are loose strokes: no ink is left between them when it lands.
    f.scratch?.(shade ? bareHeld(e) : bare(e));
    f.inks.style.opacity = (1 - smoothstep(e, f.scratch ? 0.84 : 0.55, 0.95)).toFixed(3);
    if (f.words) {
      const { root, blocks, from, line } = f.words;
      root.style.opacity = Math.max(UNSEEN, smoothstep(e, 0.36, 0.8)).toFixed(3);
      // What is left of the picture on the screen, leaning or not (its
      // outermost corners), and the page's scroll since.
      const px = (quad[2] - quad[0]) / (width * unit);
      const py = (quad[7] - quad[1]) / (height * unit);
      const r = Math.max(quad[2], quad[4]) - right * px;
      const l = Math.min(quad[0], quad[6]) + left * px;
      const b = Math.max(quad[5], quad[7]) - bottom * py;
      const t = Math.min(quad[1], quad[3]) + top * py;
      const scrolled = to.top - from.top;
      if (line) line.style.borderColor = `rgb(173 181 174 / ${smoothstep(e, 0.8, 1).toFixed(3)})`;
      const now = { left: l, right: r, top: t - scrolled, bottom: b - scrolled };
      const loose = f.scratch ? bare(e) : open;
      const time = performance.now();
      blocks.forEach((block, i) => {
        // Once, when nothing of the picture is to cross it any more, and in the order it reads.
        const before = i
          ? (blocks[Math.min(i, 2) - 1].since ?? Infinity) + (i > 1 ? BODY_AFTER : 0)
          : 0;
        if (e > 0.4 && time >= before && nearest(block.box, now, from, loose, i > 0) > -PASSING)
          block.since ??= time;
        const shown = block.since === null ? 0 : (time - block.since) / WORDS_IN;
        block.el.style.opacity = Math.max(UNSEEN, smoothstep(shown, 0, 1)).toFixed(3);
      });
    }
    // From half way there is only paper underneath. The picture's own paper
    // goes, so it does not hide the writing.
    const paper = 1 - (shade ? smoothstep(e, 0.6, 0.9) : smoothstep(e, 0.5, 0.86));
    f.root.style.opacity = (cover.v * paper).toFixed(3);
    f.stain.style.opacity = paper < 1 ? "1" : "0";
    const corners = shade ? `${round}px` : `0 0 ${round}px ${round}px`;
    f.root.style.clipPath = `inset(${top}px ${right + past.right}px ${bottom + past.bottom}px ${left}px round ${corners})`;
    f.stain.style.clipPath = `inset(${top}px ${right}px ${bottom}px ${left}px round ${corners})`;
    f.root.style.transform = f.stain.style.transform = boxToQuad(width * unit, height * unit, quad);
    if (shade) {
      shade.style.transform = f.root.style.transform;
      // The card's own shadow and this one take turns: never both, never neither.
      const rise = held || rig.opacity[f.index].v <= 0 ? 1 : 0;
      shade.style.opacity = (cover.v * rise * (1 - smoothstep(e, 0.3, 0.62))).toFixed(3);
      // The shadow of what is left of it: a shadow is not drawn under its own box.
      const card = shade.firstElementChild as HTMLElement;
      // Nor under strokes: it starts where the art is whole.
      const under = top + bareHeld(e) * STROKES * height * unit;
      card.style.inset = `${under}px ${right + past.right}px ${bottom + past.bottom}px ${left}px`;
      card.style.borderRadius = `${round}px`;
    }
    // The header's own picture goes once this one has been painted over it.
    if (++f.frames === (trip.to === 1 ? 1 : 2)) f.header.style.visibility = "hidden";
    trip.print = f.as === "front" ? "ink" : shade || cover.v < 1 ? "shown" : "gone";
    // Down on the desk it is the desk's own card again, under this one as it goes.
    trip.out = held && (trip.to === 1 || at.v > 0);
  });
  // Last, so it finds the page as the picture leaves it.
  useFrame(({ camera, size }) => {
    const mesh = rig.objects.cardBacks[rig.picture.index];
    if (!mesh) return;
    title.frame((at) => {
      mesh.updateWorldMatrix(true, false);
      camera.updateMatrixWorld();
      const points = at.map(([x, y]) => new THREE.Vector3(x, y, 0));
      return project(mesh, points, camera, size.width, size.height, 0);
    }, !!flight.current);
  });
  return null;
}
