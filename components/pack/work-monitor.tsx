import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DESK, heldOnDesk } from "@/lib/pack/page-picture";
import type { Rig } from "@/lib/pack/rig";
import { requestFirstImages } from "@/lib/pack/first-images";
import { PAGE_TRIP } from "@/lib/pack/tunables";

const { smoothstep } = THREE.MathUtils;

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
    const prints = rig.objects.printCard.map(() => {
      const mini = document.createElement("canvas");
      mini.width = 108;
      mini.height = 151;
      return mini;
    });
    return { map, ctx, prints, due: new Set(prints.keys()) };
  }, [rig]);
  const stamp = useRef("");
  const arm = useRef<HTMLImageElement | null>(null);
  const cover = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    let alive = true;
    const image = new Image();
    image.onload = () => {
      arm.current = image;
      stamp.current = "";
      invalidate();
    };
    image.src = "/art/reach.webp";
    const wrapper = requestFirstImages().then((first) => first.wrapper);
    void wrapper.then(([print]) => {
      if (alive) {
        cover.current = print;
        stamp.current = "";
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
    const { as, out, print } = rig.picture;
    const last = rig.lastPick;
    mesh.visible =
      !!back.userData.hasScene &&
      print !== "gone" &&
      k < PAGE_TRIP.letGo &&
      // On its way home the card finds its place on the glass before the writing is back.
      (k > 0 || rig.ink[4].v > 0.95 || (as === "held" && print === "shown"));
    if (!mesh.visible) return;
    // The small cards on the screen, each as soon as its own picture has landed.
    const { due } = paper;
    due.forEach((i) => {
      if (!rig.objects.printCard[i]?.(paper.prints[i])) return;
      due.delete(i);
      stamp.current = "";
    });
    const cel = Math.round(k * 24);
    const now = `${cel} ${last} ${out}`;
    if (stamp.current === now) return;
    stamp.current = now;
    const { map, ctx: c, prints } = paper;
    const t = cel / 24;
    // Up for the card, and down again once it has given it away.
    const reach = smoothstep(t, 0, 0.57) * (1 - smoothstep(t, 0.74, 1.4));
    const own = heldOnDesk(t, last === 4);
    const { pull } = own;
    c.clearRect(0, -2, DESK.width, DESK.height + 2);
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
        if (i === 4 && (pull > 0 || out)) return;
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
    if (pull > 0 && !out) {
      const { x, y, w, turn } = own;
      c.save();
      // A page whose picture never came gets no card: it goes as the page comes in.
      c.globalAlpha = 1 - smoothstep(t, 0.73, 1);
      c.translate(x, y);
      c.rotate(turn);
      c.shadowColor = "#05091bb5";
      c.shadowBlur = 20;
      c.shadowOffsetY = 12;
      c.drawImage(prints[4], -w / 2, -w * 0.7, w, w * 1.4);
      c.restore();
    }
    if (arm.current && reach > 0) {
      c.save();
      c.translate(315, 319);
      const dip = t < 0.74 ? 0.04 * Math.sin(pull * Math.PI) : 0;
      c.rotate(0.62 * (1 - reach) - dip);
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
