"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { FIGURE, coastFlight, fromKite, type Flight, type Point } from "@/lib/pack/coast-wind";
import type { Kite } from "@/lib/pack/kite";
import { portraitCoast } from "@/lib/pack/layout";
import type { Rig } from "@/lib/pack/rig";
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

/** The line and the tail take their tone from what they cross: dark over the
 * bright band along the horizon and over the paper past the picture's top,
 * light over the blue between them and, in the wide cut, over the dark land. */
const line = new THREE.Color();
let tallCut = false;
const against = (x: number, y: number) => {
  const bright = span(y, 268, 322) * (tallCut ? 1 : span(x, -270, -170));
  return line.lerpColors(warm, ink, y < (tallCut ? -389 : 2) ? 1 : bright);
};

/** The figure's outline as printed (x, y): the line and the kite pass behind it. */
// prettier-ignore
const OUTLINE = [
  149, 322, 154, 322, 165, 327, 166, 332, 170, 337, 172, 351, 161, 363, 167, 371, 194, 362, 209, 361,
  218, 365, 221, 373, 214, 397, 207, 403, 208, 407, 206, 410, 195, 403, 194, 400, 199, 388, 197, 384,
  188, 385, 183, 390, 181, 399, 190, 409, 188, 415, 191, 421, 188, 424, 182, 424, 176, 420, 172, 426,
  180, 459, 178, 479, 186, 495, 191, 514, 189, 542, 181, 565, 176, 570, 182, 578, 179, 582, 168, 585,
  154, 582, 154, 577, 161, 571, 168, 534, 168, 521, 159, 499, 150, 486, 144, 487, 135, 509, 131, 529,
  132, 567, 130, 570, 135, 583, 134, 586, 129, 590, 114, 591, 107, 585, 113, 579, 113, 568, 109, 547,
  109, 525, 112, 498, 117, 482, 114, 475, 113, 463, 119, 429, 109, 411, 105, 389, 119, 376, 121, 369,
  135, 363, 135, 359, 131, 356, 127, 345, 134, 331,
];
function figureShape(): THREE.BufferGeometry {
  const corners = Array.from(
    { length: OUTLINE.length / 2 },
    (_, i) => new THREE.Vector2(OUTLINE[2 * i], OUTLINE[2 * i + 1]),
  );
  const g = new THREE.BufferGeometry();
  const put = (name: string, size: number, of: (p: THREE.Vector2) => number[]) =>
    g.setAttribute(name, new THREE.Float32BufferAttribute(corners.flatMap(of), size));
  put("position", 3, (p) => [(p.x - 280) * unit, (391 - p.y) * unit, 0]);
  put("normal", 3, () => [0, 0, 1]);
  put("uv", 2, (p) => [p.x / 560, 1 - p.y / 782]);
  // The outline is given y down, so its triangles are turned to face out.
  g.setIndex(THREE.ShapeUtils.triangulateShape(corners, []).flatMap(([a, b, c]) => [a, c, b]));
  return g;
}

/** From the flown kite's middle down the spine to its bridle, in the print's units. */
const BRIDLE = 8;
/** How much narrower the wing that the wind presses flat looks. */
const FOLD = 0.3;
const mixed = THREE.MathUtils.lerp;
const own: Flight = { x: 0, y: 0, a: 0, wind: 0 };
const at: Point = { x: 0, y: 0 };
const knot: Point = { x: 0, y: 0 };

/** The point `u` along a flown thread, on a curve through its nodes, in the print's units (into `at`). */
function along(nodes: readonly Point[], u: number): void {
  const last = nodes.length - 1;
  const f = u * last;
  const i = Math.min(last - 1, Math.floor(f));
  const k = f - i;
  const [a, b, c, d] = [
    nodes[Math.max(0, i - 1)],
    nodes[i],
    nodes[i + 1],
    nodes[Math.min(last, i + 2)],
  ];
  const curve = (p: number, q: number, r: number, s: number) =>
    q + 0.5 * k * (r - p + k * (2 * p - 5 * q + 4 * r - s + k * (3 * (q - r) + s - p)));
  knot.x = curve(a.x, b.x, c.x, d.x);
  knot.y = curve(a.y, b.y, c.y, d.y);
  fromKite(knot, at);
}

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
    vertex(x - a, y - b, z, against(x, y));
    vertex(x + a, y + b, z, against(x, y));
    vertex(x + dx + a, y + dy + b, z, against(x + dx, y + dy));
    vertex(x - a, y - b, z, against(x, y));
    vertex(x + dx + a, y + dy + b, z, against(x + dx, y + dy));
    vertex(x + dx - a, y + dy - b, z, against(x + dx, y + dy));
  }

  /**
   * `t` of the opening's turn gives the flight as it was choreographed; `flown`
   * is the kite the visitor leads, and `mix` how far it has taken over.
   */
  function fly(t: number, breeze: Rig["wind"], tall: boolean, flown: Kite | null, mix: number) {
    n = 0;
    tallCut = tall;
    // The gust reaches the spine before the tail. Leave the hands and
    // the first length of line still, then draw the slack out of the curve.
    const { x, y, a, wind } = coastFlight(t, breeze, tall, own);
    let sx = x,
      sy = y,
      sa = a;
    if (flown && mix > 0) {
      // The flown kite hangs from its bridle: the middle of this sail.
      fromKite(flown, at);
      sa = mixed(a, flown.a, mix);
      sx = mixed(x, at.x - Math.sin(flown.a) * BRIDLE, mix);
      sy = mixed(y, at.y + Math.cos(flown.a) * BRIDLE, mix);
    }
    const ca = Math.cos(sa),
      si = Math.sin(sa);
    const lift = mixed(wind, 1, mix);
    const z = 10 + 22 * lift;
    let px = FIGURE.hand.x,
      py = FIGURE.hand.y;
    for (let i = 1; i <= 24; i++) {
      const u = i / 24,
        sag = 2 * u * (1 - u);
      let tx = FIGURE.hand.x + (x - FIGURE.hand.x) * u + sag * (16 + 28 * wind);
      let ty = FIGURE.hand.y + (y - FIGURE.hand.y) * u + sag * (58 - 46 * wind);
      if (flown && mix > 0) {
        along(flown.line, u);
        tx = mixed(tx, at.x, mix);
        ty = mixed(ty, at.y, mix);
      }
      // Up to the sail from below: its wings fold back, and hide the line's end.
      thread(px, py, tx - px, ty - py, 1 + (z - 2 - 9 * lift) * u, 1.45);
      px = tx;
      py = ty;
    }
    px = sx - 79 * si;
    py = sy + 79 * ca;
    const oca = Math.cos(a),
      osi = Math.sin(a);
    for (let i = 1; i <= 36; i++) {
      const u = i / 36;
      // Fade the moving tail back into its printed curve. Multiplying
      // elapsed time by the fading wind would rewind a long hold at speed.
      const wave = 6.3 * u;
      const moving = Math.sin(wave - t * 12 - breeze.time * 5);
      const dx = -u * (46 + 66 * wind) + 17 * ((1 - wind) * Math.sin(wave) + 2 * wind * moving);
      const dy = 79 + u * 126 + 12 * Math.sin(u * 5);
      let tx = x + oca * dx - osi * dy;
      let ty = y + osi * dx + oca * dy;
      if (flown && mix > 0) {
        along(flown.tail, u);
        tx = mixed(tx, at.x, mix);
        ty = mixed(ty, at.y, mix);
      }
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

    // A stiff spine and two wings, with the leeward wing folding back: flown,
    // it is the wing the kite slips away from that the wind presses flat.
    const wing = 52 - wind * 4;
    const slip = flown ? mix * THREE.MathUtils.clamp((flown.slip * FOLD) / 900, -FOLD, FOLD) : 0;
    const sail = (dx: number, dy: number, color: THREE.Color, border = false) => {
      const k = border ? 1.065 : 1;
      vertex(
        sx + (ca * dx - si * dy) * k,
        sy + (si * dx + ca * dy) * k,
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
          sail(side * wing * (1 - side * slip), -12, color, border);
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

/** `figure`: the card's own print, laid over the kite where the figure stands. */
export function CoastKite({ rig, figure }: { rig: Rig; figure: THREE.Material }) {
  const mesh = useRef<THREE.Mesh>(null);
  const cutout = useRef<THREE.Mesh>(null);
  const flight = useMemo(makeFlight, []);
  const shape = useMemo(figureShape, []);
  useEffect(
    () => () => {
      flight.geometry.dispose();
      shape.dispose();
    },
    [flight, shape],
  );
  useFrame(({ size }) => {
    if (!mesh.current) return;
    const t = rig.transfer;
    mesh.current.visible = t > 0 && t < 0.847 && Math.cos(rig.cards[2].ry) < 0;
    const { kite, mix } = rig.coast;
    if (cutout.current) cutout.current.visible = mesh.current.visible && mix > 0;
    if (mesh.current.visible) flight.fly(t, rig.wind, portraitCoast(size), kite, span(mix, 0, 1));
  });
  return (
    <>
      <mesh
        ref={mesh}
        visible={false}
        frustumCulled={false}
        geometry={flight.geometry}
        raycast={() => null}
      >
        <meshBasicMaterial vertexColors side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh
        ref={cutout}
        visible={false}
        geometry={shape}
        material={figure}
        renderOrder={1}
        raycast={() => null}
      />
    </>
  );
}
