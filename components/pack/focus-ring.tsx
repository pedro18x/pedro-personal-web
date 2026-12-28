import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CARD } from "@/lib/pack/tunables";

let shared: THREE.ShaderMaterial | undefined;

/** With the system's own colours the ring takes theirs, like every other one. */
export function ringColor() {
  const root = document.documentElement;
  if (!matchMedia("(forced-colors: active)").matches)
    return getComputedStyle(root).getPropertyValue("--ring").trim();
  const swatch = root.appendChild(document.createElement("i"));
  swatch.style.cssText = "display:none;color:Highlight;forced-color-adjust:none";
  const { color } = getComputedStyle(swatch);
  swatch.remove();
  return color;
}

/**
 * The site's focus ring (globals.css: 2px wide, 2px clear of its control), so
 * many px off the card's outline at any size or tilt. Made when a key first
 * asks for it, and kept: one small program for the five cards.
 */
const ringMaterial = () =>
  (shared ??= new THREE.ShaderMaterial({
    uniforms: {
      uHeight: { value: 1 },
      uColor: { value: new THREE.Color(ringColor()) },
    },
    vertexShader: /* glsl */ `
      uniform float uHeight;
      varying float vClear;
      void main() {
        // The edge's points come in pairs, one on each face: here they are the ring's two sides.
        float side = float( gl_VertexID % 2 );
        vec3 rim = position + vec3( 0.0, 0.0, ( 0.5 - side ) * ${CARD.thickness.toFixed(4)} );
        vec4 at = modelViewMatrix * vec4( rim, 1.0 );
        float px = -2.0 * at.z / ( projectionMatrix[1][1] * uHeight );
        vClear = mix( 1.0, 5.0, side );
        at.xyz += normalize( normalMatrix * normal ) * vClear * px;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vClear;
      void main() {
        float ink = clamp( ( 1.0 - abs( vClear - 3.0 ) ) / fwidth( vClear ) + 0.5, 0.0, 1.0 );
        gl_FragColor = vec4( uColor, ink );
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }));

/** Round one card, on its own edge: it leans, turns and bends with it. */
export function FocusRing({ edge }: { edge: THREE.BufferGeometry }) {
  const material = ringMaterial();
  material.uniforms.uHeight.value = useThree((s) => s.size.height);
  // After every card, so the depth alone says what lies over it.
  return <mesh geometry={edge} material={material} renderOrder={3} raycast={() => null} />;
}
