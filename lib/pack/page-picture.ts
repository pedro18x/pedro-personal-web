import { idle, stripRows, unpacked } from "./idle";
import type { DetailRoute } from "./routes";

/**
 * The picture a card and its page share. A reverse prints the front's art in
 * two inks; the page's header shows the same drawing in all of its colours,
 * a little wider. So the print never has to fade away under a page: it
 * travels from the card to the header and gains its colours on the way, and
 * goes back the same way (components/pack/page-picture.tsx).
 */
export interface PagePicture {
  src: string;
  width: number;
  height: number;
  /**
   * Where the reverse's print lies on the header's picture, in that picture's
   * own px. Measured by matching the two drawings' edges; the Contact print
   * is a touch taller for its width than the header's, so the two axes are
   * kept apart.
   */
  print: PrintPlace;
  /** The same for the card's front, which is that drawing too, and what of it shows between its plates. */
  front: PrintPlace & { window: { left: number; top: number; right: number; bottom: number } };
  /** Its card is on the reverse's own desk as well, and a hand takes it off there (heldOnDesk). */
  desk?: true;
}

interface PrintPlace {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const PAGE_PICTURE: Record<DetailRoute, PagePicture> = {
  "/work": {
    src: "/art/window.webp",
    width: 608,
    height: 281,
    print: { x: 284.62, y: 33.32, w: 313.97, h: 196.78 },
    front: {
      x: 277.14,
      y: -71.07,
      w: 349.08,
      h: 489.28,
      window: { left: 0.032, top: 0.12, right: 0.968, bottom: 0.708 },
    },
    desk: true,
  },
  "/contact": {
    src: "/art/shore.webp",
    width: 608,
    height: 281,
    print: { x: 266.12, y: 104.37, w: 349.41, h: 251.05 },
    front: {
      x: 216.22,
      y: -10.24,
      w: 431.11,
      h: 610.52,
      window: { left: 0.074, top: 0.124, right: 0.926, bottom: 0.688 },
    },
  },
};

/**
 * The Work reverse's desk, in its picture's own units, which are the card's
 * width too: the drawing fills the foot of the card, down to its edge.
 */
export const DESK = { width: 630, height: 394 };

const ramp = (v: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Where in its reach (rig.reach) the hand has the card and starts to take it. */
export const HAND_ON = 0.22;

/**
 * The Work card on the desk's monitor and in the hand that takes it off, for
 * how far the hand has come (rig.reach). The page's picture leaves from here
 * and comes back here.
 */
export function heldOnDesk(reach: number, raised: boolean) {
  const pull = ramp(reach, HAND_ON, 0.71);
  return {
    x: 493 + 6 * pull,
    y: 219 - 40 * pull - (raised ? 10 * (1 - pull) : 0),
    w: 28 + 58 * pull,
    turn: 0.31 - 0.14 * pull,
    pull,
  };
}

/** The picture's trip, owned by the choreographer; the scene draws it. */
export interface PictureTrip {
  /** The card whose picture it is. */
  index: number;
  route: DetailRoute;
  /** 0 on the card, 1 in the page's header. Boxed so GSAP can tween it. */
  at: { v: number };
  /** 0..1 how much the travelling picture covers the print it left. */
  cover: { v: number };
  /** 0..1 how far the title a card and its page share is on its way there (page-title.ts). */
  title: { v: number };
  /** The title is on its way: the card is without it. */
  word: boolean;
  /** Where it is headed: a trip that cannot be drawn is over at once. */
  to: 0 | 1;
  /**
   * What travels: the reverse's own print, the small card on the desk's
   * monitor ("held"), or the card itself, front up, from among the others.
   */
  as: "print" | "held" | "front";
  /** Where the picture was drawn last on its way, from its own top left corner. */
  quad: Quad | null;
  /** The held card is on its way: the desk is without it. */
  out: boolean;
  /**
   * What the card's own print does meanwhile: "ink" follows the writing
   * (no trip), "shown" stays under the picture as it lifts off or lands,
   * "gone" leaves clean paper while the picture is away.
   */
  print: "ink" | "shown" | "gone";
}

export const pictureTrip = (): PictureTrip => ({
  index: 0,
  route: "/work",
  at: { v: 0 },
  cover: { v: 0 },
  title: { v: 0 },
  word: false,
  to: 0,
  as: "print",
  quad: null,
  out: false,
  print: "ink",
});

/** Four corners on the screen, clockwise from the top left, in CSS px. */
export type Quad = [number, number, number, number, number, number, number, number];

/** The CSS matrix3d that lays a w × h box over a quad, perspective and all. */
export function boxToQuad(w: number, h: number, q: Quad): string {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
  const ax = x1 - x2;
  const ay = y1 - y2;
  const bx = x3 - x2;
  const by = y3 - y2;
  const cx = x0 - x1 + x2 - x3;
  const cy = y0 - y1 + y2 - y3;
  const det = ax * by - bx * ay || 1e-9;
  const g = (cx * by - bx * cy) / det;
  const k = (ax * cy - cx * ay) / det;
  const m = [
    (x1 - x0 + g * x1) / w,
    (y1 - y0 + g * y1) / w,
    0,
    g / w,
    (x3 - x0 + k * x3) / h,
    (y3 - y0 + k * y3) / h,
    0,
    k / h,
    0,
    0,
    1,
    0,
    x0,
    y0,
    0,
    1,
  ];
  return `matrix3d(${m.map((v) => v.toFixed(8)).join(",")})`;
}

/** How brightly the stage lights a card held square to the view, over the print's own colours. */
const CARD_LIGHT = 1.64;

/**
 * The print as it looks on the lit card, for a copy drawn outside the scene:
 * the same light and the same tone curve (three's NeutralToneMapping), so the
 * inks do not change where one hands over to the other. Fitted to the card's
 * own pixels. It is made a strip a frame, in the background.
 */
export async function inksUnderLight(scene: HTMLImageElement): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(945, scene.naturalWidth);
  canvas.height = Math.round((canvas.width * scene.naturalHeight) / scene.naturalWidth);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  const whole = await unpacked(scene);
  await idle();
  ctx.drawImage(whole, 0, 0, canvas.width, canvas.height);
  if (whole !== scene) (whole as ImageBitmap).close();
  const lit = Float32Array.from({ length: 256 }, (_, i) => {
    const v = i / 255;
    return CARD_LIGHT * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  });
  const steps = 4096;
  const shown = Uint8ClampedArray.from({ length: steps + 1 }, (_, i) => {
    const v = i / steps;
    return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  });
  const knee = 0.76;
  const d = 1 - knee;
  const light = (px: Uint8ClampedArray) => {
    for (let i = 0; i < px.length; i += 4) {
      let r = lit[px[i]];
      let g = lit[px[i + 1]];
      let b = lit[px[i + 2]];
      const low = Math.min(r, g, b);
      const offset = low < 0.08 ? low - 6.25 * low * low : 0.04;
      r -= offset;
      g -= offset;
      b -= offset;
      const peak = Math.max(r, g, b);
      if (peak >= knee) {
        const top = 1 - (d * d) / (peak + d - knee);
        const k = top / peak;
        const white = 1 - 1 / (0.15 * (peak - top) + 1);
        r = r * k * (1 - white) + top * white;
        g = g * k * (1 - white) + top * white;
        b = b * k * (1 - white) + top * white;
      }
      px[i] = shown[(r * steps) | 0];
      px[i + 1] = shown[(g * steps) | 0];
      px[i + 2] = shown[(b * steps) | 0];
    }
  };
  const { width, height } = canvas;
  const tall = stripRows(width, height);
  for (let top = 0; top < height; top += tall) {
    await idle();
    const strip = ctx.getImageData(0, top, width, Math.min(tall, height - top));
    light(strip.data);
    ctx.putImageData(strip, 0, top);
  }
  return canvas;
}
