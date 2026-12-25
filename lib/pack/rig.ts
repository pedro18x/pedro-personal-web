/**
 * The rig: mutable, per-frame values that GSAP tweens and the scene applies
 * to Three objects every rendered frame. It deliberately lives outside React
 * state. One owner per property: the choreographer for poses and choreography
 * scalars, the pointer handlers for tilt targets and the tear hand, the pouch
 * for the values it derives from the hand (tear progress, the smoothed hand).
 */
import type * as THREE from "three";
import { bend, flex, type Bend, type Flex } from "./flex";
import { hold, type Hold } from "./hold";
import type { Kite, Seat } from "./kite";
import { pose, type Pose } from "./layout";
import { pictureTrip, type PictureTrip } from "./page-picture";
import { tug, type Tug } from "./tug";
import { PACK, TEAR } from "./tunables";

export interface Tilt {
  x: number; // radians, current
  y: number;
  tx: number; // target
  ty: number;
}

export const tilt = (): Tilt => ({ x: 0, y: 0, tx: 0, ty: 0 });

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Pack-local y of the tear line: the top of the body, the bottom of the lid. */
export const tearY = PACK.height / 2 - PACK.lidHeight;

/** Where the hand rests before a tear: the strip's left corner, just off the face. */
export const handRest = (): Vec3 => ({ x: -PACK.width / 2, y: tearY + 0.3, z: TEAR.handZ });

/**
 * The tear. The hand pinches the strip's left corner and pulls it across the
 * seam; everything else follows from where the hand is.
 */
export interface TearRig {
  /** Where the pointer (or the timeline) wants the hand, pack-local cm. */
  handTarget: Vec3;
  /** The hand the strip follows: eases toward the target. Owned by the pouch. */
  hand: Vec3;
  /** cm/s carried across pointer moves, release and cancellation. Owned by the pouch. */
  handVelocity: Vec3;
  /** 0..1 how far the seam is torn; derived from the hand by the pouch. */
  progress: number;
  /** True while a pointer holds the strip. */
  holding: boolean;
  /** True while the opening timeline runs the hand across the seam (a tap, a button, a key). */
  autoRun: boolean;
  /** 0..1 flight of the detached lid after separation. */
  flight: number;
  /** 0..1 recoil of the pouch as the strip lets go. */
  recoil: number;
  /** -1..1 the pack leaning after a hand that pulls the strip by itself (`TEAR.lean`). */
  lean: number;
  /** 0..1 brightness of the torn film edge. */
  edge: number;
  /** 0..1 how far the mouth gapes once the lid is gone. */
  mouth: number;
  /**
   * Asks the pouch for the lid as it let go, the hand at the seam's far end:
   * one rigid piece, ready to fly back in (a put-away). The pouch clears it.
   */
  relid: boolean;
}

/** Where the camera is and what it looks at. Owned by the entrance while it plays; at rest afterwards. */
export interface CameraRig {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
}

/** The parameters the opening scene is driven by; its timeline is their only writer. */
export interface EntranceParams {
  /** The first beat's drift, 0..1. */
  d: number;
  /** The reveal: pull-back, target redirect and the pack's turn, 0..1. */
  u: number;
  /** Weight: the settle to rest height with one damped nod, 0..1. */
  w: number;
  /** The grazing light's sweep, 0..1. */
  g: number;
}

export interface Rig {
  pack: Pose;
  camera: CameraRig;
  entrance: EntranceParams;
  /**
   * True while the opening shot carries the still's own move: from the first
   * frame behind the still until the shot hands over. The camera's lens zoom
   * then follows the still's own animation clock (see `entranceZoom`).
   */
  preroll: boolean;
  /** The grazing light: its world position and intensity gain (the entrance places it; at rest it rims the strip). */
  graze: { x: number; y: number; z: number; gain: number };
  /** Rotation of the studio reflection about vertical (radians). */
  envSpin: number;
  /** Free rotation applied on top of the pack pose (trackball drag). Created by the scene so three.js stays out of the first load. */
  packSpin: THREE.Quaternion;
  /** Angular velocity (rad/s) about screen X and Y, for momentum after release. */
  packVel: { x: number; y: number; z: number };
  /** The face the turned pack is coming to rest on, once its momentum is nearly spent (lib/pack/spin.ts). */
  packFace: "front" | "back" | null;
  /** True while a pointer holds the pack (momentum paused). */
  packGrabbed: boolean;
  /** Easing the spin back to identity before opening; null when idle. */
  packReturn: { from: THREE.Quaternion; t: number } | null;
  tear: TearRig;
  /** The pack giving after a hand that pulls its seal another way than it tears. */
  tug: Tug;
  /** 0..1 pouch withdrawing away from the cards. */
  withdraw: number;
  /** 0 at rest, 0 to 1 as the coast unfolds and the five cards turn. */
  transfer: number;
  /** A missing release print keeps the real cards inside the foil. */
  coastReady: boolean;
  /** The five cards are drawn and printed: before that they are plain paper. */
  cardsReady: boolean;
  wind: { x: number; y: number; time: number };
  /**
   * The joined picture's kite, flown by the visitor: null until the picture is
   * up, and how far it has taken over from the opening's own flight, 0 to 1.
   */
  coast: { kite: Kite | null; mix: number };
  /** The kite returns to the print with an extra bow. */
  souvenir: boolean;
  lastPick: number | null;
  reach: { v: number };
  /** World units the card behind the Work page has dropped below its pose (PAGE_TRIP.held). Boxed so GSAP can tween it. */
  fallen: { v: number };
  /** The printed picture on its way between a card and its page's header. */
  picture: PictureTrip;
  /** Has the move under way over within this long (seconds): the visitor has asked for the next one. */
  hurry: ((over: number) => void) | null;
  /** How long the move under way waited for its first frames (seconds): the page it leads to is that much later. */
  waited: number;
  /** The first cards are drawn where their pictures stand: they set off from there (takeOver). */
  drawn: (() => void) | null;
  /** 0..1 the pack giving under the stack as it lands back inside (PUT_AWAY.give). Boxed so GSAP can tween it. */
  give: { v: number };
  /**
   * True while a put-away plays: the pack is not whole yet, so it does not
   * turn and its seal cannot be pinched. A press on it still opens it.
   */
  resealing: boolean;
  /** 0..1 how soft the key light's shadows are: 0 resting near the wall, 1 lifted toward the camera. */
  shadowSoft: number;
  /** 0..1 visibility of the pouch (fades only once it has left the frame). */
  pouchOpacity: number;
  /** 0..1 strength of the sealed pack's resting sway (see IDLE). Boxed so GSAP can tween it. */
  idle: { v: number };
  /** True while the pack keeps time with the picture that floated in its place on a slow load (floatedFor). */
  floating: boolean;
  cards: Pose[];
  /**
   * A phone's hand: its place in cards (a fraction mid-step), its speed in
   * cards a second, and what each card is still off that place by, `left`
   * (1 to 0) of it to go. See lib/pack/fan-turn.ts.
   */
  fan: { at: number; v: number; left: number; off: Pose[] };
  /** Temporary screen alignment with the HTML prints. The hand itself stays intact. */
  listFlight: {
    single: { index: number; pose: Pose } | null;
    targets: (Pick<Pose, "x" | "y" | "rz" | "s"> & { delay: number })[];
    progress: () => number;
    scrollY: () => number;
    travel: number;
    edge: number;
    restZ: number;
    narrow: boolean;
    /** Lay a card's HTML print under the card as it is drawn this frame. */
    follow: (
      index: number,
      at: { x: number; y: number; z: number },
      scale: number,
      turn: number,
    ) => void;
  } | null;
  /** Position of the one-off foil sweep across a completed hand (clip space). */
  shine: { value: number };
  /** Turn about the card's vertical axis in half turns (1 = reverse facing the camera). Boxed so GSAP can tween it. */
  flip: { v: number }[];
  /** Turn about the card's horizontal axis in radians while grabbed; settles to 0 (or a full turn). */
  grab: { v: number }[];
  cardTilt: Tilt[];
  /**
   * The open card where no pointer hovers (lib/pack/hold.ts): the device's
   * turn in the hand and the resting sway. The scene's listeners write what
   * the device and the finger do; the frame driver owns the rest.
   */
  hold: Hold;
  /**
   * How each card's stock gives as it turns (lib/pack/flex.ts): the turning
   * its bend follows, and the bend as drawn this frame. Owned by the frame
   * driver; what rides a card's reverse (the kite, the calendar's mark) reads
   * the bend.
   */
  flex: Flex[];
  bend: Bend[];
  /** The Interests reverse's kite: where the pointer leads it, and its flight once it is drawn (lib/pack/kite.ts). */
  kite: {
    lead: { x: number; y: number } | null;
    flight: Kite | null;
    /** Draws a frame, for a kite that has slept under the paper. */
    wake: (() => void) | null;
    /** A second printing on the same reverse. The scene places it before handing over the sail. */
    paper: {
      surface: HTMLDivElement;
      /** Where the camera sees the card's sail, in the paper's units (see Sky). */
      seat: Seat;
      /** The paper has closed on the card's print again: the card's own kite is back. */
      over?: boolean;
      /** Lays it on the card, with the card's print as it is lit there. */
      reveal: (print?: HTMLCanvasElement) => void;
      close: (done: () => void) => void;
    } | null;
    /** The drawing covers the card's print whole: the print under it is clean paper. */
    covered: boolean;
    /** The card is as large as a drawing has it (inspectPose), or on its way there. */
    drawn: boolean;
    /** Takes the open card there, or back. */
    grow: ((drawn: boolean, seconds: number, ease?: (t: number) => number) => void) | null;
  };
  /** The open card was let go by a finger that pulled it down, still moving at `v` (cm/s, up the scene). */
  pulled: { v: number } | null;
  /** The card the open one took the place of last: it may still be on its way to the tray. */
  steppedOut: number | null;
  /** Hover lift per card (world units), desktop hand only. */
  lift: { v: number }[];
  /** 0..1 opacity per card (receded cards sit at .55). */
  opacity: { v: number }[];
  /** True while the stack is inside the pouch and must follow its tilt. */
  cardsInPack: boolean;
  /**
   * 0..1 how much of each card's reverse print shows: 1 printed, 0 clean
   * paper (the paper flying into the page). Boxed so GSAP can tween it.
   */
  ink: { v: number }[];
  objects: {
    /** The layer over the page that the travelling picture is drawn in. */
    picture: HTMLDivElement | null;
    pack: THREE.Group | null;
    strip: THREE.Group | null;
    keyLight: THREE.DirectionalLight | null;
    grazeLight: THREE.DirectionalLight | null;
    cards: (THREE.Group | null)[];
    /** Draw the live front at list size. False while its picture is still on the way. */
    printCard: (((canvas: HTMLCanvasElement, only?: "art" | "frame") => boolean) | null)[];
    /** The printed reverse of each card (the calendar is hit-tested on it). */
    cardBacks: (THREE.Mesh | null)[];
    /** The small outline that marks a calendar day on the On GitHub card. */
    calendarMark: THREE.Mesh | null;
    cardTiltGroups: (THREE.Group | null)[];
    cardFlipGroups: (THREE.Group | null)[];
  };
}

export const createTear = (): TearRig => ({
  handTarget: handRest(),
  hand: handRest(),
  handVelocity: { x: 0, y: 0, z: 0 },
  progress: 0,
  holding: false,
  autoRun: false,
  flight: 0,
  recoil: 0,
  lean: 0,
  edge: 0,
  mouth: 0,
  relid: false,
});

export function createRig(count: number): Rig {
  return {
    pack: pose(),
    camera: { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 },
    entrance: { d: 1, u: 1, w: 1, g: 1 },
    preroll: false,
    graze: { x: 3.5, y: 7.5, z: 5.5, gain: 0 },
    envSpin: 0,
    packSpin: null as unknown as THREE.Quaternion,
    packVel: { x: 0, y: 0, z: 0 },
    packFace: null,
    packGrabbed: false,
    packReturn: null,
    tear: createTear(),
    tug: tug(),
    withdraw: 0,
    transfer: 0,
    coastReady: false,
    cardsReady: false,
    wind: { x: 0, y: 0, time: 0 },
    coast: { kite: null, mix: 0 },
    souvenir: false,
    lastPick: null,
    reach: { v: 0 },
    fallen: { v: 0 },
    picture: pictureTrip(),
    hurry: null,
    waited: 0,
    drawn: null,
    give: { v: 0 },
    resealing: false,
    shadowSoft: 0,
    pouchOpacity: 1,
    idle: { v: 0 },
    floating: false,
    cards: Array.from({ length: count }, () => pose()),
    fan: { at: 2, v: 0, left: 0, off: [] },
    listFlight: null,
    shine: { value: -2 },
    flip: Array.from({ length: count }, () => ({ v: 0 })),
    grab: Array.from({ length: count }, () => ({ v: 0 })),
    cardTilt: Array.from({ length: count }, () => tilt()),
    hold: hold(),
    flex: Array.from({ length: count }, () => flex()),
    bend: Array.from({ length: count }, () => bend()),
    kite: {
      lead: null,
      flight: null,
      wake: null,
      paper: null,
      covered: false,
      drawn: false,
      grow: null,
    },
    pulled: null,
    steppedOut: null,
    lift: Array.from({ length: count }, () => ({ v: 0 })),
    opacity: Array.from({ length: count }, () => ({ v: 1 })),
    cardsInPack: true,
    ink: Array.from({ length: count }, () => ({ v: 1 })),
    objects: {
      picture: null,
      pack: null,
      strip: null,
      keyLight: null,
      grazeLight: null,
      cards: Array.from({ length: count }, () => null),
      printCard: Array.from({ length: count }, () => null),
      cardBacks: Array.from({ length: count }, () => null),
      calendarMark: null,
      cardTiltGroups: Array.from({ length: count }, () => null),
      cardFlipGroups: Array.from({ length: count }, () => null),
    },
  };
}

/** Write a pose onto a group. */
export function applyPose(obj: THREE.Object3D, p: Pose): void {
  obj.position.set(p.x, p.y, p.z);
  obj.rotation.set(p.rx, p.ry, p.rz);
  obj.scale.setScalar(p.s);
}

/**
 * The nearest equivalent of a turn value to where it is going: `flip`
 * repeats every 2 half turns, `grab` every full turn (2π). A drag's landing
 * may aim at any whole turn and only folds back into range when it
 * completes; a move that cuts it short starts from here instead, so it never
 * unwinds the extra turns. No visible change: the pose is the same.
 */
export function nearestTurn(value: number, target: number, period: number): number {
  return value - period * Math.round((value - target) / period);
}
