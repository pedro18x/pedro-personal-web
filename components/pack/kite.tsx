"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  BOWS,
  CARD_H,
  CARD_W,
  createKite,
  FOOT,
  LINE_NODES,
  launchKite,
  SAIL_OFF,
  SAIL,
  stepKite,
  TAIL_NODES,
} from "@/lib/pack/kite";
import { cardLight, formAt, lightByValue } from "@/lib/pack/card-light";
import { reverseHeight, type Bend } from "@/lib/pack/flex";
import type { Rig } from "@/lib/pack/rig";
import { standIn } from "@/lib/pack/stand-in";
import { CARD } from "@/lib/pack/tunables";

/** World cm to one design unit of the reverse. */
const U = CARD.width / CARD_W;
/** The reverse's own two inks and its paper, as printed (see public/backs). */
const INK = "#522454";
const YELLOW = "#ffe200";
const PAPER = "#f7f8f3";
/** Off the reverse, in cm: the sail, where the line leaves the hands and meets the bridle, and the tail's end. */
const Z = { sail: SAIL_OFF, hands: 0.012, bridle: 0.08, tail: 0.1 };
/** Line and ribbon widths in design units; the line's paper edge keeps it readable over the print. */
const WIDTH = { line: 1.5, edge: 4.6, tail: 1.9 };

const px = (x: number): number => (x / CARD_W - 0.5) * CARD.width;
const py = (y: number): number => (0.5 - y / CARD_H) * CARD.height;

/* ------------------------------------------------------------------ ribbons */

interface Ribbon {
  geometry: THREE.BufferGeometry;
  position: THREE.BufferAttribute;
}

/** Points drawn between two of the flight's nodes, so a bend is a curve. */
const FINE = 4;

/** A strip with two vertices to each point, rewritten every frame. */
function ribbon(nodes: number): Ribbon {
  const points = (nodes - 1) * FINE + 1;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(points * 6), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  const normal = new Float32Array(points * 6);
  for (let i = 2; i < normal.length; i += 3) normal[i] = 1;
  const index: number[] = [];
  for (let i = 0; i < points - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geometry.setAttribute("position", position);
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return { geometry, position };
}

/** Catmull-Rom: a value and its slope between b and c. */
const curve = (a: number, b: number, c: number, d: number, f: number): number =>
  b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
const slope = (a: number, b: number, c: number, d: number, f: number): number =>
  0.5 * (c - a + f * (2 * (2 * a - 5 * b + 4 * c - d) + f * 3 * (3 * (b - c) + d - a)));

/**
 * Lays a ribbon along nodes (design units) on a smooth curve, rising from one
 * height to another over the reverse, wherever the card's bend has it.
 */
function layRibbon(
  r: Ribbon,
  nodes: readonly { x: number; y: number }[],
  width: number,
  z0: number,
  z1: number,
  bend: Bend,
  taper = 1,
): void {
  const last = nodes.length - 1;
  const points = last * FINE;
  for (let p = 0; p <= points; p++) {
    const i = Math.min(last - 1, Math.floor(p / FINE));
    const f = p / FINE - i;
    const a = nodes[Math.max(0, i - 1)];
    const b = nodes[i];
    const c = nodes[i + 1];
    const d = nodes[Math.min(last, i + 2)];
    const x = curve(a.x, b.x, c.x, d.x, f);
    const y = curve(a.y, b.y, c.y, d.y, f);
    const dx = slope(a.x, b.x, c.x, d.x, f);
    const dy = slope(a.y, b.y, c.y, d.y, f);
    const l = Math.hypot(dx, dy) || 1;
    const along = p / points;
    const half = (width / 2) * (1 + (taper - 1) * along);
    const ox = (-dy / l) * half;
    const oy = (dx / l) * half;
    const z = z0 + (z1 - z0) * along;
    const lx = px(x + ox);
    const ly = py(y + oy);
    const rx = px(x - ox);
    const ry = py(y - oy);
    r.position.setXYZ(p * 2, lx, ly, z + reverseHeight(bend, lx, ly));
    r.position.setXYZ(p * 2 + 1, rx, ry, z + reverseHeight(bend, rx, ry));
  }
  r.position.needsUpdate = true;
}

/* --------------------------------------------------------------------- sail */

const ROWS = 14;
const COLS = 10;
/** The sail's picture has this much room round it, design units; the cloth reaches a little into it. */
const ROOM = 6;
const REACH = 1.05;

interface Sail {
  geometry: THREE.BufferGeometry;
  position: THREE.BufferAttribute;
  /** Flat, each vertex: across and down the sail (design units from its middle), and how far out, -1 to 1. */
  flat: Float32Array;
}

function makeSail(): Sail {
  const geometry = new THREE.BufferGeometry();
  const n = (ROWS + 1) * (COLS + 1);
  const position = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  const flat = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const nose = -SAIL.h * 0.4;
  const crossY = nose + SAIL.h * SAIL.cross;
  let k = 0;
  for (let r = 0; r <= ROWS; r++) {
    const v = r / ROWS;
    const half = (SAIL.w / 2) * (v < SAIL.cross ? v / SAIL.cross : (1 - v) / (1 - SAIL.cross));
    for (let c = 0; c <= COLS; c++, k++) {
      const out = (c / COLS) * 2 - 1;
      const x = out * half * REACH;
      const y = crossY + (nose + v * SAIL.h - crossY) * REACH;
      flat.set([x, y, out], k * 3);
      uv.set(
        [
          (x + SAIL.w / 2 + ROOM) / (SAIL.w + ROOM * 2),
          1 - (y - nose + ROOM) / (SAIL.h + ROOM * 2),
        ],
        k * 2,
      );
    }
  }
  const index: number[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c;
      const b = a + COLS + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return { geometry, position, flat };
}

/** The cloth: its wings fold back off the spine and its panels fill, as the wind has it. */
function fillSail(s: Sail, full: number, slip: number, t: number): void {
  const fold = 0.12 + 0.3 * full;
  const lean = Math.max(-0.16, Math.min(0.16, slip * 0.0007));
  for (let k = 0; k < s.flat.length / 3; k++) {
    const x = s.flat[k * 3];
    const y = s.flat[k * 3 + 1];
    const out = s.flat[k * 3 + 2];
    const wing = Math.abs(x);
    const panel = Math.sin(Math.PI * Math.abs(out)) * (wing / (Math.abs(out) || 1)) * 0.13 * full;
    const flap = Math.sin(t * 7.5 - y * 0.09 + (x > 0 ? 0 : 1.7)) * out * out * 0.7 * full;
    const z = -wing * (fold + Math.sign(x) * lean) - panel + flap;
    s.position.setXYZ(k, x * U, -y * U, z * U);
  }
  s.position.needsUpdate = true;
  s.geometry.computeVertexNormals();
}

/** A bow: two triangles meeting at a knot, or the cloth inside their outline. */
function bowGeometry(inside: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const w = 9.5 * U;
  const h = 4.8 * U;
  // Inside, each corner moves toward its triangle's middle.
  const k = inside ? 0.46 : 1;
  const mid = (w * 2) / 3;
  const x0 = mid * (1 - k);
  const x1 = mid + (w - mid) * k;
  const y = h * k;
  const p = [x0, 0, 0, x1, y, 0, x1, -y, 0, -x0, 0, 0, -x1, -y, 0, -x1, y, 0];
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute(
    "normal",
    new THREE.BufferAttribute(
      new Float32Array(18).map((_, i) => (i % 3 === 2 ? 1 : 0)),
      3,
    ),
  );
  g.setIndex([0, 2, 1, 3, 5, 4]);
  return g;
}

/** The shadow's sheet, design units, and its grid: enough to lie on a bent card. */
const SHADE = { w: 128, h: 160, cols: 4, rows: 5 };

/** Lays the shadow's sheet on the reverse: each vertex at the paper's own height under it. */
function layShadow(mesh: THREE.Mesh, bend: Bend): void {
  const position = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const cos = Math.cos(mesh.rotation.z);
  const sin = Math.sin(mesh.rotation.z);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) * mesh.scale.x;
    const y = position.getY(i);
    position.setZ(
      i,
      reverseHeight(bend, mesh.position.x + cos * x - sin * y, mesh.position.y + sin * x + cos * y),
    );
  }
  position.needsUpdate = true;
}

/** The sail's soft shadow, white on black (an alpha map reads its green). */
function shadowMap(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 128, 160);
  ctx.shadowColor = "#ffffff";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 400;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(64 - 400, 34);
  ctx.lineTo(96 - 400, 67);
  ctx.lineTo(64 - 400, 126);
  ctx.lineTo(32 - 400, 67);
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(c);
}

interface KiteProps {
  rig: Rig;
  /** The card whose reverse it flies over. */
  index: number;
  /** The sail, printed in the reverse's own inks. */
  sail: THREE.Texture;
  /** The reverse it flies over. */
  back: THREE.Texture;
  reducedMotion: boolean;
  /** The text list hides the stage: the kite stops waking the renderer. */
  covered: boolean;
  /** The artwork is paused: the kite hangs still but for what a press or a finger asks of it. */
  paused: boolean;
}

/**
 * The kite's printed parts: the sail, the inks and the paper edge. One
 * material in four colours, so one shader program: each with a map (a
 * white pixel where there is no print) and each see-through, as all of them
 * are while their card fades. As four kinds they were four programs, built
 * when the sail loaded, seconds into the visit.
 */
export function kitePrint(
  color: string,
  map: THREE.Texture,
  form: { value: number } = { value: 1 },
): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color,
    map,
    roughness: 0.9,
    envMapIntensity: 0.08,
    side: THREE.DoubleSide,
    transparent: true,
    alphaTest: 0.02,
  });
  // It takes its card's shade whole (`form`, set each frame): the paper
  // under it goes into shade as the card turns, and the kite with it.
  m.onBeforeCompile = (shader) => lightByValue(shader, form);
  m.customProgramCacheKey = () => "kite-print";
  return m;
}

/** The kite's soft shadow on the card. */
export function kiteShade(alphaMap: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: "#241222",
    alphaMap,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

/**
 * The kite over the Interests reverse. lib/pack/kite.ts flies it; this draws
 * it, a little off the paper: a sail that fills and folds, its line from the
 * printed hands, its tail of bows. Thrown up as the card turns to it. With
 * reduced motion it stands still. Looked at, never raycast: presses reach the
 * reverse, and the scene reads the sky from its uv (skyAt).
 */
export function Kite({
  rig,
  index,
  sail,
  back: reverse,
  reducedMotion,
  covered,
  paused,
}: KiteProps) {
  const invalidate = useThree((s) => s.invalidate);
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const cloth = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const bows = useRef<(THREE.Group | null)[]>([]);
  /** Drawn once while still inside the sealed pack, so the first turn to this reverse builds nothing. */
  const drawn = useRef(false);
  const flight = useMemo(() => createKite(true), []);
  /** Whether the reverse showed on the last frame, and the card's bearing then. */
  const shown = useRef({ up: false, bearing: 0, sway: 0, since: 0 });
  /** Whether the shadow's sheet lies flat (it only needs laying again while the card bends). */
  const shadeFlat = useRef(true);

  // Uncovered, it flies on.
  useEffect(() => {
    if (!covered && !paused) invalidate();
  }, [covered, paused, invalidate]);
  useEffect(() => {
    rig.kite.flight = flight;
    rig.kite.wake = invalidate;
    return () => {
      rig.kite.flight = null;
      rig.kite.wake = null;
    };
  }, [rig, flight, invalidate]);

  const geo = useMemo(
    () => ({
      sail: makeSail(),
      line: ribbon(LINE_NODES),
      edge: ribbon(LINE_NODES),
      tail: ribbon(TAIL_NODES),
      bow: bowGeometry(false),
      bowFill: bowGeometry(true),
      shadow: new THREE.PlaneGeometry(SHADE.w * U, SHADE.h * U, SHADE.cols, SHADE.rows),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const g of [geo.sail, geo.line, geo.edge, geo.tail]) g.geometry.dispose();
      for (const g of [geo.bow, geo.bowFill, geo.shadow]) g.dispose();
    },
    [geo],
  );
  /** The shade of the reverse it flies over, this frame (lib/pack/card-light.ts). */
  const form = useMemo(() => ({ value: 1 }), []);
  const mats = useMemo(
    () => ({
      cloth: kitePrint("#ffffff", sail, form),
      ink: kitePrint(INK, standIn().print, form),
      yellow: kitePrint(YELLOW, standIn().print, form),
      paper: kitePrint(PAPER, standIn().print, form),
      shade: kiteShade(shadowMap()),
    }),
    [sail, form],
  );
  useEffect(
    () => () => {
      mats.shade.alphaMap?.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [mats],
  );

  useFrame((_, dt) => {
    const { paper } = rig.kite;
    if (paper?.surface.dataset.ready && !paper.over) {
      if (root.current) root.current.visible = false;
      return;
    }
    // Only the reverse shows it, once the hands that hold its line are there,
    // and it fades with its card.
    const up =
      !!reverse.userData.hasScene &&
      Math.cos(rig.flip[index].v * Math.PI) * Math.cos(rig.grab[index].v) < 0.05;
    const first = rig.cardsInPack && !drawn.current;
    if (root.current) root.current.visible = up || first;
    const was = shown.current;
    const bearing = rig.flip[index].v * Math.PI + rig.cardTilt[index].y;
    if (!up) {
      was.up = false;
      rig.kite.lead = null;
      if (!first) return;
    } else if (!was.up) {
      was.up = true;
      was.since = 0;
      was.sway = 0;
      was.bearing = bearing;
      if (!reducedMotion) launchKite(flight);
    }
    const asked = !!rig.kite.lead || !!flight.loop;
    if (!reducedMotion && up && !covered && (!paused || asked)) {
      was.since += dt;
      // The card's own turning reaches the kite as wind, once it is well up.
      const rate = dt > 0 ? (bearing - was.bearing) / dt : 0;
      was.sway += (Math.max(-3.4, Math.min(3.4, rate)) - was.sway) * Math.min(1, dt * 10);
      was.bearing = bearing;
      stepKite(
        flight,
        {
          lead: rig.kite.lead,
          openSky: true,
          sway: was.sway * Math.min(1, Math.max(0, was.since - 0.5) / 0.5),
        },
        dt,
      );
      invalidate();
    }

    // The shade of the reverse where the kite is, as the reverse's own shader has it.
    const back = root.current?.parent;
    if (back) {
      back.updateWorldMatrix(true, false);
      const e = back.matrixWorld.elements;
      const x = px(flight.x);
      const y = py(flight.y);
      form.value = formAt(
        e[8],
        e[9],
        e[10],
        e[0] * x + e[4] * y,
        e[1] * x + e[5] * y,
        e[2] * x + e[6] * y,
        Math.hypot(e[0], e[1], e[2]),
        cardLight.value,
      );
    }

    const o = rig.opacity[index].v;
    for (const m of [mats.cloth, mats.ink, mats.yellow, mats.paper]) {
      if (m.opacity === o) continue;
      m.opacity = o;
      m.depthWrite = o >= 0.999;
    }
    mats.shade.opacity = o * 0.2;

    const k = flight;
    const lift = Z.sail + 0.05 * k.full;
    // Everything here rides the reverse, which gives as the card turns
    // (lib/pack/flex.ts): each part keeps its height over the paper under it.
    const bend = rig.bend[index];
    // The line runs under the sail, below its folded wings, to the bridle.
    layRibbon(geo.edge, k.line, WIDTH.edge, Z.hands, Z.bridle, bend, 0.4);
    layRibbon(geo.line, k.line, WIDTH.line, Z.hands + 0.004, Z.bridle + 0.006, bend);
    // The tail starts under the sail's tip, which banking (below) draws a little up the spine.
    const bank = 0.1 + 0.16 * k.full;
    const under = 2.6 + FOOT * (1 - Math.cos(bank));
    const [foot] = k.tail;
    const start = { x: foot.x + Math.sin(k.a) * under, y: foot.y - Math.cos(k.a) * under };
    // Banked, the tip stands nearer than the sail's middle. The tail goes up to it there too.
    const tip = lift - 0.02 + FOOT * U * Math.sin(bank);
    layRibbon(geo.tail, [start, ...k.tail.slice(1)], WIDTH.tail, tip, Z.tail, bend, 0.7);
    fillSail(geo.sail, k.full, k.slip, k.t);
    if (body.current && cloth.current) {
      body.current.position.set(px(k.x), py(k.y), lift + reverseHeight(bend, px(k.x), py(k.y)));
      body.current.rotation.z = -k.a;
      // It banks into a slip, and pitches back as it fills.
      cloth.current.rotation.set(-bank, Math.max(-0.5, Math.min(0.5, -k.slip * 0.0017)), 0);
    }
    if (shadow.current) {
      // The key light is up and to the right.
      shadow.current.position.set(px(k.x - 7), py(k.y + 16), 0.006);
      shadow.current.rotation.z = -k.a;
      shadow.current.scale.x = Math.cos(Math.max(-0.5, Math.min(0.5, k.slip * 0.0017)));
      if (bend.d !== 0 || !shadeFlat.current) {
        layShadow(shadow.current, bend);
        shadeFlat.current = bend.d === 0;
      }
    }
    BOWS.forEach((at, i) => {
      const g = bows.current[i];
      if (!g) return;
      const n = k.tail[at];
      const a = k.tail[at - 1];
      const b = k.tail[Math.min(TAIL_NODES - 1, at + 1)];
      const f = at / (TAIL_NODES - 1);
      g.position.set(
        px(n.x),
        py(n.y),
        tip + 0.004 + (Z.tail - tip) * f + reverseHeight(bend, px(n.x), py(n.y)),
      );
      // Across the tail, and turning on it as it ripples.
      g.rotation.z = -Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
      const turn = Math.sin(k.t * 1.9 - i * 1.4) * 0.5;
      g.scale.set(Math.cos(turn) * (1 - 0.06 * i), 1 - 0.06 * i, 1);
    });
  });

  const quiet = () => null;
  return (
    <group ref={root}>
      <mesh
        ref={shadow}
        geometry={geo.shadow}
        material={mats.shade}
        renderOrder={1}
        raycast={quiet}
      />
      <mesh
        geometry={geo.edge.geometry}
        material={mats.paper}
        frustumCulled={false}
        raycast={quiet}
        receiveShadow
      />
      <mesh
        geometry={geo.line.geometry}
        material={mats.ink}
        frustumCulled={false}
        raycast={quiet}
        receiveShadow
      />
      <mesh
        geometry={geo.tail.geometry}
        material={mats.ink}
        frustumCulled={false}
        raycast={quiet}
        receiveShadow
      />
      {BOWS.map((at, i) => (
        <group
          key={at}
          ref={(g) => {
            bows.current[i] = g;
          }}
        >
          <mesh geometry={geo.bow} material={mats.ink} raycast={quiet} />
          {i % 2 === 1 && (
            <mesh
              geometry={geo.bowFill}
              material={mats.yellow}
              position={[0, 0, 0.004]}
              raycast={quiet}
            />
          )}
        </group>
      ))}
      <group ref={body}>
        <group ref={cloth}>
          <mesh
            geometry={geo.sail.geometry}
            material={mats.cloth}
            frustumCulled={false}
            renderOrder={2}
            raycast={quiet}
            onAfterRender={() => {
              drawn.current = true;
            }}
          />
        </group>
      </group>
    </group>
  );
}
