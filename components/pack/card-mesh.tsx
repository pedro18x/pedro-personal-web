"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { SET_SIZE, type Card } from "@/lib/cards";
import { artView, layArt, seeInto, showSlice, type ArtView } from "@/lib/pack/art-depth";
import type { CardBody } from "@/lib/pack/card-geometry";
import { lightByFacing } from "@/lib/pack/card-light";
import { coastShader, coastUniforms, tileCorner } from "@/lib/pack/coast-wind";
import type { PrintDetail } from "@/lib/pack/illustrations";
import { portraitCoast } from "@/lib/pack/layout";
import type { Rig } from "@/lib/pack/rig";
import { standIn } from "@/lib/pack/stand-in";
import { artWindow, headings, layoutOf } from "@/lib/pack/textures";
import { CARD, TIMING } from "@/lib/pack/tunables";
import { WorkMonitor } from "./work-monitor";
import { PrintedDetail } from "./printed-detail";
import { CoastKite } from "./coast-kite";
import { FocusRing } from "./focus-ring";
import { Kite, kitePrint, kiteShade } from "./kite";
import { CalendarSlide } from "./calendar-slide";
import type { CardTextures } from "./textures-hook";

interface CardMeshProps {
  index: number;
  interactive: boolean;
  card: Card;
  rig: Rig;
  textures: CardTextures | null;
  landscape?: THREE.Texture;
  /** 1 shows the earlier half year on the On GitHub reverse. */
  backRange: 0 | 1;
  detail: PrintDetail | null;
  reducedMotion: boolean;
  /** The text list hides the stage. */
  covered: boolean;
  /** The artwork is paused. */
  paused: boolean;
  /** A studio of this card's own (the Special Rare's sweep); null keeps the scene's. */
  env: THREE.Texture | null;
  /** This card's own body: it bends as the card turns (lib/pack/flex.ts). */
  body: CardBody;
  /** A flat face, for the hidden meshes that only hold shader programs. */
  flat: THREE.BufferGeometry;
  onPointerDown: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onPointerMove: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onPointerUp: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onPointerCancel: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onPointerLeave: (i: number, e: ThreeEvent<PointerEvent>) => void;
  /**
   * The open card: drawn after the other cards. While see-through (a step
   * between open cards fades both), depth order alone decided which covered
   * which, and it flipped mid-move as the two passed on one path: the card
   * stepping in now lays over the one stepping out from the first frame.
   */
  onTop: boolean;
  /** Its button has the keyboard's focus. */
  focused: boolean;
}

/**
 * Finishes. Masks (drawn in lib/pack/textures.ts) confine each effect: the
 * metallic border, the foil window, the etched pattern. The reverse is quiet
 * paper on every rarity. Everything here reads under the studio environment.
 */
/**
 * A card face's own shader work, on top of three's: its shade follows its
 * facing (lib/pack/card-light.ts), and a printed face samples its canvas
 * half a mip level sharper. In the hand a card is drawn at about 2.5x below
 * its texture's size on every screen (the canvas scales with the pixel
 * ratio), and the mip that picks blurred its small type into grey; a little
 * sharper reads, and the paper is plain enough not to shimmer.
 *
 * The wind of the picture the five backs make (lib/pack/coast-wind.ts) is in
 * the same program, asleep on every face but those (`tile`).
 *
 * The key names the patch: materials that share it share a program, and a
 * clone has to be given it again (three copies neither hook).
 */
function finishFace(
  m: THREE.Material,
  index: number,
  sharp: boolean,
  shine?: Rig["shine"],
  tile = NO_TILE,
): void {
  m.onBeforeCompile = (shader) => {
    lightByFacing(shader, index, shine);
    if (!sharp) return;
    Object.assign(shader.uniforms, coastUniforms, { uCoastTile: tile });
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `${coastShader()}\nvoid main() {`)
      .replace(
        "#include <map_fragment>",
        THREE.ShaderChunk.map_fragment.replace(
          "vec4 sampledDiffuseColor = texture2D( map, vMapUv );",
          `vec4 sampledDiffuseColor = texture2D( map, coastAt( vMapUv ), -0.5 );
	sampledDiffuseColor.rgb = coastLight( sampledDiffuseColor.rgb, vMapUv );`,
        ),
      );
  };
  m.customProgramCacheKey = () => (sharp ? "card-face-sharp" : "card-face");
}

/** A face that is no part of the coast: its strip index is below 0. */
const NO_TILE = { value: new THREE.Vector3(0, 0, -1) };
const corner = new THREE.Vector2();

/**
 * A film too thin to see, on the fronts that have none: with it, and with a
 * stand-in in every slot, the five fronts are one shader program where each
 * rarity used to be its own. A first visit builds every program from
 * nothing, and these are the heavy ones (about a quarter of a second each
 * on this machine, several times that on a phone).
 */
const NO_FILM = 1e-4;

function frontMaterial(card: Card, index: number, shine: Rig["shine"]): THREE.MeshPhysicalMaterial {
  const { print, mask } = standIn();
  const m = new THREE.MeshPhysicalMaterial({
    color: "#e9ebe3",
    roughness: 1, // roughness comes from the mask
    metalness: 1, // metalness comes from the mask
    envMapIntensity: 0.5,
    transparent: true,
    alphaTest: 0.02,
    map: print,
    metalnessMap: mask,
    roughnessMap: mask,
    // Every front has every slot; the masks a card does not draw stay white
    // (a flat bump, a whole clearcoat) and change nothing.
    bumpMap: mask,
    clearcoatMap: mask,
    iridescenceMap: mask,
    iridescence: NO_FILM,
  });
  switch (card.rarity) {
    case "uncommon":
      // Silver-sage frame: a proper metal, reflecting the studio streaks.
      m.envMapIntensity = 1.3;
      m.clearcoat = 0.3;
      m.clearcoatRoughness = 0.3;
      break;
    case "rare":
      m.envMapIntensity = 0.8;
      m.clearcoat = 0.3;
      m.clearcoatRoughness = 0.35;
      m.iridescence = 1; // masked to the art window
      m.iridescenceIOR = 1.3;
      m.iridescenceThicknessRange = [180, 620];
      break;
    case "ultra":
      m.envMapIntensity = 0.9;
      m.clearcoat = 0.4;
      m.clearcoatRoughness = 0.3;
      m.iridescence = 0.8;
      m.iridescenceIOR = 1.35;
      m.iridescenceThicknessRange = [140, 720];
      m.bumpScale = 0.0025;
      break;
    case "special":
      // The Special Rare's front is ink, paper and one metallic edge: the
      // spectral film is the laminate's job, masked to the art. The clearcoat
      // is confined to the edge band by its map; the bump carries the bevel.
      m.envMapIntensity = 0.9;
      m.clearcoat = 0.7;
      m.clearcoatRoughness = 0.12;
      m.bumpScale = 0.006;
      break;
    default:
      m.clearcoat = 0.05;
      m.clearcoatRoughness = 0.65;
  }
  finishFace(m, index, true, shine);
  return m;
}

/**
 * The art plane: the video is always unlit so it never blows out. Holographic
 * cards get a thin foil laminate on top of it (see foilMaterial).
 */
function artMaterial(index: number, shine: Rig["shine"], view: ArtView): THREE.MeshBasicMaterial {
  const { print, mask } = standIn();
  const m = new THREE.MeshBasicMaterial({
    color: "#d9ded6",
    toneMapped: false,
    transparent: true,
    map: print,
    alphaMap: mask,
  });
  finishArt(m, index, view, shine);
  return m;
}

/** A card's picture: a face like the others, that is seen into as the card turns. */
function finishArt(m: THREE.Material, index: number, view: ArtView, shine?: Rig["shine"]): void {
  finishFace(m, index, false, shine);
  const face = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    face.call(m, shader, renderer);
    seeInto(shader, view);
  };
  m.customProgramCacheKey = () => "card-art";
}

/**
 * The laminate over holographic art: a dark, smooth, half-metal film whose
 * only contribution is the studio's reflection, added on top of the video.
 * Iridescence turns each streak into a band of colour as the card tilts.
 */
function foilMaterial(card: Card): THREE.MeshPhysicalMaterial | null {
  const layout = layoutOf(card);
  if (layout === "common" || layout === "uncommon") return null;
  const full = layout === "full";
  const m = new THREE.MeshPhysicalMaterial({
    color: full ? "#6e6e6e" : layout === "extended" ? "#4a4a4a" : "#686868",
    metalness: 1,
    roughness: full ? 0.1 : 0.16,
    // Reaches only the Special Rare, which has a studio of its own. The others
    // are lit by the scene's, and their strength is the film's colour.
    envMapIntensity: 0.7,
    // The Special Rare's film turns in broad quiet bands; the others sparkle.
    iridescence: full ? 0.85 : 1,
    iridescenceIOR: 1.4,
    iridescenceThicknessRange: full ? [250, 750] : [120, 1000],
    transparent: true,
    opacity: 1,
    // Light added on top, less what the film keeps from the print under it.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthWrite: false,
    toneMapped: false,
    alphaMap: standIn().mask,
    iridescenceThicknessMap: standIn().mask,
    // Only the Special Rare is embossed; the others keep the flat stand-in,
    // so the three films are one program.
    bumpMap: standIn().mask,
  });
  // The Ultra Rare's picture is mostly bare paper: light only added there
  // clipped to white and the foil could not be seen. Its film holds back
  // from the paper what it reflects itself, so the paper takes the colour.
  const keeps = { value: layout === "extended" ? 0.9 : 0 };
  // Turned straight into a lamp the films burned the drawing to white. So past
  // a fair gleam (x) the light levels off, a little above it (y), and loses
  // its white before its colour: at any angle it only tints the inks.
  const level = {
    value: new THREE.Vector2(
      ...(layout === "extended" ? [0.5, 0.22] : full ? [0.25, 0.32] : [0.22, 0.2]),
    ),
  };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uKeeps = keeps;
    shader.uniforms.uLevel = level;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uKeeps;\nuniform vec2 uLevel;",
      )
      .replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>
        gl_FragColor.rgb *= gl_FragColor.a;
        float gleam = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
        float white = min(gl_FragColor.r, min(gl_FragColor.g, gl_FragColor.b));
        float over = 1.0 - exp(-max(gleam - uLevel.x, 0.0) / uLevel.y);
        float held = min(gleam, uLevel.x) + uLevel.y * over;
        gl_FragColor.rgb = (gl_FragColor.rgb - (0.7 - 0.5 * uKeeps) * over * white) * held / max(gleam, 1e-4);
        gl_FragColor.a = max(uKeeps * held, 0.12 * over);`,
      );
  };
  m.customProgramCacheKey = () => "card-foil";
  return m;
}

/** Video aspect (640 × 800) and card aspect, for object-fit: cover inside the window. */
const VIDEO_ASPECT = 640 / 800;

/**
 * Map the art onto the window with a cover fit: repeat/offset in card UV
 * space. Only the transform changes here; a video texture must not be
 * marked for upload before it has a frame, or the renderer allocates it
 * from an empty element and it stays black.
 */
function fitVideo(tex: THREE.Texture, win: { x: number; y: number; w: number; h: number }) {
  const winAspect = (win.w * CARD.width) / (win.h * CARD.height);
  const sx = winAspect >= VIDEO_ASPECT ? 1 : winAspect / VIDEO_ASPECT;
  const sy = winAspect >= VIDEO_ASPECT ? VIDEO_ASPECT / winAspect : 1;
  const v0 = 1 - win.y - win.h; // window bottom in UV (v runs upward)
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(sx / win.w, sy / win.h);
  tex.offset.set(0.5 - sx / 2 - (sx * win.x) / win.w, 0.5 - sy / 2 - (sy * v0) / win.h);
}

export function CardMesh({
  index,
  interactive,
  card,
  rig,
  textures,
  landscape,
  backRange,
  detail,
  reducedMotion,
  covered,
  paused,
  env,
  body,
  flat,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onTop,
  focused,
}: CardMeshProps) {
  const poseGroup = useRef<THREE.Group>(null);
  const tiltGroup = useRef<THREE.Group>(null);
  const flipGroup = useRef<THREE.Group>(null);
  const backMesh = useRef<THREE.Mesh>(null);
  const inkLayer = useRef<THREE.Group>(null);
  // What was drawn on the reverse goes with it: a card put back or turned
  // over shows its reverse for the first half of the way.
  const [left, setLeft] = useState(detail);
  useEffect(() => {
    if (detail) return setLeft(detail);
    const timer = setTimeout(() => setLeft(null), 1000 * TIMING.putBack);
    return () => clearTimeout(timer);
  }, [detail]);
  const drawn = detail ?? left;
  const markMesh = useRef<THREE.Mesh>(null);
  /** A rounded outline in ink, drawn once, for the calendar day under the pointer or focus. */
  const markMaterial = useMemo(() => {
    if (card.id !== "github") return null;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.strokeStyle = "rgba(39, 42, 41, 0.85)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(5, 5, 54, 54, 12);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
  }, [card.id]);
  useEffect(
    () => () => {
      markMaterial?.map?.dispose();
      markMaterial?.dispose();
    },
    [markMaterial],
  );

  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const view = useMemo(() => artView(index, card.id), [index, card.id]);
  /** Where this card's back is in the picture the five make: asleep but for that picture. */
  const coastTile = useMemo(() => ({ value: new THREE.Vector3(0, 0, -1) }), []);
  const mats = useMemo(
    () => ({
      front: frontMaterial(card, index, rig.shine),
      back: (() => {
        const m = new THREE.MeshPhysicalMaterial({
          color: "#f4f5f0",
          roughness: 0.9,
          metalness: 0,
          envMapIntensity: 0.08,
          map: standIn().print,
        });
        finishFace(m, index, true, undefined, coastTile);
        return m;
      })(),
      edge: new THREE.MeshStandardMaterial({ color: "#c9cbc0", roughness: 0.85, metalness: 0 }),
      art: artMaterial(index, rig.shine, view),
      foil: foilMaterial(card),
    }),
    [card, index, rig, view, coastTile],
  );
  /** The Interests card's print again, for its figure to stand in front of the coast's kite. */
  const figure = useMemo(() => {
    if (card.id !== "interests") return null;
    const m = Object.assign(mats.back.clone(), { depthFunc: THREE.AlwaysDepth });
    finishFace(m, index, true, undefined, coastTile);
    return m;
  }, [card.id, mats, index, coastTile]);
  useEffect(() => () => figure?.dispose(), [figure]);
  useEffect(() => () => Object.values(mats).forEach((m) => m?.dispose()), [mats]);
  // The art changes hands from its poster to its loop, and a material that
  // samples a video is another program (it decodes the frame's colours
  // itself); the strip, read by coordinates of its own (uv1), one more. Two
  // hidden twins hold them from the first background link on, so the first
  // loop to start finds its own ready.
  const loopTwins = useMemo(() => {
    if (index !== 0) return null;
    return [0, 1].map((channel) => {
      const loop = Object.assign(new THREE.VideoFrameTexture(), { channel });
      loop.colorSpace = THREE.SRGBColorSpace;
      const twin = Object.assign(mats.art.clone(), { map: loop });
      finishArt(twin, index, view);
      return twin;
    });
  }, [mats, index, view]);
  useEffect(
    () => () =>
      loopTwins?.forEach((twin) => {
        twin.map!.dispose();
        twin.dispose();
      }),
    [loopTwins],
  );
  // The kite is made when its sail has loaded, seconds in: its two programs
  // are held from the first link on the same way.
  const kiteTwins = useMemo(
    () =>
      card.id === "interests"
        ? [kitePrint("#ffffff", standIn().print), kiteShade(standIn().mask)]
        : null,
    [card.id],
  );
  useEffect(() => () => kiteTwins?.forEach((m) => m.dispose()), [kiteTwins]);
  // Clean paper laid over the printed reverse: it fades in as the card flies
  // into the page and out once the page has gone, so the print never cuts.
  // The reverse's own finish with it, so it is one program with the reverse
  // as it fades, and a print it carries is as sharp as the one under it.
  /** How clean the paper is over the picture, and how high up the card (uv) the picture reaches. */
  const pictureVeil = useMemo(() => ({ value: new THREE.Vector2(0, 0) }), []);
  /** The same over the title's line: how clean, and from where to where up the card (uv). */
  const titleVeil = useMemo(() => ({ value: new THREE.Vector3(0, 0, 0) }), []);
  const veilMat = useMemo(() => {
    const m = Object.assign(mats.back.clone(), { transparent: true, depthWrite: false });
    finishFace(m, index, true);
    if (!card.detailRoute && card.id !== "interests") return m;
    // The picture under the writing leaves for the page by itself, so the
    // paper can be clean there while the writing is still going, or back.
    const finish = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => {
      finish.call(m, shader, renderer);
      shader.uniforms.uPicture = pictureVeil;
      shader.uniforms.uTitle = titleVeil;
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform vec2 uPicture;\nuniform vec3 uTitle;\nvoid main() {")
        .replace(
          "#include <alphatest_fragment>",
          "if ( vMapUv.y < uPicture.y ) diffuseColor.a = uPicture.x;\nif ( vMapUv.y > uTitle.y && vMapUv.y < uTitle.z ) diffuseColor.a = max( diffuseColor.a, uTitle.x );\nif ( diffuseColor.a < 0.002 ) discard;\n#include <alphatest_fragment>",
        );
    };
    m.customProgramCacheKey = () => "card-face-sharp-picture";
    return m;
  }, [mats, index, card.id, card.detailRoute, pictureVeil, titleVeil]);
  const veil = useRef<THREE.Mesh>(null);
  useEffect(() => () => veilMat.dispose(), [veilMat]);
  /** The same clean paper for what moves in the print: one program with the veil. */
  const inkPaper = useCallback(() => {
    const m = Object.assign(mats.back.clone(), { transparent: true, depthWrite: false });
    m.color.set("#ffffff");
    finishFace(m, index, true);
    return m;
  }, [mats, index]);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as { __packMats?: Record<number, unknown> };
    (w.__packMats ??= {})[index] = mats;
  }, [mats, index]);

  useEffect(() => {
    if (!textures) return;
    mats.front.map = textures.fronts[index];
    mats.front.color.set("#ffffff");
    mats.front.needsUpdate = true;
    mats.back.color.set("#ffffff");
    mats.back.needsUpdate = true;
    veilMat.map = textures.blanks[index];
    veilMat.color.set("#ffffff");
    veilMat.needsUpdate = true;
    const art = mats.art;
    const win = artWindow(card);
    const video = textures.videos[index].texture;
    fitVideo(video, win);
    const poster = textures.posters[index];
    if (poster) fitVideo(poster, win);
    layArt(view, video.repeat);
    art.color.set("#ffffff");
    art.alphaMap = textures.artMasks[index];
    // The same crop in the shared strip. The alpha mask still samples
    // the original uv, so the art stays inside the printed window.
    const uv = body.front.getAttribute("uv");
    const slice =
      body.front.getAttribute("uv1") ??
      new THREE.BufferAttribute(new Float32Array(uv.count * 2), 2);
    for (let i = 0; i < uv.count; i++) {
      slice.setXY(
        i,
        (index + uv.getX(i) * video.repeat.x + video.offset.x) / SET_SIZE,
        uv.getY(i) * video.repeat.y + video.offset.y,
      );
    }
    body.front.setAttribute("uv1", slice);
    const masks = textures.masks[index];
    // The list takes one small copy of this frame, with the exact same UV
    // crop and printed cutout. No WebGL readback or extra video decoder.
    rig.objects.printCard[index] = (canvas, only) => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return true;
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      ctx.imageSmoothingQuality = "high";
      const frame = art.map;
      const strip = frame === textures.fan.texture;
      // Until it has landed the face holds a white pixel (stand-in.ts), which no canvas can draw.
      const landed = !!frame && frame !== standIn().print && !!frame.image;
      if (landed && only !== "frame") {
        const { repeat, offset } = video;
        ctx.drawImage(
          frame.image as HTMLVideoElement | HTMLImageElement | VideoFrame,
          (-(offset.x + (strip ? index : 0)) * width) / repeat.x,
          ((offset.y + repeat.y - 1) * height) / repeat.y,
          ((strip ? SET_SIZE : 1) * width) / repeat.x,
          height / repeat.y,
        );
      }
      if (only !== "art") ctx.drawImage(textures.fronts[index].image, 0, 0, width, height);
      return landed;
    };
    const cleanup = () => {
      rig.objects.printCard[index] = null;
    };
    if (mats.foil) {
      mats.foil.alphaMap = masks.foil ?? textures.artMasks[index];
      mats.foil.iridescenceThicknessMap = masks.thickness;
      if (masks.emboss) {
        mats.foil.bumpMap = masks.emboss;
        mats.foil.bumpScale = 0.045;
      }
      mats.foil.needsUpdate = true;
    }
    mats.front.metalnessMap = masks.metal;
    mats.front.roughnessMap = masks.rough;
    if (mats.front.iridescence > NO_FILM) mats.front.iridescenceMap = masks.irid;
    if (masks.bump) mats.front.bumpMap = masks.bump;
    if (masks.clearcoat) mats.front.clearcoatMap = masks.clearcoat;
    mats.front.needsUpdate = true;
    // The veil's program is its own (a transparent reverse). The cards'
    // background link covers it only while they are still in the pack; out of
    // it (a direct link, a tear before the prints landed) link it here, so the
    // first unfold never links on its click frame.
    if (veil.current && !rig.cardsInPack) gl.compile(veil.current, camera, scene);
    return cleanup;
  }, [textures, mats, veilMat, index, card, body, gl, camera, scene, rig, view]);

  useEffect(() => {
    mats.front.envMap = env;
    mats.front.needsUpdate = true;
    if (mats.foil) {
      mats.foil.envMap = env;
      mats.foil.needsUpdate = true;
    }
  }, [env, mats]);

  // The strip's panel in the hand, the card's own loop once it is open. The
  // two change places only while they show the same frame, so the picture
  // never skips: until then the one on the card stays on it, stopped or not.
  useEffect(() => {
    if (!textures) return;
    const { fan, videos, posters } = textures;
    const large = videos[index];
    const update = () => {
      const poster = posters[index];
      const now = mats.art.map;
      const own = onTop ? large : fan;
      const next =
        reducedMotion && onTop && poster
          ? poster
          : own.live || (now === own.texture && own.ready)
            ? own.texture
            : fan.live
              ? fan.texture
              : now === large.texture && large.ready
                ? now
                : fan.ready
                  ? fan.texture
                  : // Late, or never: the material's program reads a picture either way.
                    (poster ?? now ?? standIn().print);
      if (now === next) return;
      mats.art.map = next;
      showSlice(view, index, next === fan.texture);
      mats.art.needsUpdate = true;
      invalidate();
    };
    update();
    fan.events.addEventListener("live", update);
    large.events.addEventListener("live", update);
    large.events.addEventListener("posterready", update);
    return () => {
      fan.events.removeEventListener("live", update);
      large.events.removeEventListener("live", update);
      large.events.removeEventListener("posterready", update);
    };
  }, [textures, index, onTop, reducedMotion, mats, view, invalidate]);

  useEffect(() => {
    rig.objects.cards[index] = poseGroup.current;
    rig.objects.cardTiltGroups[index] = tiltGroup.current;
    rig.objects.cardFlipGroups[index] = flipGroup.current;
    rig.objects.cardBacks[index] = backMesh.current;
    const mark = markMesh.current;
    if (mark) rig.objects.calendarMark = mark;
    return () => {
      rig.objects.cards[index] = null;
      rig.objects.cardTiltGroups[index] = null;
      rig.objects.cardFlipGroups[index] = null;
      rig.objects.cardBacks[index] = null;
      if (rig.objects.calendarMark === mark) rig.objects.calendarMark = null;
    };
  }, [rig, index]);

  // The reverse in use: the printed back for the chosen range, under the
  // veil of clean paper while a page owns the body copy (rig.ink). Also the
  // rig's per-card opacity (receded cards fade to 55%).
  const opacityApplied = useRef(1);
  /** What this card was last drawn in, and how many frames of it are still to come. */
  const dressed = useRef<{ textures: typeof textures; env: typeof env; left: number }>();
  useFrame(({ size }) => {
    let o = rig.opacity[index].v;
    // Behind a page that was opened by itself its card has never been drawn:
    // it is now, fading and then whole, or the driver would build it in the
    // middle of the picture's way home.
    const same = dressed.current?.textures === textures && dressed.current?.env === env;
    if (o > 0 && !same) dressed.current = { textures, env, left: 0 };
    else if (o === 0 && covered && textures && !(same && !dressed.current!.left)) {
      const left = same ? dressed.current!.left : 2;
      dressed.current = { textures, env, left: left - 1 };
      o = 1 / left;
      const { keyLight } = rig.objects;
      if (keyLight) keyLight.shadow.needsUpdate = true;
      invalidate();
    }
    if (o !== opacityApplied.current) {
      opacityApplied.current = o;
      for (const m of [mats.front, mats.back, mats.edge, mats.art]) {
        m.opacity = o;
        m.transparent = o < 1 || m === mats.front || m === mats.art;
        m.depthWrite = o >= 0.999;
      }
      if (mats.foil) mats.foil.opacity = o;
      // One that is away as its page's picture leaves no outline or shadow.
      if (poseGroup.current) poseGroup.current.visible = o > 0;
    }
    if (landscape && rig.transfer > 0) {
      // Keep the coast until the hand takes over. Perspective can still
      // show the far edge of a back past a quarter turn in world space.
      mats.back.map = landscape;
      if (figure) figure.map = landscape;
      tileCorner(index, portraitCoast(size), corner);
      coastTile.value.set(corner.x, corner.y, index);
      if (inkLayer.current) inkLayer.current.visible = false;
      if (veil.current) veil.current.visible = false;
      return;
    }
    coastTile.value.z = -1;
    if (!textures) return;
    // A slow or missing illustration must never leave objects floating on
    // bare paper. A late image invalidates the scene when it lands.
    if (inkLayer.current) inkLayer.current.visible = !!textures.backs[index].userData.hasScene;
    const want = (backRange === 1 && textures.backsEarlier[index]) || textures.backs[index];
    if (mats.back.map !== want) {
      mats.back.map = want;
      mats.back.needsUpdate = true;
      invalidate();
    }
    // Clean paper while a page owns the print.
    const a = 1 - rig.ink[index].v;
    const trip = rig.picture;
    const away = trip.index === index && trip.print !== "ink" ? +(trip.print === "gone") : a;
    const print = textures.backs[index].userData.print as HTMLCanvasElement | undefined;
    // A hair of the print would show along the edges of the drawing over it
    // (.flight-shore in postcard.css, which begins 14% down).
    const under = card.id === "interests" && rig.kite.covered;
    if (under) pictureVeil.value.set(o, 0.86);
    else
      pictureVeil.value.set(
        away * o,
        print ? (CARD.width * print.height) / print.width / CARD.height : 0,
      );
    // What moves in the picture goes with the picture.
    const ink = inkLayer.current?.children[0] as THREE.Mesh<never, THREE.Material> | undefined;
    if (ink) ink.material.opacity = (1 - away) * o;
    const vm = veil.current;
    const line = trip.word && trip.index === index ? headings.get(index) : undefined;
    if (line) {
      const foot = 1 - (line.y + line.size * 0.3) / 704;
      titleVeil.value.set(o, foot, foot + (line.size * 1.3) / 704);
    } else titleVeil.value.x = 0;
    // As a card is let go under it, the clean paper is laid first and keeps its
    // place: the words below would show through the two as they fade.
    const first = o < 0.999 && a > 0.999;
    if (vm && veilMat.depthWrite !== first) {
      veilMat.depthWrite = first;
      vm.renderOrder = first ? -1 : 1;
    }
    const shown = under || Math.max(a, away, titleVeil.value.x) > 0.001;
    if (vm && (vm.visible !== shown || veilMat.opacity !== a * o)) {
      vm.visible = shown;
      veilMat.opacity = a * o;
      invalidate();
    }
  });

  const calendars = useMemo(() => {
    const before = textures?.backsEarlier[index];
    return textures && before ? ([textures.backs[index], before] as const) : null;
  }, [textures, index]);
  const t = CARD.thickness;
  // Looked at, never picked: the print over them is the whole card to a ray.
  const quiet = () => null;
  return (
    // A group's renderOrder sorts everything under it, and a nested group
    // resets it: all three carry the same value.
    <group
      ref={poseGroup}
      // In the hand the flat hit planes own input. Returning false tells
      // Three to skip the entire bent-card subtree for this ray.
      raycast={() => interactive}
      renderOrder={onTop ? 1 : 0}
      onPointerDown={(e) => onPointerDown(index, e)}
      onPointerMove={(e) => onPointerMove(index, e)}
      onPointerUp={(e) => onPointerUp(index, e)}
      onPointerCancel={(e) => onPointerCancel(index, e)}
      onPointerLeave={(e) => onPointerLeave(index, e)}
    >
      <group ref={tiltGroup} renderOrder={onTop ? 1 : 0}>
        <group ref={flipGroup} renderOrder={onTop ? 1 : 0}>
          {/* The art plane is the card's whole silhouette for the shadow map (the
              front face is cut out around the window); every face receives. */}
          <mesh
            geometry={body.front}
            material={mats.art}
            position={[0, 0, t / 2 - 0.004]}
            castShadow
            receiveShadow
            raycast={quiet}
          />
          {[loopTwins, kiteTwins].map((twins, set) =>
            twins?.map((m, k) => (
              <mesh
                key={`${set}${k}`}
                geometry={flat}
                material={m}
                visible={false}
                raycast={quiet}
              />
            )),
          )}
          {mats.foil && (
            <mesh
              geometry={body.front}
              material={mats.foil}
              position={[0, 0, t / 2 - 0.002]}
              renderOrder={1}
              raycast={quiet}
            />
          )}
          <mesh
            geometry={body.front}
            material={mats.front}
            position={[0, 0, t / 2]}
            receiveShadow
          />
          <mesh
            ref={backMesh}
            geometry={body.back}
            material={mats.back}
            position={[0, 0, -t / 2]}
            rotation={[0, Math.PI, 0]}
            castShadow
            receiveShadow
          >
            {/* Clean paper over the print, a hair off the face; hidden at rest and
                never raycast, so a press always reaches the reverse itself. */}
            <mesh
              ref={veil}
              geometry={body.back}
              material={veilMat}
              position={[0, 0, 0.002]}
              renderOrder={1}
              visible={false}
              receiveShadow
              raycast={() => null}
            />
            {/* The mark is only ever looked at: never raycast, or a press on the shown
                day would hit it first and hand its own uv to the card's handlers. */}
            {markMaterial && (
              <mesh
                ref={markMesh}
                material={markMaterial}
                visible={false}
                renderOrder={2}
                raycast={() => null}
              >
                <planeGeometry args={[1, 1]} />
              </mesh>
            )}
            {calendars && (
              <CalendarSlide
                rig={rig}
                index={index}
                geometry={body.back}
                paper={inkPaper}
                prints={calendars}
                range={backRange}
                still={reducedMotion || !onTop}
              />
            )}
            {card.id === "work" && onTop && textures && (
              <WorkMonitor geometry={body.back} back={textures.backs[index]} rig={rig} />
            )}
            {drawn && textures && (
              // The run plays on the glass, over the hand the monitor is showing.
              <group ref={inkLayer} renderOrder={onTop && card.id === "work" ? 2 : 0}>
                <PrintedDetail
                  rig={rig}
                  geometry={body.back}
                  id={card.id}
                  paper={inkPaper}
                  {...drawn}
                />
              </group>
            )}
            {figure && <CoastKite rig={rig} figure={figure} />}
            {textures?.kite && card.id === "interests" && (
              <Kite
                rig={rig}
                index={index}
                sail={textures.kite}
                back={textures.backs[index]}
                reducedMotion={reducedMotion}
                covered={covered}
                paused={paused}
              />
            )}
          </mesh>
          <mesh geometry={body.edge} material={mats.edge} castShadow receiveShadow />
          {focused && <FocusRing edge={body.edge} />}
        </group>
      </group>
    </group>
  );
}
