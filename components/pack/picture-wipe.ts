/**
 * One header picture is drawn over the other in crayon strokes. Both have the
 * same slanted strokes for an edge, and so has the line between them: it
 * crosses the picture, and every stroke of the next one is laid where it
 * stays. What is under a stroke is one picture or the other, never both.
 */
import { idle, unpacked } from "@/lib/pack/idle";

/** The pictures' own size, in px. */
const WIDE = 720;
const TALL = 333;
/** How much of the width the loose strokes ahead of the line take. */
const REACH = 0.42;
/** How deep the loose strokes go at an edge that is still on its way (px). */
const FRAYED = 44;
/** The way the strokes are drawn, as in the pictures' own edges: up to the right. */
const SLANT = -0.23;

const orders = new Map<number, Uint8ClampedArray>();

/** When each px changes, 0 to 255, from strokes laid over each other at random. */
function strokeOrder(wide: number): Uint8ClampedArray | null {
  const drawing = drawOrder(wide);
  let step = drawing.next();
  while (!step.done) step = drawing.next();
  return step.value;
}

/** The same with time to spare: a few layers a frame. */
async function readyOrder(wide: number) {
  const drawing = drawOrder(wide);
  while (!drawing.next().done) await idle();
}

function* drawOrder(wide: number): Generator<void, Uint8ClampedArray | null> {
  const drawn = orders.get(wide);
  if (drawn) return drawn;
  const ctx = sheet(wide);
  if (!ctx) return null;
  ctx.scale(wide / WIDE, wide / WIDE);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, WIDE, TALL);
  const layers = 56;
  for (let i = 0; i < layers; i++) {
    // Every shade once in each half, so none of them covers the rest.
    const shade = (((i * 11) % 28) / 27) * 255;
    ctx.strokeStyle = `rgb(${shade} ${shade} ${shade})`;
    ctx.lineWidth = 0.9 + 1.5 * Math.random();
    ctx.beginPath();
    for (let k = 0; k < 170; k++) {
      const length = 12 + 34 * Math.random();
      const x = Math.random() * (WIDE + 40) - 40;
      const y = Math.random() * (TALL + 12);
      ctx.moveTo(x, y);
      ctx.lineTo(x + length, y + length * SLANT);
    }
    ctx.stroke();
    if (i % 7 < 6) continue;
    // Read, so that they are drawn now and not all together at the end.
    ctx.getImageData(0, 0, 1, 1);
    yield;
  }
  const { data } = ctx.getImageData(0, 0, wide, ctx.canvas.height);
  const at = new Uint8ClampedArray(data.length / 4);
  for (let i = 0; i < at.length; i++) at[i] = data[i * 4];
  orders.set(wide, at);
  return at;
}

function sheet(wide: number) {
  const canvas = document.createElement("canvas");
  canvas.width = wide;
  canvas.height = Math.round((wide * TALL) / WIDE);
  return canvas.getContext("2d", { willReadFrequently: true });
}

/** The pictures read ahead, by their file and size. */
const seen = new Map<string, Uint8ClampedArray>();
const nameOf = (picture: HTMLImageElement, wide: number) => `${picture.currentSrc} ${wide}`;

function pixels(from: HTMLImageElement | HTMLCanvasElement | ImageBitmap, wide: number) {
  const read = from instanceof HTMLImageElement && seen.get(nameOf(from, wide));
  if (read) return read;
  const ctx = sheet(wide);
  if (!ctx) return null;
  const tall = ctx.canvas.height;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(from, 0, 0, wide, tall);
  return ctx.getImageData(0, 0, wide, tall).data;
}

/** One px of the canvas to one of the screen: the picture's edges are the same when it hands over. */
const wideOn = (picture: HTMLImageElement) =>
  Math.min(WIDE, Math.round(picture.offsetWidth * window.devicePixelRatio)) || WIDE;

/** Draws the strokes for a picture that may be drawn over next, and reads it, once there is time. */
export async function readyWipe(picture: HTMLImageElement) {
  await idle();
  if (!picture.isConnected) return;
  const wide = wideOn(picture);
  await readyOrder(wide);
  const name = nameOf(picture, wide);
  if (seen.has(name) || !picture.complete || !picture.naturalWidth) return;
  const whole = await unpacked(picture);
  await idle();
  const read = pixels(whole, wide);
  if (read) seen.set(name, read);
  if ("close" in whole) whole.close();
}

export interface Wipe {
  canvas: HTMLCanvasElement;
  stop: () => void;
}

/**
 * Puts a canvas in the place of `old` and draws `next` over it. `dir`: 1 comes
 * in from the right, -1 from the left, 0 all over at once. Nothing is returned
 * where a picture is missing.
 */
export function wipePicture(
  old: HTMLImageElement | HTMLCanvasElement,
  next: HTMLImageElement,
  { dir, ms, done }: { dir: 1 | -1 | 0; ms: number; done: () => void },
): Wipe | null {
  if (!next.complete || !next.naturalWidth) return null;
  if (old instanceof HTMLImageElement && (!old.complete || !old.naturalWidth)) return null;
  const wide = wideOn(next);
  const turn = strokeOrder(wide);
  const a = turn && pixels(old, wide);
  const b = a && pixels(next, wide);
  const ctx = b && sheet(wide);
  if (!turn || !a || !b || !ctx) return null;
  const image = ctx.createImageData(wide, ctx.canvas.height);
  const out = image.data;
  const was = new Uint32Array(a.buffer);
  const is = new Uint32Array(b.buffer);
  const now = new Uint32Array(out.buffer);
  const reach = dir ? REACH : 1;
  const across = dir ? 1 : 0;
  // A stroke's edge is a few steps wide, as smooth as the drawing's own lines.
  const edge = 0.05 * reach;
  const paint = (q: number) => {
    const line = q * (across + reach + edge);
    for (let y = 0, i = 0; y < image.height; y++) {
      const lean = across * 0.12 * (y / image.height);
      for (let x = 0; x < wide; x++, i++) {
        const u = across * 0.88 * (dir > 0 ? 1 - x / wide : x / wide) + lean;
        const t = (line - u - (turn[i] / 255) * reach) / edge;
        if (t <= 0) now[i] = was[i];
        else if (t >= 1) now[i] = is[i];
        else {
          const o = i * 4;
          const gone = a[o + 3] * (1 - t);
          const come = b[o + 3] * t;
          const alpha = gone + come || 1;
          for (let c = o; c < o + 3; c++) out[c] = (a[c] * gone + b[c] * come) / alpha;
          out[o + 3] = gone + come;
        }
      }
    }
    ctx.putImageData(image, 0, 0);
  };
  paint(0);
  const { canvas } = ctx;
  old.replaceWith(canvas);
  next.style.opacity = "0";
  let frame = 0;
  let start = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    next.style.removeProperty("opacity");
  };
  const step = (time: number) => {
    // It moves on its first frame.
    start ||= time - 1000 / 60;
    const t = Math.min(1, (time - start) / ms);
    paint(dir ? 1 - (1 - t) ** 1.5 : t);
    if (t < 1) frame = requestAnimationFrame(step);
    else {
      stop();
      done();
    }
  };
  frame = requestAnimationFrame(step);
  return { canvas, stop };
}

/** A header's picture, how bare each px of the paper is under it, and which are bare at all. */
const papers = new Map<
  string,
  { over: Uint8ClampedArray; bare: Uint8ClampedArray; loose: number[] }
>();

function barePaper(header: HTMLImageElement) {
  const read = papers.get(header.src);
  if (read) return read;
  const over = pixels(header, WIDE);
  if (!over) return null;
  const bare = new Uint8ClampedArray(over.length / 4);
  const loose: number[] = [];
  for (let i = 0; i < bare.length; i++) {
    bare[i] = 255 - over[i * 4 + 3];
    if (bare[i] > 5) loose.push(i);
  }
  const paper = { over, bare, loose };
  papers.set(header.src, paper);
  return paper;
}

/** Reads a header's picture for `scratchOff` ahead of the press that needs it. */
export async function readyScratch(header: HTMLImageElement) {
  await idle();
  await readyOrder(WIDE);
  await idle();
  barePaper(header);
}

/**
 * The header's picture over the card's art, laid stroke by stroke from the
 * right: the art moves and may be at any moment of its loop, and faded into
 * the header's it would show the same person twice. Returns how to draw it
 * for how much is there, and how much of its height is still cut off at the
 * `top`: it ends there in loose strokes too.
 */
export function strokeIn(header: HTMLImageElement) {
  const turn = strokeOrder(WIDE);
  const paper = turn && barePaper(header);
  const ctx = paper && sheet(WIDE);
  if (!turn || !paper || !ctx) return null;
  const image = ctx.createImageData(WIDE, TALL);
  image.data.set(paper.over);
  const edge = 0.05 * REACH;
  let last = "";
  const paint = (there: number, top = 0) => {
    const now = `${there} ${top}`;
    if (now === last) return;
    last = now;
    const line = there * (1 + REACH + edge);
    for (let y = 0, i = 0; y < TALL; y++) {
      const lean = 0.12 * (y / TALL);
      const under = top > 0 ? (y - top * TALL) / FRAYED : Infinity;
      for (let x = 0; x < WIDE; x++, i++) {
        const thin = turn[i] / 255;
        const t = (line - 0.88 * (1 - x / WIDE) - lean - thin * REACH) / edge;
        const laid = Math.min(1, Math.max(0, t), Math.max(0, (under - thin) / 0.08));
        image.data[i * 4 + 3] = (255 - paper.bare[i]) * laid;
      }
    }
    ctx.putImageData(image, 0, 0);
  };
  return { canvas: ctx.canvas, paint };
}

/**
 * The card's art under the header's picture as it lands: where that leaves
 * the paper bare the art is scratched off, not faded. Returns how to draw it
 * for how much is gone. `at`: where the header's picture lies on the canvas.
 */
export function scratchOff(
  art: HTMLCanvasElement,
  header: HTMLImageElement,
  at: { x: number; y: number; w: number; h: number },
) {
  const turn = strokeOrder(WIDE);
  const paper = turn && barePaper(header);
  const ctx = art.getContext("2d");
  const gap = paper && sheet(WIDE);
  const whole = document.createElement("canvas");
  whole.width = art.width;
  whole.height = art.height;
  const kept = whole.getContext("2d");
  if (!turn || !paper || !ctx || !gap || !kept) return null;
  kept.drawImage(art, 0, 0);
  const { bare, loose } = paper;
  const image = gap.createImageData(WIDE, TALL);
  let last = 0;
  return (gone: number) => {
    if (gone === last) return;
    last = gone;
    const line = gone * 1.06 * 255;
    for (const i of loose) {
      const t = Math.min(1, Math.max(0, (line - turn[i]) / 15));
      image.data[i * 4 + 3] = t * bare[i];
    }
    gap.putImageData(image, 0, 0);
    ctx.globalCompositeOperation = "copy";
    ctx.drawImage(whole, 0, 0);
    ctx.globalCompositeOperation = "destination-out";
    // A px past its edges: a half covered one stayed behind as a hairline.
    ctx.drawImage(gap.canvas, at.x - 1, at.y - 1, at.w + 2, at.h + 2);
  };
}
