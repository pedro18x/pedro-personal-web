/**
 * Procedural foil pouch. A flow-wrapped pillow: a front and a back sheet
 * joined at folded side seams, crimped top and bottom, the film tented over
 * the five cards inside; and the lid, the piece torn off along the printed
 * dashed line. Everything is a grid deformed on the CPU: the static shape
 * once, the dynamic terms (the tear, the mouth, the recoil) only while they
 * change. Units are pack-local centimetres, origin at the pack's centre.
 */
import * as THREE from "three";
import { tearY, type Vec3 } from "./rig";
import { PACK, TEAR } from "./tunables";

export const bodyHeight = PACK.height - PACK.lidHeight;
const W = PACK.width;
const LID = PACK.lidHeight;
const lidFrac = LID / PACK.height;
const sealFrac = PACK.sealHeight / bodyHeight;
/** Fraction of the body under the tear line that pinches shut when sealed and gapes when open. */
const MOUTH_ZONE = 0.26;
/** The sheets sit a hair apart so the flat seals never z-fight. */
const SHEET_GAP = 0.04;
/**
 * The stack of five cards under the film, pack-local: drawn just outside the
 * whole stack (the front cards sit about a millimetre right of the back
 * ones), so no corner breaks the film; its edge is a ridge that rounds
 * off over about 7 mm (a sharper one reflected the laminate's lights as
 * hairlines and bars).
 */
const SLAB = { halfWidth: 2.84, top: 3.36, bottom: -4.24, soft: 0.75 };
/** Film thickness shown at a torn edge (exaggerated so it reads at product scale). */
const EDGE = 0.035;
/** Radius of the roll the detached ribbon curls into, and its growth per turn. */
/** The torn ribbon's one soft bend past its straight run: radius (cm) and the most it turns (radians). */
const ARC = 5.0;
const ARC_MAX = 1.2;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ grids */

interface Grid {
  geo: THREE.BufferGeometry;
  nx: number;
  ny: number;
  /** Per-vertex grid coordinates, 0..1. */
  u: Float32Array;
  v: Float32Array;
}

function makeGrid(
  nx: number,
  ny: number,
  uvOf: (u: number, v: number) => [number, number],
  flipWinding = false,
): Grid {
  const count = (nx + 1) * (ny + 1);
  const pos = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const us = new Float32Array(count);
  const vs = new Float32Array(count);
  let k = 0;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const v = j / ny;
      us[k] = u;
      vs[k] = v;
      const [tu, tv] = uvOf(u, v);
      uv[k * 2] = tu;
      uv[k * 2 + 1] = tv;
      k++;
    }
  }
  const index: number[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      if (flipWinding) index.push(a, c, b, b, c, d);
      else index.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  // Positions are written by the deformation, so give the raycaster and the
  // frustum test a generous fixed bound instead of one computed from zeros.
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), PACK.height);
  return { geo, nx, ny, u: us, v: vs };
}

/* ----------------------------------------------------------------- sheets */

export interface Sheet extends Grid {
  front: boolean;
  /** The static shape: film over cards, ripples, gathers, crimp. */
  baseX: Float32Array;
  baseY: Float32Array;
  baseZ: Float32Array;
  /** 0..1 how inflated the film is here (0 at seams, seals and the pinch). */
  belly: Float32Array;
}

interface Crease {
  x0: number;
  y0: number;
  cos: number;
  sin: number;
  len: number;
  amp: number;
}

/**
 * Gathers: where the film is pressed flat into a seal, the slack of the
 * pillow above it collects into a few creases fanning in from each corner.
 */
function creases(): Crease[] {
  const out: Crease[] = [];
  const corners: [number, number, number[]][] = [
    [-W / 2 + 0.4, -PACK.height / 2 + PACK.sealHeight, [24, 46, 70]],
    [W / 2 - 0.4, -PACK.height / 2 + PACK.sealHeight, [156, 134, 110]],
    [-W / 2 + 0.4, SLAB.top + 0.25, [-24, -46, -70]],
    [W / 2 - 0.4, SLAB.top + 0.25, [-156, -134, -110]],
  ];
  const lens = [2.3, 1.9, 1.5];
  const amps = [0.07, -0.055, 0.042];
  for (const [x0, y0, angles] of corners) {
    angles.forEach((deg, i) => {
      const a = (deg * Math.PI) / 180;
      out.push({ x0, y0, cos: Math.cos(a), sin: Math.sin(a), len: lens[i], amp: amps[i] });
    });
  }
  return out;
}
const CREASES = creases();

function creaseHeight(x: number, y: number): number {
  let z = 0;
  for (const c of CREASES) {
    const dx = x - c.x0;
    const dy = y - c.y0;
    const along = dx * c.cos + dy * c.sin;
    if (along < 0 || along > c.len) continue;
    const perp = -dx * c.sin + dy * c.cos;
    const taper = Math.pow(1 - along / c.len, 1.2) * smooth(along / 0.25);
    z += c.amp * taper * Math.exp(-(perp * perp) / 0.008);
  }
  return z;
}

/**
 * Cuts each square of the grid along the fold that crosses it. Cut always the
 * same way, a crease running the other way comes out as a row of teeth.
 */
function followFolds(g: Grid, height: (u: number, v: number) => number, z: Float32Array): void {
  const index = g.geo.index as THREE.BufferAttribute;
  for (let i = 0; i < index.count; i += 6) {
    // The square as makeGrid cut it: along b to c.
    const [a, , , b, c, d] = [0, 1, 2, 3, 4, 5].map((n) => index.getX(i + n));
    const middle = height((g.u[a] + g.u[d]) / 2, (g.v[a] + g.v[d]) / 2);
    const here = Math.abs((z[b] + z[c]) / 2 - middle);
    const other = Math.abs((z[a] + z[d]) / 2 - middle);
    if (other < here) [a, c, d, a, d, b].forEach((n, k) => index.setX(i + k, n));
  }
}

/**
 * A seal band: two films pressed together, standing a hair off the sheet.
 * Its ribs (1 mm apart, on the print's own rib lines) are drawn per pixel
 * by the film material, finer than this grid could carry.
 */
const CRIMP_LIFT = 0.02;

function sheet(front: boolean, density: number): Sheet {
  const g = makeGrid(
    Math.round(PACK.segmentsX * density),
    Math.round(PACK.segmentsY * density),
    (u, v) => [front ? u : 1 - u, v * (1 - lidFrac)],
    !front,
  );
  const n = g.u.length;
  const baseX = new Float32Array(n);
  const baseY = new Float32Array(n);
  const baseZ = new Float32Array(n);
  const belly = new Float32Array(n);
  const dir = front ? 1 : -1;
  const puff = front ? 1 : PACK.backInflation;
  const film = (u: number, v: number) => {
    const x = (u - 0.5) * W;
    const y = -PACK.height / 2 + v * bodyHeight;
    // A tight booster, not a pillow: the film is pulled over the card stack,
    // whose outline shows through, with only a low dome around it.
    // Pillow: 0 at the folded seams and the flat seals, a plateau across the middle.
    const fold = smooth(Math.min(u, 1 - u) / 0.045);
    const bv = clamp01((v - sealFrac) / (0.925 - sealFrac));
    const across = Math.min(1, 1.12 * Math.pow(Math.sin(Math.PI * u), 0.55));
    const along = Math.pow(Math.sin(Math.PI * bv), 0.32);
    const pillow = across * along;
    // The film drapes over the rigid stack of cards.
    const slabX = smooth((SLAB.halfWidth + SLAB.soft * 0.5 - Math.abs(x)) / SLAB.soft);
    const slabY =
      smooth((SLAB.top + SLAB.soft * 0.5 - y) / SLAB.soft) *
      smooth((y - SLAB.bottom + SLAB.soft * 0.5) / SLAB.soft);
    const slab = slabX * slabY * Math.pow(along, 0.35);
    // The film over the stack's edge is not pulled evenly: the ridge rises
    // and falls a little along its length, so its highlight varies too.
    const give = 1 + 0.14 * Math.sin(x * 1.9 + (front ? 0.6 : 2.3)) * Math.sin(y * 1.3 + 0.8);
    let h = SHEET_GAP * fold + puff * (0.17 * slab * give + 0.6 * PACK.inflation * pillow);
    // Tension waves: the film is tight, so its slack is only a faint undulation.
    h +=
      (0.018 * Math.sin(v * Math.PI * 6.5 + 0.9 * Math.sin(u * 4.2 + 1) + (front ? 0 : 1.7)) +
        0.008 * Math.sin(v * Math.PI * 11.3 + 1.3 * Math.sin(u * 6.1 + 2))) *
      Math.pow(pillow, 0.6) *
      (1 - 0.5 * slab);
    h += creaseHeight(x, y) * Math.pow(across, 0.5);
    // Gathers at the seals: where the film is pressed flat into a crimp it
    // bunches into short, irregular ridges across the width, fading within
    // a few millimetres.
    const toSeal = Math.min(
      Math.abs(y - (-PACK.height / 2 + PACK.sealHeight)),
      Math.abs(y - tearY),
    );
    const gather = Math.exp(-toSeal / 0.35) * smooth((toSeal - 0.02) / 0.1);
    if (gather > 0.001) {
      const phase =
        u * Math.PI * 17 + 2.4 * Math.sin(u * 7.1 + (front ? 0 : 2)) + 1.3 * Math.sin(u * 23.7);
      const height = 0.55 + 0.45 * Math.sin(u * 9.7 + 0.8) * Math.sin(u * 4.3 + 2.2);
      const reach = Math.exp(-toSeal / (0.18 + 0.2 * (0.5 + 0.5 * Math.sin(u * 11.3 + 1.1))));
      h +=
        puff *
        0.04 *
        reach *
        height *
        Math.pow(across, 0.6) *
        Math.pow(0.5 + 0.5 * Math.sin(phase), 2);
    }
    if (v < sealFrac) h += CRIMP_LIFT;
    // The puffed body draws its sides in a little, so the flat seals stand
    // out past it at the corners, as a real pack's do.
    const side = smooth((Math.abs(x) - (W / 2 - 0.9)) / 0.9);
    const drawn = x * (1 + 0.006 * along) - Math.sign(x) * 0.06 * along * side;
    return { x: drawn, y, h, pillow };
  };
  for (let k = 0; k < n; k++) {
    const { x, y, h, pillow } = film(g.u[k], g.v[k]);
    baseX[k] = x;
    baseY[k] = y;
    baseZ[k] = dir * h;
    belly[k] = pillow;
  }
  if (!front) followFolds(g, (u, v) => dir * film(u, v).h, baseZ);
  return { ...g, front, baseX, baseY, baseZ, belly };
}

/* ------------------------------------------------------------------ strip */

export interface Strip extends Grid {
  /** Per-column ribbon frame after the last deformation (the edge line uses it). */
  colN: Float32Array;
  /** Base ridges of the top crimp along the strip's height. */
  ridge: Float32Array;
}

function strip(density: number): Strip {
  const g = makeGrid(
    Math.round(PACK.stripSegmentsX * density),
    Math.round(PACK.stripSegmentsY * Math.min(density, 1.5)),
    (u, t) => [u, 1 - lidFrac + t * lidFrac],
  );
  const ridge = new Float32Array(g.u.length);
  const crimpStart = (LID - PACK.sealHeight) / LID;
  for (let k = 0; k < g.u.length; k++) {
    const t = g.v[k];
    ridge[k] = t > crimpStart ? CRIMP_LIFT * smooth((t - crimpStart) / 0.12) : 0;
  }
  return { ...g, colN: new Float32Array((g.nx + 1) * 3), ridge };
}

/* ------------------------------------------------------------------- edges */

/** A two-row ribbon along a torn edge: the film's cut showing as a thin bright line. */
export interface Edge {
  geo: THREE.BufferGeometry;
}

function edge(n: number): Edge {
  const pos = new Float32Array(n * 2 * 3);
  const col = new Float32Array(n * 2 * 4);
  const index: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
  geo.setIndex(index);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), PACK.height);
  return { geo };
}

/* --------------------------------------------------------------- assembly */

export interface PouchGeometry {
  front: Sheet;
  back: Sheet;
  strip: Strip;
  frontEdge: Edge;
  backEdge: Edge;
  stripEdge: Edge;
  dispose(): void;
}

/**
 * `density` scales the grids: 2 on desktop (the opening scene's close-up
 * looks at the crimp from a few centimetres), 1.5 on phones.
 */
export function createPouchGeometry(density = 1): PouchGeometry {
  const front = sheet(true, density);
  const back = sheet(false, density);
  const st = strip(density);
  const frontEdge = edge(front.nx + 1);
  const backEdge = edge(back.nx + 1);
  const stripEdge = edge(st.nx + 1);
  const all = [front, back, st, frontEdge, backEdge, stripEdge];
  return {
    front,
    back,
    strip: st,
    frontEdge,
    backEdge,
    stripEdge,
    dispose: () => all.forEach((g) => g.geo.dispose()),
  };
}

/** Everything the pouch's shape depends on this frame. */
export interface PouchState {
  progress: number;
  hand: Vec3;
  mouth: number;
  recoil: number;
  edge: number;
  /** Radians the torn strip folds over past upright, toward the seam still closed. */
  over?: number;
}

/* --------------------------------------------------------------- sheets */

export function deformSheet(sh: Sheet, st: PouchState): void {
  const attr = sh.geo.attributes.position as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const front = sh.front;
  const dir = front ? 1 : -1;
  const p = st.progress;
  const tension = smooth(p / 0.06) * smooth((1 - p) / 0.1);
  const tearing = tension > 0;
  const xf = -W / 2 + p * W;
  const quiet = 1 - st.mouth;
  for (let k = 0; k < sh.u.length; k++) {
    const u = sh.u[k];
    const v = sh.v[k];
    const x = sh.baseX[k];
    let y = sh.baseY[k];
    let z = sh.baseZ[k];
    const tt = clamp01((v - (1 - MOUTH_ZONE)) / MOUTH_ZONE);
    if (tt > 0) {
      const t2 = tt * tt;
      const lip = Math.pow(Math.sin(Math.PI * u), 0.6);
      // The lips part where the seam is already torn, and gape once the lid is gone.
      const behind = smooth((p - u) / 0.1);
      const open = Math.max(st.mouth, 0.2 * behind);
      z += dir * (front ? 1 : 0.88) * PACK.gape * open * t2 * lip;
      y -= 0.16 * open * t2 * lip;
      if (tearing) {
        // Local tension: the film around the tear front is pulled toward the hand.
        const d = ((u - p) * W) / 0.55;
        const g = Math.exp(-d * d) * tt * t2 * quiet * tension;
        z += 0.3 * g;
        y += 0.16 * g;
      }
    }
    if (tearing && front) {
      // A tension crease runs from the tear front down and away from the pull.
      const dx = x - xf;
      const dy = y - tearY;
      const along = (-dx - dy) * 0.7071;
      if (along > 0 && along < 2.4) {
        const perp = (dx - dy) * 0.7071;
        z +=
          0.045 *
          Math.exp(-(perp * perp) / 0.0289) *
          smooth(along / 0.3) *
          (1 - along / 2.4) *
          quiet *
          tension;
      }
    }
    if (st.recoil > 0) {
      z += dir * 0.07 * st.recoil * Math.sin(u * Math.PI * 3 + v * 4) * sh.belly[k];
    }
    arr[k * 3] = x;
    arr[k * 3 + 1] = y;
    arr[k * 3 + 2] = z;
  }
  attr.needsUpdate = true;
  sh.geo.computeVertexNormals();
}

/* ---------------------------------------------------------------- strip */

const vF = new THREE.Vector3();
const vR = new THREE.Vector3();
const vH = new THREE.Vector3();
const vN = new THREE.Vector3();
const vC = new THREE.Vector3();
const vT = new THREE.Vector3();
const vNN = new THREE.Vector3();
const vB = new THREE.Vector3();
const vArcEnd = new THREE.Vector3();
const vCurl = new THREE.Vector3();
const vTmp = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/**
 * The lid. Right of the tear front it lies crimped to the pouch. Left of it
 * the film is a ribbon peeled off the seam: it doubles back over the front,
 * rises toward the hand (or folds over after it: `over`), and the length
 * already torn bends away in one soft arc, twisting a little. One frame per column; rows offset along the
 * ribbon's height.
 */
export function deformStrip(sp: Strip, st: PouchState): void {
  const attr = sp.geo.attributes.position as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const nx = sp.nx;
  const ny = sp.ny;
  const p = st.progress;
  const z0 = SHEET_GAP;
  const xf = -W / 2 + p * W;
  const Ld = p * W;

  vF.set(xf, tearY, z0);
  // Rise direction: toward where the hand holds the ribbon, mostly up and out.
  const hy = clamp(st.hand.y - tearY, -0.3, 2.4);
  const hz = clamp(st.hand.z - z0, 0.3, 2.2);
  vR.set(0, 0.35 + 0.8 * hy, 0.75 * hz).normalize();
  const b = Math.min(TEAR.bend, 0.5 * Ld);
  // A quarter turn stands the strip up; a hand on it folds it further over.
  const over = st.over ?? 0;
  const lean = Math.sin(over);
  const rise = Math.cos(over);
  const sArc = b * (Math.PI / 2 + over);
  // The straight section leaves the bend along its exact end tangent.
  vH.copy(vR).multiplyScalar(rise);
  vH.x += lean;
  const sStr = Math.min(0.9, Math.max(0, Ld - sArc));
  vArcEnd.copy(vF).addScaledVector(vR, b * (1 + lean));
  vArcEnd.x -= b * rise;
  vCurl.copy(vArcEnd).addScaledVector(vH, sStr);
  // The rest keeps bending the way the fold does.
  vN.copy(vR).multiplyScalar(-lean);
  vN.x += rise;
  const twistAmount = TEAR.twist * Math.min(1, Ld / 2.2);

  for (let i = 0; i <= nx; i++) {
    const u = i / nx;
    if (u >= p) {
      // Still crimped. Its position and ridge normal match the peeled section
      // at s=0, so a column crossing the tear front does not jump.
      const x = (u - 0.5) * W;
      for (let j = 0; j <= ny; j++) {
        const k = j * (nx + 1) + i;
        arr[k * 3] = x;
        arr[k * 3 + 1] = tearY + sp.v[k] * LID;
        arr[k * 3 + 2] = z0 + sp.ridge[k];
      }
      sp.colN[i * 3] = 0;
      sp.colN[i * 3 + 1] = 1;
      sp.colN[i * 3 + 2] = 0;
      continue;
    }
    const s = (p - u) * W;
    if (s < sArc) {
      // Doubling back over the tear front.
      const th = s / b;
      vC.copy(vF).addScaledVector(vR, b * (1 - Math.cos(th)));
      vC.x -= b * Math.sin(th);
      vT.set(-Math.cos(th), 0, 0).addScaledVector(vR, Math.sin(th));
    } else if (s < sArc + sStr) {
      vC.copy(vArcEnd).addScaledVector(vH, s - sArc);
      vT.copy(vH);
    } else {
      // The rest bends away in one soft arc, then runs straight on along its
      // end tangent: a ribbon, never a roll (a growing spiral read as a curled,
      // swirled strip; Pedro, 2026-11-13).
      const sc = s - sArc - sStr;
      const th = Math.min(sc / ARC, ARC_MAX);
      const tail = sc - th * ARC;
      vT.copy(vH).multiplyScalar(Math.cos(th)).addScaledVector(vN, Math.sin(th));
      vC.copy(vCurl)
        .addScaledVector(vN, ARC * (1 - Math.cos(th)))
        .addScaledVector(vH, ARC * Math.sin(th))
        .addScaledVector(vT, tail);
    }
    vT.normalize();
    // Ribbon height direction: up, kept perpendicular to the tangent, twisted along the ribbon.
    vNN.copy(Y).addScaledVector(vT, -Y.dot(vT)).normalize();
    const phi = twistAmount * smooth(s / Math.max(Ld, 0.01));
    if (phi !== 0) {
      vTmp.crossVectors(vT, vNN);
      vNN.multiplyScalar(Math.cos(phi)).addScaledVector(vTmp, Math.sin(phi)).normalize();
    }
    vB.crossVectors(vNN, vT);
    for (let j = 0; j <= ny; j++) {
      const k = j * (nx + 1) + i;
      const t = sp.v[k];
      const r = sp.ridge[k];
      arr[k * 3] = vC.x + vNN.x * t * LID + vB.x * r;
      arr[k * 3 + 1] = vC.y + vNN.y * t * LID + vB.y * r;
      arr[k * 3 + 2] = vC.z + vNN.z * t * LID + vB.z * r;
    }
    sp.colN[i * 3] = vNN.x;
    sp.colN[i * 3 + 1] = vNN.y;
    sp.colN[i * 3 + 2] = vNN.z;
  }
  attr.needsUpdate = true;
  sp.geo.computeVertexNormals();
}

/**
 * Once the lid is fully off it flies as one piece: recentre its vertices on
 * their centroid so the mesh can be moved and tumbled as a rigid body.
 * Returns the centroid (pack-local).
 */
export function bakeStrip(sp: Strip, out: THREE.Vector3): THREE.Vector3 {
  const attr = sp.geo.attributes.position as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const n = attr.count;
  out.set(0, 0, 0);
  for (let k = 0; k < n; k++)
    out.set(out.x + arr[k * 3], out.y + arr[k * 3 + 1], out.z + arr[k * 3 + 2]);
  out.divideScalar(n);
  for (let k = 0; k < n; k++) {
    arr[k * 3] -= out.x;
    arr[k * 3 + 1] -= out.y;
    arr[k * 3 + 2] -= out.z;
  }
  attr.needsUpdate = true;
  sp.geo.computeBoundingSphere();
  return out;
}

/* ---------------------------------------------------------------- edges */

/** The torn edge of a sheet: its top row, standing up by the film's thickness. */
export function updateSheetEdge(e: Edge, sh: Sheet, st: PouchState): void {
  const src = (sh.geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
  const pos = (e.geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
  const col = (e.geo.attributes.color as THREE.BufferAttribute).array as Float32Array;
  const dir = sh.front ? 1 : -1;
  const row = sh.ny * (sh.nx + 1);
  for (let i = 0; i <= sh.nx; i++) {
    const k = row + i;
    const u = i / sh.nx;
    const x = src[k * 3];
    const y = src[k * 3 + 1];
    const z = src[k * 3 + 2] + dir * 0.012;
    const a = i * 2;
    pos[a * 3] = x;
    pos[a * 3 + 1] = y;
    pos[a * 3 + 2] = z;
    pos[(a + 1) * 3] = x;
    pos[(a + 1) * 3 + 1] = y + EDGE;
    pos[(a + 1) * 3 + 2] = z;
    const alpha = st.edge * smooth((st.progress - u) / 0.05);
    for (const m of [a, a + 1]) {
      col[m * 4] = 1;
      col[m * 4 + 1] = 1;
      col[m * 4 + 2] = 0.96;
      col[m * 4 + 3] = alpha;
    }
  }
  (e.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  (e.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
}

/** The torn edge of the lid: its bottom row, offset down its own height direction. */
export function updateStripEdge(e: Edge, sp: Strip, st: PouchState, baked: boolean): void {
  const src = (sp.geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
  const pos = (e.geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
  const col = (e.geo.attributes.color as THREE.BufferAttribute).array as Float32Array;
  for (let i = 0; i <= sp.nx; i++) {
    const u = i / sp.nx;
    const x = src[i * 3];
    const y = src[i * 3 + 1];
    const z = src[i * 3 + 2];
    const nxv = sp.colN[i * 3];
    const nyv = sp.colN[i * 3 + 1];
    const nzv = sp.colN[i * 3 + 2];
    const a = i * 2;
    pos[a * 3] = x;
    pos[a * 3 + 1] = y;
    pos[a * 3 + 2] = z + 0.012;
    pos[(a + 1) * 3] = x - nxv * EDGE;
    pos[(a + 1) * 3 + 1] = y - nyv * EDGE;
    pos[(a + 1) * 3 + 2] = z - nzv * EDGE + 0.012;
    const alpha = st.edge * (baked ? 1 : smooth((st.progress - u) / 0.05));
    for (const m of [a, a + 1]) {
      col[m * 4] = 1;
      col[m * 4 + 1] = 1;
      col[m * 4 + 2] = 0.96;
      col[m * 4 + 3] = alpha;
    }
  }
  (e.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  (e.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
}

/* --------------------------------------------------------------- flight */

/**
 * The detached lid's path once it lets go: it carries on along the pull, up
 * and out of the frame's top right, turning a little and once. It never
 * falls back across the pack (tumbling down past the cards, it read as a
 * swirled strip). `t` is 0..1 over the flight; the result is an offset from
 * the point of separation and a rotation.
 */
export function flightPose(t: number, offset: THREE.Vector3, rotation: THREE.Euler): void {
  offset.set(6 * t + 6 * t * t, 3.5 * t + 1.5 * t * t, 2.5 * t);
  rotation.set(-0.35 * t, 0.25 * t, -0.5 * t);
}
