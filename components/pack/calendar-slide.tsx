import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Rig } from "@/lib/pack/rig";
import { calendarLayouts, PAPER } from "@/lib/pack/textures";

/** Milliseconds from one half year to the other, and for the plain fade. */
const SLIDE_MS = 380;
const FADE_MS = 110;
/** How far past the days they still show, going into the paper (card units, 504 wide). */
const SOFT = 16;

const out = (t: number) => 1 - (1 - t) ** 3;
const part = (t: number) => Math.min(1, Math.max(0, t));

/**
 * Earlier and Later: the calendar's two halves are one strip of weeks, pulled
 * along behind its place on the print. It lies on the reverse only while it
 * moves. The print under it has changed already, and shares every pixel
 * outside the calendar and its dates.
 */
export function CalendarSlide({
  rig,
  index,
  geometry,
  paper,
  prints,
  range,
  still,
}: {
  rig: Rig;
  index: number;
  geometry: THREE.BufferGeometry;
  /** The reverse's own stock, see-through: ink on it is lit as the print is. */
  paper: () => THREE.Material & { map: THREE.Texture | null };
  /** The reverse with the latest half year, and with the one before. */
  prints: readonly [THREE.CanvasTexture, THREE.CanvasTexture];
  range: 0 | 1;
  /** One half fades into the other: less motion asked for, or a card on its way out. */
  still: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const layer = useRef<THREE.Mesh>(null);
  const material = useMemo(paper, [paper]);
  const strip = useRef<ReturnType<typeof makeStrip>>(null);
  useEffect(
    () => () => {
      strip.current?.map.dispose();
      strip.current = null;
    },
    [prints],
  );
  useEffect(() => () => material.dispose(), [material]);
  /** How far along the strip is: 0 the latest half year, 1 the one before. */
  const run = useRef({ at: range as number, from: range as number, to: range, start: 0, still });
  useEffect(invalidate, [range, invalidate]);
  useFrame(() => {
    const mesh = layer.current;
    const r = run.current;
    if (!mesh) return;
    if (r.to !== range) {
      // Asked for the other way before it is there: back from where it is.
      // A frame in already: it moves in the frame it is asked for.
      Object.assign(r, { from: r.at, to: range, start: performance.now() - 16, still });
      strip.current ??= makeStrip(prints);
      if (strip.current) material.map = strip.current.map;
    }
    const t = part((performance.now() - r.start) / (r.still ? FADE_MS : SLIDE_MS));
    if (!strip.current || t === 1 || rig.transfer > 0) {
      r.at = r.to;
      mesh.visible = false;
      return;
    }
    r.at = r.from + (r.to - r.from) * (r.still ? t : out(t));
    strip.current.paint(r.at, r.still);
    material.opacity = rig.opacity[index].v;
    mesh.visible = true;
    invalidate();
  });
  return (
    <mesh
      ref={layer}
      geometry={geometry}
      material={material}
      position={[0, 0, 0.003]}
      renderOrder={1}
      visible={false}
      receiveShadow
      raycast={() => null}
    />
  );
}

/** The calendar's part of the reverse as a print of its own, pixel on pixel with the one under it. */
function makeStrip(prints: readonly [THREE.CanvasTexture, THREE.CanvasTexture]) {
  const layouts = [calendarLayouts.get("github:0"), calendarLayouts.get("github:1")] as const;
  const images = prints.map((p) => p.image as HTMLCanvasElement);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const [now, before] = layouts;
  if (!now || !before || !ctx) return null;
  const { width: W, height: H } = images[0];
  const px = (n: number) => Math.round(n * W);
  const py = (n: number) => Math.round(n * H);
  const soft = px(SOFT / 504);
  // The weeks with half a gap on either side, so the halves join as weeks do.
  const x = px(now.x - now.gap / 2);
  const w = px((now.cell + now.gap) * now.cols);
  const top = py(now.top) - 4;
  const days = py(now.y + (now.cellY + now.gapY) * now.rows) - top;
  const dates = { y: py(now.dates.y) - 2 - top, h: py(now.dates.h) + 4 };
  const datesW = px(Math.max(now.dates.w, before.dates.w)) + 4;
  const left = x - soft;
  canvas.width = w + 2 * soft;
  // The line all round is too thin to see and keeps the texture's clamped edges
  // so. It is still paper: clear pixels are black, and drew a faint box.
  canvas.height = dates.y + dates.h + 2;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = prints[0].anisotropy;
  map.repeat.set(W / canvas.width, H / canvas.height);
  map.offset.set(-left / canvas.width, -(H - top - canvas.height) / canvas.height);
  const sheet = (sx: number, sy: number, sw: number, sh: number) => {
    ctx.fillStyle = PAPER;
    ctx.fillRect(sx, sy, sw, sh);
  };
  /** The paper the weeks go into, thicker towards the outside. */
  const edge = (from: number, to: number) => {
    const g = ctx.createLinearGradient(from, 0, to, 0);
    g.addColorStop(0, PAPER);
    g.addColorStop(1, `${PAPER}00`);
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(from, to), 0, soft, days);
  };
  const paint = (at: number, still: boolean) => {
    const { width, height } = canvas;
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = `${PAPER}03`;
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(2, 2, width - 4, height - 4);
    ctx.clip();
    ctx.drawImage(images[0], left, top, width, height, 0, 0, width, height);
    if (still) {
      ctx.globalAlpha = at;
      ctx.drawImage(images[1], left, top, width, height, 0, 0, width, height);
    } else {
      sheet(0, 0, width, days);
      ctx.drawImage(images[0], x, top, w, days, soft + at * w, 0, w, days);
      ctx.drawImage(images[1], x, top, w, days, soft + (at - 1) * w, 0, w, days);
      edge(0, soft);
      edge(width, width - soft);
      // At either end the margins are bare, as printed.
      ctx.globalAlpha = 1 - Math.min(1, 8 * Math.min(at, 1 - at));
      sheet(0, 0, soft, days);
      sheet(width - soft, 0, soft, days);
      // The dates change halfway, the old ones gone before the new ones come.
      ctx.globalAlpha = 1;
      sheet(soft, dates.y, datesW, dates.h);
      ctx.globalAlpha = part(1 - at / 0.45);
      const line = [datesW, dates.h] as const;
      ctx.drawImage(images[0], x, top + dates.y, ...line, soft, dates.y, ...line);
      ctx.globalAlpha = part((at - 0.55) / 0.45);
      ctx.drawImage(images[1], x, top + dates.y, ...line, soft, dates.y, ...line);
    }
    ctx.restore();
    map.needsUpdate = true;
  };
  return { map, paint };
}
