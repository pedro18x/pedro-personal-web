import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { CardId } from "@/lib/cards";
import { createIllustration, type PrintDetail } from "@/lib/pack/illustrations";

// Project a small patch of ink onto the same bending surface as the print.
// A clear margin keeps the texture's clamped edges invisible outside the patch.
function makeInk(id: CardId) {
  const [x, y, w, h] =
    id === "pedro"
      ? [280, 450, 224, 128]
      : id === "learning"
        ? [158, 496, 102, 208]
        : [0, 0, 504, 704];
  const scale = w < 504 ? 2 : 1;
  const canvas = document.createElement("canvas");
  canvas.width = w * scale;
  canvas.height = h * scale;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  map.repeat.set(504 / w, 704 / h);
  map.offset.set(-x / w, -(704 - y - h) / h);
  const ctx = canvas.getContext("2d");
  ctx?.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
  return { ctx, map };
}

export function PrintedDetail({
  id,
  geometry,
  trigger,
  level,
  u,
}: PrintDetail & { id: CardId; geometry: THREE.BufferGeometry }) {
  const invalidate = useThree((s) => s.invalidate);
  const layer = useRef<THREE.Mesh>(null);
  const { ctx, map } = useMemo(() => makeInk(id), [id]);
  // Load the sleeve only when inspecting Education. A tap during loading
  // plays once the sheet arrives. The unmodified print stands on its own.
  const [sheet, setSheet] = useState<HTMLImageElement>();
  useEffect(() => {
    if (id !== "learning") return;
    const image = new Image();
    image.onload = () => setSheet(image);
    image.src = "/backs/raise-hand.webp";
    return () => {
      image.onload = null;
    };
  }, [id]);
  const play = useMemo(() => createIllustration(id, sheet), [id, sheet]);
  useEffect(() => () => map.dispose(), [map]);
  useEffect(() => {
    const mesh = layer.current;
    if (!ctx || !mesh) return;
    mesh.visible = true;
    const animation = play({ trigger, level, u });
    const start = performance.now();
    let frame = 0;
    let last = -1;
    const draw = (now: number) => {
      const seconds = Math.min(animation.duration, Math.max(0, (now - start) / 1000));
      if (seconds < animation.duration) {
        frame = requestAnimationFrame(draw);
        // Every refresh at 60 Hz, every other one at 120.
        if (seconds - last < 1 / 75) return;
      } else if (animation.transient) {
        mesh.visible = false;
        invalidate();
        return;
      }
      last = seconds;
      ctx.clearRect(0, 0, 504, 704);
      ctx.save();
      animation.paint(ctx, seconds);
      ctx.restore();
      map.needsUpdate = true;
      invalidate();
    };
    draw(start);
    return () => cancelAnimationFrame(frame);
  }, [play, level, trigger, u, ctx, map, invalidate]);
  return (
    <mesh
      ref={layer}
      geometry={geometry}
      position={[0, 0, 0.003]}
      renderOrder={2}
      raycast={() => null}
    >
      <meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
