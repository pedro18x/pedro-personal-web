"use client";

import {
  addAfterEffect,
  advance,
  Canvas,
  flushSync,
  useFrame,
  useStore,
  useThree,
  type ThreeEvent,
} from "@react-three/fiber";
import gsap from "gsap";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
} from "react";
import * as THREE from "three";
import { artSrc, cards } from "@/lib/cards";
import {
  bendCardBody,
  cardFaceGeometry,
  createCardBody,
  disposeCardBody,
  type CardBody,
} from "@/lib/pack/card-geometry";
import { cardLight } from "@/lib/pack/card-light";
import { gustOn, kiteAt, printUniforms } from "@/lib/pack/print-wind";
import { cardsCast, cardsOver, castOnStage } from "@/lib/pack/cast";
import { linksSettled, precompileWithFades, whenDrawn } from "@/lib/pack/compile";
import { takeOver } from "@/lib/pack/dealt";
import { createDensity, type Density } from "@/lib/pack/density";
import { askPace, whenPaced } from "@/lib/pack/pace";
import {
  beginGesture,
  ClickSuppressor,
  gestureDelta,
  moveGesture,
  type Gesture,
} from "@/lib/pack/gesture";
import { drawAsStill, entranceRise, entranceZoom } from "@/lib/pack/entrance";
import { buildStudioEnvironment } from "@/lib/pack/environment";
import { afterOpenReverse, afterReverses } from "@/lib/pack/first-images";
import { floatedFor } from "@/lib/pack/preroll";
import {
  bendOf,
  flexGain,
  reverseHeight,
  reverseSlope,
  stepFlex,
  turnBetween,
  turning,
  type Quat,
} from "@/lib/pack/flex";
import { onDetail, type PrintDetail } from "@/lib/pack/illustrations";
import { handOwner } from "@/lib/pack/hand-owner";
import { deviceQuat, limitHeld, restHold, stepHold, stillHold, turnHold } from "@/lib/pack/hold";
import {
  handParting,
  handPose,
  oneCardHand,
  liftAlong,
  lowPowerDevice,
  packPose,
  recededPose,
  worldHeight,
  type Pose,
} from "@/lib/pack/layout";
import { pulledPoses, putsBack, pxAt, setsOffDown } from "@/lib/pack/pull-down";
import { fanFrom, fanSpeed, placeFan, takeFan, turnFan } from "@/lib/pack/fan-turn";
import { releaseEase } from "@/lib/pack/release";
import { applyPose, tearY, type Rig, type Tilt, type Vec3 } from "@/lib/pack/rig";
import { ensureSpin, packFacing, spinBy, stepSpin, stillSpin } from "@/lib/pack/spin";
import { alongSeam, tearReach } from "@/lib/pack/tear-motion";
import { dropTug, pullTug, stepTug } from "@/lib/pack/tug";
import { pickSide, type PackEvent, type PackState } from "@/lib/pack/state";
import type { GithubSnapshot } from "@/lib/pack/github-card";
import { CARD_H, CARD_W, SAIL_OFF, loopKite, onSail, skyAt } from "@/lib/pack/kite";
import {
  actionPlates,
  calendarCellAt,
  calendarCellCentre,
  calendarLayouts,
  rowLinkAt,
  rowLinks,
} from "@/lib/pack/textures";
import {
  CAMERA,
  CARD,
  CAST,
  ENTRANCE,
  FLEX,
  FORM,
  EASE,
  GESTURE,
  HAND,
  HOLD,
  IDLE,
  PACK,
  PAGE_TRIP,
  PRINT_WIND,
  PUT_AWAY,
  SPIN,
  TEAR,
  TILT,
  TIMING,
  TUG,
  WALL,
} from "@/lib/pack/tunables";
import type { EntranceBeat } from "@/lib/pack/entrance";
import { CardMesh } from "./card-mesh";
import { Choreographer, heldCard } from "./choreographer";
import { CarriedPrint } from "./carried-print";
import { PagePictureFlight } from "./page-picture";
import { Pouch } from "./pouch";
import { usePrintedAnswer } from "./printed-answer";
import { useEarlyPick } from "./use-early-pick";
import type { ArtLoop } from "./art-loop";
import { usePackTextures } from "./textures-hook";

/** How long a kite called over by a finger stays there. */
const KITE_HOLD_MS = 4000;
/** How long the art plays on once its fronts are turning or going away. */
const ART_REST_MS = 900;
/** Between two draws of the garden alone, swaying on its reverse: as often as the art's own frames. */
const WIND_DRAW_MS = 1000 / 30;

/** A day on the printed calendar and who chose it. */
export interface CalendarCell {
  week: number;
  day: number;
  source: "pointer" | "keyboard";
}

export interface SceneProps {
  state: PackState;
  github: GithubSnapshot | null;
  dispatch: Dispatch<PackEvent>;
  rig: Rig;
  reducedMotion: boolean;
  /** Hold the artwork without stopping card manipulation or muting sound. */
  artPaused: boolean;
  /** The text collection covers the scene without changing its phase. */
  covered: boolean;
  /** The list is still handing the cards back: the hand takes no pointer yet. */
  shut: boolean;
  /** A page lies over the scene, and has settled there: nothing under it moves. */
  underPage: boolean;
  /** A page is open over the scene, from its first frame on. */
  pageUp: boolean;
  /** The calendar day currently shown (owned by the HTML layer). Weeks are columns of the shown range. */
  calendar: CalendarCell | null;
  /** Which half year the On GitHub reverse prints (owned by the HTML layer). */
  calendarRange: 0 | 1;
  onCalendar: (cell: CalendarCell | null, source: "pointer" | "keyboard") => void;
  /**
   * Filled by the scene: takes the state it was last given now, not in a later
   * task. Given a `move`, takes the state that sets, and is drawn in it at once.
   */
  takeState: MutableRefObject<((move?: () => void) => void) | null>;
  /** The kite on the Interests reverse went into a loop. */
  onLoop: () => void;
  onDetailPress: (u?: number) => void;
  /** A finger pulled the open card down: it goes back to the hand, or to its row. */
  onPutDown: () => void;
  printDetail: PrintDetail | null;
  /** The tooltip element the scene keeps anchored to the day's cell. */
  tooltipRef: RefObject<HTMLDivElement>;
  /** Which hand card owns hover right now (null when none), for the HTML layer and tests. */
  onHover?: (index: number | null) => void;
  /** The keyboard's focus is on the hand's current card. */
  keyFocused?: boolean;
  /** What is printed on the open card that the keyboard's focus is on: its button, or a row's address. */
  printFocused?: string | null;
  /** Whether the opening scene will play once the scene is ready (decided before the first frame). */
  willArrive: boolean;
  /** A beat of the opening scene began (the HTML layer shows the affordance on "invite"). */
  onBeat?: (beat: EntranceBeat) => void;
  /** The sealed pack is whole (after a put-away, once its seam has closed): its words may show. */
  onResealed?: () => void;
  onReady: () => void;
  /** Every card texture is drawn and uploaded: the stage's heavy work is over. */
  onTexturesReady?: () => void;
  onFailed: () => void;
}

/**
 * The hand's hit regions: one invisible plane per card at its settled layout
 * pose, raised in front of anything a hover can lift, overlapping exactly as
 * the fan does. Pointer arbitration happens here, never on the visual cards,
 * so a card that rises, tilts or spreads its neighbours can never change
 * which card is under the pointer, in either direction. The regions never
 * move; only their owner changes (`handOwner`), so where the hover passes
 * from a card to the next depends on which one is lifted, never on motion.
 */
function HandProxies({
  focus,
  geometry,
  lifted,
  onEnter,
  onLeave,
  onDown,
  onMove,
  onUp,
  onCancel,
}: {
  focus: number;
  geometry: THREE.BufferGeometry;
  /** The hand card that owns the hover (the lifted one), read at each event. */
  lifted: MutableRefObject<number | null>;
  onEnter: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onLeave: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onDown: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onMove: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onUp: (i: number, e: ThreeEvent<PointerEvent>) => void;
  onCancel: (i: number, e: ThreeEvent<PointerEvent>) => void;
}) {
  const size = useThree((s) => s.size);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const vp = { width: size.width, height: size.height };
  return (
    <group>
      {cards.map((card, i) => {
        const p = handPose(vp, i, focus);
        // The ray passes through every overlapping proxy; one owns the event
        // (handOwner: the lifted card's whole face, else the visible part of
        // the fan), so no card claims a hover or a tap that belongs to the
        // card the pointer is on.
        const front = (e: ThreeEvent<PointerEvent>) => handOwner(e, lifted.current) === i;
        // A proxy holding a press keeps its moves and its release when the
        // finger has slid over a neighbour.
        const owns = (e: ThreeEvent<PointerEvent>) =>
          front(e) || !!(e.target as HTMLElement).hasPointerCapture?.(e.pointerId);
        return (
          <mesh
            key={card.id}
            geometry={geometry}
            visible={false}
            material={material}
            position={[p.x, p.y, p.z + 2.4]}
            rotation={[p.rx, p.ry, p.rz]}
            scale={p.s}
            userData={{ handIndex: i }}
            onPointerEnter={(e) => front(e) && onEnter(i, e)}
            onPointerLeave={(e) => onLeave(i, e)}
            onPointerDown={(e) => front(e) && onDown(i, e)}
            onPointerMove={(e) => owns(e) && onMove(i, e)}
            onPointerUp={(e) => owns(e) && onUp(i, e)}
            onPointerCancel={(e) => onCancel(i, e)}
          />
        );
      })}
    </group>
  );
}

const GITHUB_INDEX = cards.findIndex((c) => c.id === "github");
const INTERESTS_INDEX = cards.findIndex((c) => c.id === "interests");
const paperCorner = new THREE.Vector3();
const cellWorld = new THREE.Vector3();
const cellSlope = { x: 0, y: 0 };

/**
 * Keeps the calendar mark on the card and the HTML tooltip anchored to the
 * chosen day, every rendered frame, so both follow the card's tilt. Only
 * the position is written here; the tooltip's content is React's.
 */
function CalendarDriver({
  rig,
  cell,
  range,
  tooltip,
}: {
  rig: Rig;
  cell: CalendarCell | null;
  range: 0 | 1;
  tooltip: RefObject<HTMLDivElement>;
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate();
  }, [cell, invalidate]);
  useFrame(() => {
    const mark = rig.objects.calendarMark;
    const back = rig.objects.cardBacks[GITHUB_INDEX];
    const el = tooltip.current;
    const layout = calendarLayouts.get(`github:${range}`);
    if (!cell || !mark || !back || !layout) {
      if (mark) mark.visible = false;
      return;
    }
    const { u, v } = calendarCellCentre(layout, cell.week, cell.day);
    const lx = (u - 0.5) * CARD.width;
    const ly = (v - 0.5) * CARD.height;
    // On the paper wherever the paper is: the card's stock gives as it turns.
    const bend = rig.bend[GITHUB_INDEX];
    const rise = reverseHeight(bend, lx, ly);
    const lie = reverseSlope(bend, lx, ly, cellSlope);
    mark.position.set(lx, ly, 0.035 + rise);
    mark.rotation.set(lie.y, -lie.x, 0);
    mark.scale.set(layout.cell * CARD.width * 1.6, layout.cellY * CARD.height * 1.6, 1);
    mark.visible = true;
    if (el) {
      cellWorld.set(lx, ly, 0.06 + rise);
      back.localToWorld(cellWorld);
      cellWorld.project(camera);
      const x = ((cellWorld.x + 1) / 2) * size.width;
      const y = ((1 - cellWorld.y) / 2) * size.height;
      const cx = Math.max(132, Math.min(size.width - 132, x));
      el.style.transform = `translate(${cx.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.dataset.place = y < 96 ? "below" : "above";
    }
  });
  return null;
}

/**
 * Procedural studios, built once: the cards keep the dark studio their
 * finishes were tuned against (the scene default); the pouch and the Special
 * Rare get their own via material.envMap.
 */
function useStudios(
  later: boolean,
  generation: number,
): {
  pouch: THREE.Texture | null;
  cards: THREE.Texture | null;
  special: THREE.Texture | null;
} {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  // One generator for all three, so its programs link once.
  const pmrem = useRef<THREE.PMREMGenerator | null>(null);
  const [pouch, setPouch] = useState<THREE.Texture | null>(null);
  const [rest, setRest] = useState<{ cards: THREE.Texture; special: THREE.Texture } | null>(null);
  // The sealed first frame shows only the pouch: its studio comes first...
  // `generation` rebuilds all three after a lost GPU context comes back: they
  // are render targets with no copy on the CPU, so they return empty.
  useEffect(() => {
    pmrem.current = new THREE.PMREMGenerator(gl);
    const t = buildStudioEnvironment(pmrem.current, "pouch");
    setPouch(t);
    invalidate();
    return () => {
      t.dispose();
      pmrem.current?.dispose();
      pmrem.current = null;
    };
  }, [gl, invalidate, generation]);
  // ...and the cards' studios once the scene has been shown.
  useEffect(() => {
    if (!later) return;
    const generator = pmrem.current ?? new THREE.PMREMGenerator(gl);
    const cards = buildStudioEnvironment(generator, "cards");
    const special = buildStudioEnvironment(generator, "special");
    generator.dispose();
    if (pmrem.current === generator) pmrem.current = null;
    setRest({ cards, special });
    invalidate();
    return () => {
      setRest(null);
      cards.dispose();
      special.dispose();
    };
  }, [later, invalidate, gl, generation]);
  // The scene is never without a studio: the pouch's stands in for the
  // cards' until theirs is made. Whether a material reflects a studio at all
  // is part of its shader program, so with none at first every card was
  // linked again when theirs arrived, during the entrance. All three are the
  // same size and kind: handing over changes a texture, not a program.
  useEffect(() => {
    scene.environment = rest?.cards ?? pouch;
    invalidate();
    return () => {
      scene.environment = null;
    };
  }, [scene, rest, pouch, invalidate]);
  return { pouch, cards: rest?.cards ?? null, special: rest?.special ?? null };
}

/**
 * Allow context restoration; give up after a few seconds without it. The
 * wait counts only while the tab is visible: a phone switching apps or a
 * laptop asleep loses the context in the background and gets it back on
 * return, which is no reason to fall back to the list.
 */
function ContextGuard({ onFailed, onRestored }: { onFailed: () => void; onRestored: () => void }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const el = gl.domElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", wait);
      timer = setTimeout(onFailed, 4000);
    };
    const lost = (e: Event) => {
      e.preventDefault();
      if (document.hidden) document.addEventListener("visibilitychange", wait);
      else wait();
    };
    const restored = () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", wait);
      onRestored();
      invalidate();
    };
    el.addEventListener("webglcontextlost", lost);
    el.addEventListener("webglcontextrestored", restored);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", wait);
      el.removeEventListener("webglcontextlost", lost);
      el.removeEventListener("webglcontextrestored", restored);
    };
  }, [gl, invalidate, onFailed, onRestored]);
  return null;
}

// three r185 deprecates THREE.Clock, which @react-three/fiber 8 still creates
// for every canvas (fiber 9, which drops it, needs React 19): that one notice
// is not ours to act on and printed on every visit. Everything else three
// says goes to the console as before.
THREE.setConsoleFunction((type: string, message: string, ...params: unknown[]) => {
  if (type === "warn" && message.startsWith("THREE.Clock: This module has been deprecated")) return;
  const out = type === "error" ? console.error : type === "warn" ? console.warn : console.log;
  out(message, ...params);
});

const deg = (d: number) => (d * Math.PI) / 180;

const tiltQuat = new THREE.Quaternion();
const facingQuat = new THREE.Quaternion();
const facingNow: [number, number, number, number] = [0, 0, 0, 1];
const turnRate = { x: 0, y: 0 };
const baseQuat = new THREE.Quaternion();
const plainQuat = new THREE.Quaternion();
const extraQuat = new THREE.Quaternion();
const baseEuler = new THREE.Euler();
const identityQuat = new THREE.Quaternion();
const offset = new THREE.Vector3();
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const smooth01 = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const rayLocal = new THREE.Ray();
const invMat = new THREE.Matrix4();
const handPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -TEAR.handZ);
const hit = new THREE.Vector3();
const clampN = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const W = PACK.width;

/** The fastest a flick sends the sealed pack spinning, in radians per second. */
const SPIN_CAP = 9;
/**
 * Under reduced motion a flicked pack still coasts (it never stops dead),
 * but only for TIMING.reducedMotion: this decay brings the fastest flick
 * down to SPIN.rest in 0.2 s (ln(450) / 0.2, about 30.5 per second, where
 * SPIN.decay's 2.6 lets it coast for about 2.3 s).
 */
const REDUCED_SPIN_DECAY = Math.log(SPIN_CAP / SPIN.rest) / TIMING.reducedMotion;
/** And its way round to a face takes about as long. */
const REDUCED_SPIN_PACE = 5;
/**
 * Milliseconds the text collection takes to hide the stage once it opens:
 * its 200 ms fade in, plus the 40 ms a phone's row hand-over may hold it.
 * The sealed pack's sway keeps drawing under it until then.
 */
const LIST_COVER_MS = 240;
/** Seconds between two frames beyond which the scene was not drawing: nothing is measured across it. */
const FRAME_GAP = 0.1;
/** The same for two readings of the device's orientation (ms), and the most one step may turn (radians). */
const DEVICE_GAP_MS = 250;
const DEVICE_CUT = 0.5;
const camTarget = new THREE.Vector3();
/** What the hand's own motion adds to the open card's tilt this frame (lib/pack/hold.ts). */
const heldTilt = { x: 0, y: 0 };

/** Applies the rig to the objects each rendered frame; damps tilt, integrates spin momentum. */
function FrameDriver({
  rig,
  bodies,
  reducedMotion,
  covered,
  paused,
}: {
  rig: Rig;
  /** Each card's body: its bend is written here (lib/pack/flex.ts). */
  bodies: CardBody[];
  reducedMotion: boolean;
  covered: boolean;
  /** Paused by the visitor: the open card stops swaying too. */
  paused: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera);
  /** Each card's facing on the last frame, to measure how fast it turns. */
  const facing = useRef(
    cards.map(() => ({ q: [0, 0, 0, 1] as [number, number, number, number], known: false })),
  );
  /** The resting sway's own clock, and how free the pack is of a hand (1 = untouched). */
  const idleClock = useRef(0);
  /** Where that clock stood when the pack took over a float already under way (rig.floating). */
  const floatedAt = useRef(0);
  /** The last frame was drawn the way the opening still is (drawAsStill). */
  const asStill = useRef(false);
  const idleFree = useRef(1);
  /** The resting pack's lean toward the mouse: where it is wanted, where it is, how fast it goes. */
  const toward = useRef({ tx: 0, ty: 0, x: 0, y: 0, vx: 0, vy: 0 });
  useEffect(() => {
    if (reducedMotion) return;
    const t = toward.current;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      // Quick over the pack, ever slower away from it.
      const reach = (v: number) => Math.sin((Math.PI / 2) * clampN(v / IDLE.toward.reach, -1, 1));
      t.ty = deg(IDLE.toward.turn) * reach((2 * e.clientX) / window.innerWidth - 1);
      t.tx = deg(IDLE.toward.nod) * reach((2 * e.clientY) / window.innerHeight - 1);
    };
    const leave = () => {
      t.tx = 0;
      t.ty = 0;
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("mouseleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("mouseleave", leave);
    };
  }, [reducedMotion]);
  /** When the text collection began to cover the stage; null while it does not. */
  const coveredAt = useRef<number | null>(null);
  // Behind the list the sway stops drawing (below); it is moving again on the
  // first frame of the list's fade out.
  useEffect(() => {
    coveredAt.current = covered ? performance.now() : null;
    invalidate();
  }, [covered, invalidate]);
  useEffect(() => invalidate(), [paused, invalidate]);
  useFrame(({ size }, delta) => {
    const dt = Math.min(delta, 0.05);
    // The camera: wherever the rig says (the opening scene moves it; every
    // interactive phase keeps it on the product axis).
    const c = rig.camera;
    camera.position.set(c.x, c.y, c.z);
    camTarget.set(c.tx, c.ty, c.tz);
    camera.lookAt(camTarget);
    // The lens: 1 except while the opening shot carries the still's move,
    // read at this frame's time so the cut from the still changes no pixel.
    const zoom = entranceZoom(rig, size);
    if ((camera as THREE.PerspectiveCamera).zoom !== zoom) {
      (camera as THREE.PerspectiveCamera).zoom = zoom;
      camera.updateProjectionMatrix();
    }
    // And how far below its place the still had the pack.
    const rise = entranceRise(rig);
    const lens = camera as THREE.PerspectiveCamera;
    if (rise > 0)
      lens.setViewOffset(size.width, size.height, 0, -rise * size.height, size.width, size.height);
    else if (lens.view?.enabled) lens.clearViewOffset();
    // The grazing light goes where the rig placed it and fades with its gain.
    const graze = rig.objects.grazeLight;
    if (graze) {
      // Never toggled: a light appearing would recompile every material mid-shot.
      graze.position.set(rig.graze.x, rig.graze.y, rig.graze.z);
      graze.intensity = Math.max(0, rig.graze.gain);
    }
    const k = 1 - Math.exp(-TILT.damping * dt);
    let moving = false;
    const damp = (t: Tilt) => {
      t.x += (t.tx - t.x) * k;
      t.y += (t.ty - t.y) * k;
      if (Math.abs(t.tx - t.x) > 0.0005 || Math.abs(t.ty - t.y) > 0.0005) moving = true;
    };
    rig.cardTilt.forEach(damp);

    // Spin: momentum after release, or easing back to the front before opening.
    if (rig.packReturn) {
      const t = easeOut(Math.min(1, rig.packReturn.t));
      rig.packSpin.slerpQuaternions(rig.packReturn.from, identityQuat, t);
      if (rig.packReturn.t >= 1) {
        rig.packSpin.identity();
        rig.packReturn = null;
      }
      moving = true;
    } else if (!rig.packGrabbed) {
      const decay = reducedMotion ? REDUCED_SPIN_DECAY : SPIN.decay;
      if (stepSpin(rig, dt, decay, reducedMotion ? REDUCED_SPIN_PACE : 1)) moving = true;
    }

    // Shadow softness follows what is lifted: tight near the wall, wide for a
    // card held toward the camera.
    const key = rig.objects.keyLight;
    if (key) {
      const radius = 8 + 22 * rig.shadowSoft;
      if (Math.abs(key.shadow.radius - radius) > 0.01) key.shadow.radius = radius;
    }

    const pack = rig.objects.pack;
    // Handling: the pouch leans a touch into the pull while its strip is torn,
    // kicks back briefly when the lid lets go, and tips its mouth toward the
    // camera as it opens, straightening again as the wrapper slides off.
    const t = rig.tear;
    const held = t.progress * (1 - smooth01(t.flight / 0.2));
    const tip = t.mouth * (1 - smooth01(rig.withdraw / 0.7));
    // The resting sway: gives way at once to a hand on the pack (a spin, a
    // grip on the seal) and drifts back in slowly once it lets go.
    const handled =
      rig.packGrabbed ||
      rig.packReturn !== null ||
      Math.hypot(rig.packVel.x, rig.packVel.y, rig.packVel.z) > SPIN.rest ||
      t.holding ||
      t.progress > 0;
    const rate = handled ? IDLE.yieldRate : IDLE.returnRate;
    idleFree.current += ((handled ? 0 : 1) - idleFree.current) * (1 - Math.exp(-rate * dt));
    const sway = rig.idle.v * idleFree.current;
    // Once the list hides the stage nothing of it shows: what only keeps a
    // resting thing moving stops waking the renderer, and picks up at the
    // same phase when the list goes.
    const now = performance.now();
    const hidden = coveredAt.current !== null && now - coveredAt.current >= LIST_COVER_MS;
    // Where no pointer hovers, the card held up to the camera turns with the
    // device in the hand and sways when nothing else moves it; the resting
    // pack takes a little of the same turn (lib/pack/hold.ts).
    const hold = rig.hold;
    let up = 0;
    if (hold.on && !reducedMotion && !rig.kite.paper) {
      if (!rig.cardsInPack) for (const p of rig.cards) up = Math.max(up, flexGain(p.z));
      if (up > 0 || sway > 0.0005) {
        let swaying = true;
        if (paused) swaying = stillHold(hold, now, dt, heldTilt);
        else stepHold(hold, now, dt, heldTilt);
        if (up > 0 && swaying && !hidden) moving = true;
      } else restHold(hold);
    }
    let swayY = 0;
    let swayX = 0;
    let swayYaw = 0;
    let swayZ = 0;
    if (sway > 0.0005) {
      // The still that waited for a slow load floats on these waves already:
      // while it fades the pack keeps its time, to the frame.
      const floated = rig.floating ? floatedFor() : null;
      if (rig.floating && idleClock.current === 0) floatedAt.current = floated ?? 0;
      rig.floating = floated !== null;
      idleClock.current = floated ?? idleClock.current + dt;
      const wave = (period: number, from = 0) =>
        Math.sin((2 * Math.PI * (idleClock.current - from)) / period);
      const P = IDLE.periods;
      const near = toward.current;
      const { spring, damping } = IDLE.toward;
      near.vx += ((near.tx - near.x) * spring * spring - 2 * damping * spring * near.vx) * dt;
      near.vy += ((near.ty - near.y) * spring * spring - 2 * damping * spring * near.vy) * dt;
      near.x += near.vx * dt;
      near.y += near.vy * dt;
      swayYaw = sway * (deg(IDLE.turn) * wave(P.turn) + HOLD.pack * hold.y + near.y);
      swayX = sway * (deg(IDLE.nod) * wave(P.nod, floatedAt.current) + HOLD.pack * hold.x + near.x);
      swayZ = sway * deg(IDLE.lean) * wave(P.lean, floatedAt.current);
      swayY = -sway * IDLE.float * PACK.height * rig.pack.s * wave(P.float);
      if (!hidden) moving = true;
    } else if (rig.idle.v === 0) {
      idleClock.current = floatedAt.current = 0;
    }
    // The pack gives under the stack landing back inside it (a put-away): it
    // sinks a little and nods, the stack with it, and comes back.
    const give = rig.give.v;
    if (give > 0) {
      swayY -= give * PUT_AWAY.give.sink * PACK.height * rig.pack.s;
      swayX -= give * deg(PUT_AWAY.give.nod);
    }
    // A pull that comes from a tap has no hand to show its weight: the pack
    // leans after it while the seal holds, and kicks back as it lets go.
    if (t.lean !== 0) {
      swayY += t.lean * TEAR.lean.up * PACK.height * rig.pack.s;
      swayYaw += t.lean * deg(TEAR.lean.turn);
      swayZ -= t.lean * deg(TEAR.lean.roll);
    }
    // Its seal pulled some other way than it tears: the whole pack gives
    // after the hand, and springs back out of it.
    const pull = rig.tug;
    if (stepTug(pull, dt, t.holding, reducedMotion)) moving = true;
    swayY += pull.y;
    swayYaw += pull.x * TUG.turn;
    swayZ += (pull.at.x * pull.y - pull.at.y * pull.x) * TUG.roll;
    baseEuler.set(rig.pack.rx, rig.pack.ry, rig.pack.rz);
    plainQuat.setFromEuler(baseEuler);
    baseEuler.set(
      rig.pack.rx - 0.06 * t.recoil + 0.02 * held - 0.3 * tip + swayX,
      rig.pack.ry + 0.05 * held + swayYaw,
      rig.pack.rz - 0.03 * held + swayZ,
    );
    baseQuat.setFromEuler(baseEuler);
    // The stack inside rides with everything the pouch does: spin and handling.
    extraQuat.copy(rig.packSpin).multiply(baseQuat).multiply(plainQuat.invert());
    if (pack) {
      pack.position.set(rig.pack.x + pull.x, rig.pack.y + swayY, rig.pack.z);
      pack.scale.setScalar(rig.pack.s);
      pack.quaternion.copy(rig.packSpin).multiply(baseQuat);
    }
    if (asStill.current) (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    camera.projectionMatrix.toArray(cardsCast.uLens.value);
    asStill.current = pack !== null && drawAsStill(rig, size, pack, camera);
    const flight = rig.listFlight;
    const deal = flight?.progress() ?? 0;
    const scroll = flight?.scrollY() ?? 0;
    // The cards settle the last few pixels together. Played backwards
    // this gives the visible rows an immediate lift before the fan spreads.
    const settle = flight ? smooth01((deal - 0.6) / 0.31) : 0;
    const lift = flight ? smooth01(deal / 0.5) * (1 - settle) : 0;
    if (flight) moving = true;
    rig.cards.forEach((p, i) => {
      const g = rig.objects.cards[i];
      if (g) {
        applyPose(g, p);
        // The hover's lift, along the card's own tilt (liftAlong).
        const up = liftAlong(p.rz, rig.lift[i].v);
        g.position.x += up.x;
        g.position.y += up.y;
        if (i === rig.picture.index) g.position.y -= rig.fallen.v;
        if (flight?.single) {
          // A single print lifts from its measured row, independent of where
          // the hidden hand is settling. On return the normal flip still
          // brings a reverse round to its front before the handoff.
          const { index, pose: held } = flight.single;
          if (i !== index) {
            g.position.y -= 16 * smooth01(deal / 0.28);
          } else {
            const print = flight.targets[i];
            const t = smooth01(deal / flight.travel);
            const arc = 4 * t * (1 - t);
            const z = held.z + (flight.restZ - held.z) * t + 1.4 * arc;
            const depth = 1 - z / CAMERA.distance;
            const start = (1 - t) / (1 - held.z / CAMERA.distance);
            g.position.set(
              (held.x * start + print.x * t) * depth,
              (held.y * start + (print.y + scroll) * t) * depth + 0.38 * arc,
              z,
            );
            g.rotation.set(-0.06 * arc, 0.09 * arc * Math.sign(print.x), print.rz * t);
            g.scale.setScalar((held.s * start + print.s * t) * depth);
          }
        } else if (flight) {
          // Let the rows separate before the columns close. The tighter
          // phone fan needs more of this vertical lead. Reversing the
          // same arc lifts each card back into its place in the hand.
          const print = flight.targets[i];
          const t = clampN((deal - print.delay) / flight.travel, 0, 1);
          const slide = smooth01(t);
          const arc = 4 * slide * (1 - slide);
          const lead = flight.narrow ? 0.17 : 0.09;
          // Lower the stock close to the wall as it lands to bring its
          // shadow in. Keep the hand's depth order until the rows separate.
          const z = p.z + (flight.restZ - p.z) * smooth01((deal - 0.36) / 0.54);
          const depth = 1 - z / CAMERA.distance;
          const ratio = depth / (1 - p.z / CAMERA.distance);
          // Keep offscreen cards in order without sending them the full
          // length of a tall page.
          const row = print.y + scroll;
          const edge = clampN(row, -flight.edge, flight.edge);
          const y = edge + (row - edge) * 0.35;
          const x0 = g.position.x * ratio;
          const y0 = g.position.y * ratio;
          g.position.set(
            x0 + (print.x * depth - x0) * (slide + 0.035 * arc),
            y0 + (y * depth - y0) * (slide + lead * arc) + arc * 0.5 + lift * 0.14,
            z,
          );
          g.rotation.z += (print.rz - p.rz) * slide + (print.x * depth - x0) * arc * 0.014;
          const tuck = slide + arc * 0.19;
          g.scale.setScalar(p.s * ratio * (1 - tuck) + print.s * depth * tuck * (1 + lift * 0.045));
        }
        flight?.follow(i, g.position, g.scale.x, g.rotation.z);
        if (rig.cardsInPack) {
          // The stack rides inside the pouch: rotate about the pack's centre.
          offset
            .set(p.x - rig.pack.x, p.y - rig.pack.y, p.z - rig.pack.z)
            .applyQuaternion(extraQuat);
          g.position.set(
            rig.pack.x + offset.x + pull.x,
            rig.pack.y + offset.y + swayY,
            rig.pack.z + offset.z,
          );
          tiltQuat.setFromEuler(g.rotation);
          g.quaternion.copy(extraQuat).multiply(tiltQuat);
        }
      }
      const tg = rig.objects.cardTiltGroups[i];
      if (tg) {
        // Held up, the card takes the hand's own motion on top of the tilt.
        const held = up > 0 ? flexGain(p.z) : 0;
        if (i === INTERESTS_INDEX && rig.kite.paper) tg.rotation.set(0, 0, 0);
        else if (held > 0)
          tg.rotation.set(
            limitHeld(rig.cardTilt[i].x + held * heldTilt.x),
            limitHeld(rig.cardTilt[i].y + held * heldTilt.y),
            0,
          );
        else tg.rotation.set(rig.cardTilt[i].x, rig.cardTilt[i].y, 0);
      }
      const fg = rig.objects.cardFlipGroups[i];
      if (fg) {
        const f = rig.flip[i].v;
        const gx = rig.grab[i].v;
        // The raised corner follows the turn itself, so a finger can
        // stop, reverse or throw it without interrupting a second tween.
        const angle = f * Math.PI;
        const arc = Math.sin(angle);
        const wrist = reducedMotion ? 0 : arc;
        fg.rotation.set(gx - 0.065 * wrist, angle, 0.04 * wrist);
        fg.position.z = Math.max(Math.abs(arc), Math.abs(Math.sin(gx))) * 0.9;
      }
      // The stock gives: the card held up to the camera bends as it turns,
      // its far edges trailing, and comes flat again when it rests. In the
      // pack, in the hand and set aside the cards are stiff (they lie a
      // fraction of a millimetre apart), and so is everything under reduced
      // motion.
      const body = bodies[i];
      if (body && g && tg && fg) {
        const follow = rig.flex[i];
        const bend = rig.bend[i];
        const last = facing.current[i];
        const gain = reducedMotion || rig.cardsInPack ? 0 : flexGain(p.z);
        if (gain <= 0) {
          last.known = false;
          follow.x = follow.y = follow.vx = follow.vy = 0;
        } else {
          facingQuat.copy(g.quaternion).multiply(tg.quaternion).multiply(fg.quaternion);
          facingNow[0] = facingQuat.x;
          facingNow[1] = facingQuat.y;
          facingNow[2] = facingQuat.z;
          facingNow[3] = facingQuat.w;
          // A frame after a pause measures nothing: whatever moved meanwhile
          // was not motion on screen.
          if (last.known && delta < FRAME_GAP) turning(last.q, facingNow, delta, turnRate);
          else turnRate.x = turnRate.y = 0;
          last.q[0] = facingNow[0];
          last.q[1] = facingNow[1];
          last.q[2] = facingNow[2];
          last.q[3] = facingNow[3];
          last.known = true;
          stepFlex(follow, turnRate.x, turnRate.y, dt);
        }
        bendOf(follow, gain, bend);
        bendCardBody(body, bend);
        // Until it is flat again.
        if (bend.d !== 0) moving = true;
      }
    });
    // The pen uses the flat back's actual projection, including its thickness,
    // the phone's off-centre grip and the landscape reading position. An early
    // press during a flip waits for the reverse to face us.
    const paper = rig.kite.paper;
    const back = rig.objects.cardBacks[INTERESTS_INDEX];
    if (paper && back && Math.cos(rig.flip[INTERESTS_INDEX].v * Math.PI) < -0.999) {
      const { surface } = paper;
      const { width, height } = size;
      const corner = paperCorner.set(-CARD.width / 2, CARD.height / 2, 0);
      back.localToWorld(corner).project(camera);
      const x = ((1 + corner.x) * width) / 2;
      const y = ((1 - corner.y) * height) / 2;
      back.localToWorld(corner.set(CARD.width / 2, -CARD.height / 2, 0)).project(camera);
      surface.style.left = x + "px";
      surface.style.top = y + "px";
      const wide = ((1 + corner.x) * width) / 2 - x;
      surface.style.width = wide + "px";
      // Where the sail is seen, off the paper as it is, in the paper's units.
      const k = rig.kite.flight;
      if (k) {
        const unit = 1008 / wide;
        const seen = (across: number) =>
          back
            .localToWorld(
              corner.set(
                (k.x / CARD_W - 0.5) * CARD.width + across,
                (0.5 - k.y / CARD_H) * CARD.height,
                SAIL_OFF + 0.05 * k.full,
              ),
            )
            .project(camera);
        const right = seen(1).x;
        const middle = seen(0);
        paper.seat = {
          x: (((1 + middle.x) * width) / 2 - x) * unit,
          y: (((1 - middle.y) * height) / 2 - y) * unit - 308,
          near: (((right - middle.x) * width) / 2) * (CARD.width / wide),
        };
      }
      const { print, hasScene } = ((back as THREE.Mesh).material as THREE.MeshStandardMaterial).map!
        .userData as { print?: HTMLCanvasElement; hasScene?: boolean };
      if (!surface.dataset.ready && (print || !hasScene)) {
        surface.dataset.ready = "true";
        paper.reveal(print);
      }
    }
    // A card held under a page still turns with the phone, and bends as it
    // turns: neither may keep a stage drawing that nobody can see.
    if (moving && (!hidden || flight)) invalidate();
  });
  return null;
}

/** Where the key light stands: the cards' own shading reads the same place (FORM). */
const KEY_FROM: [number, number, number] = [...FORM.from];

/**
 * The key light, the scene's only shadow caster. Variance shadow maps give
 * clean soft edges; the blur radius is driven by the rig so shadows tighten
 * when objects rest near the wall (sealed, hand) and widen when a card is
 * lifted toward the camera (inspection), the way a contact shadow behaves.
 */
function KeyLight({
  rig,
  mapSize,
  blurSamples,
}: {
  rig: Rig;
  mapSize: number;
  blurSamples: number;
}) {
  const ref = useRef<THREE.DirectionalLight>(null);
  // A new frame of video changes no silhouette. After Three has updated
  // world matrices, reuse the blurred shadow until a card actually moves.
  // While the foil is on stage its deforming seam needs a fresh pass.
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  useEffect(() => {
    const light = ref.current;
    if (!light) return;
    const shadow = light.shadow;
    const previous = scene.onBeforeRender;
    const poses = rig.cards.map(() => new THREE.Matrix4());
    let radius = -1;
    scene.onBeforeRender = function (...args) {
      previous.apply(this, args);
      if (rig.pouchOpacity > 0 || rig.bend.some((b) => b.d !== 0)) {
        shadow.autoUpdate = true;
        radius = -1;
        return;
      }
      shadow.autoUpdate = false;
      if (radius !== shadow.radius || !shadow.map) shadow.needsUpdate = true;
      radius = shadow.radius;
      rig.objects.cardFlipGroups.forEach((group, i) => {
        if (group && !poses[i].equals(group.matrixWorld)) {
          poses[i].copy(group.matrixWorld);
          shadow.needsUpdate = true;
        }
      });
    };
    return () => {
      shadow.autoUpdate = true;
      scene.onBeforeRender = previous;
    };
  }, [scene, rig, size]);
  useEffect(() => {
    rig.objects.keyLight = ref.current;
    return () => {
      rig.objects.keyLight = null;
    };
  }, [rig]);
  return (
    <directionalLight
      ref={ref}
      position={KEY_FROM}
      intensity={0.72}
      castShadow
      shadow-mapSize={[mapSize, mapSize]}
      shadow-bias={-0.0001}
      shadow-normalBias={0.02}
      shadow-radius={8}
      shadow-blurSamples={blurSamples}
      shadow-camera-left={-16}
      shadow-camera-right={16}
      shadow-camera-top={11}
      shadow-camera-bottom={-11}
      shadow-camera-near={1}
      shadow-camera-far={40}
    />
  );
}

/**
 * The grazing light of the opening scene: a narrow source, no shadow, that
 * sweeps across the sealed corner and settles into a faint rim on the strip.
 */
function GrazeLight({ rig }: { rig: Rig }) {
  const ref = useRef<THREE.DirectionalLight>(null);
  useEffect(() => {
    rig.objects.grazeLight = ref.current;
    return () => {
      rig.objects.grazeLight = null;
    };
  }, [rig]);
  return <directionalLight ref={ref} position={[3.5, 7.5, 5.5]} intensity={ENTRANCE.graze.rest} />;
}

/**
 * The stage behind everything: an invisible plane that only shows the
 * shadows falling on it. It sits just behind the pack's back, so the pouch
 * reads as grounded while lifted cards throw softer, wider shadows. The
 * cards' shadows are its own (lib/pack/cast.ts); the pack's come from the
 * key light's map, and the one gives way to the other once the pack is gone.
 */
function Wall({ rig }: { rig: Rig }) {
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const s = packPose({ width: size.width, height: size.height }).s;
  const uniforms = cardsCast;
  const material = useMemo(() => {
    const m = new THREE.ShadowMaterial({
      transparent: true,
      opacity: WALL.shade,
      color: WALL.ink,
      depthWrite: false,
    });
    m.onBeforeCompile = (shader) => castOnStage(shader, uniforms, cards.length);
    m.customProgramCacheKey = () => "stage";
    return m;
  }, [uniforms]);
  useEffect(() => () => material.dispose(), [material]);
  // Just before the stage is drawn: every card's matrix is this frame's.
  const cast = useMemo(() => {
    const inverse = new THREE.Matrix4();
    let last = -1;
    return () => {
      rig.objects.cardFlipGroups.forEach((group, i) => {
        uniforms.uCastSolid.value[i] = group ? rig.opacity[i].v : 0;
        if (group)
          inverse
            .copy(group.matrixWorld)
            .invert()
            .toArray(uniforms.uCast.value, 16 * i);
      });
      const now = performance.now();
      const step = last < 0 ? 1 : (now - last) / 1000 / CAST.handover;
      last = now;
      let moving = false;
      const ease = (u: { value: number }, to: number) => {
        if (u.value === to) return;
        const d = to - u.value;
        u.value = Math.abs(d) <= step ? to : u.value + Math.sign(d) * step;
        moving ||= u.value !== to;
      };
      // Behind the whole pack the map takes over at once: nothing of the cards shows.
      ease(uniforms.uCastMix, rig.pouchOpacity > 0 ? 0 : 1);
      ease(uniforms.uCastAbut, rig.transfer > 0 && rig.transfer < 1 ? 1 : 0);
      // The picture is one print: its pieces shade each other as they land in the hand.
      cardsOver.value = rig.transfer > 0 ? THREE.MathUtils.smoothstep(rig.transfer, 0.8, 1) : 1;
      if (moving) invalidate();
    };
  }, [rig, uniforms, invalidate]);
  return (
    <mesh
      receiveShadow
      position={[0, 0, -WALL.behind * s]}
      material={material}
      onBeforeRender={cast}
    >
      <planeGeometry args={[120, 90]} />
    </mesh>
  );
}

/**
 * Moves the wind on, for the wrapper's picture (lib/pack/print-wind.ts) and
 * the garden on GitHub's reverse. It wakes nothing by itself: the resting
 * pack's sway and, over that reverse, a clock draw the frames it rides on.
 */
function PrintWind({
  on,
  phase,
  still,
  paused,
  rig,
}: {
  on: boolean;
  phase: PackState["phase"];
  still: boolean;
  /** The visitor has stopped the art: the wind waits with it. */
  paused: boolean;
  rig: Rig;
}) {
  const wind = useRef(0);
  const gust = useRef({ x: 0, v: 0, from: 0 });
  const pointer = useThree((s) => s.pointer);
  const size = useThree((s) => s.size);
  useEffect(
    () => () => {
      printUniforms.uPrintWind.value = wind.current = 0;
    },
    [on],
  );
  useFrame((_, delta) => {
    if (!on || still || paused) return;
    const dt = Math.min(delta, 0.05);
    printUniforms.uPrintTime.value += dt;
    // It drops as the pack opens: the picture is as printed when the cards
    // take it over.
    const blows = phase === "sealed" || phase === "tearing" ? 1 : 0;
    const w = printUniforms.uPrintWind;
    const most = dt / (blows > w.value ? PRINT_WIND.rise : PRINT_WIND.drop);
    const eased = Math.min(1, Math.max(0, wind.current + Math.sign(blows - wind.current) * most));
    wind.current = eased;
    w.value = eased * eased * (3 - 2 * eased);
    // A hand that passes over the pack pushes the kite; one that turns the
    // pack leaves the kite behind.
    const g = gust.current;
    const half = ((worldHeight() / 2) * size.width) / size.height;
    const away = Math.abs(pointer.x * half - rig.pack.x) / (PACK.width * rig.pack.s);
    const passed = THREE.MathUtils.clamp(pointer.x - g.from, -0.08, 0.08);
    g.from = pointer.x;
    const { pass, turn } = PRINT_WIND.gust;
    const push =
      (rig.packGrabbed ? -pass : pass) * passed * (1 - THREE.MathUtils.smoothstep(away, 0.5, 1));
    gustOn(g, push - turn * rig.packVel.y * dt, dt);
    kiteAt(printUniforms.uPrintTime.value, g, printUniforms.uPrintKite.value);
  });
  return null;
}

function SceneContent({
  state,
  dispatch,
  rig,
  reducedMotion,
  covered,
  shut,
  underPage,
  pageUp,
  artPaused,
  github,
  calendar,
  calendarRange,
  onCalendar,
  onLoop,
  onDetailPress,
  onPutDown,
  printDetail,
  tooltipRef,
  onHover,
  keyFocused,
  printFocused = null,
  willArrive,
  onBeat,
  onResealed,
  onReady,
  onTexturesReady,
  generation,
}: Omit<SceneProps, "onFailed"> & { generation: number }) {
  const calendarRangeRef = useRef(calendarRange);
  calendarRangeRef.current = calendarRange;
  ensureSpin(rig);
  const size = useThree((s) => s.size);
  // The GPU budget follows the device, not the window's width (lowPowerDevice).
  // Asked once: a screen that changes size (a folding phone) keeps the map it has.
  const [lowPower] = useState(lowPowerDevice);
  const shadowMap = lowPower ? 768 : 1024;
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const [under] = useState(state.phase === "unfolded" ? state.index : null);
  const textures = usePackTextures(
    github,
    !willArrive || (state.phase !== "loading" && state.phase !== "arriving"),
    rig.souvenir,
    under,
    state.phase === "joined",
    state.phase === "inspecting" ? state.index : -1,
  );
  useLayoutEffect(() => {
    rig.coastReady = !!textures.coast;
    return () => {
      rig.coastReady = false;
    };
  }, [rig, textures.coast]);
  useLayoutEffect(() => {
    rig.cardsReady = !!textures.cards;
    return () => {
      rig.cardsReady = false;
    };
  }, [rig, textures.cards]);
  const [afterReady, setAfterReady] = useState(false);
  const studios = useStudios(afterReady, generation);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  // Ready means seen: once the pack's skin and the studios exist, the
  // shaders are compiled, one frame is rendered with them, and only then the
  // HTML layer is told the scene may be shown. Never twice.
  // Nothing renders before that frame: every partial frame (no studio yet,
  // no print yet) linked its own shader programs, about two thirds of the
  // wait. The cards stay out of it too: they are hidden inside the sealed
  // pack, and compile in the background once the scene is showing.
  const armed = useRef(false);
  const announced = useRef(false);
  const cardsGroup = useRef<THREE.Group>(null);
  const warmed = useRef(false);
  // Keep the first warm-up draw, then skip the stack (including its
  // shadow passes) when it is completely enclosed in opaque foil.
  useFrame(() => {
    const group = cardsGroup.current;
    if (!group || state.phase === "loading") return;
    if (state.phase === "arriving") group.visible = false;
    else if (state.phase !== "sealed" || rig.transfer > 0 || rig.resealing || rig.pouchOpacity < 1)
      group.visible = true;
    else if (warmed.current) group.visible = false;
  });
  useLayoutEffect(() => {
    if (announced.current) return;
    scene.visible = false;
    if (cardsGroup.current) cardsGroup.current.visible = false;
  }, [scene]);
  // The pack's programs are linked in the background and the scene drawn
  // once they are: drawn straight away, its first frame waited on the driver
  // for each of them (1.2 s of a busy main thread at a quarter of this
  // machine's speed, while the page was still loading everything else).
  useEffect(() => {
    if (!textures.pouch || !studios.pouch || announced.current) return;
    let alive = true;
    // Visible while the programs are requested: the lights are read from it.
    scene.visible = true;
    scene.children
      .filter((child) => child !== cardsGroup.current)
      .forEach((child) => gl.compile(child, camera, scene));
    // The cards with them, fades included: behind the opening still, where
    // the driver's work costs no frame. Requested later they were built
    // during the entrance (a frame of 0.2 s on this machine as the pack
    // turned), or during the opening if that came first.
    const g = cardsGroup.current;
    if (g) precompileWithFades(gl, g, camera, scene);
    scene.visible = false;
    // Everything asked for so far, the pouch's fading twins among them.
    linksSettled(gl).then(() => {
      if (!alive || announced.current) return;
      scene.visible = true;
      // The cards are drawn in this first frame too, unseen inside the
      // pack: a linked program still pays for its first draw (the driver
      // builds its pipeline then, 0.3 s for the cards here), and this frame
      // is the one the still covers.
      if (g) g.visible = true;
      armed.current = true;
      invalidate();
    });
    return () => {
      alive = false;
    };
  }, [textures.pouch, studios.pouch, gl, scene, camera, invalidate]);
  useFrame(() => {
    if (!armed.current || announced.current) return;
    announced.current = true;
    armed.current = false;
    // After this frame is issued, and once the GPU has drawn it.
    requestAnimationFrame(() => {
      whenDrawn(gl, () => {
        onReady();
        setAfterReady(true);
      });
    });
  });
  // On a visit that starts on the cards, their pictures hold their places
  // until the cards themselves are drawn there (data-pack-due in globals.css).
  // The last frame before it still has the pack in it. From the kite's page
  // it is the deck on its way home that is waited for.
  const dealt = useRef(false);
  useFrame(() => {
    if (dealt.current) return;
    const out = state.phase === "hand" || state.phase === "inspecting";
    const shown = out && rig.pouchOpacity === 0 && !rig.cardsInPack;
    if (!shown && !(rig.souvenir && rig.drawn)) return;
    dealt.current = true;
    requestAnimationFrame(() => {
      whenDrawn(gl, () => takeOver(rig));
    });
  });
  useEffect(() => {
    const g = cardsGroup.current;
    if (!studios.special || !g) return;
    let alive = true;
    precompileWithFades(gl, g, camera, scene);
    linksSettled(gl).then(() => {
      if (!alive) return;
      g.visible = true;
      invalidate();
    });
    return () => {
      alive = false;
    };
  }, [studios.special, gl, camera, scene, invalidate]);
  // The cards' own textures arrive after the settle and change their shader
  // programs; linked at render time that froze the resting sway for about
  // 90 ms. While the cards are still inside the sealed pack (unseen), hide
  // them, let two frames apply the new maps, link in the background, then
  // show one more card every other frame to spread out the first uploads.
  useLayoutEffect(() => {
    const g = cardsGroup.current;
    if (!textures.cards || !g) return;
    if (
      rig.souvenir ||
      !rig.cardsInPack ||
      !announced.current ||
      stateRef.current.phase !== "sealed"
    ) {
      warmed.current = true;
      return;
    }
    g.visible = false;
    let alive = true;
    const every = () => g.children.forEach((c) => (c.visible = true));
    const reveal = (k: number) => {
      if (!alive) return;
      if (k >= g.children.length || !rig.cardsInPack || stateRef.current.phase !== "sealed") {
        every();
        g.visible = true;
        warmed.current = true;
        invalidate();
        return;
      }
      g.children[k].visible = true;
      invalidate();
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => reveal(k + 1));
      });
    };
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        precompileWithFades(gl, g, camera, scene);
        linksSettled(gl).then(() => {
          if (!alive) return;
          if (stateRef.current.phase === "sealed") g.children.forEach((c) => (c.visible = false));
          g.visible = true;
          reveal(0);
        });
      });
    });
    invalidate();
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      every();
      g.visible = true;
    };
  }, [textures.cards, rig, gl, camera, scene, invalidate]);
  useEffect(() => {
    if (textures.cards) onTexturesReady?.();
  }, [textures.cards, onTexturesReady]);
  // The flat face is for what never bends (the hand's hit planes, the hidden
  // meshes that hold programs); each card's own body can.
  const flatFace = useMemo(() => cardFaceGeometry(), []);
  const bodies = useMemo(() => cards.map(() => createCardBody()), []);
  useEffect(
    () => () => {
      flatFace.dispose();
      bodies.forEach(disposeCardBody);
    },
    [flatFace, bodies],
  );

  // The strip plays whenever a front can be seen, with the open card's own
  // larger loop beside it: both follow the art's clock, so the card changes
  // between them without a skip. Nothing plays behind the sealed pouch, while
  // reading a reverse or under the list.
  const face = state.phase === "inspecting" && state.side === "front" ? state.index : -1;
  const showArt = face >= 0 || ["tearing", "opening", "hand", "joined"].includes(state.phase);
  const page = state.phase === "unfolded" ? state.index : -1;
  const garden =
    state.phase === "inspecting" && state.side === "back" && cards[state.index].id === "github";
  // A page swapped in from another (Write to me, from /work) picks its card too.
  const picked = state.phase === "inspecting" || state.phase === "unfolded" ? state.index : -1;
  const inHand = state.phase === "inspecting";
  // Before anything below asks for more: an open card's reverse goes first.
  useEffect(() => {
    if (picked >= 0) textures.cards?.illustrate(picked, inHand);
  }, [picked, inHand, textures.cards]);

  useEffect(() => {
    const art = textures.cards;
    if (!art) return;
    const { fan, videos, clock } = art;
    const own = face < 0 ? null : videos[face];
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    const allowed = !reducedMotion && !covered && !connection?.saveData;
    const rest = () => {
      for (const loop of [fan, ...videos]) loop.stop();
      clock.hold();
    };
    if (!allowed) return rest();
    if (artPaused) {
      // Paused, an opened card still gets its own larger picture: the same
      // frame the hand stopped on, and then it rests too.
      rest();
      if (!own) return;
      const settled = () => {
        rest();
        invalidate();
      };
      own.events.addEventListener("live", settled, { once: true });
      own.start(invalidate);
      return () => own.events.removeEventListener("live", settled);
    }
    if (!showArt) {
      // The front is still in sight for the first half of a turn: the art
      // goes on until it is not. Then the wind in GitHub's garden is all that
      // moves, and nothing else draws it while the reverse is read.
      let wind = 0;
      const first: ArtLoop[] = page < 0 ? [] : [fan, videos[page]];
      const shown = () => {
        for (const loop of first) if (loop.live) loop.stop();
        clock.hold();
      };
      const turned = window.setTimeout(() => {
        rest();
        // Under a page the art goes back to its first frame, the one the page's
        // own picture shows: on the way back that turns into the same drawing.
        if (first.length) clock.rewind();
        for (const loop of first) {
          if (!loop.ready) continue;
          loop.events.addEventListener("live", shown, { once: true });
          loop.start(invalidate);
        }
        if (garden) wind = window.setInterval(invalidate, WIND_DRAW_MS);
      }, ART_REST_MS);
      return () => {
        clearTimeout(turned);
        clearInterval(wind);
        for (const loop of first) {
          loop.events.removeEventListener("live", shown);
          loop.stop();
        }
      };
    }
    // One draw for each new frame of the art: the open card's, or the strip's.
    let gone = false;
    const play = () => {
      if (document.hidden) return rest();
      for (const loop of videos) if (loop !== own) loop.stop();
      // The loops are large and only for show: on a slow line they come behind
      // the five reverses, or a card turned over would wait for them.
      const go = () => {
        if (gone || document.hidden) return;
        // The strip first: it is half as large, and moves on an open card too
        // until the card's own is here.
        fan.start(() => {
          if (!own?.live) invalidate();
        });
        own?.start(invalidate);
      };
      if (fan.ready && (!own || own.ready)) go();
      else void art.expectRest().then(afterReverses).then(go);
      invalidate();
    };
    document.addEventListener("visibilitychange", play);
    // A picture on its way back from a page is the frame the art stopped on:
    // the art goes on once that is its card again.
    const { as, at } = rig.picture;
    const { back, land } = PAGE_TRIP.front;
    const home = as === "front" && at.v > 0 ? (back + land) * 1000 : 0;
    const id = home ? window.setTimeout(play, home) : play();
    return () => {
      gone = true;
      if (id) clearTimeout(id);
      document.removeEventListener("visibilitychange", play);
    };
  }, [
    textures.cards,
    face,
    showArt,
    page,
    garden,
    reducedMotion,
    covered,
    artPaused,
    invalidate,
    rig,
  ]);

  // Seen large without a playing loop (reduced motion, autoplay blocked
  // or a slow connection), sharpen only this card's small poster.
  useEffect(() => {
    if (face < 0 || !textures.cards || covered) return;
    const t = textures.cards.posters[face];
    const loop = textures.cards.videos[face];
    // Any moving picture beats a still that starts the drawing over.
    const moving = () => loop.ready || (!reducedMotion && textures.cards!.fan.ready);
    if (!t || (t.image as HTMLImageElement).width > 420 || moving()) return;
    const img = new Image();
    let gone = false;
    const timer = setTimeout(
      async () => {
        await afterOpenReverse();
        if (gone || moving()) return;
        img.onload = () => {
          if (moving()) return;
          t.dispose();
          t.image = img;
          t.needsUpdate = true;
          loop.events.dispatchEvent(new Event("posterready"));
          invalidate();
        };
        img.src = artSrc(cards[face].artAsset).poster;
      },
      reducedMotion || (!loop.video && typeof VideoDecoder === "undefined") ? 0 : 600,
    );
    return () => {
      gone = true;
      clearTimeout(timer);
      img.onload = null;
    };
  }, [face, textures.cards, covered, reducedMotion, invalidate]);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __packGl?: unknown }).__packGl = gl;
      // The feel constants, live: a strip of frames can be shot at several values without a rebuild.
      (window as unknown as { __packTune?: unknown }).__packTune = {
        FLEX,
        HOLD,
        cardLight,
      };
    }
    // three's shader error checks read each program's log on its first draw,
    // which waits for the driver's link: about 6 ms per program, five at once
    // when the cards first draw inside the sealed pack. The shaders are fixed,
    // so the checks only cost frames; `?debug=gl` turns them back on in development.
    gl.debug.checkShaderErrors =
      process.env.NODE_ENV !== "production" &&
      new URLSearchParams(window.location.search).get("debug") === "gl";
  }, [gl]);

  // One quiet reward, once the fifth distinct reverse has been read and the
  // cards are back in the fan. The list can cover the hand for any duration.
  const seen = useRef(new Set<number>());
  const celebrated = useRef(false);
  const reading = state.phase === "inspecting" && state.side === "back" ? state.index : -1;
  useEffect(() => {
    if (covered || celebrated.current) return;
    if (reading >= 0) seen.current.add(reading);
    if (state.phase !== "hand" || seen.current.size !== cards.length || reducedMotion) return;
    const sweep = gsap.fromTo(
      rig.shine,
      { value: -1.55 },
      {
        value: 1.55,
        delay: 0.46,
        duration: 1.35,
        ease: "sine.inOut",
        onUpdate: invalidate,
        onStart: () => {
          celebrated.current = true;
        },
      },
    );
    return () => {
      sweep.kill();
      rig.shine.value = -2;
      invalidate();
    };
  }, [covered, state.phase, reading, reducedMotion, rig, invalidate]);
  // Latest state for handlers without re-binding them every render.
  const stateRef = useRef(state);
  stateRef.current = state;
  const vp = useRef({ width: size.width, height: size.height });
  vp.current = { width: size.width, height: size.height };

  /** A press on a card; `calendar` marks a press that began on a calendar day and stays there. */
  // `downUv` is the press's own uv vector: while the pointer is captured, fiber
  // hands that same intersection back whenever the ray misses the card, so a
  // delivered uv that *is* this instance means "not over the card any more".
  const cardGesture = useRef<{
    g: Gesture;
    index: number;
    /** Pressed on a hand proxy: the proxies own it, never the visual cards. */
    hand?: boolean;
    /** Pressed on a calendar day: a tap there, or a slide across the days. */
    calendar?: boolean;
    preview?: boolean;
    /** The slide across the days has begun: it keeps to them. */
    days?: boolean;
    /** When the ray last met the card itself (see onCardMove). */
    met?: number;
    /** The second press of a double: the card goes on turning under it, unless it is dragged. */
    again?: boolean;
    /** How far out of the hand the card was when the finger began to pull it up (rig.lift). */
    raised?: number;
    downUv?: THREE.Vector2;
  } | null>(null);
  /** When the open card last changed, or turned: a press right after it is the same press twice. */
  const changedAt = useRef(-Infinity);
  const openSide = state.phase === "inspecting" ? `${state.index}${state.side}` : "";
  useLayoutEffect(() => {
    if (openSide) changedAt.current = performance.now();
  }, [openSide]);
  const suppressor = useRef(new ClickSuppressor()).current;

  /** Ends a capture on release, so fiber has nothing left to flush afterwards. */
  const release = (e: ThreeEvent<PointerEvent>) => {
    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
  };
  const capture = (e: ThreeEvent<PointerEvent>) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  /** The card leans toward the point of it under the pointer, as if pressed there (`by` degrees at an edge). */
  const setTiltFromUv = (i: number, e: ThreeEvent<PointerEvent>, by: number = TILT.card) => {
    if (reducedMotion || !e.uv) return;
    const x = e.uv.x * 2 - 1;
    const y = e.uv.y * 2 - 1;
    rig.cardTilt[i].ty = deg(by) * x;
    rig.cardTilt[i].tx = -deg(by) * y;
  };

  /** The open card's reverse faces the visitor: nothing printed on it answers before that. */
  const reads = (i: number) => {
    const s = stateRef.current;
    return (
      s.phase === "inspecting" &&
      s.index === i &&
      s.side === "back" &&
      Math.cos(rig.flip[i].v * Math.PI) * Math.cos(rig.grab[i].v) < -0.9
    );
  };

  /* ---------- The printed action on the reverse is a real link ---------- */
  // The action's paper plate in texture UV (see drawBackScene), with a little
  // slack around it.
  const overReverseAction = (i: number, e: ThreeEvent<PointerEvent>): boolean => {
    if (!reads(i) || !e.uv) return false;
    if (!cards[i].primaryAction) return false;
    const u = e.uv.x;
    const v = e.uv.y;
    // A finger gets the reverse's whole footer zone (about 50 px tall on a
    // small phone, against 23 for the exact band): a near miss used to turn
    // the card over instead of opening its page.
    if (e.pointerType === "touch") return u > 0.02 && u < 0.7 && v > 0 && v < 0.2;
    const p = actionPlates.get(cards[i].id);
    const slack = 0.015;
    return (
      !!p &&
      u > p.x - slack &&
      u < p.x + p.w + slack &&
      1 - v > p.y - slack &&
      1 - v < p.y + p.h + slack
    );
  };
  const activateAction = useCallback(
    (i: number, aside: boolean) => {
      const action = cards[i].primaryAction;
      if (!action) return;
      if (action.kind === "external" || aside)
        window.open(
          action.kind === "external" ? action.href : action.route,
          "_blank",
          "noopener,noreferrer",
        );
      else dispatch({ type: "UNFOLD", route: action.route });
    },
    [dispatch],
  );
  /** The linked row of the reverse under the pointer; a finger gets more slack. */
  const rowUnder = (i: number, e: ThreeEvent<PointerEvent>) => {
    if (!reads(i) || !e.uv) return null;
    return rowLinkAt(cards[i].id, e.uv.x, e.uv.y, e.pointerType === "touch");
  };
  const { answer, focus: ringPrint } = usePrintedAnswer(
    useCallback(
      (i) => [textures.cards?.backs[i] ?? null, textures.cards?.backsEarlier[i] ?? null],
      [textures.cards],
    ),
    reducedMotion,
  );
  /** What a release here follows, in the order it is asked for (see onCardUp). */
  const printUnder = (i: number, e: ThreeEvent<PointerEvent>) => {
    if (calendarAt(i, e) || skyUnder(i, e) || detailUnder(i, e) || !e.uv) return null;
    // A finger's tap only puts away the day that is shown.
    if (e.pointerType === "touch" && lastPointerCell.current) return null;
    if (overReverseAction(i, e)) return actionPlates.get(cards[i].id) ?? null;
    return rowUnder(i, e);
  };
  const setCursor = useCallback(
    (c: string) => {
      if (gl.domElement.style.cursor !== c) gl.domElement.style.cursor = c;
    },
    [gl],
  );

  /* ---------- The printed calendar: a day under the pointer ---------- */
  const calendarAt = (i: number, e: ThreeEvent<PointerEvent>) => {
    if (i !== GITHUB_INDEX || !github || !e.uv || !reads(i)) return null;
    const layout = calendarLayouts.get(`github:${calendarRangeRef.current}`);
    return layout ? calendarCellAt(layout, e.uv.x, e.uv.y) : null;
  };
  const kiteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(kiteTimer.current), []);
  /** The kite's sky under a point of the Interests reverse; null over its text and with reduced motion. */
  const skyUnder = (i: number, e: ThreeEvent<PointerEvent>) => {
    if (i !== INTERESTS_INDEX || reducedMotion || !rig.kite.flight || !e.uv) return null;
    if (!reads(i)) return null;
    return skyAt(e.uv.x, e.uv.y);
  };
  const detailUnder = (i: number, e: ThreeEvent<PointerEvent>) => {
    return (
      !reducedMotion &&
      textures.cards?.backs[i].userData.hasScene &&
      reads(i) &&
      e.uv &&
      onDetail(cards[i].id, e.uv.x, e.uv.y)
    );
  };
  const lastPointerCell = useRef<string | null>(null);
  const pointCalendar = useCallback(
    (cell: { week: number; day: number } | null) => {
      const key = cell ? `${cell.week}-${cell.day}` : null;
      if (key === lastPointerCell.current) return;
      lastPointerCell.current = key;
      onCalendar(cell ? { ...cell, source: "pointer" } : null, "pointer");
    },
    [onCalendar],
  );
  useEffect(() => {
    // A tear keeps the grabbing cursor its press set; finishTear clears it.
    if (state.phase !== "hand" && state.phase !== "inspecting" && state.phase !== "tearing")
      setCursor("");
  }, [state.phase, setCursor]);

  /* ---------- Tear strip: the hand pinches the corner and pulls ---------- */
  const spin = useRef<{
    id: number;
    x: number;
    y: number;
    t: number;
    vx: number;
    vy: number;
    dragging: boolean;
    /** The last move it took: one move can reach a turned pack's lid and the body both. */
    last?: PointerEvent;
  } | null>(null);

  /** One drag of the strip: where the pointer met the hand plane at the start, and its pace. */
  const tear = useRef<{
    id: number;
    start: THREE.Vector3;
    origin: Vec3;
    lastX: number;
    lastT: number;
    vx: number;
    /** Where the press began on screen, and whether it has moved past a tap since. */
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  /** Pointers held down right now, as the window sees them. */
  const held = useRef(new Set<number>());
  /** Two fingers are zooming the page: neither moves anything until both are up. */
  const pinching = useRef(false);
  /** Ends what one pointer was doing, as if it had been taken away. */
  const letGo = useRef<(id: number) => void>(() => {});
  useEffect(() => {
    let since = 0;
    const press = (e: PointerEvent) => {
      if (held.current.size === 0) since = e.timeStamp;
      // A second finger beside one that has only just landed: a pinch. One
      // that comes later is a palm, and leaves the drag alone.
      else if (
        e.pointerType === "touch" &&
        e.target === gl.domElement &&
        e.timeStamp - since < GESTURE.pinchMs
      ) {
        pinching.current = true;
        held.current.forEach((id) => letGo.current(id));
      }
      held.current.add(e.pointerId);
    };
    const lift = (e: PointerEvent) => {
      held.current.delete(e.pointerId);
      if (held.current.size > 0) return;
      pinching.current = false;
      // With no pointer down, no finger is on the open card either (a press
      // whose end the card's own handlers never saw).
      rig.hold.touched = false;
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", lift, true);
    window.addEventListener("pointercancel", lift, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", lift, true);
      window.removeEventListener("pointercancel", lift, true);
    };
  }, [rig, gl]);
  // Zoomed in, a finger moves the page and not the card.
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const zoomed = () => document.documentElement.toggleAttribute("data-zoomed", view.scale > 1.01);
    zoomed();
    view.addEventListener("resize", zoomed);
    return () => {
      view.removeEventListener("resize", zoomed);
      document.documentElement.removeAttribute("data-zoomed");
    };
  }, []);
  /**
   * Another pointer still holds a gesture (a seal pull, a spin, a swipe or a
   * turn): a second finger or a palm never takes it over. A gesture whose
   * pointer is no longer down blocks nothing, and each is checked on its own,
   * so a stale one never hides a live one.
   */
  const heldByOther = (e: ThreeEvent<PointerEvent>): boolean =>
    pinching.current ||
    [tear.current?.id, spin.current?.id, cardGesture.current?.g.pointerId].some(
      (id) => id !== undefined && id !== e.pointerId && held.current.has(id),
    );

  /** Where the pointer's ray meets the hand plane, in pack-local centimetres. */
  const handPoint = useCallback(
    (e: ThreeEvent<PointerEvent>, out: THREE.Vector3): boolean => {
      const pack = rig.objects.pack;
      if (!pack) return false;
      invMat.copy(pack.matrixWorld).invert();
      rayLocal.copy(e.ray).applyMatrix4(invMat);
      return rayLocal.intersectPlane(handPlane, out) !== null;
    },
    [rig],
  );

  /**
   * Moves the hand for a pointer position; returns the progress it implies.
   * The pace along the seam is measured from moves only (a release carries
   * no new displacement and would only dilute it).
   */
  const followPointer = useCallback(
    (e: ThreeEvent<PointerEvent>, measure = true): number => {
      const g = tear.current;
      if (!g || !handPoint(e, hit)) return rig.tear.progress;
      const rest = g.origin;
      const target = rig.tear.handTarget;
      const along = alongSeam(g.start.x, hit.x - g.start.x, hit.y - g.start.y);
      target.x = tearReach(g.start.x, g.start.x + along, rest.x);
      target.y = clampN(rest.y + (hit.y - g.start.y), tearY - 0.8, tearY + 3);
      target.z = TEAR.handZ;
      if (measure) {
        const dt = Math.max(1, e.timeStamp - g.lastT) / 1000;
        g.vx = g.vx * 0.5 + ((target.x - g.lastX) / dt) * 0.5;
        g.lastX = target.x;
        g.lastT = e.timeStamp;
        const cm = worldHeight() / size.height;
        pullTug(rig.tug, (e.clientX - g.x) * cm, (g.y - e.clientY) * cm, rig.tear.progress);
      }
      return Math.max(0, Math.min(1, (target.x + W / 2 - TEAR.bite) / (W - TEAR.bite)));
    },
    [rig, handPoint, size.height],
  );

  const onStripDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const phase = stateRef.current.phase;
      if ((phase !== "sealed" && phase !== "arriving") || tear.current) return;
      if (heldByOther(e)) {
        e.stopPropagation();
        return;
      }
      // While a put-away is still closing the pack there is no seal to pinch
      // yet: the press falls through, as on any other part of the pack. A
      // tear started here would stop the put-away halfway.
      if (rig.withdraw > 0.001 || rig.resealing) return;
      // A rotated pack can't be torn; grabbing the lid area spins it instead.
      // On its way round to the front it can: it comes the rest of the way in
      // the hand that pulls the seal.
      const near = rig.packFace === "front" ? SPIN.comingRound : SPIN.frontFacing;
      if (packFacing(rig) < near) {
        onBodyDownRef.current?.(e);
        return;
      }
      const start = new THREE.Vector3();
      if (!handPoint(e, start)) return;
      e.stopPropagation();
      capture(e);
      stillSpin(rig);
      gsap.killTweensOf(rig.tear);
      gsap.killTweensOf(rig.tear.handTarget);
      const rest = { ...rig.tear.hand };
      rig.tear.handTarget = { ...rest };
      rig.tear.holding = true;
      rig.tug.at = { x: start.x * rig.pack.s, y: start.y * rig.pack.s };
      tear.current = {
        id: e.pointerId,
        start,
        origin: rest,
        lastX: rest.x,
        lastT: e.timeStamp,
        vx: 0,
        x: e.clientX,
        y: e.clientY,
        moved: false,
      };
      if (e.pointerType !== "touch") setCursor("grabbing");
      if (phase === "arriving") dispatch({ type: "ARRIVED" });
      dispatch({ type: "TEAR_START" });
    },
    [dispatch, rig, handPoint, setCursor],
  );

  const onStripMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const g = tear.current;
      if (!g) {
        // A spin begun on a turned pack's lid holds the lid's hit plane: its
        // moves come here, and turn the pack as they would on the body.
        if (spin.current?.id === e.pointerId) {
          onBodyMoveRef.current(e);
          return;
        }
        // Not while a put-away closes the pack: a press there falls through.
        if (
          stateRef.current.phase === "sealed" &&
          rig.withdraw <= 0.001 &&
          !rig.resealing &&
          e.pointerType !== "touch"
        ) {
          e.stopPropagation();
          setCursor("grab");
        }
        return;
      }
      if (g.id !== e.pointerId) return;
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) > GESTURE.dragThreshold)
        g.moved = true;
      e.stopPropagation();
      const p = followPointer(e);
      invalidate();
      // The lid lets go in the hand once the seam is all but torn.
      if (p >= TEAR.finish) {
        tear.current = null;
        rig.tear.holding = false;
        dropTug(rig.tug);
        if (e.pointerType !== "touch") setCursor("");
        dispatch({ type: "OPEN" });
      }
    },
    [rig, invalidate, followPointer, dispatch, setCursor],
  );

  const finishTear = useCallback(
    (e: ThreeEvent<PointerEvent> | null, cancel: boolean) => {
      const g = tear.current;
      if (!g) return;
      if (e && g.id !== e.pointerId) return;
      if (e) release(e);
      tear.current = null;
      rig.tear.holding = false;
      dropTug(rig.tug);
      setCursor("");
      const phase = stateRef.current.phase;
      if (phase !== "tearing" && phase !== "sealed") return;
      // A tap on the seal opens, like a tap on the pack.
      if (e && !cancel && !g.moved) {
        dispatch({ type: "OPEN" });
        return;
      }
      // The release position counts too, and so does a flick along the seam.
      let p = rig.tear.progress;
      if (e && !cancel) {
        tear.current = g;
        p = Math.max(p, followPointer(e, false));
        tear.current = null;
      }
      const stale = !e || e.timeStamp - g.lastT > 90;
      const flick = !stale && g.vx > TEAR.flick && p > 0.2;
      if (!cancel && (p >= TEAR.commit || flick)) {
        dispatch({ type: "OPEN" });
        return;
      }
      if (phase === "tearing") dispatch({ type: "TEAR_CANCEL" });
      // The sealed phase owns cancellation's return, from the live hand.
    },
    [dispatch, rig, followPointer, setCursor],
  );

  const onStripUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      finishTear(e, false);
      // A spin begun on a turned pack's lid holds the lid's hit plane, so a
      // release over the lid alone never reaches the body: it ends here, as
      // it would there (a tap opens, a drag keeps its momentum). A spin left
      // running would keep the resting sway away and turn the pack under a
      // hovering mouse.
      if (spin.current?.id === e.pointerId) onBodyUpRef.current(e);
    },
    [finishTear],
  );
  const onStripCancel = useCallback(
    (e: ThreeEvent<PointerEvent>) => finishTear(e, true),
    [finishTear],
  );
  const onStripLeave = useCallback(() => {
    if (!tear.current) setCursor("");
  }, [setCursor]);

  // Lost capture (e.g. the browser took over a scroll) ends any gesture.
  useEffect(() => {
    const el = gl.domElement;
    const lost = (e: Event) => {
      // Capture is also released after every ordinary pointerup; only a loss
      // while the button is still held means the gesture was taken from us.
      if ((e as PointerEvent).buttons === 0) return;
      if (tear.current) finishTear(null, true);
      cardGesture.current = null;
      spin.current = null;
      rig.packGrabbed = false;
      // A frame for the released pack.
      invalidate();
    };
    el.addEventListener("lostpointercapture", lost);
    return () => el.removeEventListener("lostpointercapture", lost);
  }, [gl, finishTear, rig, invalidate]);

  /* ---------- Pack body: trackball spin with momentum; tap opens ---------- */
  const onBodyDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const phase = stateRef.current.phase;
      if ((phase !== "sealed" && phase !== "arriving") || tear.current) return;
      e.stopPropagation();
      if (heldByOther(e)) return;
      capture(e);
      if (phase === "arriving") dispatch({ type: "ARRIVED" });
      rig.packGrabbed = true;
      if (e.pointerType !== "touch") setCursor("grabbing");
      invalidate();
      stillSpin(rig);
      rig.packReturn = null;
      spin.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        t: e.timeStamp,
        vx: 0,
        vy: 0,
        dragging: false,
      };
    },
    [rig, invalidate, setCursor, dispatch],
  );
  const onBodyDownRef = useRef(onBodyDown);
  onBodyDownRef.current = onBodyDown;

  const onBodyMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const g = spin.current;
      if (!g) {
        if (stateRef.current.phase === "sealed" && !rig.resealing && e.pointerType !== "touch") {
          e.stopPropagation();
          setCursor("grab");
        }
        return;
      }
      if (g.id !== e.pointerId || g.last === e.nativeEvent) return;
      g.last = e.nativeEvent;
      e.stopPropagation();
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      const dt = Math.max(1, e.timeStamp - g.t) / 1000;
      if (!g.dragging && Math.hypot(e.clientX - g.x, e.clientY - g.y) > GESTURE.dragThreshold)
        g.dragging = true;
      if (!g.dragging) {
        // Still within the tap threshold: keep the origin so a tap doesn't rotate.
        return;
      }
      if (rig.resealing) {
        // A put-away is still closing the pack: it does not turn yet. The
        // turn starts from where the pointer is once it can.
        g.x = e.clientX;
        g.y = e.clientY;
        g.t = e.timeStamp;
        return;
      }
      spinBy(rig, dy * SPIN.perPx, dx * SPIN.perPx);
      // Smoothed angular velocity for the release momentum.
      g.vx = g.vx * 0.5 + ((dy * SPIN.perPx) / dt) * 0.5;
      g.vy = g.vy * 0.5 + ((dx * SPIN.perPx) / dt) * 0.5;
      g.x = e.clientX;
      g.y = e.clientY;
      g.t = e.timeStamp;
      invalidate();
    },
    [rig, invalidate, setCursor],
  );
  const onBodyLeave = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (spin.current || stateRef.current.phase !== "sealed") return;
      if (e.intersections.some((h) => h.eventObject === e.eventObject)) return;
      setCursor("");
    },
    [setCursor],
  );
  const onBodyMoveRef = useRef(onBodyMove);
  onBodyMoveRef.current = onBodyMove;

  const onBodyUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const g = spin.current;
      if (!g || g.id !== e.pointerId) return;
      e.stopPropagation();
      release(e);
      spin.current = null;
      rig.packGrabbed = false;
      setCursor("");
      if (!g.dragging) {
        dispatch({ type: "OPEN" });
        return;
      }
      suppressor.suppress(e.timeStamp);
      // Momentum only if the last movement was recent (a held-still release stops dead).
      const stale = e.timeStamp - g.t > 80;
      rig.packVel.x = stale ? 0 : clampN(g.vx, -SPIN_CAP, SPIN_CAP);
      rig.packVel.y = stale ? 0 : clampN(g.vy, -SPIN_CAP, SPIN_CAP);
      invalidate();
    },
    [rig, dispatch, invalidate, suppressor, setCursor],
  );
  const onBodyUpRef = useRef(onBodyUp);
  onBodyUpRef.current = onBodyUp;

  const onBodyCancel = useCallback(() => {
    spin.current = null;
    rig.packGrabbed = false;
    invalidate();
  }, [rig, invalidate]);

  /* ---------- Cards ---------- */
  /* ---------- Hover: lift out of the fan; the hand opens around it ---------- */
  const hovered = useRef<number | null>(null);
  /** `cap` bounds each move's end in seconds (keys keep their own pace); the pointer has none. `slow`: nobody is pointing. */
  const applyHover = useCallback(
    (h: number | null, cap = Infinity, slow?: { duration: number; ease: string }) => {
      const s = stateRef.current;
      if (s.phase !== "hand") return;
      hovered.current = h;
      const parting = handParting(vp.current, h, s.focus);
      rig.cards.forEach((c, i) => {
        gsap.to(c, {
          x: handPose(vp.current, i, s.focus).x + parting[i],
          duration: Math.min(TIMING.hover + 0.04, cap),
          ease: EASE.hover,
          ...slow,
          overwrite: "auto",
          onUpdate: invalidate,
        });
        // No card changes places with another: the lifted card rises out of
        // its place and sinks back into it, under the card on its right.
        const rising = h === i;
        const sinking = !rising && rig.lift[i].v > 0.001;
        gsap.to(rig.lift[i], {
          v: rising ? HAND.hoverLift : 0,
          duration: Math.min(sinking ? TIMING.hoverOut : TIMING.hover, cap),
          ease: EASE.hover,
          ...slow,
          overwrite: true,
          onUpdate: invalidate,
        });
      });
    },
    [rig, invalidate],
  );

  /* ---------- The hand: proxies own hover, taps and swipes ---------- */
  /**
   * A finger dragging across the hand on a phone: the fan follows it, from
   * wherever it was when the drag began (`from`, world units off its rest).
   */
  const swipe = useRef<{
    /** The fan's place when the finger took it, in cards (a fraction mid-step). */
    from: number;
    /** Where the finger has it now. */
    at: number;
    t0: number;
    vx: number;
    lastX: number;
    lastT: number;
  } | null>(null);
  /** The fan comes back to its focus from wherever the finger left it. */
  const settleHand = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== "hand") return;
    turnFan(rig, () => vp.current, s.focus, {
      // Reduced motion shortens the settle, never cuts it.
      duration: reducedMotion ? TIMING.reducedMotion : TIMING.gestureSettle,
      direct: reducedMotion,
      onUpdate: invalidate,
    });
    invalidate();
  }, [rig, reducedMotion, invalidate]);
  /**
   * The card likely picked next gets its reverse's picture, on the graphics
   * card too, while nothing moves: at the press that work held the card in
   * the hand for a moment, a fifth of a second on an iPhone.
   */
  const likely = useRef(0);
  const prepare = useCallback(
    (index: number, rest: number) => {
      window.clearTimeout(likely.current);
      const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
      if (!textures.cards || !cards[index] || connection?.saveData) return;
      const lay = () => {
        if (cardGesture.current?.g.dragging) likely.current = window.setTimeout(lay, rest);
        else textures.cards?.illustrate(index);
      };
      likely.current = window.setTimeout(lay, rest);
    },
    [textures.cards],
  );
  useEffect(() => {
    // The hand's front card on a phone, and the next one while a card is read.
    if (state.phase === "hand" && oneCardHand(vp.current)) prepare(state.focus, 1000);
    else if (state.phase === "inspecting") {
      textures.cards?.expect(state.index + 1);
      prepare(state.index + 1, 800);
    }
    return () => window.clearTimeout(likely.current);
  }, [state, prepare, textures.cards]);
  // The pages in the top bar are a press away from here, and so is every
  // card: on a slow line one turned over had half a reverse for a second.
  const resting = state.phase === "hand";
  useEffect(() => {
    const ready = textures.cards;
    if (!resting || !ready) return;
    const pages = window.setTimeout(ready.readyPages, 700);
    const reverses = window.setTimeout(ready.expectRest, 1600);
    return () => {
      window.clearTimeout(pages);
      window.clearTimeout(reverses);
    };
  }, [resting, textures.cards]);
  /** The first card is up by itself, just out of the pack (HAND.first). */
  const showsFirst = useRef(false);
  const hoverOwner = useCallback(
    (i: number | null, cap?: number) => {
      // Whoever points at a card has the hand from here.
      showsFirst.current = false;
      if (hovered.current === i) return;
      applyHover(i, cap);
      onHover?.(i);
      if (i !== null) prepare(i, 160);
    },
    [applyHover, onHover, prepare],
  );
  // On a desktop the fan never moves with focus, so keys show it the way a
  // pointer does: the focused card takes the hover, at the keys' pace.
  // The card already current when the focus reaches it (the hand after Enter
  // on the pack) changes no state: keyFocused says so.
  const wasFocused = useRef(false);
  useEffect(() => {
    const left = wasFocused.current && !keyFocused;
    wasFocused.current = !!keyFocused;
    if (state.phase !== "hand" || oneCardHand(vp.current)) return;
    if (state.via !== "keyboard" && !keyFocused && !left) return;
    const pace = reducedMotion ? TIMING.reducedMotion : TIMING.keyboard;
    if (left) {
      // It comes down as the focus goes, unless a press on a card took it.
      if (hovered.current === state.focus && !cardGesture.current) hoverOwner(null, pace);
      return;
    }
    // The hand's timeline has just reset every lift, the hovered card's too.
    hovered.current = null;
    hoverOwner(state.focus, pace);
  }, [state, keyFocused, hoverOwner, reducedMotion]);
  // Once, at the first opening, and never over a key's own highlight.
  const cameFrom = useRef(state.phase);
  const hasShown = useRef(false);
  useEffect(() => {
    const opened = cameFrom.current === "opening" && state.phase === "hand";
    cameFrom.current = state.phase;
    if (!opened || hasShown.current || reducedMotion || oneCardHand(vp.current)) return;
    hasShown.current = true;
    const { after, rise, hold, sink, ease } = HAND.first;
    const up = window.setTimeout(() => {
      if (hovered.current !== null) return;
      showsFirst.current = true;
      applyHover(0, undefined, { duration: rise, ease });
    }, after * 1000);
    const down = window.setTimeout(
      () => {
        if (showsFirst.current) applyHover(null, undefined, { duration: sink, ease });
        showsFirst.current = false;
      },
      (after + rise + hold) * 1000,
    );
    return () => {
      window.clearTimeout(up);
      window.clearTimeout(down);
      showsFirst.current = false;
    };
  }, [state.phase, reducedMotion, applyHover]);
  const onHandEnter = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      if (stateRef.current.phase !== "hand") return;
      if (e.pointerType !== "touch") setCursor("pointer");
      if (e.pointerType === "touch" || reducedMotion || oneCardHand(vp.current)) return;
      hoverOwner(i);
    },
    [hoverOwner, reducedMotion, setCursor],
  );
  const onHandLeave = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      if (hovered.current === i) {
        // Still over the hand, the card now under the pointer takes the hover
        // from this one directly. Fiber sends this leave before that card's
        // move, so clearing it here left a moment of no hover: the card
        // leaving dropped on the entrance timing.
        const next = handOwner(e, i);
        const takes =
          next !== null && e.pointerType !== "touch" && !reducedMotion && !oneCardHand(vp.current);
        hoverOwner(takes ? next : null);
      }
      if (!cardGesture.current) setCursor("");
    },
    [hoverOwner, setCursor, reducedMotion],
  );
  /** A card pulled up in the hand is let go: it sinks back into its place, or to where a pointer has it. */
  const lower = useCallback(
    (i: number) => {
      gsap.to(rig.lift[i], {
        v: hovered.current === i ? HAND.hoverLift : 0,
        duration: reducedMotion ? TIMING.reducedMotion : TIMING.gestureSettle,
        ease: EASE.out,
        overwrite: true,
        onUpdate: invalidate,
      });
    },
    [rig, reducedMotion, invalidate],
  );
  /** Or it is picked: it goes on from where the pull has it. */
  const pickRaised = useCallback(
    (i: number) => {
      gsap.killTweensOf(rig.lift[i]);
      const card = rig.cards[i];
      const { x, y } = liftAlong(card.rz, rig.lift[i].v);
      card.x += x;
      card.y += y;
      rig.lift[i].v = 0;
    },
    [rig],
  );
  useEarlyPick(rig, state, shut, pageUp, {
    raise: (i) => {
      gsap.to(rig.lift[i], {
        v: HAND.hoverLift,
        duration: reducedMotion ? 0 : TIMING.hover,
        ease: EASE.hover,
        overwrite: true,
        onUpdate: invalidate,
      });
    },
    lower,
    pick: (i) => {
      pickRaised(i);
      dispatch({ type: "PICK", index: i, side: pickSide(oneCardHand(vp.current)) });
    },
    point: (i) => {
      if (reducedMotion || oneCardHand(vp.current)) return;
      setCursor("pointer");
      hoverOwner(i);
    },
  });
  const onHandDown = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      if (stateRef.current.phase !== "hand" || heldByOther(e)) return;
      capture(e);
      cardGesture.current = {
        g: beginGesture(e.pointerId, e.clientX, e.clientY, e.timeStamp),
        index: i,
        hand: true,
        downUv: e.uv,
      };
      // Keys can move the highlight off the card a resting pointer is on; the
      // press hands it back, so the lifted card is the card the click picks.
      // Touch never takes the hover, so a press doesn't either. In a phone's
      // fan the card gives a little where the finger is, from the touch
      // itself, until the finger swipes or lets go. (The wide hand's cards
      // lie almost in one plane: a lean there would cut through a neighbour.)
      if (e.pointerType === "touch") {
        if (oneCardHand(vp.current)) {
          setTiltFromUv(i, e, HAND.touchLean);
          invalidate();
        }
      } else if (!reducedMotion && !oneCardHand(vp.current)) hoverOwner(i);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hoverOwner, reducedMotion, rig, invalidate],
  );
  const onHandMove = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      const cg = cardGesture.current;
      if (cg && cg.index === i && cg.g.pointerId === e.pointerId) {
        const wasDragging = cg.g.dragging;
        cg.g = moveGesture(cg.g, e.clientX, e.clientY, e.timeStamp);
        const s = stateRef.current;
        // A press that became a drag is no longer a press on that card.
        if (cg.g.dragging && !wasDragging) {
          rig.cardTilt[i].tx = 0;
          rig.cardTilt[i].ty = 0;
          invalidate();
        }
        // Pulled up, a card comes out of the hand there and then.
        const { dx, dy } = gestureDelta(cg.g);
        const one = oneCardHand(vp.current);
        const up = Math.min(GESTURE.pullGive, -dy - Math.abs(dx) * (one ? 1.2 : 0.6));
        if (s.phase === "hand" && -dy > GESTURE.pullUp && up > 0) {
          cardGesture.current = null;
          swipe.current = null;
          suppressor.suppress(e.timeStamp);
          release(e);
          if (cg.raised !== undefined) pickRaised(i);
          dispatch({ type: "PICK", index: i, side: pickSide(one) });
          return;
        }
        // On the way there it comes with the finger.
        if (s.phase === "hand" && (up > 0 || cg.raised !== undefined)) {
          if (cg.raised === undefined) {
            gsap.killTweensOf(rig.lift[i]);
            cg.raised = rig.lift[i].v;
          }
          const given = Math.max(0, up) * (1 - Math.max(0, up) / (2 * GESTURE.pullGive));
          rig.lift[i].v = cg.raised + given * pxAt(vp.current, rig.cards[i].z);
          invalidate();
        }
        if (cg.g.dragging && s.phase === "hand" && one) {
          // The whole fan follows the finger: the card under it stays under
          // it, and the leans, sizes and depths turn with it. Past either end
          // it still moves, but less the further it is pulled: a spring, not
          // a wall.
          if (!wasDragging) {
            // The finger takes the fan from wherever it is now (a step may
            // still be landing): what is left of that move eases out under it.
            const from = rig.fan.at;
            takeFan(rig, vp.current, from);
            swipe.current = {
              from,
              at: from,
              t0: e.timeStamp,
              vx: 0,
              lastX: e.clientX,
              lastT: e.timeStamp,
            };
          }
          const sw = swipe.current!;
          // A move can arrive twice (the hit and the capture): measure it once.
          if (e.timeStamp !== sw.lastT) {
            const dt = Math.max(1, e.timeStamp - sw.lastT);
            sw.vx = sw.vx * 0.5 + ((e.clientX - sw.lastX) / dt) * 0.5;
            sw.lastX = e.clientX;
            sw.lastT = e.timeStamp;
          }
          const last = rig.cards.length - 1;
          // The front card goes with the finger, then the next one comes in
          // with it; the ones after take more of a pull.
          const went = fanFrom(vp.current, sw.from, -dx) - sw.from;
          const extra = Math.max(0, Math.abs(went) - 1) * (1 - HAND.farther);
          let at = went + sw.from - Math.sign(went) * extra;
          const past = at < 0 ? -at : at > last ? at - last : 0;
          if (past > 0) {
            const give = HAND.overdrag * (1 - Math.exp(-past / HAND.overdrag));
            at = at < 0 ? -give : last + give;
          }
          sw.at = at;
          rig.fan.at = at;
          rig.fan.left = Math.exp(-(e.timeStamp - sw.t0) / HAND.grabEase);
          placeFan(rig, vp.current);
          invalidate();
        }
      }
      if (stateRef.current.phase !== "hand" || cg) return;
      if (e.pointerType !== "touch") setCursor("pointer");
      if (e.pointerType === "touch" || reducedMotion || oneCardHand(vp.current)) return;
      // Every move re-arbitrates from the nearest proxy: crossing back over a
      // neighbour the ray never stopped hitting still hands hover to it.
      hoverOwner(i);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rig, invalidate, hoverOwner, reducedMotion, setCursor, dispatch, suppressor, pickRaised],
  );
  const onHandUp = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      const cg = cardGesture.current;
      if (!cg || cg.index !== i || cg.g.pointerId !== e.pointerId) return;
      cardGesture.current = null;
      // Release now, while the pointer still exists: a pick unmounts these
      // proxies, and fiber releasing an ended touch pointer then throws.
      release(e);
      rig.cardTilt[i].tx = 0;
      rig.cardTilt[i].ty = 0;
      invalidate();
      if (stateRef.current.phase !== "hand") return;
      const pick = (side: "front" | "back") => {
        if (cg.raised !== undefined) pickRaised(i);
        dispatch({ type: "PICK", index: i, side });
      };
      if (cg.raised !== undefined) lower(i);
      const g = moveGesture(cg.g, e.clientX, e.clientY, e.timeStamp);
      const { dx, dy } = gestureDelta(g);
      if (g.dragging) {
        suppressor.suppress(e.timeStamp);
        const sw = swipe.current;
        swipe.current = null;
        if (oneCardHand(vp.current)) {
          // A swipe commits on distance or on speed: a short flick is enough.
          // A long one lands on the card the finger brought to the middle,
          // however many it passed. Otherwise, or at either end, the fan
          // settles back where it was.
          const s = stateRef.current;
          const stale = !sw || e.timeStamp - sw.lastT > 90;
          const flick = !stale && Math.abs(sw.vx) > GESTURE.flickVelocity && Math.abs(dx) > 12;
          const far = Math.abs(dx) > GESTURE.swipeDistance;
          const delta: 1 | -1 = (flick ? sw.vx < 0 : dx < 0) ? 1 : -1;
          const last = rig.cards.length - 1;
          const brought = sw ? Math.round(sw.at) : s.focus;
          const stepped = (brought - s.focus) * delta > 0 ? brought : s.focus + delta;
          const target = Math.max(0, Math.min(last, stepped));
          // The hand carries on at the speed the finger let go of it.
          rig.fan.v = sw && !stale ? fanSpeed(vp.current, sw.at, -sw.vx * 1000) : 0;
          if ((far || flick) && Math.abs(dx) > Math.abs(dy) && target !== s.focus)
            dispatch({ type: "FOCUS", index: target, via: "gesture" });
          else settleHand();
          return;
        }
        // The wide hand has no swipe: a press that slid but was let go on its
        // own card is still a press on it. (While captured, the press's own hit
        // is among the hits too: it says nothing of where the pointer is now.)
        const now = { intersections: e.intersections.filter((h) => h.uv !== cg.downUv) };
        if (handOwner(now, hovered.current) === i) pick(pickSide(false));
        return;
      }
      // The card that is highlighted is the card a tap picks: same owner, same
      // index (handOwner). Released over another card, the tap picks nothing.
      if (handOwner(e, hovered.current) !== i) return;
      pick(pickSide(oneCardHand(vp.current)));
    },
    [dispatch, suppressor, rig, settleHand, invalidate, lower, pickRaised],
  );
  const onHandCancel = useCallback(
    (i: number) => {
      if (cardGesture.current?.index !== i) return;
      if (cardGesture.current.raised !== undefined) lower(i);
      cardGesture.current = null;
      rig.cardTilt[i].tx = 0;
      rig.cardTilt[i].ty = 0;
      invalidate();
      if (swipe.current) {
        swipe.current = null;
        settleHand();
      }
    },
    [settleHand, rig, invalidate, lower],
  );

  const preview = useRef<number | null>(null);
  const peekTweens = useRef<gsap.core.Tween[]>([]);
  const peek = useCallback(
    (next: number | null) => {
      const old = preview.current;
      if (old === next) return;
      preview.current = next;
      for (const i of [old, next]) {
        if (i === null) continue;
        peekTweens.current[i]?.kill();
        peekTweens.current[i] = gsap.to(rig.lift[i], {
          v: next === i && !reducedMotion ? 0.48 : 0,
          duration: reducedMotion ? 0 : 0.2,
          ease: "power3.out",
          overwrite: true,
          onUpdate: invalidate,
        });
      }
    },
    [rig, invalidate, reducedMotion],
  );
  // A card that turns or leaves takes no answer with it.
  useEffect(() => answer(0, null), [state, answer]);
  // The keyboard's ring goes round the print itself, and off it as the card turns.
  useEffect(() => {
    const id = state.phase === "inspecting" && state.side === "back" ? cards[state.index].id : null;
    const on =
      id && printFocused === "action"
        ? actionPlates.get(id)
        : id && rowLinks.get(id)?.find((row) => row.href === printFocused);
    ringPrint(state.phase === "inspecting" ? state.index : 0, on || null);
  }, [state, printFocused, ringPrint]);
  useLayoutEffect(() => {
    // The pickup timeline already owns lift now. Stop only our previews.
    peekTweens.current.forEach((tween) => tween.kill());
    peekTweens.current = [];
    if (preview.current === null) return;
    preview.current = null;
    setCursor("");
  }, [state, setCursor]);

  const onCardLeave = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      // Fiber keeps one hover record per hit triangle and flushes records with
      // a "leave" whenever the ray lands on another triangle of the same card
      // or a press stops propagation. Only a leave with no hit left on this
      // card is the pointer actually leaving it.
      const self = rig.objects.cards[i];
      if (self && e.intersections.some((h) => h.eventObject === self)) return;
      if (preview.current === i) peek(null);
      answer(i, null);
      rig.cardTilt[i].tx = 0;
      rig.cardTilt[i].ty = 0;
      if (!cardGesture.current) setCursor("");
      rig.kite.lead = null;
      // A finger that lifts leaves the day it stopped on, as a tap does.
      if (i === GITHUB_INDEX && e.pointerType !== "touch") pointCalendar(null);
      invalidate();
    },
    [rig, invalidate, setCursor, pointCalendar, peek, answer],
  );

  // Leaving the hand phase clears any hover offsets so the choreographer owns the poses.
  useEffect(() => {
    if (state.phase !== "hand") hovered.current = null;
  }, [state.phase]);

  /* ---------- No pointer to hover with: the open card is held (lib/pack/hold.ts) ---------- */
  useEffect(() => {
    // A touch screen with no pointer over it. A touch laptop has its mouse,
    // and keeps the pointer's tilt.
    const touch = window.matchMedia("(hover: none) and (pointer: coarse)");
    const read = () => {
      rig.hold.on = touch.matches;
      invalidate();
    };
    read();
    touch.addEventListener("change", read);
    return () => touch.removeEventListener("change", read);
  }, [rig, invalidate]);
  // The device turning in the hand, read as the turn between two readings
  // of its orientation. The frame driver draws it: a held card and a resting
  // pack are both already drawn every frame, so nothing is woken here.
  useEffect(() => {
    if (reducedMotion) return;
    const last: Quat = [0, 0, 0, 1];
    const next: Quat = [0, 0, 0, 1];
    const turn = { x: 0, y: 0 };
    let lastT: number | null = null;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (!rig.hold.on || e.alpha === null || e.beta === null || e.gamma === null) return;
      deviceQuat(e.alpha, e.beta, e.gamma, next);
      const t = performance.now();
      // A gap (the page was hidden, the sensor paused) or a jump is no motion.
      if (lastT !== null && t - lastT < DEVICE_GAP_MS) {
        const angle = turnBetween(last, next, turn);
        if (angle < DEVICE_CUT) {
          // How the page is drawn on the device: upright, or on either side.
          const drawn = (window.screen.orientation?.angle ?? Number(window.orientation)) || 0;
          turnHold(rig.hold, turn.x, turn.y, drawn, t);
        }
      }
      last[0] = next[0];
      last[1] = next[1];
      last[2] = next[2];
      last[3] = next[3];
      lastT = t;
    };
    window.addEventListener("deviceorientation", onOrientation);
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [rig, reducedMotion]);
  // Where the browser gives the device's motion only on request (Safari on
  // an iPhone shows its own dialog), it is asked for once, by the tap that
  // picks a card up or lands on an open one, and only if HOLD.ask says so.
  useEffect(() => {
    const source = (
      window as unknown as {
        DeviceOrientationEvent?: { requestPermission?: () => Promise<string> };
      }
    ).DeviceOrientationEvent;
    const wanted = HOLD.ask || new URLSearchParams(window.location.search).get("tilt") === "ask";
    if (!wanted || reducedMotion || typeof source?.requestPermission !== "function") return;
    const ask = () => {
      const phase = stateRef.current.phase;
      if (!rig.hold.on || (phase !== "hand" && phase !== "inspecting")) return;
      window.removeEventListener("click", ask, true);
      source.requestPermission?.().catch(() => {});
    };
    window.addEventListener("click", ask, true);
    return () => window.removeEventListener("click", ask, true);
  }, [rig, reducedMotion]);

  /* ---------- Grab the inspected card: it turns on both axes ---------- */
  const flipDrag = useRef<{
    start: number;
    startX: number;
    /** Half turns per second about the vertical axis, radians per second about the horizontal. */
    v: number;
    vx: number;
    lastX: number;
    lastY: number;
    lastT: number;
    /** A finger that set off down the card carries it instead: where from, on the screen and in the scene. */
    pull?: { y: number; from: Pose };
    /** Settled by the drag's first move: this one turns the card. */
    turns?: boolean;
  } | null>(null);
  /** A card let go too early, on its way back up. */
  const pullHome = useRef<gsap.core.Timeline | null>(null);
  useEffect(() => () => void pullHome.current?.kill(), [state]);

  /**
   * Let go: the card comes to rest flat and upright, on whichever face is
   * toward the camera at that moment (momentum included). The horizontal
   * turn settles to a whole number of full turns (so the print is never
   * upside down); the vertical turn settles to the nearest face of the
   * right parity, so a card tipped over past its edge lands on its back.
   * `on`: the card was only caught as it turned, and goes on to where it was going.
   */
  const settleCard = useCallback(
    (i: number, velocity: number, velocityX: number, on = false) => {
      const f = rig.flip[i];
      const g = rig.grab[i];
      const projF = f.v + velocity * HAND.flipMomentum;
      const projX = g.v + velocityX * HAND.flipMomentum;
      const s = stateRef.current;
      const front =
        on && s.phase === "inspecting" && s.index === i
          ? s.side === "front"
          : Math.cos(projX) * Math.cos(projF * Math.PI) > 0;
      const targetX = Math.round(projX / (2 * Math.PI)) * 2 * Math.PI;
      let targetF = Math.round(projF);
      const isOdd = (n: number) => ((n % 2) + 2) % 2 === 1;
      if (isOdd(targetF) === front) targetF += projF >= targetF ? 1 : -1;
      const side = isOdd(targetF) ? "back" : "front";
      // A release is a response: a small correction lands quickly, a whole
      // half turn takes its time.
      const remaining = Math.max(Math.abs(targetF - f.v), Math.abs(targetX - g.v) / Math.PI);
      const duration = reducedMotion
        ? TIMING.reducedMotion
        : HAND.flipSnapMin + (HAND.flipSnap - HAND.flipSnapMin) * Math.min(1, remaining);
      // Each axis lands from the hand's own speed on it (releaseEase), so
      // letting go reads as a hand letting go, never a kick. Reduced motion
      // lands on a plain short ease and carries nothing.
      const landing = (from: number, to: number, speed: number) =>
        reducedMotion
          ? "power2.out"
          : releaseEase(Math.abs(to - from) < 1e-4 ? 0 : (speed * duration) / (to - from));
      gsap.to(g, {
        v: targetX,
        duration,
        ease: landing(g.v, targetX, velocityX),
        overwrite: true,
        onUpdate: invalidate,
      });
      gsap.to(f, {
        v: targetF,
        duration,
        ease: landing(f.v, targetF, velocity),
        overwrite: true,
        onUpdate: invalidate,
        onComplete: () => {
          // Normalise full turns back into [0, 1] without a visible change.
          f.v = side === "back" ? 1 : 0;
          g.v = 0;
          invalidate();
        },
      });
      // The turn counts from the release: the cue, the pill and the hint
      // answer the hand while the card lands. The snap keeps the motion.
      const cur = stateRef.current;
      if (cur.phase === "inspecting" && cur.index === i && cur.side !== side)
        dispatch({ type: "FLIP", via: "gesture" });
    },
    [rig, reducedMotion, invalidate, dispatch],
  );

  /** The line of words under the open card steps aside while the card is over it. */
  const wordsBack = useRef<ReturnType<typeof setTimeout>>();
  const stepAside = useCallback(
    (over: boolean, after = 0) => {
      const stage = gl.domElement.closest(".pack-stage");
      clearTimeout(wordsBack.current);
      if (after) wordsBack.current = setTimeout(() => stage?.removeAttribute("data-pulled"), after);
      else stage?.toggleAttribute("data-pulled", over);
    },
    [gl],
  );
  /** So do they while a hand turns the card (radians off the side it lay on): its corners swing over them. */
  const edgeLeft = useRef<ReturnType<typeof setTimeout>>();
  const onEdge = useCallback(
    (lean: number) => {
      const stage = gl.domElement.closest(".pack-stage");
      clearTimeout(edgeLeft.current);
      if (lean > 0.45) stage?.setAttribute("data-edge", "");
      else if (lean < 0.28) stage?.removeAttribute("data-edge");
    },
    [gl],
  );
  useEffect(
    () => () => {
      clearTimeout(wordsBack.current);
      clearTimeout(edgeLeft.current);
    },
    [],
  );
  /** Lets the pulled card go: back to the hand, or up to where it was held. */
  const endPull = useCallback(
    (i: number, dy: number, speed: number) => {
      const s = stateRef.current;
      if (s.phase !== "inspecting" || s.index !== i) return;
      const c = rig.cards[i];
      // World units a second, up the scene.
      const v = -speed * pxAt(vp.current, c.z);
      if (putsBack(vp.current, dy, speed)) {
        rig.pulled = { v };
        // The words are on their way out: they stay out.
        stepAside(true, 300);
        onPutDown();
        return;
      }
      stepAside(false);
      const held = heldCard(vp.current, s);
      const duration = reducedMotion ? TIMING.reducedMotion : 0.34;
      const { y, ...rest } = held;
      const way = y - c.y;
      const home = gsap.timeline({ onUpdate: invalidate });
      home.to(c, { ...rest, duration, ease: EASE.out }, 0);
      home.to(
        c,
        { y, duration, ease: releaseEase(Math.abs(way) < 1e-3 ? 0 : (v * duration) / way) },
        0,
      );
      if (oneCardHand(vp.current))
        rig.cards.forEach((other, j) => {
          if (j === i) return;
          home.to(other, { ...recededPose(vp.current, j, i), duration, ease: EASE.out }, 0);
          home.set(rig.opacity[j], { v: 0 }, duration);
        });
      pullHome.current = home;
    },
    [rig, reducedMotion, invalidate, onPutDown, stepAside],
  );

  const startFlipDrag = useCallback(
    (i: number, x: number, y: number, t: number) => {
      gsap.killTweensOf(rig.flip[i]);
      gsap.killTweensOf(rig.grab[i]);
      flipDrag.current = {
        start: rig.flip[i].v,
        startX: rig.grab[i].v,
        v: 0,
        vx: 0,
        lastX: x,
        lastY: y,
        lastT: t,
      };
    },
    [rig],
  );

  // A card tucked beside the controls is a shortcut. Cards still flying
  // between the hand and the edge never catch a stray tap.
  const atEdge = (i: number) => {
    const s = stateRef.current;
    return (
      s.phase === "inspecting" &&
      i !== s.index &&
      vp.current.width >= 900 &&
      rig.cards[i].z < -3.9 &&
      !cardGesture.current
    );
  };
  const interactive = (i: number) => {
    const s = stateRef.current;
    return s.phase === "inspecting" && s.index === i;
  };

  const onCardDown = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      if (atEdge(i)) {
        e.stopPropagation();
        if (heldByOther(e)) return;
        capture(e);
        cardGesture.current = {
          g: beginGesture(e.pointerId, e.clientX, e.clientY, e.timeStamp),
          index: i,
          preview: true,
        };
        return;
      }
      if (!interactive(i)) return;
      e.stopPropagation();
      if (heldByOther(e)) return;
      capture(e);
      // A press on a calendar day belongs to the calendar until it sets off.
      const onCalendar = !!calendarAt(i, e);
      const again = e.timeStamp - changedAt.current < GESTURE.againMs;
      cardGesture.current = {
        g: beginGesture(e.pointerId, e.clientX, e.clientY, e.timeStamp),
        index: i,
        calendar: onCalendar,
        again,
        downUv: e.uv,
      };
      if (again) return;
      if (stateRef.current.phase === "inspecting" && !onCalendar) {
        startFlipDrag(i, e.clientX, e.clientY, e.timeStamp);
        if (e.pointerType !== "touch") setCursor("grabbing");
      }
      answer(i, printUnder(i, e), e.pointerType !== "touch", true);
      if (e.pointerType === "touch") {
        // A finger has no hover: the card leans to it from the touch itself,
        // and holds still under it on the calendar, as it does for a pointer.
        rig.hold.touched = true;
        if (!onCalendar) setTiltFromUv(i, e);
        invalidate();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [startFlipDrag, setCursor, rig, reducedMotion, invalidate, answer, textures.cards],
  );

  const onCardMove = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      const s = stateRef.current;
      const cg = cardGesture.current;
      if (atEdge(i) && e.pointerType !== "touch") {
        e.stopPropagation();
        setCursor("pointer");
        peek(i);
        return;
      }
      if (cg && !cg.hand && cg.index === i && cg.g.pointerId === e.pointerId) {
        cg.g = moveGesture(cg.g, e.clientX, e.clientY, e.timeStamp);
        if (cg.preview) return;
        if (cg.again) {
          if (!cg.g.dragging) return;
          cg.again = false;
          startFlipDrag(i, e.clientX, e.clientY, e.timeStamp);
          if (e.pointerType !== "touch") setCursor("grabbing");
        }
        if (cg.calendar) {
          // A swipe that starts on the calendar moves the card, as anywhere
          // else on it. A finger that rests there first reads the days as it
          // slides, and the card stays put. (A mouse reads them by hovering.)
          // While captured, fiber delivers each move twice: where the ray meets
          // the card, then the press's own hit. Only the first tells the day.
          if (e.uv !== cg.downUv) cg.met = e.timeStamp;
          else if (cg.met === e.timeStamp) return;
          const rested =
            cg.days || (e.pointerType === "touch" && gestureDelta(cg.g).dt >= GESTURE.daysAfterMs);
          if (!cg.g.dragging || rested) {
            cg.days = rested && cg.g.dragging;
            // Off the card the ray misses and the press's uv comes back: no day.
            if (rested || e.pointerType !== "touch")
              pointCalendar(e.uv !== cg.downUv ? calendarAt(i, e) : null);
            return;
          }
          cg.calendar = false;
          pointCalendar(null);
          startFlipDrag(i, e.clientX, e.clientY, e.timeStamp);
          if (e.pointerType !== "touch") setCursor("grabbing");
        }
        // Held only while a release would follow it: not once it is a drag, or slid off.
        if (cg.g.dragging) answer(i, null);
        else if (e.uv !== cg.downUv) answer(i, printUnder(i, e), e.pointerType !== "touch", true);
        const fd = flipDrag.current;
        // Until it becomes a turn, a finger moving on the card leans it there.
        if (e.pointerType === "touch" && !cg.g.dragging && interactive(i)) {
          setTiltFromUv(i, e);
          invalidate();
        }
        if (s.phase === "inspecting" && fd && cg.g.dragging) {
          rig.kite.lead = null;
          const { dx, dy } = gestureDelta(cg.g);
          const finger = e.pointerType === "touch";
          if (finger && !fd.pull && !fd.turns) {
            if (setsOffDown(dx, dy)) {
              pullHome.current?.kill();
              // Caught as it rose or turned: it finishes the turn in the hand.
              if (Math.abs(fd.start - Math.round(fd.start)) > 0.01) settleCard(i, 0, 0, true);
              rig.cards.forEach((c) => gsap.killTweensOf(c));
              fd.pull = { y: dy, from: { ...rig.cards[i] } };
            } else fd.turns = true;
          }
          if (fd.pull) {
            stepAside(dy - fd.pull.y > 6);
            pulledPoses(vp.current, cards.length, i, fd.pull.from, dy - fd.pull.y).forEach(
              (pose, j) => {
                if (!pose) return;
                Object.assign(rig.cards[j], pose);
                rig.opacity[j].v = 1;
              },
            );
          } else {
            // The card follows the hand on both axes: sideways turns it over,
            // up and down tips it; the same travel makes a half turn either
            // way. A finger only leans it: down is where the hand is.
            rig.flip[i].v = fd.start + dx / HAND.flipDragPx;
            const tip = (dy / HAND.flipDragPx) * Math.PI;
            rig.grab[i].v = fd.startX + (finger ? 0.5 * Math.tanh(tip * 0.6) : tip);
            const facing = Math.cos(rig.flip[i].v * Math.PI) * Math.cos(rig.grab[i].v);
            onEdge(Math.acos(s.side === "front" ? facing : -facing));
          }
          // Fiber calls this once per mesh under the pointer: measure each move once.
          if (e.timeStamp !== fd.lastT) {
            const dt = Math.max(1, e.timeStamp - fd.lastT) / 1000;
            const inst = (e.clientX - fd.lastX) / HAND.flipDragPx / dt;
            const instX = (((e.clientY - fd.lastY) / HAND.flipDragPx) * Math.PI) / dt;
            fd.v = fd.v * 0.6 + inst * 0.4;
            fd.vx = fd.vx * 0.6 + instX * 0.4;
            fd.lastX = e.clientX;
            fd.lastY = e.clientY;
            fd.lastT = e.timeStamp;
          }
          invalidate();
        }
        return;
      }
      if (e.pointerType === "touch" || !interactive(i)) return;
      e.stopPropagation();
      // Over the calendar the card holds still so the day under the pointer
      // cannot drift; elsewhere it tilts toward the pointer.
      const day = calendarAt(i, e);
      if (day) {
        rig.cardTilt[i].tx = 0;
        rig.cardTilt[i].ty = 0;
      } else setTiltFromUv(i, e);
      const sky = skyUnder(i, e);
      // Paused, it answers a press, not a mouse passing over it.
      rig.kite.lead = artPaused ? null : sky;
      pointCalendar(day);
      const print = printUnder(i, e);
      answer(i, print, true);
      setCursor(day || sky || detailUnder(i, e) || print ? "pointer" : "grab");
      invalidate();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      rig,
      invalidate,
      reducedMotion,
      setCursor,
      pointCalendar,
      peek,
      textures.cards,
      settleCard,
      stepAside,
      onEdge,
      startFlipDrag,
      answer,
      artPaused,
    ],
  );

  const onCardUp = useCallback(
    (i: number, e: ThreeEvent<PointerEvent>) => {
      const cg = cardGesture.current;
      // A press in the hand belongs to its proxy, which ends it.
      if (!cg || cg.hand || cg.index !== i || cg.g.pointerId !== e.pointerId) return;
      cardGesture.current = null;
      e.stopPropagation();
      release(e);
      const s = stateRef.current;
      const g = moveGesture(cg.g, e.clientX, e.clientY, e.timeStamp);
      if (cg.preview) {
        if (!g.dragging && s.phase === "inspecting" && s.index !== i)
          dispatch({ type: "PICK", index: i, side: s.side });
        return;
      }
      // The second press of a double asks for nothing: the first one is being answered.
      if (cg.again && !g.dragging) return;
      const fd = flipDrag.current;
      flipDrag.current = null;
      // After the turn is known: a line that goes with it does not come back to go.
      clearTimeout(edgeLeft.current);
      edgeLeft.current = setTimeout(onEdge, 60, 0);
      answer(i, e.pointerType === "touch" || g.dragging ? null : printUnder(i, e), true);
      if (s.phase === "inspecting" && e.pointerType !== "touch") setCursor("grab");
      if (e.pointerType === "touch") {
        // The finger is gone, and its lean with it: no pointer stays behind.
        rig.hold.touched = false;
        rig.cardTilt[i].tx = 0;
        rig.cardTilt[i].ty = 0;
        invalidate();
      }
      if (cg.calendar) {
        // Released on the calendar: that day. Slid off it: nothing else happens.
        const day = e.uv !== cg.downUv ? calendarAt(i, e) : null;
        if (day) pointCalendar(day);
        return;
      }
      if (g.dragging) {
        suppressor.suppress(e.timeStamp);
        if (s.phase === "inspecting") {
          rig.cardTilt[i].tx = 0;
          rig.cardTilt[i].ty = 0;
          const stale = e.timeStamp - (fd?.lastT ?? 0) > 80;
          if (fd?.pull)
            endPull(
              i,
              gestureDelta(g).dy - fd.pull.y,
              stale ? 0 : (fd.vx / Math.PI) * HAND.flipDragPx,
            );
          else
            settleCard(
              i,
              stale ? 0 : (fd?.v ?? 0),
              stale || e.pointerType === "touch" ? 0 : (fd?.vx ?? 0),
            );
        }
        return;
      }
      if (s.phase === "inspecting" && s.index === i) {
        // Caught as it turned and let go where it was: it goes on turning.
        if (Math.sin(rig.flip[i].v * Math.PI) ** 2 + Math.sin(rig.grab[i].v) ** 2 > 1e-6)
          settleCard(i, 0, 0, true);
        // A tap on a calendar day shows that day; a touch tap elsewhere while a
        // day is shown only dismisses it; the printed action follows its link;
        // anywhere else turns the card.
        const day = calendarAt(i, e);
        const sky = skyUnder(i, e);
        const flight = rig.kite.flight;
        if (day) pointCalendar(day);
        // A tap in the kite's sky is the kite's (a drag from it still turns
        // the card): under a mouse it loops; a finger first calls it over.
        else if (sky && flight) {
          if (e.pointerType === "touch" && !onSail(flight, sky)) {
            rig.kite.lead = sky;
            // A finger has no pointer to leave with: it is let go after a while.
            clearTimeout(kiteTimer.current);
            kiteTimer.current = setTimeout(() => (rig.kite.lead = null), KITE_HOLD_MS);
          } else if (loopKite(flight)) onLoop();
          invalidate();
        } else if (e.pointerType === "touch" && lastPointerCell.current) pointCalendar(null);
        else if (detailUnder(i, e)) onDetailPress(e.uv?.x);
        else if (overReverseAction(i, e)) activateAction(i, e.metaKey || e.ctrlKey || e.shiftKey);
        else {
          const href = rowUnder(i, e)?.href;
          if (href) window.open(href, "_blank", "noopener,noreferrer");
          else dispatch({ type: "FLIP" });
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      dispatch,
      rig,
      suppressor,
      settleCard,
      endPull,
      activateAction,
      setCursor,
      pointCalendar,
      onLoop,
      onDetailPress,
      textures.cards,
      reducedMotion,
      answer,
    ],
  );

  const onCardCancel = useCallback(
    (i: number) => {
      if (cardGesture.current?.index === i) cardGesture.current = null;
      answer(i, null);
      clearTimeout(edgeLeft.current);
      edgeLeft.current = setTimeout(onEdge, 60, 0);
      const fd = flipDrag.current;
      if (fd) {
        flipDrag.current = null;
        if (fd.pull) endPull(i, 0, 0);
        else settleCard(i, 0, 0);
      }
      rig.hold.touched = false;
      rig.cardTilt[i].tx = 0;
      rig.cardTilt[i].ty = 0;
      invalidate();
    },
    [rig, invalidate, settleCard, endPull, answer, onEdge],
  );

  // A cancelled touch (a system gesture took it) ends what that pointer was
  // doing, and only that: a second contact the browser drops (a rejected
  // palm) leaves the finger still swiping or pulling the seal alone.
  // Fiber never passes pointercancel to the objects' handlers, and the
  // lost-capture check above can't tell a cancel from a release.
  useEffect(() => {
    const el = gl.domElement;
    letGo.current = (id) => {
      const cg = cardGesture.current;
      if (tear.current?.id === id) finishTear(null, true);
      if (cg && cg.g.pointerId === id) {
        if (stateRef.current.phase === "hand") onHandCancel(cg.index);
        else onCardCancel(cg.index);
      }
      if (spin.current?.id === id) {
        spin.current = null;
        // The resting sway comes back on the next frames.
        rig.packGrabbed = false;
      }
      invalidate();
    };
    const cancel = (e: PointerEvent) => letGo.current(e.pointerId);
    el.addEventListener("pointercancel", cancel);
    return () => el.removeEventListener("pointercancel", cancel);
  }, [gl, finishTear, rig, onHandCancel, onCardCancel, invalidate]);

  return (
    <>
      {/* One lighting setup. Diffuse light for the paper comes from the ambient
          (lights are physical, Lambert divides by π, so paper needs an ambient
          near π to reach its own albedo; ambient has no specular term, so the
          foils stay as tuned). The key light up, right and in front matches the
          studios' key panel and is the only shadow caster: every shadow in the
          scene, on the wall, on the pack, between cards, comes from it. */}
      <ambientLight intensity={3.5} />
      {/* Enough samples for the soft shadow of the arrival: with fewer, its
          edge comes apart into upright stripes on a sharp screen. */}
      <KeyLight rig={rig} mapSize={shadowMap} blurSamples={lowPower ? 16 : 20} />
      <directionalLight position={[-8, 3, 6]} intensity={0.3} />
      <GrazeLight rig={rig} />
      <Wall rig={rig} />
      <PrintWind
        on={afterReady}
        phase={state.phase}
        still={reducedMotion}
        paused={artPaused}
        rig={rig}
      />
      <Choreographer
        state={state}
        dispatch={dispatch}
        rig={rig}
        reducedMotion={reducedMotion}
        paused={artPaused || covered}
        willArrive={willArrive}
        onBeat={onBeat}
        onLoop={onLoop}
        onResealed={onResealed}
      />
      <FrameDriver
        rig={rig}
        bodies={bodies}
        reducedMotion={reducedMotion}
        covered={covered || underPage}
        paused={artPaused}
      />
      <CalendarDriver rig={rig} cell={calendar} range={calendarRange} tooltip={tooltipRef} />
      <CarriedPrint rig={rig} />
      <Pouch
        rig={rig}
        textures={textures.pouch}
        env={studios.pouch}
        fan={textures.cards?.fan.texture ?? null}
        onStripDown={onStripDown}
        onStripMove={onStripMove}
        onStripUp={onStripUp}
        onStripCancel={onStripCancel}
        onStripLeave={onStripLeave}
        onBodyDown={onBodyDown}
        onBodyMove={onBodyMove}
        onBodyLeave={onBodyLeave}
        onBodyUp={onBodyUp}
        onBodyCancel={onBodyCancel}
      />
      <group ref={cardsGroup}>
        {cards.map((card, i) => (
          <CardMesh
            key={card.id}
            index={i}
            card={card}
            rig={rig}
            textures={textures.cards}
            landscape={textures.coast?.[i]}
            detail={state.phase === "inspecting" && state.index === i ? printDetail : null}
            backRange={card.id === "github" ? calendarRange : 0}
            reducedMotion={reducedMotion}
            covered={covered || underPage}
            paused={artPaused}
            env={card.rarity === "special" ? (studios.special ?? studios.pouch) : null}
            body={bodies[i]}
            flat={flatFace}
            onPointerDown={onCardDown}
            onPointerMove={onCardMove}
            onPointerUp={onCardUp}
            onPointerCancel={onCardCancel}
            onPointerLeave={onCardLeave}
            interactive={state.phase === "inspecting"}
            onTop={
              (state.phase === "inspecting" || state.phase === "unfolded") && state.index === i
            }
            focused={!!keyFocused && state.phase === "hand" && state.focus === i}
          />
        ))}
      </group>
      <PagePictureFlight rig={rig} backs={textures.cards?.backs} />
      {state.phase === "hand" && (
        <HandProxies
          focus={state.focus}
          geometry={flatFace}
          lifted={hovered}
          onEnter={onHandEnter}
          onLeave={onHandLeave}
          onDown={onHandDown}
          onMove={onHandMove}
          onUp={onHandUp}
          onCancel={onHandCancel}
        />
      )}
    </>
  );
}

/**
 * Holds the scene's pixels to what the device can draw in time
 * (lib/pack/density.ts). Only gaps between frames that were asked for back
 * to back count: a resting scene draws when its artwork does, not late.
 */
function DensityDriver({ density }: { density: Density }) {
  const store = useStore();
  const running = useRef(false);
  /** Stops asking the screen for its own pace. */
  const asking = useRef<(() => void) | null>(null);
  useEffect(() => () => asking.current?.(), []);
  useEffect(
    () =>
      whenPaced((pace) => {
        if (density.pace(pace)) store.getState().setDpr(density.value);
      }),
    [density, store],
  );
  useEffect(
    () =>
      addAfterEffect(() => {
        running.current = store.getState().internal.frames > 0;
      }),
    [store],
  );
  // First in the frame, so a new size is drawn before it is ever shown.
  useFrame((state, delta) => {
    if (!running.current || !density.sample(delta * 1000)) return;
    // Coarser: a battery saver may have been switched on since. That is the
    // screen showing half its frames, and nothing the scene could make good.
    if (density.value < state.viewport.dpr)
      asking.current ??= askPace(
        () => running.current,
        (pace) => {
          if (density.pace(pace)) state.setDpr(density.value);
        },
      );
    state.setDpr(density.value);
  });
  return null;
}

// Memoized: the HTML layer commits often (hint morphs, presence timers) with
// nothing the scene reads changed, and every commit would otherwise run the
// whole tree again, sometimes in the middle of a move. Every prop it passes
// is either stable or a value the scene draws.
export const Scene = memo(function Scene(props: SceneProps) {
  const { onFailed, takeState } = props;
  useLayoutEffect(() => {
    takeState.current = (move) => {
      flushSync(move ?? (() => {}));
      if (move) advance(performance.now());
    };
    return () => {
      takeState.current = null;
    };
  }, [takeState]);
  // Bumped when a lost GPU context comes back: GPU-only resources rebuild.
  const [generation, setGeneration] = useState(0);
  const onRestored = useCallback(() => setGeneration((g) => g + 1), []);
  const [density] = useState(() => createDensity(window.devicePixelRatio || 1, lowPowerDevice()));
  return (
    <Canvas
      frameloop="demand"
      shadows={{ type: THREE.VSMShadowMap }}
      dpr={density.value}
      camera={{ fov: CAMERA.fov, position: [0, 0, CAMERA.distance], near: 1, far: 120 }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
        toneMapping: THREE.NeutralToneMapping,
        toneMappingExposure: 1.0,
      }}
      // Inherit the stage gate even on the R3F wrapper, which normally forces auto.
      // One finger is the scene's, two are the browser's zoom.
      style={{ touchAction: "var(--stage-touch, pinch-zoom)", pointerEvents: "inherit" }}
      // Size from the ResizeObserver at once: the default 50 ms scroll
      // debounce delayed the first frame by that much. And from its place in the
      // layout: a pack pressed while it loads is rocking just then, box and all.
      resize={{ scroll: false, debounce: 0, offsetSize: true }}
    >
      <ContextGuard onFailed={onFailed} onRestored={onRestored} />
      <DensityDriver density={density} />
      <SceneContent {...props} generation={generation} />
    </Canvas>
  );
});
