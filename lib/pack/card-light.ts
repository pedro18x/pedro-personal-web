/**
 * The light on a card answers its facing (FORM in tunables.ts). The scene's
 * own lighting barely does: the room's ambient carries nearly all of the
 * paper's brightness, the tone curve flattens what is left of it near white,
 * and the art is unlit. So each face takes its shade from one more term,
 * applied after the tone curve: what a lamp close by, along the key light,
 * gives each point of the face, as a share of what it would give that point
 * facing the camera. 1 for a card that faces the camera, wherever it is and
 * whatever its size; below 1 where a turned card tips away; never above.
 *
 * A patch on the materials' shaders, shared so every patched material of a
 * kind is still one program. The patch only edits the strings three
 * hands it.
 */
import { cardsCast, cardsOver, overShader } from "./cast";
import { LIGHT } from "./key-light";
import { leafShader, leafSpot, leafUniforms } from "./leaves";
import { CAST, FORM, LEAVES } from "./tunables";

export { LIGHT };

/**
 * How lit a point of a card is: its face's outward normal (nx, ny, nz), and
 * where it lies from the card's middle (ox, oy, oz), both in world space,
 * on a card drawn at `scale`. The shader's own arithmetic, for what takes a
 * card's shade from outside (the kite).
 */
export function formAt(
  nx: number,
  ny: number,
  nz: number,
  ox: number,
  oy: number,
  oz: number,
  scale = 1,
  strength = FORM.strength,
): number {
  const n = Math.hypot(nx, ny, nz) || 1;
  const reach = FORM.lamp * scale;
  // From the point to the lamp.
  const lx = LIGHT[0] * reach - ox;
  const ly = LIGHT[1] * reach - oy;
  const lz = LIGHT[2] * reach - oz;
  const lit = Math.min(1, Math.max(0, (nx * lx + ny * ly + nz * lz) / n) / Math.max(lz, 1e-4));
  const form = FORM.floor + (1 - FORM.floor) * lit ** FORM.keen;
  return 1 + (form - 1) * strength;
}

/** How much of the shade shows, shared by every card's materials (a uniform). */
export const cardLight = { value: FORM.strength };

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

const f = (n: number): string => n.toFixed(6);

/**
 * Shades a material's surface point by point. For a card's faces: their
 * normals turn with the card and with its bend. `self` is the card's place in
 * the set: the others lay their shade on it (cast.ts), never the card itself.
 */
export function lightByFacing(shader: Shader, self: number, shine = { value: -2 }): void {
  shader.uniforms.uCast = cardsCast.uCast;
  shader.uniforms.uCastSolid = cardsCast.uCastSolid;
  shader.uniforms.uCardsOver = cardsOver;
  shader.uniforms.uCardSelf = { value: self };
  shader.uniforms.uShine = shine;
  shader.uniforms.uCardLight = cardLight;
  Object.assign(shader.uniforms, leafUniforms);
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nvarying vec3 vCardNormal;\nvarying vec3 vCardLamp;\nvarying vec2 vSetCoord;\nvarying vec3 vLeafSpot;\nvarying vec3 vCardWorld;\nuniform vec3 uLeafStage;",
    )
    .replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvSetCoord = gl_Position.xy / gl_Position.w;",
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vCardNormal = mat3( modelMatrix ) * normal;
      // From this point to the card's lamp: along the key light from the card's middle.
      vCardLamp = vec3( ${LIGHT.map(f).join(", ")} ) * ( ${f(FORM.lamp)} * length( modelMatrix[ 0 ].xyz ) )
        - mat3( modelMatrix ) * transformed;
      // Under the palm like the stage behind; a card held up to be read is clear of it.
      vec3 leafWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      vCardWorld = leafWorld;
      vLeafSpot = vec3( ${leafSpot("leafWorld")}, 1.0 - smoothstep( ${f(LEAVES.clear.from)}, ${f(LEAVES.clear.to)}, leafWorld.z ) );`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      "#include <common>\nvarying vec3 vCardNormal;\nvarying vec3 vCardLamp;\nuniform float uCardLight;\nvarying vec2 vSetCoord;\nuniform float uShine;\nvarying vec3 vLeafSpot;\nvarying vec3 vCardWorld;\nuniform float uCardSelf;\nuniform float uCardsOver;" +
        leafShader() +
        overShader(),
    )
    .replace(
      "#include <tonemapping_fragment>",
      `#include <tonemapping_fragment>
      {
        float cardLit = min( max( dot( normalize( vCardNormal ), vCardLamp ), 0.0 ) / max( vCardLamp.z, 1e-4 ), 1.0 );
        float cardForm = mix( ${f(FORM.floor)}, 1.0, pow( cardLit, ${f(FORM.keen)} ) );
        gl_FragColor.rgb *= mix( 1.0, cardForm, uCardLight );
        if ( vLeafSpot.z > 0.0 ) gl_FragColor.rgb *= 1.0 - ${f(LEAVES.onCards)} * vLeafSpot.z * leafShade( vLeafSpot.xy );
        if ( uCardsOver > 0.0 ) gl_FragColor.rgb *= 1.0 - ${f(CAST.over.dark)} * uCardsOver * cardsShade( vCardWorld, uCardSelf );
        if (uShine > -1.6 && uShine < 1.6) {
          float d = vSetCoord.x - 0.28 * vSetCoord.y - uShine;
          float band = 1.0 - smoothstep(0.0, 0.24, abs(d));
          vec3 foil = 0.56 + 0.44 * cos(22.0 * d + vec3(0.,2.,4.));
          float glint = 0.18 * (1.0 - smoothstep(0.0, 0.025, abs(d)));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, foil, 0.32 * band) + glint;
        }
      }`,
    );
}

/**
 * Shades a material by one value, set from outside each frame. For what
 * rides a card and takes that card's shade whole (the kite over the reverse).
 */
export function lightByValue(shader: Shader, form: { value: number }): void {
  shader.uniforms.uCardForm = form;
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uCardForm;")
    .replace(
      "#include <tonemapping_fragment>",
      "#include <tonemapping_fragment>\ngl_FragColor.rgb *= uCardForm;",
    );
}
