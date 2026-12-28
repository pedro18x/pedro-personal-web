import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { CardId } from "@/lib/cards";
import { afterReverses } from "@/lib/pack/first-images";
import { unpackedFile } from "@/lib/pack/idle";
import { createIllustration, HAND_PRINT, type PrintDetail } from "@/lib/pack/illustrations";
import { textureDpr } from "@/lib/pack/layout";
import { HAND_ON } from "@/lib/pack/page-picture";
import { printUniforms } from "@/lib/pack/print-wind";
import type { Rig } from "@/lib/pack/rig";

/** What each reverse draws on, in card units (504 × 704), and how finely. */
const PATCH = {
  pedro: [280, 450, 224, 128],
  learning: [174, 502.8, 75.6, 192],
  github: [16, 480, 192, 150],
  work: [308, 504, 112, 94],
} as const;

// Project a small patch of ink onto the same bending surface as the print.
// A clear margin keeps the texture's clamped edges invisible outside the patch.
function makeInk(id: CardId, small: boolean) {
  const [x, y, w, h] = PATCH[id as keyof typeof PATCH];
  // The reverse's own picture is this fine, so a printed frame lands pixel on pixel.
  const scale = HAND_PRINT.scale * (small ? 2 / 3 : 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(504 / w, 704 / h);
  map.offset.set(-x / w, -(704 - y - h) / h);
  const ctx = canvas.getContext("2d");
  ctx?.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
  return { ctx, map };
}

export function PrintedDetail({
  id,
  geometry,
  paper,
  trigger,
  level,
  u,
  resting = false,
  rig,
}: PrintDetail & {
  id: CardId;
  rig: Rig;
  geometry: THREE.BufferGeometry;
  /** The reverse's own stock, see-through: ink on it is lit as the print is. */
  paper: () => THREE.Material & { map: THREE.Texture | null };
}) {
  const invalidate = useThree((s) => s.invalidate);
  const layer = useRef<THREE.Mesh>(null);
  const small = textureDpr() <= 1.5;
  const { ctx, map } = useMemo(() => makeInk(id, small), [id, small]);
  // The monitor gives its own light; everything else is ink on the paper.
  const material = useMemo(() => {
    const m =
      id === "work"
        ? new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })
        : paper();
    m.map = map;
    return m;
  }, [id, map, paper]);
  // Load the sleeve only when inspecting Education. A tap during loading
  // plays once the sheet arrives. The unmodified print stands on its own.
  const [sheet, setSheet] = useState<HTMLImageElement | ImageBitmap>();
  useEffect(() => {
    if (id !== "learning") return;
    let here = true;
    let sheet: HTMLImageElement | ImageBitmap | undefined;
    void afterReverses().then(async () => {
      if (!here) return;
      const image = new Image();
      image.fetchPriority = "low";
      image.src = `/backs/hand-up${small ? "-m" : ""}.webp`;
      // Unpacked before it is needed, so the first frame of the arm is not late.
      await image.decode().catch(() => {});
      if (!here || !image.naturalWidth) return;
      sheet = await unpackedFile(image);
      if (here) setSheet(sheet);
      else if ("close" in sheet) sheet.close();
    });
    return () => {
      here = false;
      setSheet(undefined);
      if (sheet && "close" in sheet) sheet.close();
    };
  }, [id, small]);
  const play = useMemo(() => createIllustration(id, sheet), [id, sheet]);
  useEffect(
    () => () => {
      map.dispose();
      material.dispose();
    },
    [map, material],
  );
  const playing = useRef<{ animation: ReturnType<typeof play>; start: number; last: number }>();
  useEffect(() => {
    if (!layer.current) return;
    layer.current.visible = true;
    playing.current = {
      animation: play({ trigger, level, u }),
      start: performance.now(),
      last: -1,
    };
    invalidate();
    return () => {
      playing.current = undefined;
    };
  }, [play, level, trigger, u, invalidate]);
  // Drawn as part of the stage's own frame: a redraw asked for from outside it
  // lands one refresh late, and every second one was lost.
  useFrame(() => {
    const now = playing.current;
    if (!now || !ctx || !layer.current) return;
    const { animation, start, last } = now;
    // A hand comes for the card on the monitor: the run is off the glass by then.
    const room = id === "work" ? 1 - rig.reach.v / HAND_ON : 1;
    if (room <= 0) {
      playing.current = undefined;
      layer.current.visible = false;
      return;
    }
    const passed = (performance.now() - start) / 1000;
    const seconds = animation.sways ? passed : Math.min(animation.duration, passed);
    if (seconds < animation.duration) {
      invalidate();
      // Every refresh at 60 Hz, every other one at 120.
      if (seconds - last < 1 / 75) return;
    } else if (animation.sways) {
      // The wind alone is slow: as often as the stage draws it (WIND_DRAW_MS), at most.
      if (last >= 0 && (resting || seconds - last < 1 / 32)) return;
    } else {
      playing.current = undefined;
      if (animation.transient) {
        layer.current.visible = false;
        return;
      }
    }
    now.last = seconds;
    ctx.clearRect(0, 0, 504, 704);
    ctx.save();
    animation.paint(ctx, seconds, printUniforms.uPrintTime.value, room);
    ctx.restore();
    map.needsUpdate = true;
  });
  return (
    <mesh
      ref={layer}
      geometry={geometry}
      material={material}
      position={[0, 0, 0.003]}
      renderOrder={2}
      receiveShadow
      raycast={() => null}
    />
  );
}
