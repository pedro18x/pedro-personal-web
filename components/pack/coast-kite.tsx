"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Rig } from "@/lib/pack/rig";
import { portraitCoast } from "@/lib/pack/layout";
import { CARD } from "@/lib/pack/tunables";

// One small, unlit mesh in the press's coordinates. The line and bows share
// vertices with their knots. The printed figure stays fixed on the middle leaf.
const unit = CARD.width / 560;
const ink = new THREE.Color("#462447");
const paper = new THREE.Color("#fffbea");
const warm = new THREE.Color("#fff4b8");
const yellow = new THREE.Color("#ffe303");
const gold = new THREE.Color("#ffba16");
const span = THREE.MathUtils.smoothstep;

/** The line and the tail take their tone from the sky they cross: dark over the
 * bright band along the horizon, light over the blue above it. */
const line = new THREE.Color();
const against = (y: number) => line.lerpColors(warm, ink, span(y, 268, 322));

function makeFlight() {
  const geometry = new THREE.BufferGeometry();
  const points = new THREE.BufferAttribute(new Float32Array(512 * 3), 3);
  const tones = new THREE.BufferAttribute(new Float32Array(points.array.length), 3);
  points.setUsage(THREE.DynamicDrawUsage);
  tones.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", points);
  geometry.setAttribute("color", tones);
  let n = 0;
  let ready = false;
  const vertex = (x: number, y: number, z: number, color: THREE.Color) => {
    points.setXYZ(n, (x - 280) * unit, (391 - y) * unit, z * unit);
    tones.setXYZ(n, color.r, color.g, color.b);
    n++;
  };
  function thread(x: number, y: number, dx: number, dy: number, z: number, thickness: number) {
    const r = thickness / Math.max(0.01, Math.hypot(dx, dy));
    const a = dy * r,
      b = -dx * r;
    vertex(x - a, y - b, z, against(y));
    vertex(x + a, y + b, z, against(y));
    vertex(x + dx + a, y + dy + b, z, against(y + dy));
    vertex(x - a, y - b, z, against(y));
    vertex(x + dx + a, y + dy + b, z, against(y + dy));
    vertex(x + dx - a, y + dy - b, z, against(y + dy));
  }

  function fly(t: number, breeze: Rig["wind"], portrait: boolean) {
    n = 0;
    // The gust reaches the spine before the tail. Leave the hands and
    // the first length of line still, then draw the slack out of the curve.
    // In the tall print the wind carries the kite into the upper right
    // sky. Wide, the same gust takes it across the fold above the boat.
    // Turn into the wind early enough to land before the stock rolls.
    const wind = span(t, 0.26, 0.525) * (1 - span(t, 0.526, 0.765));
    const drift = Math.sin((t - 0.38) * 16 + breeze.time * 2.65) * wind;
    const x = 396 + (portrait ? 142 : 280) * wind + drift * 51 + 171 * breeze.x;
    const y = 206 - (portrait ? 382 : 78) * wind - 15 * drift + (portrait ? 96 : 31) * breeze.y;
    const a = 0.27 + 0.19 * wind + 0.16 * drift + 0.39 * breeze.x;
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const z = 10 + 22 * wind;
    let px = 201.67,
      py = 407.19;
    for (let i = 1; i <= 24; i++) {
      const u = i / 24,
        sag = 2 * u * (1 - u);
      const tx = 201.67 + (x - 201.67) * u + sag * (16 + 28 * wind);
      const ty = 407.19 + (y - 407.19) * u + sag * (58 - 46 * wind);
      thread(px, py, tx - px, ty - py, 1 + (z - 2) * u, 1.45);
      px = tx;
      py = ty;
    }
    px = x - 79 * sa;
    py = y + 79 * ca;
    for (let i = 1; i <= 36; i++) {
      const u = i / 36;
      // Fade the moving tail back into its printed curve. Multiplying
      // elapsed time by the fading wind would rewind a long hold at speed.
      const wave = 6.3 * u;
      const moving = Math.sin(wave - t * 12 - breeze.time * 5);
      const dx = -u * (46 + 66 * wind) + 17 * ((1 - wind) * Math.sin(wave) + 2 * wind * moving);
      const dy = 79 + u * 126 + 12 * Math.sin(u * 5);
      const tx = x + ca * dx - sa * dy;
      const ty = y + sa * dx + ca * dy;
      const h = z - u * 6;
      thread(px, py, tx - px, ty - py, h, 1.1);
      if (i % 8 === 4) {
        const angle = Math.atan2(ty - py, tx - px);
        const bx = Math.sin(angle) * 13,
          by = -Math.cos(angle) * 13;
        const color = i % 16 === 4 ? gold : yellow;
        for (let side = -1; side <= 1; side += 2) {
          const mx = tx + bx * side,
            my = ty + by * side;
          vertex(tx, ty, h + 1, color);
          vertex(mx - by * 0.48, my + bx * 0.48, h + 1, color);
          vertex(mx + by * 0.48, my - bx * 0.48, h + 1, color);
        }
      }
      px = tx;
      py = ty;
    }

    // A stiff spine and two wings, with the leeward wing folding back.
    const wing = 52 - wind * 4;
    const sail = (dx: number, dy: number, color: THREE.Color, border = false) => {
      const k = border ? 1.065 : 1;
      vertex(
        x + (ca * dx - sa * dy) * k,
        y + (sa * dx + ca * dy) * k,
        z + (border ? 0 : 1.5) - Math.abs(dx) * wind * 0.16,
        color,
      );
    };
    for (const border of [true, false]) {
      for (const side of [-1, 1]) {
        for (const end of [-66, 79]) {
          const color = border
            ? ink
            : end < 0
              ? side > 0
                ? paper
                : yellow
              : side > 0
                ? gold
                : warm;
          sail(0, -12, color, border);
          sail(side * wing, -12, color, border);
          sail(0, end, color, border);
        }
      }
    }
    if (!ready) {
      geometry.setDrawRange(0, n);
      ready = true;
    }
    points.needsUpdate = true;
    tones.needsUpdate = true;
  }
  return { geometry, fly };
}

export function CoastKite({ rig }: { rig: Rig }) {
  const mesh = useRef<THREE.Mesh>(null);
  const flight = useMemo(makeFlight, []);
  useEffect(() => () => flight.geometry.dispose(), [flight]);
  useFrame(({ size }) => {
    if (!mesh.current) return;
    const t = rig.transfer;
    mesh.current.visible = t > 0 && t < 0.847 && Math.cos(rig.cards[2].ry) < 0;
    if (mesh.current.visible) flight.fly(t, rig.wind, portraitCoast(size));
  });
  return (
    <mesh
      ref={mesh}
      visible={false}
      frustumCulled={false}
      geometry={flight.geometry}
      raycast={() => null}
    >
      <meshBasicMaterial vertexColors side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}
