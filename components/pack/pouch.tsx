"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  bakeStrip,
  createPouchGeometry,
  deformSheet,
  deformStrip,
  flightPose,
  updateSheetEdge,
  updateStripEdge,
  type PouchState,
} from "@/lib/pack/pouch-geometry";
import { linksSettled } from "@/lib/pack/compile";
import { lowPowerDevice } from "@/lib/pack/layout";
import { printShader, printUniforms } from "@/lib/pack/print-wind";
import { tearY, type Rig } from "@/lib/pack/rig";
import { PACK, TEAR } from "@/lib/pack/tunables";
import { tearProgress } from "@/lib/pack/sound";
import { followTearHand } from "@/lib/pack/tear-motion";
import type { PouchTextures } from "./textures-hook";

interface PouchProps {
  rig: Rig;
  textures: PouchTextures | null;
  /** The bright studio the foil reflects (the cards keep their own). */
  env: THREE.Texture | null;
  /** One small video. Each of the five printed panels samples its own slice. */
  fan: THREE.Texture | null;
  onStripDown: (e: ThreeEvent<PointerEvent>) => void;
  onStripMove: (e: ThreeEvent<PointerEvent>) => void;
  onStripUp: (e: ThreeEvent<PointerEvent>) => void;
  onStripCancel: (e: ThreeEvent<PointerEvent>) => void;
  onStripLeave: (e: ThreeEvent<PointerEvent>) => void;
  onBodyDown: (e: ThreeEvent<PointerEvent>) => void;
  onBodyLeave: (e: ThreeEvent<PointerEvent>) => void;
  onBodyMove: (e: ThreeEvent<PointerEvent>) => void;
  onBodyUp: (e: ThreeEvent<PointerEvent>) => void;
  onBodyCancel: (e: ThreeEvent<PointerEvent>) => void;
}

const W = PACK.width;
const H = PACK.height;
const ORIGIN = new THREE.Vector3();
/** Development only: how long the pouch's geometry takes per changed frame. */
const profile =
  process.env.NODE_ENV !== "production" && typeof window !== "undefined"
    ? (() => {
        const stats = { frames: 0, total: 0, max: 0, last: 0 };
        (window as unknown as { __packProfile?: unknown }).__packProfile = stats;
        return {
          record(ms: number) {
            stats.frames++;
            stats.total += ms;
            stats.last = ms;
            if (ms > stats.max) stats.max = ms;
          },
        };
      })()
    : null;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/**
 * The film as a real pack's is made: the inks printed on a metallised film,
 * a white underlay under the light colours (so they print matte and never
 * mirror the white room), and a gloss laminate over everything. Its relief
 * is drawn per pixel, in the print's centimetres: the crimps pressed in ribs
 * 1 mm apart (the print's own ribs), the fin seal folded flat down the back
 * with its knurl, and the film's shallow dents. Shared by every printed
 * material, so one set of values tunes them all.
 */
export const filmUniforms = {
  /** How strongly the dark inks glint, as over metallised film (0 none). */
  uFoil: { value: 1 },
  /** Roughness of the metallised film's glint: tight, so it catches on creases and ridges. */
  uFoilRough: { value: 0.2 },
  /** Linear luminance below which an ink is fully over metal (uFoilLo), and above which it has the white underlay (uFoilHi). */
  uFoilLo: { value: 0.07 },
  uFoilHi: { value: 0.2 },
  /** The glint: the room's light above this level (the walls) shows, scaled, and capped. */
  uFoilFloor: { value: 1.0 },
  uFoilGain: { value: 0.45 },
  uFoilMax: { value: 0.3 },
  /** The ink-coloured sheen of the metallised film as it turns away from you. */
  uSheen: { value: 0.22 },
  /** The laminate: likewise only the studio's lights show in it, never the walls, and never brighter than the cap. */
  uCoatFloor: { value: 0.97 },
  uCoatGain: { value: 3.6 },
  uCoatMax: { value: 0.19 },
  /** Height of the crimp ribs, cm. */
  uRib: { value: 0.0045 },
  /** Height of the fin seal's flap, cm (0 removes it). */
  uFin: { value: 0.01 },
  /** Height of the puckers where the film gathers into the seals, cm. */
  uPucker: { value: 0.012 },
  /** Depth of the film's creases near its edges and seals, cm. */
  uCrease: { value: 0.005 },
  /** Depth of the film's shallow dents toward the edges, cm (the middle stays flat over the cards). */
  uDent: { value: 0.02 },
  /** How much the film's facing shapes the room's light on it (0 flat). */
  uForm: { value: 1 },
};

/** Creases in the film, print centimetres (x right, y up): start, angle (degrees), length, sign. */
const CREASES: [number, number, number, number, number][] = [
  [0.25, 0.75, 58, 1.4, 1],
  [0.2, 0.8, 32, 0.9, -1],
  [6.75, 0.75, 122, 1.5, -1],
  [6.8, 0.8, 150, 0.8, 1],
  [0.3, 8.95, -52, 1.2, -1],
  [6.7, 8.95, -126, 1.3, 1],
];

const filmShader = (back: boolean): string => {
  const W = PACK.width;
  const crease = ([x, y, deg, len, sign]: (typeof CREASES)[number], k: number) => {
    const a = (deg * Math.PI) / 180;
    const xx = back ? W - x : x;
    const cx = back ? -Math.cos(a) : Math.cos(a);
    return `  s.xy += filmCrease( cm, vec2( ${xx.toFixed(2)}, ${y.toFixed(2)} ), vec2( ${cx.toFixed(4)}, ${Math.sin(a).toFixed(4)} ), ${len.toFixed(2)}, ${(sign * (0.8 + 0.25 * (k % 3))).toFixed(2)} );`;
  };
  return `
uniform float uFoil;
uniform float uFoilRough;
uniform float uFoilLo;
uniform float uFoilHi;
uniform float uFoilFloor;
uniform float uFoilGain;
uniform float uFoilMax;
uniform float uSheen;
uniform float uCoatFloor;
uniform float uCoatGain;
uniform float uCoatMax;
uniform float uRib;
uniform float uFin;
uniform float uCrease;
uniform float uPucker;
uniform float uDent;
uniform float uForm;
float filmHash( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}
float filmNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 w = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( filmHash( i ), filmHash( i + vec2( 1.0, 0.0 ) ), w.x ),
    mix( filmHash( i + vec2( 0.0, 1.0 ) ), filmHash( i + vec2( 1.0, 1.0 ) ), w.x ), w.y );
}
/** The film's dents: shallow, wider than tall (a flow-wrapped film wrinkles along its width). */
float filmDents( vec2 cm ) {
  return 0.65 * filmNoise( cm * vec2( 0.8, 1.7 ) ) + 0.35 * filmNoise( cm * vec2( 1.9, 3.6 ) + 7.3 );
}
/**
 * Puckers: where the pillow is pressed flat into a seal, the slack gathers
 * into short ridges running into the body, 3 to 8 mm long, strongest at the
 * corners. Height, cm; d is the distance into the body from the seal's edge.
 */
float filmPucker( float x, float d, float side ) {
  if ( d < 0.0 || d > 1.2 ) return 0.0;
  // Irregular: the spacing wanders, each ridge has its own length and
  // height, they lean a little, and they cluster at the corners.
  float lean = 0.35 * ( filmNoise( vec2( x * 1.7, side * 3.0 + 11.0 ) ) - 0.5 );
  float xs = x + d * lean;
  float phase = xs * 8.0 + 5.0 * filmNoise( vec2( xs * 0.9, side * 3.0 ) ) + 1.3 * sin( xs * 5.7 + 2.0 * side );
  float ridge = pow( 0.5 + 0.5 * sin( phase ), 3.0 ) * ( 0.25 + 0.75 * filmNoise( vec2( xs * 3.1, side * 7.0 + 2.0 ) ) );
  float len = 0.25 + 0.6 * filmNoise( vec2( xs * 2.0, side * 5.0 ) );
  float corner = 1.0 - smoothstep( 0.3, 2.0, min( x, ${PACK.width.toFixed(1)} - x ) );
  return ridge * exp( - d / len ) * smoothstep( 0.0, 0.06, d ) * ( 0.12 + 0.88 * corner );
}
float filmPuckers( vec2 cm ) {
  return filmPucker( cm.x, cm.y - ${PACK.sealHeight.toFixed(2)}, ${back ? "2.0" : "0.0"} ) + filmPucker( cm.x, ${(PACK.height - PACK.lidHeight).toFixed(2)} - cm.y, ${back ? "3.0" : "1.0"} );
}
/** The slope of one crease: a narrow ridge (or groove) from p0 along dir, tapering to nothing. */
vec2 filmCrease( vec2 cm, vec2 p0, vec2 dir, float len, float amp ) {
  vec2 d = cm - p0;
  float along = dot( d, dir );
  if ( along < 0.0 || along > len ) return vec2( 0.0 );
  vec2 nrm = vec2( -dir.y, dir.x );
  float perp = dot( d, nrm );
  float w = 0.03 + 0.03 * along / len;
  float taper = pow( 1.0 - along / len, 1.3 ) * smoothstep( 0.0, 0.12, along );
  // d/dperp of exp( -(perp/w)^2 )
  return uCrease * amp * taper * ( -2.0 * perp / ( w * w ) ) * exp( - perp * perp / ( w * w ) ) * nrm;
}
/**
 * The relief's slope (dh/dx, dh/dy, cm per cm; x right and y up on the
 * print), how open the film is to the room (z, 1 open) and how much a fold
 * catches light from all round (w).
 */
vec4 filmRelief( vec2 uv ) {
  vec2 cm = vec2( uv.x * ${W.toFixed(1)}, uv.y * ${PACK.height.toFixed(1)} );
  vec4 s = vec4( 0.0, 0.0, 1.0, 0.0 );
  float sealLo = ${PACK.sealHeight.toFixed(2)};
  float sealHi = ${(PACK.height - PACK.sealHeight).toFixed(2)};
  float seal = max( 1.0 - smoothstep( sealLo - 0.06, sealLo + 0.02, cm.y ), smoothstep( sealHi - 0.02, sealHi + 0.06, cm.y ) );
  // Crimp ribs: valleys on the print's dark rib lines (every 1 mm from the
  // left edge), a little uneven as a jaw presses them; faded out where a
  // rib is under about four pixels.
  float ribAA = 1.0 - smoothstep( 0.18, 0.3, fwidth( cm.x ) / 0.1 );
  float ph = 6.2831853 * cm.x / 0.1;
  float depth = 0.8 + 0.4 * filmNoise( vec2( cm.x * 3.1, cm.y * 0.7 + 3.0 ) );
  s.x += uRib * depth * 62.831853 * sin( ph ) * seal * ribAA;
  s.z *= 1.0 - 0.14 * seal * ribAA * ( 0.5 + 0.5 * cos( ph ) );
  // Dents toward the edges and seals; flat over the cards.
  float edge = min( min( cm.x, ${W.toFixed(1)} - cm.x ) * 2.5, min( abs( cm.y - sealLo ), abs( cm.y - sealHi ) ) * 1.2 );
  float loose = ( 1.0 - smoothstep( 0.4, 1.6, edge ) ) * ( 1.0 - seal );
  float e = 0.012;
  vec2 dent = vec2( filmDents( cm + vec2( e, 0.0 ) ) - filmDents( cm - vec2( e, 0.0 ) ),
    filmDents( cm + vec2( 0.0, e ) ) - filmDents( cm - vec2( 0.0, e ) ) ) / ( 2.0 * e );
  s.xy += uDent * dent * loose;
  float ep = 0.01;
  s.xy += uPucker * vec2( filmPuckers( cm + vec2( ep, 0.0 ) ) - filmPuckers( cm - vec2( ep, 0.0 ) ),
    filmPuckers( cm + vec2( 0.0, ep ) ) - filmPuckers( cm - vec2( 0.0, ep ) ) ) / ( 2.0 * ep );
  if ( cm.y > sealLo - 0.1 && cm.y < sealHi + 0.1 ) {
${CREASES.map(crease).join("\n")}
  }
  ${
    back
      ? `// The fin seal: the two edges of the film sealed together, knurled by the
  // jaws, and folded flat to the right, clear of the contents' labels. A
  // rounded fold on its left that catches light from all round, a cut edge
  // on its right with a contact shadow where it lies on the film; pressed
  // flatter into the crimps, where the ribs run on across it.
  float x0 = ${((306 / 560) * W).toFixed(3)};
  float x1 = ${((370 / 560) * W).toFixed(3)};
  float h = uFin * mix( 1.0, 0.12, seal );
  float fold = smoothstep( x0 - 0.06, x0 + 0.03, cm.x );
  float cut = 1.0 - smoothstep( x1 - 0.012, x1 + 0.004, cm.x );
  float dFold = ( smoothstep( x0 - 0.06, x0 + 0.03, cm.x + 0.004 ) - smoothstep( x0 - 0.06, x0 + 0.03, cm.x - 0.004 ) ) / 0.008;
  float dCut = ( ( 1.0 - smoothstep( x1 - 0.012, x1 + 0.004, cm.x + 0.003 ) ) - ( 1.0 - smoothstep( x1 - 0.012, x1 + 0.004, cm.x - 0.003 ) ) ) / 0.006;
  float flap = fold * cut;
  float finOn = step( 0.0001, uFin );
  s.x += h * ( dFold * cut + fold * dCut );
  // The knurl, the whole length: pressed ridges that shade the print a
  // little in every light (relief only, never lighter than the ink).
  float knurlAA = 1.0 - smoothstep( 0.18, 0.3, fwidth( cm.y ) / 0.06 );
  s.y += h * 0.05 * 104.719755 * sin( 104.719755 * cm.y ) * flap * knurlAA * ( 1.0 - seal );
  s.z *= 1.0 - 0.035 * finOn * flap * knurlAA * ( 1.0 - seal ) * ( 0.5 + 0.5 * cos( 104.719755 * cm.y ) );
  // Where the fin passes into a crimp the seal is thicker: its ribs press a little deeper.
  s.x += uRib * 0.35 * 62.831853 * sin( ph ) * seal * ribAA * flap * finOn;
  float shade = ( 1.0 - smoothstep( x1, x1 + 0.1, cm.x ) ) * step( x1 - 0.002, cm.x );
  s.z *= 1.0 - 0.45 * shade * finOn;
  s.w += finOn * exp( - pow( ( cm.x - ( x0 - 0.012 ) ) / 0.028, 2.0 ) );`
      : ""
  }
  return s;
}
`;
};

/**
 * Patches a printed film material: the relief into both the print's and
 * the laminate's normal; the laminate and the metallised film under the
 * dark inks reflecting only the studio's lights (the print keeps its
 * approved colours, the glints take the ink's own colour, and nothing goes
 * white against the page); and the room's light shaped by which way the
 * film faces (the paper's flat ambient otherwise irons the pack's volume out).
 */
function filmPatch(shader: THREE.WebGLProgramParametersWithUniforms, back: boolean): void {
  Object.assign(shader.uniforms, filmUniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${filmShader(back)}`)
    .replace(
      "#include <metalnessmap_fragment>",
      `#include <metalnessmap_fragment>
float filmFoil = 0.0;
vec3 filmHue = vec3( 0.0 );
float filmInk = 0.0;
#ifdef USE_MAP
{
  float ink = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  filmInk = ink;
  filmFoil = uFoil * ( 1.0 - smoothstep( uFoilLo, uFoilHi, ink ) );
  #ifdef USE_IRIDESCENCEMAP
  // The cards drawn in the fan print over white, as cards would.
  filmFoil *= 1.0 - texture2D( iridescenceMap, vIridescenceMapUv ).b;
  #endif
  filmHue = diffuseColor.rgb / max( max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ), 1e-4 );
}
#endif`,
    )
    .replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
float filmOpen = 1.0;
float filmFold = 0.0;
#ifdef USE_MAP
{
  vec4 relief = filmRelief( vMapUv );
  filmOpen = relief.z;
  filmFold = relief.w;
  vec3 q = - vViewPosition;
  vec3 dp1 = dFdx( q );
  vec3 dp2 = dFdy( q );
  vec2 duv1 = dFdx( vMapUv );
  vec2 duv2 = dFdy( vMapUv );
  vec3 dp2perp = cross( dp2, normal );
  vec3 dp1perp = cross( normal, dp1 );
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  T *= inversesqrt( max( dot( T, T ), 1e-12 ) );
  B *= inversesqrt( max( dot( B, B ), 1e-12 ) );
  normal = normalize( normal - relief.x * T - relief.y * B );
}
#endif`,
    )
    .replace(
      "#include <clearcoat_normal_fragment_begin>",
      `#ifdef USE_CLEARCOAT
  vec3 clearcoatNormal = normal;
#endif`,
    )
    .replace(
      "#include <lights_fragment_maps>",
      `#include <lights_fragment_maps>
vec3 filmGlint = vec3( 0.0 );
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  #ifdef USE_CLEARCOAT
  clearcoatRadiance = max( clearcoatRadiance - uCoatFloor, 0.0 ) * uCoatGain;
  #endif
  filmGlint = filmFoil * filmHue * min( max( luminance( getIBLRadiance( geometryViewDir, geometryNormal, uFoilRough ) ) - uFoilFloor, 0.0 ) * uFoilGain, uFoilMax );
#endif
// Turned away, the metallised film goes to a sheen in its ink's colour, never lighter than the cap.
filmGlint += filmFoil * filmHue * uSheen * pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 5.0 ) * 0.6;`,
    )
    .replace(
      "#include <aomap_fragment>",
      `#include <aomap_fragment>
{
  // Top light: the room is brightest overhead and to the right, as the key is.
  vec3 wN = inverseTransformDirection( normal, viewMatrix );
  float facing = dot( wN, normalize( vec3( 0.3, 0.85, 0.45 ) ) );
  float form = mix( 1.0, mix( 0.74, 1.08, smoothstep( -0.5, 0.95, facing ) ), uForm );
  reflectedLight.indirectDiffuse *= form * filmOpen * ( 1.0 + 0.22 * filmFold );
  reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * mix( 1.0, filmOpen, 0.6 ) + filmGlint * filmOpen;
  #ifdef USE_CLEARCOAT
  // Light inks take less of it, so a highlight never washes the art pale.
  float coatMax = uCoatMax * mix( 1.0, 0.4, smoothstep( 0.08, 0.5, filmInk ) );
  clearcoatSpecularIndirect = min( clearcoatSpecularIndirect, vec3( coatMax ) ) * filmOpen;
  clearcoatSpecularDirect = min( clearcoatSpecularDirect, vec3( coatMax ) );
  #endif
}`,
    );
}

/** Light that has died away before the edges of the plane it is drawn on. */
function softSpot(): THREE.DataTexture {
  const w = 64;
  const h = 16;
  const data = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = ((x + 0.5) / w) * 2 - 1;
      const v = ((y + 0.5) / h) * 2 - 1;
      const d = Math.max(0, 1 - u * u - v * v);
      data[(y * w + x) * 4 + 3] = Math.round(255 * d * d);
    }
  }
  const spot = new THREE.DataTexture(data, w, h);
  spot.magFilter = spot.minFilter = THREE.LinearFilter;
  spot.needsUpdate = true;
  return spot;
}

/**
 * The foil pouch: two printed sheets with a matte-silver inside, the lid, the
 * torn edges and a small glow at the tear front. The foil casts and receives
 * the scene's shadows (its own lid, the curl, the cards emerging).
 * Reads the rig every rendered frame; recomputes geometry only when a value
 * that shapes it changed, and derives the tear progress from the hand.
 */
export function Pouch({
  rig,
  textures,
  env,
  fan,
  onStripDown,
  onStripMove,
  onStripUp,
  onStripCancel,
  onStripLeave,
  onBodyDown,
  onBodyLeave,
  onBodyMove,
  onBodyUp,
  onBodyCancel,
}: PouchProps) {
  const invalidate = useThree((s) => s.invalidate);
  const root = useRef<THREE.Group>(null);
  const withdrawGroup = useRef<THREE.Group>(null);
  const stripGroup = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Mesh>(null);

  // Decided once: the grids are built for the device this scene opened on.
  const density = useRef(lowPowerDevice() ? 1.5 : 2).current;
  // A finger may land beside the pack: about 14 px on a phone.
  const slack = useRef(window.matchMedia("(pointer: coarse)").matches ? 0.7 : 0).current;
  const geo = useMemo(() => createPouchGeometry(density), [density]);
  useEffect(() => () => geo.dispose(), [geo]);

  const mats = useMemo(() => {
    // Printed soft-touch film: the print's surface map carries height,
    // roughness and metalness per element (matte ink, gloss window, spot
    // varnish, champagne foil), its film map the holographic seal; the crimp
    // teeth and tear notches are cut by the alpha map. Roughness and
    // metalness are 1 so the maps set them exactly.
    const foil = () =>
      new THREE.MeshPhysicalMaterial({
        color: "#ffffff",
        metalness: 1,
        roughness: 1,
        iridescence: 0,
        iridescenceIOR: 1.3,
        iridescenceThicknessRange: [240, 820],
        alphaTest: 0.5,
        envMapIntensity: 1.0,
        // The gloss laminate over the print.
        clearcoat: 0.75,
        clearcoatRoughness: 0.4,
      });
    return {
      front: foil(),
      back: foil(),
      strip: foil(),
      /**
       * The lid's back ply: the back film above the tear line. The strip is
       * modelled as the front film, so this draws its far side pushed back
       * by the films' gap (as the bottom crimp's two plies sit), or the back
       * sheet's top edge would show the front film's silver inside.
       */
      stripBack: (() => {
        const m = foil();
        m.side = THREE.BackSide;
        /** 1 while sealed; 0 once the tear is under way (the plies close up as the lid lifts). */
        const ply = { value: 1 };
        m.userData.ply = ply;
        m.onBeforeCompile = (shader) => {
          filmPatch(shader, true);
          shader.uniforms.uPly = ply;
          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nuniform float uPly;")
            .replace(
              "#include <begin_vertex>",
              // Sealed, the plies close up into the crimp, pressed together
              // there, and the torn edge reaches 0.4 mm below the front's so
              // they overlap the back sheet's top from any angle. Torn, they
              // lie together, or the curl shows the silver between them.
              `#include <begin_vertex>
  float lidV = (uv.y - ${(1 - PACK.lidHeight / PACK.height).toFixed(4)}) / ${(PACK.lidHeight / PACK.height).toFixed(4)};
  float crimpAt = ${((PACK.lidHeight - PACK.sealHeight) / PACK.lidHeight).toFixed(4)};
  float gap = mix(0.085, 0.012, smoothstep(crimpAt - 0.12, crimpAt + 0.06, lidV));
  transformed -= objectNormal * mix(0.012, gap, uPly);
  transformed.y -= uPly * 0.04 * (1.0 - smoothstep(0.0, 0.04, lidV));`,
            );
        };
        m.customProgramCacheKey = () => "pouch-strip-back-ply-film";
        return m;
      })(),
      /** Metallised inside of the film: matte silver-grey, seen through the mouth and on the torn lid. */
      inner: new THREE.MeshStandardMaterial({
        color: "#a9aeac",
        metalness: 0.85,
        roughness: 0.5,
        envMapIntensity: 0.7,
        alphaTest: 0.5,
        side: THREE.BackSide,
      }),
      edge: new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
      // Both sides: a pack turned to show its back still takes a press on its
      // lid (it spins, or a tap opens it, as on the body).
      hit: new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      glow: new THREE.MeshBasicMaterial({
        map: softSpot(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    };
  }, []);
  /**
   * The shadow of the lid in flight. It lies to the left of it and lower, so
   * it was still on the paper when the lid had left the window, and went out
   * with it in one frame. It thins out on the way instead: ever more of its
   * pixels are left out, and the shadow's own blur makes that one even grey.
   */
  const shade = useMemo(() => {
    const left = { value: 1 };
    const film = () => {
      const m = new THREE.MeshDepthMaterial();
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uShade = left;
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform float uShade;")
          .replace(
            "#include <logdepthbuf_fragment>",
            `if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= uShade) discard;
#include <logdepthbuf_fragment>`,
          );
      };
      m.customProgramCacheKey = () => "lid-shade";
      return m;
    };
    return { left, films: [film(), film(), film()] };
  }, []);
  useEffect(
    () => () => {
      mats.glow.map?.dispose();
      Object.values(mats).forEach((m) => m.dispose());
      shade.films.forEach((m) => m.dispose());
    },
    [mats, shade],
  );

  const sealSweep = useRef({ value: 0 });

  useEffect(() => {
    mats.front.onBeforeCompile = (shader) => {
      filmPatch(shader, false);
      // The wind in the picture: the lid's own sheet has only sky on it.
      Object.assign(shader.uniforms, printUniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${printShader()}`)
        .replace(
          "#include <map_fragment>",
          THREE.ShaderChunk.map_fragment.replace("vMapUv", "printAt( vMapUv )"),
        );
    };
    mats.front.customProgramCacheKey = () => "pouch-front-film-wind";
    mats.front.needsUpdate = true;
    mats.back.onBeforeCompile = (shader) => filmPatch(shader, true);
    mats.back.customProgramCacheKey = () => "pouch-back-film";
    // A single reflection travels along the pressed ribs in the direction
    // of the tear. It stays on the crimp, clear of the printed instruction.
    mats.strip.onBeforeCompile = (shader) => {
      filmPatch(shader, false);
      shader.uniforms.uSealSweep = sealSweep.current;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uSealSweep;")
        .replace(
          "#include <opaque_fragment>",
          `
#ifdef USE_MAP
  float crimp = smoothstep(${(1 - PACK.sealHeight / PACK.height).toFixed(3)}, 0.95, vMapUv.y);
  float distanceToLight = abs(vMapUv.x - 0.45 * (vMapUv.y - 0.965) - (2.25 * uSealSweep - 1.0));
  float sheen = 1.0 - smoothstep(0.0, 0.2, distanceToLight);
  float ridge = smoothstep(-0.16, 0.16, normal.x);
  outgoingLight += vec3(0.68, 0.84, 1.0) * crimp * sheen * sheen * (0.095 + 0.55 * ridge);
#endif
#include <opaque_fragment>`,
        );
    };
    mats.strip.customProgramCacheKey = () => "pouch-strip-film";
    mats.back.needsUpdate = true;
    mats.strip.needsUpdate = true;
    if (process.env.NODE_ENV !== "production")
      (window as unknown as { __packFilm?: unknown }).__packFilm = {
        u: filmUniforms,
        mats: [mats.front, mats.back, mats.strip, mats.stripBack],
      };
  }, [mats]);

  useEffect(() => {
    if (!textures) return;

    const sides: [THREE.MeshPhysicalMaterial, THREE.Texture, THREE.Texture, THREE.Texture][] = [
      [mats.front, textures.map, textures.surface, textures.film],
      [mats.strip, textures.map, textures.surface, textures.film],
      [mats.back, textures.backMap, textures.backSurface, textures.backFilm],
    ];
    for (const [m, map, surface, film] of sides) {
      m.map = map;
      m.roughnessMap = surface;
      m.metalnessMap = surface;
      m.iridescence = 1;
      m.iridescenceMap = film;
      m.iridescenceThicknessMap = film;
      m.alphaMap = textures.alpha;
      m.needsUpdate = true;
    }
    mats.inner.alphaMap = textures.alpha;
    mats.inner.needsUpdate = true;
    for (const m of shade.films) m.needsUpdate = true;
    // The lid is one sheet; its far side samples the back print mirrored, as
    // the back sheet does (its grid runs u the other way). The cut outline is
    // the sheet's own, so the alpha map stays as it is.
    const mirrored = [textures.backMap, textures.backSurface, textures.backFilm].map((t) => {
      const c = t.clone();
      c.repeat.x = -1;
      c.offset.x = 1;
      c.needsUpdate = true;
      return c;
    });
    const [bm, bs, bf] = mirrored;
    Object.assign(mats.stripBack, {
      map: bm,
      roughnessMap: bs,
      metalnessMap: bs,
      iridescence: 1,
      iridescenceMap: bf,
      iridescenceThicknessMap: bf,
      alphaMap: textures.alpha,
    });
    mats.stripBack.needsUpdate = true;
    invalidate();
    return () => mirrored.forEach((t) => t.dispose());
  }, [textures, mats, shade, invalidate]);

  useEffect(() => {
    for (const m of [mats.front, mats.back, mats.strip, mats.stripBack, mats.inner]) {
      m.envMap = env;
      m.needsUpdate = true;
    }
    invalidate();
  }, [env, mats, invalidate]);

  // The pouch fades as the cards leave it (rig.pouchOpacity), and a faded
  // material is a transparent one: another shader program for the front,
  // the back, the inside and the lid's two plies. Linked when the fade
  // began, the first three cost the opening a 50 ms frame (measured). Once
  // the sealed pack is at rest (the cards' loops exist by then), link them in
  // the background on hidden stand-ins: programs are shared by their key, so
  // the fade finds them ready. The stand-ins live as long as the pouch, so
  // their programs stay.
  // Linked is not ready: Metal builds a program's pipeline at its first draw,
  // and on a cold first visit the fade's three froze the opening for about
  // 300 ms (measured). So each stand-in is also drawn once, behind the
  // camera, apart from the others, while the pack is still sealed.
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  // The linking does not wait for the pack to rest: it runs in the
  // background from the moment the pouch has its prints, through the
  // entrance. Waiting for the loops, a pack opened as it landed (and on a
  // phone the loops come seconds later) linked all of these inside the
  // opening: three waits of a third to half a second each at a quarter of
  // this machine's speed. Only the draws below wait for the rest.
  const standIns = useRef<{ group: THREE.Group; linked: Promise<unknown> } | null>(null);
  useEffect(() => {
    if (!textures || !env) return;
    const group = new THREE.Group();
    const pairs: [THREE.MeshStandardMaterial, THREE.BufferGeometry][] = [
      [mats.front, geo.front.geo],
      [mats.back, geo.back.geo],
      [mats.inner, geo.front.geo],
      [mats.strip, geo.strip.geo],
      [mats.stripBack, geo.strip.geo],
    ];
    for (const [m, g] of pairs) {
      const c = m.clone();
      c.onBeforeCompile = m.onBeforeCompile;
      c.customProgramCacheKey = m.customProgramCacheKey;
      c.transparent = true;
      const ghost = new THREE.Mesh(g, c);
      ghost.frustumCulled = false;
      group.add(ghost);
    }
    // The programs are requested at once, and the lights are read from the
    // scene as they are: it has to count as visible for that moment.
    const shown = scene.visible;
    scene.visible = true;
    gl.compile(group, camera, scene);
    const linked = linksSettled(gl);
    scene.visible = shown;
    standIns.current = { group, linked };
    return () => {
      standIns.current = null;
      scene.remove(group);
      group.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
    };
  }, [textures, env, mats, geo, gl, camera, scene]);
  useEffect(() => {
    const made = standIns.current;
    if (!fan || !made) return;
    const ghosts = made.group;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const draw = (k: number) => {
      if (!alive || !rig.cardsInPack || k >= ghosts.children.length) {
        scene.remove(ghosts);
        return;
      }
      ghosts.children.forEach((ghost, i) => (ghost.visible = i === k));
      ghosts.position.set(0, 0, camera.position.z + 100);
      scene.add(ghosts);
      invalidate();
      timer = setTimeout(() => draw(k + 1), 250);
    };
    timer = setTimeout(() => {
      made.linked.then(() => draw(0));
    }, 1500);
    return () => {
      alive = false;
      clearTimeout(timer);
      scene.remove(ghosts);
    };
  }, [fan, textures, env, mats, geo, camera, scene, rig, invalidate]);

  useEffect(() => {
    rig.objects.pack = root.current;
    rig.objects.strip = stripGroup.current;
    return () => {
      rig.objects.pack = null;
      rig.objects.strip = null;
    };
  }, [rig]);

  // Everything the shape depended on last frame, to skip recomputing when idle.
  const last = useRef({ p: -1, hx: 0, hy: 0, hz: 0, mouth: -1, recoil: -1, edge: -1, over: 0 });
  /** The strip in a dragging hand (`TEAR.held`): how much it is held, and its free end's x behind the hand. */
  const free = useRef({ held: 0, x: 0, v: 0 });
  const baked = useRef(false);
  const flightStart = useRef(0);
  const centroid = useRef(new THREE.Vector3()).current;
  const flightOffset = useRef(new THREE.Vector3()).current;
  const flightRot = useRef(new THREE.Euler()).current;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = rig.tear;
    sealSweep.current.value = rig.preroll ? rig.entrance.g : 0;
    let moving = false;

    // Carry velocity through moves, release and a re-grab of a returning strip.
    moving = followTearHand(t.hand, t.handVelocity, t.handTarget, dt, TEAR.handFollow);
    // The tear front trails the hand along the seam.
    const p = clamp01((t.hand.x + W / 2 - TEAR.bite) / (W - TEAR.bite));
    // The seam sounds as it tears, under a hand or under the timeline; never on a reset.
    if (p !== t.progress && (t.holding || t.autoRun)) tearProgress(p);
    t.progress = p;
    const tearing = p > 0.002 && p < 0.998;
    const tension = smooth(p / 0.06) * smooth((1 - p) / 0.1);
    const ply = mats.stripBack.userData.ply as { value: number };
    const plyTarget = 1 - smooth(p / 0.08);
    if (ply.value !== plyTarget) {
      ply.value = plyTarget;
      moving = true;
    }
    const edgeLevel = Math.max(t.edge, 0.5 * tension);

    // A strip pulled by hand folds over after it, its free end a moment behind.
    // A tear that runs by itself keeps it standing.
    const f = free.current;
    const { over: fold, by, spring, damping, trail, most } = TEAR.held;
    const goesOn = (t.autoRun || p > 0.9) && f.held > 0.1;
    const grip = t.holding ? smooth(p / by) : goesOn ? 1 : 0;
    if (baked.current || (grip === 0 && f.held < 0.001)) {
      f.held = f.v = 0;
      f.x = t.hand.x;
    } else {
      f.held += (grip - f.held) * (1 - Math.exp(-12 * dt));
      f.v += ((t.hand.x - f.x) * spring * spring - 2 * damping * spring * f.v) * dt;
      f.x += f.v * dt;
      if (Math.abs(t.hand.x - f.x) > 1e-3 || Math.abs(f.v) > 1e-2) moving = true;
      else f.x = t.hand.x;
      if (Math.abs(grip - f.held) > 1e-3) moving = true;
    }
    const behind = ((f.x - t.hand.x) / Math.max(1.5, p * W)) * trail;
    const over = f.held * (fold + Math.max(-most, Math.min(most, behind)));

    const st: PouchState = {
      progress: p,
      hand: t.hand,
      mouth: t.mouth,
      recoil: t.recoil,
      edge: edgeLevel,
      over,
    };
    const l = last.current;
    // A put-away asks for the lid as it let go (see TearRig.relid).
    const relid = t.relid;
    t.relid = false;
    const changed =
      relid ||
      l.p !== p ||
      l.mouth !== t.mouth ||
      l.recoil !== t.recoil ||
      l.edge !== edgeLevel ||
      (tearing && l.over !== over) ||
      (tearing && (l.hx !== t.hand.x || l.hy !== t.hand.y || l.hz !== t.hand.z));
    if (changed) {
      const t0 = profile ? performance.now() : 0;
      deformSheet(geo.front, st);
      deformSheet(geo.back, st);
      updateSheetEdge(geo.frontEdge, geo.front, st);
      updateSheetEdge(geo.backEdge, geo.back, st);
      if ((p < 0.999 || relid) && baked.current) {
        // Replay: the lid is back on the pouch, under the grid's generous bound
        // again (the bake fitted the bound to the lid in flight). Without it the
        // raycaster skips the lid on the pack, so an edge-on lid ignores presses.
        // A put-away's lid is drawn again first, from where its hand now is.
        baked.current = false;
        stripGroup.current?.position.set(0, 0, 0);
        stripGroup.current?.rotation.set(0, 0, 0);
        geo.strip.geo.boundingSphere?.set(ORIGIN, PACK.height);
      }
      if (!baked.current) {
        deformStrip(geo.strip, st);
        if (p >= 0.999) {
          // Separated: from here the lid is one rigid piece in flight.
          bakeStrip(geo.strip, centroid);
          baked.current = true;
          // A slow frame may separate the ribbon after the flight clock starts.
          // Begin from the actual separation pose, never partway down the path.
          // A put-away's lid flies the whole path back, from its far end.
          flightStart.current = relid || rig.resealing ? 0 : t.flight;
        }
      }
      updateStripEdge(geo.stripEdge, geo.strip, st, baked.current);
      if (profile) profile.record(performance.now() - t0);
      Object.assign(l, {
        p,
        hx: t.hand.x,
        hy: t.hand.y,
        hz: t.hand.z,
        mouth: t.mouth,
        recoil: t.recoil,
        edge: edgeLevel,
        over,
      });
    }

    const sg = stripGroup.current;
    if (sg) {
      if (baked.current) {
        const flight = clamp01(
          (t.flight - flightStart.current) / Math.max(1e-4, 1 - flightStart.current),
        );
        flightPose(flight, flightOffset, flightRot);
        sg.position.copy(centroid).add(flightOffset);
        sg.rotation.copy(flightRot);
        sg.visible = t.flight < 1;
        shade.left.value = 1 - smooth((flight - 0.3) / 0.5);
      } else {
        sg.visible = true;
        shade.left.value = 1;
      }
    }

    // The glow at the breaking edge: a small, narrow highlight, never a flash.
    if (glow.current) {
      const g = glow.current;
      const level = Math.max(t.edge, 0.35 * tension);
      mats.glow.opacity = 0.7 * level;
      g.visible = level > 0.01 && p > 0.002 && !baked.current;
      g.position.set(-W / 2 + p * W, tearY + 0.1, 0.45);
    }

    // The empty wrapper slides down off the stack, then tips away.
    const wg = withdrawGroup.current;
    if (wg) {
      const w = rig.withdraw;
      const tip = smooth((w - 0.5) / 0.5);
      // A pack sized by the window's width (a narrow window, a tablet held upright)
      // is small against the frame: it drops further, so it has always left the
      // frame by w = 1, where it is hidden. 17.2 = the drop at w = 1, pack cm.
      const reach = Math.max(1, (8.2 / Math.max(0.1, rig.pack.s) + tearY) / 17.2);
      wg.position.set(0.4 * tip, -(2.2 * w + 15 * w * w) * reach, -0.4 * tip);
      wg.rotation.set(0.5 * tip, 0, 0.29 * tip);
      // An unbroken lid rides with the wrapper (a put-away brings them back
      // together); at rest and through a tear this is the identity.
      if (sg && !baked.current) {
        sg.position.copy(wg.position);
        sg.rotation.copy(wg.rotation);
      }
    }
    // The studio reflection's rotation (the opening scene turns it with the view).
    for (const m of [mats.front, mats.back, mats.strip, mats.stripBack]) {
      if (m.envMapRotation.y !== rig.envSpin) {
        m.envMapRotation.set(0, rig.envSpin, 0);
        moving = true;
      }
    }
    // The whole pack fades as one object, the lid with it. The teeth stay cut
    // at half the print's alpha at any opacity, so a fade never pops at 50%
    // (alphaTest stays above 0, so no program changes).
    const o = rig.pouchOpacity;
    if (root.current) root.current.visible = o > 0;
    for (const m of [mats.front, mats.back, mats.inner, mats.strip, mats.stripBack]) {
      if (m.opacity !== o) {
        m.opacity = o;
        m.alphaTest = 0.5 * Math.max(o, 0.02);
        m.transparent = o < 1;
        m.needsUpdate = m.transparent !== m.userData.wasTransparent;
        m.userData.wasTransparent = m.transparent;
      }
    }

    if (moving) invalidate();
  });

  const hitY = H / 2 - PACK.lidHeight / 2;

  return (
    <>
      <group ref={root}>
        <group ref={withdrawGroup}>
          {/* A spin needs the sealed silhouette, never a triangle or UV.
              A thin box catches both faces and the edge during a turn.
              The separate tear plane sits closer on a front-facing pack. */}
          <mesh
            visible={false}
            material={mats.hit}
            onPointerDown={onBodyDown}
            onPointerLeave={onBodyLeave}
            onPointerMove={onBodyMove}
            onPointerUp={onBodyUp}
            onPointerCancel={onBodyCancel}
          >
            <boxGeometry args={[W + slack, H + slack, 0.6]} />
          </mesh>
          <mesh geometry={geo.front.geo} material={mats.front} castShadow receiveShadow />
          <mesh geometry={geo.front.geo} material={mats.inner} receiveShadow />
          <mesh geometry={geo.back.geo} material={mats.back} castShadow receiveShadow />
          <mesh geometry={geo.back.geo} material={mats.inner} receiveShadow />
          <mesh geometry={geo.frontEdge.geo} material={mats.edge} renderOrder={2} />
          <mesh geometry={geo.backEdge.geo} material={mats.edge} renderOrder={2} />
        </group>
        <group ref={stripGroup}>
          {[mats.strip, mats.inner, mats.stripBack].map((film, i) => (
            <mesh
              key={film.uuid}
              geometry={geo.strip.geo}
              material={film}
              customDepthMaterial={shade.films[i]}
              castShadow={i === 0}
              receiveShadow
            />
          ))}
          <mesh geometry={geo.stripEdge.geo} material={mats.edge} renderOrder={2} />
        </group>
        {/* Generous invisible hit target over the lid. */}
        <mesh
          visible={false}
          material={mats.hit}
          position={[0, hitY - 0.15, 0.5]}
          onPointerDown={onStripDown}
          onPointerMove={onStripMove}
          onPointerUp={onStripUp}
          onPointerCancel={onStripCancel}
          onPointerLeave={onStripLeave}
        >
          <planeGeometry args={[W * 1.15, PACK.lidHeight + 1.0]} />
        </mesh>
        <mesh ref={glow} material={mats.glow} renderOrder={3}>
          <planeGeometry args={[0.7, 0.12]} />
        </mesh>
      </group>
    </>
  );
}
