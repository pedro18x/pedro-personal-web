import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useRef } from "react";
import * as THREE from "three";
import { PAPER, PRINT_WIDTH, rrect, type PrintedAction } from "@/lib/pack/textures";
import { EASE } from "@/lib/pack/tunables";
import { ringColor } from "./focus-ring";

/** How far the arrow goes (design px, about 3 on a laptop's screen), and for how long (s). */
const SLIDE = 3.4;
const SLIDE_IN = 0.12;

/** One reverse's picture, and the piece of it that answers. */
interface Print {
  texture: THREE.CanvasTexture;
  /** The picture's version when `rest` was taken from it. */
  version: number;
  rest: HTMLCanvasElement;
  piece: THREE.CanvasTexture;
  at: THREE.Vector2;
}

interface Answer {
  on: PrintedAction;
  prints: Print[];
  /** How far its arrow is out, and where that is going (0 to 1). */
  slide: { v: number; to: number };
  held: boolean;
  /** The keyboard's focus is on it. */
  ringed: boolean;
  drawn: string;
}

function print(texture: THREE.CanvasTexture, { patch }: PrintedAction): Print {
  const image = texture.image as HTMLCanvasElement;
  const scale = image.width / PRINT_WIDTH;
  // On whole pixels of the picture, so what does not change is the same print.
  const x = Math.floor(patch[0] * scale);
  const y = Math.floor(patch[1] * scale);
  const canvas = () => {
    const c = document.createElement("canvas");
    c.width = Math.ceil((patch[0] + patch[2]) * scale) - x;
    c.height = Math.ceil((patch[1] + patch[3]) * scale) - y;
    return c;
  };
  const piece = new THREE.CanvasTexture(canvas());
  const { height } = piece.image as HTMLCanvasElement;
  return {
    texture,
    version: -1,
    rest: canvas(),
    piece,
    // A texture's rows count from its foot.
    at: new THREE.Vector2(x, image.height - y - height),
  };
}

/**
 * The site's focus ring (globals.css: 2px wide, 2px clear of its control),
 * about that on a laptop's screen. A scene's ink may lie under it, as dark as
 * the ring: it stands on a band of the card's paper.
 */
const RING = { wide: 2.4, clear: 2.4, paper: 1.6 };
function ring(ctx: CanvasRenderingContext2D, [x, y, w, h, r]: PrintedAction["outline"]) {
  const band = (from: number, to: number, color: string) => {
    const off = (from + to) / 2;
    rrect(ctx, x - off, y - off, w + 2 * off, h + 2 * off, r + off);
    ctx.lineWidth = to - from;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  const { clear, wide, paper } = RING;
  band(0.7, clear + wide + paper, PAPER);
  band(clear, clear + wide, ringColor());
}

function draw(gl: THREE.WebGLRenderer, { on, slide, held, ringed }: Answer, to: Print) {
  const { texture, rest, piece, at } = to;
  const image = texture.image as HTMLCanvasElement;
  const canvas = piece.image as HTMLCanvasElement;
  const x = at.x;
  const y = image.height - at.y - canvas.height;
  if (to.version !== texture.version) {
    to.version = texture.version;
    rest.getContext("2d")?.drawImage(image, -x, -y);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.resetTransform();
  ctx.drawImage(rest, 0, 0);
  const scale = image.width / PRINT_WIDTH;
  ctx.setTransform(scale, 0, 0, scale, -x, -y);
  if (held || slide.v) on.answer(ctx, slide.v * SLIDE, held);
  if (ringed) ring(ctx, on.outline);
  gl.copyTextureToTexture(piece, texture, null, at);
}

/**
 * What is pressed on a reverse answers in ink: under a mouse its arrow slides
 * a little, and while it is held its ink and paper change places. It is
 * printed into the reverse's own picture (only the piece that changes is sent
 * to the graphics card), never laid over it: nothing can double or blur.
 * So is the keyboard's ring round it.
 */
export function usePrintedAnswer(
  prints: (i: number) => (THREE.CanvasTexture | null)[],
  reducedMotion: boolean,
) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const answers = useRef(new Map<string, Answer>());
  useFrame(() => {
    for (const [key, a] of answers.current) {
      const now = `${a.slide.v} ${a.held} ${a.ringed} ${a.prints.map((p) => p.texture.version)}`;
      if (now !== a.drawn) for (const p of a.prints) draw(gl, a, p);
      a.drawn = now;
      if (!a.slide.v && !a.slide.to && !a.held && !a.ringed) answers.current.delete(key);
    }
  });
  /** What `on` answers with, by its name; the ones at rest are not kept. */
  const own = useCallback(
    (i: number, on: PrintedAction | null) => {
      const key = on && `${i} ${on.patch}`;
      if (on && key && !answers.current.has(key))
        answers.current.set(key, {
          on,
          prints: prints(i).flatMap((t) => (t ? print(t, on) : [])),
          slide: { v: 0, to: 0 },
          held: false,
          ringed: false,
          drawn: "",
        });
      return key;
    },
    [prints],
  );
  /** Puts the keyboard's ring round `on`, or takes it off with null. */
  const focus = useCallback(
    (i: number, on: PrintedAction | null) => {
      const its = own(i, on);
      for (const [key, a] of answers.current) a.ringed = key === its;
      invalidate();
    },
    [own, invalidate],
  );
  /** `on` is what the pointer is on, null for nothing. Only a mouse slides an arrow. */
  const answer = useCallback(
    (i: number, on: PrintedAction | null, mouse = false, held = false) => {
      const its = own(i, on);
      for (const [key, a] of answers.current) {
        a.held = key === its && held;
        const to = key === its && mouse ? 1 : 0;
        if (a.slide.to === to) continue;
        a.slide.to = to;
        gsap.to(a.slide, {
          v: to,
          duration: reducedMotion ? 0 : SLIDE_IN,
          ease: EASE.out,
          overwrite: true,
          onUpdate: invalidate,
        });
      }
      invalidate();
    },
    [own, reducedMotion, invalidate],
  );
  return { answer, focus };
}
