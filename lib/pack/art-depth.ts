/**
 * Depth in the cards' pictures. Each picture keeps every line and colour it
 * has, and gets a map of how far away each part of it is (public/art/
 * depth.webp: the five side by side, in collector order, white near and black
 * far). A card that turns then shows its picture the way a window shows a
 * room: what stands near slides over what stands behind, the sea behind the
 * window frame, the back rows behind the front one.
 *
 * The person in the picture is what the card turns about (`focus`), so they
 * hold still. Toward the picture's own edge the slide dies away: past it there is
 * nothing to show.
 */
import gsap from "gsap";
import * as THREE from "three";
import { SET_SIZE, type CardId } from "@/lib/cards";
import { CARD, DEPTH } from "./tunables";

/** Everything at one distance until the map has loaded, which moves nothing. */
const flat = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
flat.needsUpdate = true;

/** Shared by every card's picture. */
const map: { value: THREE.Texture } = { value: flat };
const reach = { value: new THREE.Vector2(0, 0) };

/** `draw` asks for a frame: a card may already be in view, and its depth grows in rather than jumps. */
export function setArtDepth(
  image: HTMLImageElement,
  gl: THREE.WebGLRenderer,
  draw: () => void,
): THREE.Texture {
  const t = new THREE.Texture(image);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  gl.initTexture(t);
  map.value = t;
  const { turn, tip } = DEPTH.reach;
  gsap.to(reach.value, { x: turn, y: tip, duration: 0.6, ease: "power2.inOut", onUpdate: draw });
  return t;
}

export function clearArtDepth(t: THREE.Texture): void {
  t.dispose();
  if (map.value !== t) return;
  gsap.killTweensOf(reach.value);
  map.value = flat;
  reach.value.set(0, 0);
}

/** One card's own part of it. */
export interface ArtView {
  /** From the art's texture coordinates to the picture's own, 0 to 1: scale, then offset. */
  slice: { value: THREE.Vector2 };
  /** Which picture of the strip, and the depth that holds still. */
  scene: { value: THREE.Vector2 };
  /** Picture widths and heights in one cm of the card. */
  span: { value: THREE.Vector2 };
}

export function artView(index: number, id: CardId): ArtView {
  return {
    slice: { value: new THREE.Vector2(1, 0) },
    scene: { value: new THREE.Vector2(index, DEPTH.focus[id]) },
    span: { value: new THREE.Vector2(1 / CARD.width, 1 / CARD.height) },
  };
}

/** The picture as laid on the card: how many of it the whole card would hold, across and down. */
export function layArt(view: ArtView, repeat: THREE.Vector2): void {
  view.span.value.set(repeat.x / CARD.width, repeat.y / CARD.height);
}

/** The picture is on its own texture, or on the shared strip, where it is panel `index`. */
export function showSlice(view: ArtView, index: number, strip: boolean): void {
  view.slice.value.set(strip ? SET_SIZE : 1, strip ? index : 0);
}

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

const f = (n: number): string => n.toFixed(6);

export function seeInto(shader: Shader, view: ArtView): void {
  shader.uniforms.uArtDepth = map;
  shader.uniforms.uArtReach = reach;
  shader.uniforms.uArtSlice = view.slice;
  shader.uniforms.uArtScene = view.scene;
  shader.uniforms.uArtSpan = view.span;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vArtLook;")
    .replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      // From this point to the eye, in the card's own directions.
      vArtLook = ( cameraPosition - ( modelMatrix * vec4( transformed, 1.0 ) ).xyz ) * mat3( modelMatrix );`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
      varying vec3 vArtLook;
      uniform sampler2D uArtDepth;
      uniform vec2 uArtReach;
      uniform vec2 uArtSlice;
      uniform vec2 uArtScene;
      uniform vec2 uArtSpan;
      float artDepth( vec2 p ) {
        return texture2D( uArtDepth, vec2( ( uArtScene.x + clamp( p.x, 0.003, 0.997 ) ) / ${f(SET_SIZE)}, p.y ) ).r;
      }
      vec2 seenIn( vec2 at ) {
        if ( uArtReach.x == 0.0 ) return at;
        // Each way dies away toward the edges it would run past, so an upright line stays straight.
        vec2 rim = smoothstep( vec2( 0.0 ), vec2( ${f(DEPTH.rim)} ), min( at, 1.0 - at ) );
        // How far the picture slides from its nearest part to its furthest.
        vec2 look = normalize( vArtLook ).xy;
        look *= min( 1.0, ${f(DEPTH.widest)} / max( length( look ), 1e-4 ) );
        vec2 slide = -look * uArtSpan * uArtReach * rim;
        // The depth at which the line of sight meets the picture. The map never falls away faster
        // than the line does, so there is one such place, and halving finds it.
        float level = 0.5;
        float part = 0.25;
        for ( int i = 0; i < ${DEPTH.halvings}; i ++ ) {
          level += artDepth( at + slide * ( uArtScene.y - level ) ) > level ? part : -part;
          part *= 0.5;
        }
        return at + slide * ( uArtScene.y - level );
      }`,
    )
    .replace(
      "#include <map_fragment>",
      `vec2 artAt = seenIn( vec2( vMapUv.x * uArtSlice.x - uArtSlice.y, vMapUv.y ) );
      artAt.x = ( clamp( artAt.x, 0.001, 0.999 ) + uArtSlice.y ) / uArtSlice.x;
      ${THREE.ShaderChunk.map_fragment.replace(
        "texture2D( map, vMapUv )",
        // The slide breaks off at an outline; the picture's sharpness must not follow it.
        "textureGrad( map, artAt, dFdx( vMapUv ), dFdy( vMapUv ) )",
      )}`,
    );
}
