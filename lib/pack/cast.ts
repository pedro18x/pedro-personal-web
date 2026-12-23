/**
 * The shadows the cards cast on the stage, worked out for each pixel from
 * where the cards are instead of read from a shadow map. The key light is a
 * lamp with a size: from a point of the stage, a card hides a share of it,
 * and the closer the card is to the stage the sharper that share's edge. So a
 * card in the hand has a crisp shadow, a card held up to the camera a broad
 * soft one, and a tilted card one that softens along its length, all from one
 * formula, at any resolution. (The map's blur spread twelve samples over
 * sixty texels at its widest: the open card stood on a flight of grey steps,
 * large ones on a phone, whose map is smaller.)
 *
 * The room's own light is the second term: what stands close to a wall keeps
 * some of it off, on every side. It is what lifts a paper-white card from a
 * paper-white stage.
 *
 * The pack is not a rectangle and changes shape as it tears: while any of it
 * shows, the stage keeps the shadow map (`uCastMix`).
 */
import { LIGHT } from "./key-light";
import { leafShader, leafSpot, leafUniforms } from "./leaves";
import { SET_SIZE } from "../cards";
import { CARD, CAST } from "./tunables";

const f = (n: number): string => n.toFixed(6);

export interface CastUniforms {
  /** World to each card's own space, its scale included. Column-major 4 × 4, one after another. */
  uCast: { value: Float32Array };
  /** How solid each card is, 0 to 1; 0 casts nothing. */
  uCastSolid: { value: Float32Array };
  /** 0 the shadow map, 1 the cards' own shadows. */
  uCastMix: { value: number };
  /** 1 while the cards lie edge to edge: their shares add up instead of overlapping. */
  uCastAbut: { value: number };
}

export const castUniforms = (count: number): CastUniforms => ({
  uCast: { value: new Float32Array(16 * count) },
  uCastSolid: { value: new Float32Array(count) },
  uCastMix: { value: 0 },
  uCastAbut: { value: 0 },
});

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

const SHARE = /* glsl */ `
  // The normal distribution's running total, close enough and smooth.
  vec2 castUnder( vec2 x ) {
    return 0.5 + 0.5 * sign( x ) * sqrt( 1.0 - exp( -0.63662 * x * x ) );
  }

  // The share of a soft round light hidden by a card, seen along \`ray\`
  // from a point \`at\` (both in the card's space) with the edge \`soft\`
  // wide for each unit of distance.
  float castShare( vec3 at, vec3 ray, float soft, float least, out float away ) {
    float across = abs( ray.z ) < 1e-3 ? 1e-3 : ray.z;
    away = -at.z / across;
    if ( away <= 0.0 ) return 0.0;
    vec2 slope = ray.xy / across;
    vec2 hit = at.xy + away * ray.xy;
    // The edge's width on the card, wider along the way the light grazes it.
    vec2 edge = ( least + soft * away ) * length( ray ) * sqrt( 1.0 + slope * slope );
    vec2 half2 = vec2( ${f(CARD.width / 2)}, ${f(CARD.height / 2)} );
    vec2 part = castUnder( ( hit + half2 ) / edge ) - castUnder( ( hit - half2 ) / edge );
    vec2 q = abs( hit ) - half2 + ${f(CARD.cornerRadius)};
    float out2 = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - ${f(CARD.cornerRadius)};
    return min( part.x * part.y, castUnder( vec2( -out2 / max( edge.x, edge.y ) ) ).x );
  }
`;

/**
 * The cards' places this frame, shared by the stage and by every card's own
 * faces. The stage writes them just before it is drawn (scene.tsx, Wall).
 */
export const cardsCast = castUniforms(SET_SIZE);
/** How much of the shade the cards lay on each other shows, 0 to 1. */
export const cardsOver = { value: 0 };

/**
 * GLSL: `cardsShade( world, self )`, how much of the key light the other cards
 * keep off a point of card `self`. In the hand the cards lie a third of a
 * millimetre apart, which would throw no shade at all; they are shaded as if
 * held a little apart (`CAST.over.gap`), the way a real hand of cards is.
 */
export const overShader = (): string => /* glsl */ `
  uniform mat4 uCast[ ${SET_SIZE} ];
  uniform float uCastSolid[ ${SET_SIZE} ];
  ${SHARE}
  float cardsShade( vec3 world, float self ) {
    const vec3 toKey = vec3( ${LIGHT.map(f).join(", ")} );
    float open = 1.0;
    for ( int i = 0; i < ${SET_SIZE}; i ++ ) {
      float solid = uCastSolid[ i ];
      if ( solid <= 0.0 || abs( float( i ) - self ) < 0.5 ) continue;
      vec3 at = ( uCast[ i ] * vec4( world, 1.0 ) ).xyz;
      vec3 ray = mat3( uCast[ i ] ) * toKey;
      float over = -at.z / ( abs( ray.z ) < 1e-3 ? 1e-3 : ray.z );
      if ( over <= 0.0 ) continue;
      at -= ray * max( ${f(CAST.over.gap)} - over, 0.0 );
      float away;
      float share = castShare( at, ray, ${f(CAST.over.soft)}, ${f(CAST.over.least)}, away );
      // The room's light comes in under a card held well clear.
      open *= 1.0 - solid * smoothstep( 0.0, 0.02, over ) * exp( -${f(CAST.over.fill)} * over ) * share;
    }
    // Deep under a card the paper around it still sends light back.
    float shade = 1.0 - open;
    return shade * ( 1.0 - ${f(CAST.over.bounce)} * shade );
  }`;

/** Adds the cards' own shadows to three's ShadowMaterial. */
export function castOnStage(shader: Shader, uniforms: CastUniforms, count: number): void {
  Object.assign(shader.uniforms, uniforms, leafUniforms);
  shader.vertexShader = shader.vertexShader
    .replace("void main() {", "varying vec3 vStage;\nvoid main() {")
    .replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvStage = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "void main() {",
      `varying vec3 vStage;
      ${leafShader()}
      uniform mat4 uCast[ ${count} ];
      uniform float uCastSolid[ ${count} ];
      uniform float uCastMix;
      uniform float uCastAbut;

      ${SHARE}
      vec2 castShade() {
        const vec3 toKey = vec3( ${LIGHT.map(f).join(", ")} );
        float open = 1.0;
        float sum = 0.0;
        float room = 1.0;
        for ( int i = 0; i < ${count}; i ++ ) {
          float solid = uCastSolid[ i ];
          if ( solid <= 0.0 ) continue;
          vec3 at = ( uCast[ i ] * vec4( vStage, 1.0 ) ).xyz;
          float away;
          float key = solid * castShare( at, mat3( uCast[ i ] ) * toKey, ${f(CAST.lamp)}, ${f(CAST.least)}, away );
          open *= 1.0 - key;
          sum += key;
          float near = solid * castShare( at, mat3( uCast[ i ] )[ 2 ], ${f(CAST.roomSpread)}, ${f(CAST.roomLeast)}, away );
          room *= 1.0 - near / ( 1.0 + away * away * ${f(1 / CAST.roomReach ** 2)} );
        }
        return vec2( mix( 1.0 - open, min( sum, 1.0 ), uCastAbut ), 1.0 - room );
      }

      void main() {`,
    )
    .replace(
      "gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );",
      `float shade = 0.0;
      if ( uCastMix < 1.0 ) shade += ( 1.0 - uCastMix ) * ( 1.0 - getShadowMask() );
      float roomShade = 0.0;
      if ( uCastMix > 0.0 ) {
        vec2 own = castShade();
        shade += uCastMix * own.x;
        roomShade = uCastMix * own.y;
      }
      // The leaves stand in the same sun: where the pack has it already, they take nothing more.
      vec2 spot = ${leafSpot("vStage")};
      float leaf = leafShade( spot ) * ( 1.0 - shade );
      // A phone's status line is plain paper: the shade is gone where they meet.
      if ( uLeafStage.x < uLeafStage.y ) leaf *= 1.0 - smoothstep( 0.84, 0.995, spot.y );
      shade += leaf;
      float stageShade = 1.0 - ( 1.0 - opacity * shade ) * ( 1.0 - ${f(CAST.room)} * roomShade );
      // Half a level of noise: a wide soft edge is only thirty levels of grey.
      float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
      // Where a leaf's edge lets part of the sun by, the light is warm; behind the leaf it is the sky's.
      vec3 tint = mix( color, vec3( 0.42, 0.2, 0.02 ), 1.6 * leaf * ( 1.0 - leaf ) );
      gl_FragColor = vec4( tint, max( 0.0, stageShade + step( 0.001, stageShade ) * grain / 255.0 ) );`,
    );
}
