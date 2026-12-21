import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Rig } from "@/lib/pack/rig";
import { requestFirstImages } from "@/lib/pack/first-images";

/** Print a small patch in the desk illustration's own 630 × 394 coordinate
 * system. Its UVs travel with the stock, including a bent or tilted card. */
export function WorkMonitor({
  rig,
  geometry,
  back,
}: {
  rig: Rig;
  geometry: THREE.BufferGeometry;
  back: THREE.CanvasTexture;
}) {
  const layer = useRef<THREE.Mesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const paper = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 945;
    canvas.height = 594;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.repeat.set(1, 880 / 396);
    map.offset.set(0, 0);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1.5, 0, 0, 1.5, 0, 3);
    const prints = rig.objects.printCard.map((print) => {
      const mini = document.createElement("canvas");
      mini.width = 108;
      mini.height = 151;
      print?.(mini);
      return mini;
    });
    return { map, ctx, prints };
  }, [rig]);
  const stamp = useRef(-1);
  const arm = useRef<HTMLImageElement | null>(null);
  const cover = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    let alive = true;
    const image = new Image();
    image.onload = () => {
      arm.current = image;
      stamp.current = -1;
      invalidate();
    };
    image.src = "/art/reach.webp";
    void requestFirstImages().then(({ print }) => {
      if (alive) {
        cover.current = print;
        stamp.current = -1;
        invalidate();
      }
    });
    return () => {
      alive = false;
      image.onload = null;
      paper.map.dispose();
    };
  }, [paper, invalidate]);
  useFrame(() => {
    const mesh = layer.current;
    if (!mesh) return;
    const k = rig.reach.v;
    mesh.visible =
      !!back.userData.hasScene &&
      rig.picture.print !== "gone" &&
      k < 1 &&
      (k > 0 || rig.ink[4].v > 0.95);
    if (!mesh.visible) return;
    const cel = Math.round(k * 24);
    if (stamp.current === cel) return;
    stamp.current = cel;
    const { map, ctx: c, prints } = paper;
    const t = cel / 24;
    const reach = THREE.MathUtils.smoothstep(t, 0, 0.57);
    const pull = THREE.MathUtils.smoothstep(t, 0.22, 0.71);
    const last = rig.lastPick;
    c.clearRect(0, -2, 630, 396);
    c.save();
    c.globalAlpha = 1 - THREE.MathUtils.smoothstep(t, 0.73, 1);
    // Continue the clean print over the veil as the writing drops out.
    if (t > 0 && back.userData.desk) {
      c.save();
      c.globalAlpha *= THREE.MathUtils.smoothstep(t, 0, 0.22);
      c.drawImage(back.userData.desk, 0, 0, 630, 394);
      c.restore();
    }
    c.save();
    c.transform(1, 0.16, 0, 1, 394, 153);
    c.fillStyle = "#141d3f";
    c.fillRect(0, 0, 120, 81);
    c.fillStyle = "#80b9d724";
    for (let i = 0; i < 81; i += 3) c.fillRect(0, i, 120, 1);
    if (last === null && cover.current && t === 0) {
      c.drawImage(cover.current, 41, 12, 38, 54);
    } else {
      prints.forEach((mini, i) => {
        if (i === 4 && pull > 0) return;
        c.save();
        c.translate(59 + (i - 2) * 20, 46 + (i - 2) ** 2 * 1.4 - (i === last ? 11 : 0));
        c.rotate(0.16 * (i - 2));
        c.shadowColor = "#080b22";
        c.shadowBlur = 5;
        c.drawImage(mini, -14, -20, 28, 40);
        c.restore();
      });
    }
    c.restore();
    if (pull > 0) {
      c.save();
      c.translate(493 + 6 * pull, 219 - 40 * pull);
      c.rotate(0.31 - 0.14 * pull);
      const w = 28 + 58 * pull;
      c.shadowColor = "#05091bb5";
      c.shadowBlur = 20;
      c.shadowOffsetY = 12;
      c.drawImage(prints[4], -w / 2, -w * 0.7, w, w * 1.4);
      c.restore();
    }
    if (arm.current && reach > 0) {
      c.save();
      c.translate(315, 319);
      c.rotate(0.62 * (1 - reach) - 0.04 * Math.sin(pull * Math.PI));
      c.scale(0.82 + 0.18 * reach, 1);
      c.globalAlpha *= Math.min(1, reach * 3);
      c.drawImage(arm.current, -15, -129, 190, 155);
      c.restore();
    }
    c.restore();
    map.needsUpdate = true;
  });
  return (
    <mesh
      ref={layer}
      geometry={geometry}
      position={[0, 0, 0.0025]}
      renderOrder={2}
      raycast={() => null}
    >
      <meshBasicMaterial map={paper.map} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
