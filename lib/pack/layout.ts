/**
 * Layout math shared by the scene (world poses) and the HTML layer
 * (projected bounds). Pixel values are CSS px in the stage; conversions go
 * through the visible world height at the z = 0 plane, so the scene composes
 * like a 2D layout while staying real 3D.
 */
import { SET_SIZE } from "../cards";
import {
  CAMERA,
  CARD,
  HAND,
  MOBILE_MAX_WIDTH,
  PACK,
  PACK_REST,
  SHORT_SCREEN_MAX_HEIGHT,
} from "./tunables";

export interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number; // radians
  ry: number;
  rz: number;
  s: number; // uniform scale
}

export const pose = (p: Partial<Pose> = {}): Pose => ({
  x: 0,
  y: 0,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  s: 1,
  ...p,
});

export interface Viewport {
  width: number; // CSS px
  height: number;
}

/** Visible world height (cm) at z = 0 for the fixed product camera. */
export const worldHeight = (): number =>
  2 * CAMERA.distance * Math.tan((CAMERA.fov * Math.PI) / 360);

/** World units per CSS pixel at z = 0. */
export const worldPerPx = (vp: Viewport): number => worldHeight() / vp.height;

export const isMobile = (vp: Viewport): boolean => vp.width < MOBILE_MAX_WIDTH;

/**
 * The hand holds one large card in front with the others fanned behind it, and
 * you go through them one at a time: on a phone, and on any stage from 6:5
 * upright (a tablet held upright), where five cards side by side are as small
 * as the width makes them in a tall empty screen. ONE_CARD_QUERY (tunables) is
 * the same rule for the page's controls; globals.css repeats it.
 */
export const oneCardHand = (vp: Viewport): boolean => isMobile(vp) || vp.width * 6 <= vp.height * 5;

/** An open card stands on the left, its words beside it (WORDS_BESIDE_QUERY in tunables). */
export const wordsBeside = ({ width: w, height: h }: Viewport): boolean =>
  (w >= 548 && h <= SHORT_SCREEN_MAX_HEIGHT) || (w >= 480 && h <= 700 && w * 2 >= h * 3);

/** The same in the window of a laptop zoomed to 400%, narrower still (WORDS_SHOWN_QUERY). */
const tinyWindow = (vp: Viewport): boolean =>
  !wordsBeside(vp) && vp.width >= 300 && vp.height <= 300 && vp.width * 5 >= vp.height * 6;
/** There the card keeps this far from the left, the status line and the controls (px). */
const TINY = { side: 16, top: 50, bottom: 62 };

/**
 * A phone's GPU and memory budget, decided by the screen's short side rather
 * than the window's current width: a phone held sideways is still a phone
 * (heat, a lost context), and a narrow desktop window is still a desktop.
 * Composition keeps following the width (isMobile).
 */
export const lowPowerDevice = (): boolean =>
  typeof window !== "undefined" &&
  Math.min(window.screen.width, window.screen.height) < MOBILE_MAX_WIDTH;

/**
 * The density the card and pouch canvases are drawn at: the screen's own
 * pixel ratio, capped at 2 (1.5 on a phone). The first images follow it, so
 * a 1x desktop does not download prints its canvas throws away.
 */
export const textureDpr = (): number =>
  Math.min(lowPowerDevice() ? 1.5 : 2, Math.max(1, window.devicePixelRatio || 1));

const deg = (d: number): number => (d * Math.PI) / 180;

/**
 * A phone's stage in CSS px: what the HTML layer keeps for itself, so the
 * cards take all the room between. `top` is the status line; `handHud` and
 * `inspectHud` are the bottom stack in each phase (the links over the
 * pills; the hint over the pills), measured from the page. The hand
 * keeps a wider gap: the fan's feet hang a little under the focused card.
 */
const PHONE = { top: 70, handHud: 120, inspectHud: 116, gap: 14, handGap: 32 };
/**
 * A small phone (an iPhone SE in Safari shows 375 x 553): both rows stand
 * closer together and nearer the edge, and the cards take what that frees.
 * The same query sits in globals.css (the small phone's rows).
 */
const SMALL_PHONE = { maxHeight: 600, top: 62, handHud: 104, inspectHud: 92, gap: 10 };
/** Under this width the links under the hand take a second line (globals.css). */
const NARROW_PHONE = { width: 320, line: 26 };
const phoneSpace = (vp: Viewport) => (vp.height <= SMALL_PHONE.maxHeight ? SMALL_PHONE : PHONE);
const handSpace = (vp: Viewport) => {
  if (!isMobile(vp)) return { top: 92, bottom: 176 };
  const { top, handHud } = phoneSpace(vp);
  const second = vp.width < NARROW_PHONE.width ? NARROW_PHONE.line : 0;
  return {
    top: vp.height <= SHORT_SCREEN_MAX_HEIGHT ? 54 : top,
    bottom: handHud + second + PHONE.handGap,
  };
};

/**
 * The one-card hand is a fan held from below: every card turns about one
 * point under the hand, so the tops spread and the feet stay together, and
 * a neighbour shows as a wedge of its top corner, not a strip of cut words.
 */
const FAN = {
  /** The pivot under the focused card's centre, in card heights. */
  pivot: 0.5,
  /** Degrees a card leans at 1, 2 and 3 places from the focus (further ones stay with the third). */
  lean: [0, 13, 23, 28],
  /** A neighbour's size against the focused card. */
  behind: 0.93,
  /** World units each place sits further back. */
  depth: 0.9,
  /**
   * How far, in card widths, the card leaving the front and the one taking
   * its place each draw aside half way through the step. They change depth
   * there, side by side: over one another, the front card was replaced by
   * the next in a single frame.
   */
  part: 0.41,
};

/**
 * Screen-space design sizes (CSS px). Scaled by stage height so short
 * viewports keep the composition instead of clipping.
 */
function metrics(vp: Viewport) {
  const mobile = isMobile(vp);
  const oneCard = oneCardHand(vp);
  const wpp = worldPerPx(vp);
  const ratio = CARD.height / CARD.width;
  // Everything scales with the viewport height so a large screen gets a large
  // pack and hand, not a small one floating in the middle. Width still caps
  // narrow screens.
  // A phone's focused card takes the room between the status line and the
  // controls, up to 82% of the width (the fan needs the rest); a short
  // screen (an in-app browser on a small phone) gets a smaller card.
  const { top, bottom } = handSpace(vp);
  // Between a phone and a landscape screen (an upright tablet, half a laptop's
  // window) the width would cap everything small in a tall empty stage, so
  // from 6:5 down each size leans on the height too. The first term is the
  // landscape rule, untouched; the lines meet it at 6:5. globals.css repeats
  // the pack's (--pack-px) for the still.
  const { width: w, height: h } = vp;
  const handCardPx = oneCard
    ? Math.max(96, Math.min(w * (mobile ? 0.82 : 0.58) * ratio, h - top - bottom))
    : Math.min(
        h * 0.45,
        Math.max((w / 5.2) * ratio, Math.min(w * 0.1747 + h * 0.1127, (w / 4.5) * ratio)),
      );
  const inspectCardPx = Math.min(
    h * 0.7,
    Math.max(w * 0.42 * ratio, Math.min(w * 0.158 + h * 0.5115, w * 0.64 * ratio)),
  );
  const packPx = Math.min(
    h * 0.62,
    mobile ? w * 1.05 : Math.max(w * 0.5, Math.min(w * 0.1333 + h * 0.44, w * 0.8)),
  );
  return { mobile, oneCard, wpp, handCardPx, inspectCardPx, packPx };
}

/** Sealed pack: slightly above centre, turned a little like a product shot. */
export function packPose(vp: Viewport): Pose {
  const m = metrics(vp);
  const s = (m.packPx * m.wpp) / PACK.height;
  const r = PACK_REST;
  return pose({ y: r.y, rx: deg(r.rx), ry: deg(r.ry), rz: deg(r.rz), s });
}

/**
 * Cards while still inside the pack: a stack under the film, 72% of the
 * pouch's height (the design's 63 × 88 card in a 70 × 100 pouch, with room
 * for the crimp and the pinch), centred a little below the pouch's centre.
 * The hand cards are 45% of the viewport against a pack of 62%, so the
 * stack keeps its size when it leaves the wrapper.
 */
export function stackPose(i: number, packP: Pose): Pose {
  const s = (packP.s * PACK.height * 0.72) / CARD.height;
  return pose({
    x: packP.x + i * 0.022 * packP.s,
    y: packP.y - 0.45 * packP.s,
    // Nudged toward the front and packed close: the back sheet is flatter
    // (PACK.backInflation), and a looser stack pokes through it at the edges.
    // In the pouch's own centimetres, so the stack stays under the film at
    // every pack size (in world units it broke through on phones).
    z: packP.z + packP.s * (0.034 + (i - 2) * CARD.thickness * 0.87),
    rx: packP.rx,
    ry: packP.ry,
    rz: packP.rz,
    s,
  });
}

type Vec = [number, number, number];
/** `v` turned by `rx`, then `ry`: three.js's XYZ Euler order, without the roll. */
const turn = ([x, y, z]: Vec, rx: number, ry: number): Vec => {
  const x1 = x * Math.cos(ry) + z * Math.sin(ry);
  const z1 = -x * Math.sin(ry) + z * Math.cos(ry);
  return [x1, y * Math.cos(rx) - z1 * Math.sin(rx), y * Math.sin(rx) + z1 * Math.cos(rx)];
};
/** The inverse of `turn`. */
const unturn = ([x, y, z]: Vec, rx: number, ry: number): Vec => {
  const y1 = y * Math.cos(rx) + z * Math.sin(rx);
  const z1 = -y * Math.sin(rx) + z * Math.cos(rx);
  return [x * Math.cos(ry) - z1 * Math.sin(ry), y1, x * Math.sin(ry) + z1 * Math.cos(ry)];
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const easeSpan = (x: number, start: number, end: number) => {
  const t = Math.max(0, Math.min(1, (x - start) / (end - start)));
  return t * t * (3 - 2 * t);
};

/** A tall stage has room for two rows of stock around the original print.
 * Switch on the shape of the stage, independently of the hand controls. */
export const portraitCoast = (vp: Viewport) => vp.width <= vp.height * 1.02;

/**
 * The pack, the uncut landscape and the hand share the same five cards.
 * First slide a tight stack up the tilted pouch's axis.
 * The corners don't leave the stack until its foot is through the mouth.
 * Let the picture finish assembling before dealing the five faces.
 */
export function coastPose(vp: Viewport, pack: Pose, i: number, u: number, to: Pose): Pose {
  const portrait = portraitCoast(vp);
  const d = i - 2;
  const side = Math.sign(d);
  const wpp = worldPerPx(vp);
  const order = [0, 2, 4, 3, 1][i];
  const inside = stackPose(order, pack);
  const up = packUp(pack);
  // Load the lift for two frames. The stock is still going up when it
  // starts to unfold, carrying the last of the pull into the outer leaves.
  const t = Math.min(1, u / 0.32);
  const lift = 1 - (1 - t) ** 3 * (1 + 3 * t);
  const rise = lift * pack.s * 2.88;
  const free = easeSpan(u, 0.225, 0.474);
  const lag = (4 - order) * 0.008;
  const open = easeSpan(u, 0.225 + lag, 0.473 + lag);
  const swing = Math.sin(open * Math.PI);
  const breathe = easeSpan(u, 0.41, 0.665);
  const target = portrait
    ? Math.min(vp.width * 0.447, vp.height * 0.278)
    : Math.min(vp.width * 0.18, vp.height * 0.335);
  const width = target * wpp * (0.96 + 0.079 * breathe);
  const gutter = width + 1.6 * wpp;
  // Two cards at left, 03 over the join, two at right. The window
  // carries the figure. Its backing print is uninterrupted sky and sea.
  const column = portrait ? side * 0.5 : d;
  const row = portrait ? [0.5, -0.5, 0, 0.5, -0.5][i] : 0;
  const fly = open + 0.07 * swing * open;
  const x = column * gutter * fly;
  const y = row * ((width * CARD.height) / CARD.width + 1.6 * wpp) * fly;
  const depth = portrait && !d ? 0.41 : 0;
  const scale = width / CARD.width;
  const packWeight = 1 - free;
  // Keep the leaves in parallel planes as the deck tilts. In world
  // coordinates, a raised corner would cut through the centre print.
  const pitch = pack.rx * packWeight - 0.128 * Math.sin(free * Math.PI);
  const yaw = pack.ry * packWeight;
  const back = (4 - order) * 0.24 * Math.sin(free * Math.PI);
  const [fanX, fanY, fanZ] = turn([x, y, depth * free - back], pitch, yaw);
  const print = pose({
    x: (inside.x + up.x * rise) * packWeight + fanX,
    y: mix(inside.y + up.y * rise, 0.035 + 0.14 * breathe, free) + fanY,
    z: (inside.z + up.z * rise) * packWeight + fanZ,
    rx: pitch,
    ry: Math.PI + yaw,
    rz: -pack.rz * packWeight + (d * 0.075 - 0.12) * swing,
    s: mix(inside.s, scale, free),
  });
  if (u <= 0.58) return print;
  return dealCoast(print, to, i, u, portrait, oneCardHand(vp));
}

/**
 * The figure turns last. A tall print or a narrow hand folds the sides
 * behind it in parallel pairs. A wide ribbon can turn one sheet at a time.
 */
function dealCoast(
  print: Pose,
  to: Pose,
  i: number,
  u: number,
  portrait: boolean,
  oneCard: boolean,
): Pose {
  const d = i - 2;
  const w = print.s * CARD.width;
  const land = easeSpan(u, 0.82, 1);
  // The last few frames bring the flat cards down to the hand's close spacing.
  const settle = easeSpan(u, 0.95, 1);

  if (d === 0) {
    // Keep the figure and kite readable through the first two turns. Lift
    // the trailing edge clear, then slip the card into its slot edge-on.
    // In a one-card hand 03 stays on top, so it can float down with the face.
    const roll = easeSpan(u, 0.7, 0.965);
    const arc = Math.sin(Math.PI * roll);
    const bank = Math.sin(Math.PI * easeSpan(u, 0.58, 0.8));
    const s = mix(print.s, to.s, oneCard ? easeSpan(u, 0.62, 0.97) : easeSpan(u, 0.7, 0.95));
    const lift = 0.15 * w * easeSpan(u, 0.58, 0.635) + 0.55 * s * CARD.width * arc;
    const lower = oneCard ? easeSpan(u, 0.85, 0.97) : easeSpan(u, 0.81, 0.86);
    // A phone's hand is already running on as 03 lands: it goes along.
    return pose({
      x: to.x - w * 0.04 * arc,
      y: mix(print.y, to.y, easeSpan(u, 0.63, 0.94)) + w * 0.066 * arc,
      z: mix(print.z + lift, to.z * settle, lower),
      rx: -0.068 * arc,
      ry: Math.PI * (1 - roll),
      rz: to.rz - 0.07 * bank + 0.072 * arc,
      s,
    });
  }

  if (!oneCard && !portrait) return turnRibbon(print, to, d, u);
  const side = Math.sign(d);
  const start = d < 0 ? 0.605 : 0.645;
  const roll = easeSpan(u, start, start + 0.17);
  // At rest +pi and -pi show the same print. Mirror the right turn for a
  // one-card hand so both outside cards finish behind their immediate neighbours.
  const ry = (oneCard && d > 0 ? -Math.PI : Math.PI) * (1 - roll);
  const sin = Math.sin(ry);
  // Separate the two sheets along their rotating normal. A fixed z offset
  // would put them through one another halfway through the turn.
  const layer = oneCard ? (Math.abs(d) === 1 ? 0.1 : -0.1) - side * 0.05 : (d - side * 0.5) * 0.12;
  const gap = layer * easeSpan(u, 0.58, 0.6);
  const gather = easeSpan(u, start - 0.015, start + (portrait ? 0.135 : 0.11));
  const close = easeSpan(u, 0.59, 0.775);
  const slot = oneCard ? side * 0.51 * w : (side * 0.42 + d * 0.12) * to.s * CARD.width;
  const spread = easeSpan(u, oneCard ? 0.82 : 0.735, 0.99);
  return pose({
    x: mix(mix(print.x, slot, gather), to.x, spread) + gap * sin,
    y: mix(mix(print.y, 0.48 - Math.abs(d) * 0.18, close), to.y, land),
    z: mix(gap * Math.cos(ry) - 0.56 * w * Math.abs(sin), to.z, oneCard ? land : settle),
    ry,
    rz: to.rz * land,
    s: mix(print.s, to.s, oneCard ? land : close),
  });
}

/**
 * A wide panorama has enough room to deal from the ends towards 03.
 * Bring each narrow edge alongside the next sheet as that sheet turns.
 * Alternate over and under so the faces arrive in the fan's depth order.
 */
function turnRibbon(print: Pose, to: Pose, d: number, u: number): Pose {
  const w = print.s * CARD.width;
  const side = Math.sign(d);
  const outer = Math.abs(d) === 2;
  const start = 0.58 + (outer ? 0 : 0.07) + (side > 0 ? 0.03 : 0);
  const roll = easeSpan(u, start, start + 0.17);
  const ry = Math.PI * (1 - roll);
  const arc = Math.sin(ry);
  const slide = easeSpan(u, start + 0.014, start + (outer ? 0.135 : 0.105));
  const land = easeSpan(u, 0.845, 1);
  const gap = (d - side * 0.5) * 0.1 * easeSpan(u, 0.58, 0.6);
  // The inside pair gives the banking centre card a little elbow room.
  const clearance = outer ? 0 : 0.06 * Math.sin(Math.PI * easeSpan(u, start - 0.05, start + 0.078));
  const slot = side * w * (outer ? 1.32 : 0.636);
  const lift = side * w * (outer ? 0.55 : -(0.54 - 0.16 * roll));
  return pose({
    x: mix(mix(print.x, slot, slide) + side * w * clearance, to.x, land),
    y: mix(print.y, to.y, easeSpan(u, start, 0.98)) + 0.06 * w * arc,
    z: mix(gap + lift * arc, to.z, easeSpan(u, 0.95, 1)),
    rx: -0.04 * arc,
    ry,
    rz: to.rz * land,
    s: mix(print.s, to.s, land),
  });
}

/** World direction of a pack's own +y: the way out of its mouth. */
export function packUp(packP: Pose): { x: number; y: number; z: number } {
  const [x, y, z] = turn([-Math.sin(packP.rz), Math.cos(packP.rz), 0], packP.rx, packP.ry);
  return { x, y, z };
}

/**
 * How far in front each pose lies in its own facing, as a place in a stack:
 * 0 for the one furthest back. Ties keep the set's order.
 */
export function depthOrder(poses: Pose[], packP: Pose): number[] {
  const depth = poses.map(
    (p) => unturn([p.x - packP.x, p.y - packP.y, p.z - packP.z], p.rx, p.ry)[2],
  );
  const slot: number[] = [];
  poses
    .map((_, i) => i)
    .sort((a, b) => depth[a] - depth[b] || a - b)
    .forEach((i, k) => {
      slot[i] = k;
    });
  return slot;
}

/**
 * A card on its way from the hand into the pack (a put-away). The hand
 * squares to the pouch's tilt as one body, turning about the pack's centre:
 * cards turned about their own centres side by side change which is in
 * front where they overlap, at once. The cards slide home in that turning
 * frame. `back` (world units) moves the whole hand straight away from the
 * camera, so it can wait behind the pouch's face without leaving the
 * pouch's outline on screen. `u` is the slide's progress, `r` the turn's.
 * `depth` is the progress of the step toward or away from the camera in
 * that frame, when it is not the slide's own: cards that slide at their own
 * pace keep one depth progress between them, so their order never changes.
 */
export function gatherPose(
  from: Pose,
  to: Pose,
  packP: Pose,
  u: number,
  r: number,
  back: number,
  depth = u,
): Pose {
  const a = unturn([from.x - packP.x, from.y - packP.y, from.z - packP.z], from.rx, from.ry);
  const b = unturn([to.x - packP.x, to.y - packP.y, to.z - packP.z], to.rx, to.ry);
  const rx = mix(from.rx, to.rx, r);
  const ry = mix(from.ry, to.ry, r);
  const [x, y, z] = turn([mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], depth)], rx, ry);
  return pose({
    x: packP.x + x,
    y: packP.y + y,
    z: packP.z + z - back,
    rx,
    ry,
    rz: mix(from.rz, to.rz, r),
    s: mix(from.s, to.s, u),
  });
}

/** Degrees a card in that hand leans `a` places from the focus (a fraction while a finger drags). */
const fanLean = (a: number): number => {
  const last = FAN.lean.length - 1;
  const k = Math.min(Math.floor(a), last - 1);
  return mix(FAN.lean[k], FAN.lean[k + 1], Math.min(1, a - k));
};

/** World units a card `d` places from the focus draws aside: only the two changing places do. */
const fanPart = (m: ReturnType<typeof metrics>, d: number): number => {
  if (Math.abs(d) >= 1) return 0;
  const wide = m.handCardPx * m.wpp * (CARD.width / CARD.height);
  return Math.sign(d) * FAN.part * wide * Math.sin(Math.PI * d) ** 2;
};

/** CSS px the front card has gone sideways `t` of the way (0 to 1/2) to the next. */
const fanGone = (vp: Viewport, t: number): number => {
  const m = metrics(vp);
  const r = FAN.pivot * m.handCardPx;
  return r * Math.sin(deg(fanLean(t))) + fanPart(m, t) / m.wpp;
};

/**
 * The CSS px a finger travels to turn a one-card hand from its first card to
 * `at` (cards, a fraction mid-step), so that the card it holds stays under it:
 * the front card on its way out, then the next one on its way in.
 */
export function fanTravel(vp: Viewport, at: number): number {
  const half = fanGone(vp, 0.5);
  const whole = Math.floor(at);
  const t = at - whole;
  return whole * 2 * half + (t <= 0.5 ? fanGone(vp, t) : 2 * half - fanGone(vp, 1 - t));
}

/** The inverse of `fanTravel`: where the hand is once a finger has gone `px`. */
export function fanAt(vp: Viewport, px: number): number {
  const step = 2 * fanGone(vp, 0.5);
  let low = Math.floor(px / step);
  let high = low + 1;
  for (let i = 0; i < 22; i++) {
    const mid = (low + high) / 2;
    if (fanTravel(vp, mid) < px) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** CSS px kept between the wide hand's outer cards and the screen's edge. */
const HAND_EDGE_PX = 10;
/** The hint's top edge from the foot of the window, the room the hand keeps above it, and how far it moves for that. */
const HAND_LIFT_PX = { hint: 98, clear: 28, most: 16 };
/** An outer card's width on screen: it leans 14° (two places at 7°), which makes it wider than upright. */
const outerCardPx = (cardPx: number): number =>
  cardPx * ((CARD.width / CARD.height) * Math.cos(deg(14)) + Math.sin(deg(14)));

/**
 * Cards in the hand. `focus` only matters on mobile, where it may be a
 * fraction: the fan is one continuous shape, so it follows a finger whole
 * (place, lean, size and depth together) and not as a row that slides.
 */
export function handPose(vp: Viewport, i: number, focus: number): Pose {
  const m = metrics(vp);
  const s = (m.handCardPx * m.wpp) / CARD.height;
  const d = i - (m.oneCard ? focus : 2);
  if (m.oneCard) {
    const a = Math.abs(d);
    const lean = deg(fanLean(a)) * Math.sign(d);
    const r = FAN.pivot * m.handCardPx * m.wpp;
    // The middle of the room between the status line and the controls.
    const { top, bottom } = handSpace(vp);
    const extra = Math.max(0, vp.height - top - bottom - m.handCardPx);
    const centrePx = (top + vp.height - bottom) / 2 + Math.min(24, extra * 0.14);
    return pose({
      x: r * Math.sin(lean) + fanPart(m, d),
      y: (vp.height / 2 - centrePx) * m.wpp - r * (1 - Math.cos(lean)),
      // The card's place in the set breaks the tie where two are level
      // (half way through a step), so they never share a plane.
      z: -a * FAN.depth - i * 0.004,
      rz: -lean,
      s: s * mix(1, FAN.behind, Math.min(1, a)),
    });
  }
  // Spec: at .55 scale, x = (i − 2) · 215, y = |i − 2| · 16, rotZ = (i − 2) · 7°,
  // expressed here as fractions of the card's on-screen width.
  const cardWidthPx = m.handCardPx / (CARD.height / CARD.width);
  // A narrow stage closes the fan, so it still has the room to open around a
  // hovered card (handParting).
  const openPx = cardWidthPx * (HAND.hoverPartRight + HAND.hoverPartLeft / 3);
  const gapPx = Math.min(
    cardWidthPx * 0.776,
    (vp.width - 2 * HAND_EDGE_PX - outerCardPx(m.handCardPx) - openPx) / 4,
  );
  // A window as short as a phone's on its side, under Safari's tabs, has the
  // hint right under the cards: there the hand moves up, into the room it has
  // below the menu. globals.css repeats this in .dealt-hand.
  const { hint, clear, most } = HAND_LIFT_PX;
  const underPx = vp.height * 0.569186 - m.handCardPx / 2 - hint;
  const liftPx = Math.min(most, Math.max(0, clear - underPx));
  return pose({
    x: d * gapPx * m.wpp,
    // Slightly above the middle between the status line and the hint.
    y: -Math.abs(d) * 0.058 * cardWidthPx * m.wpp + 1.0 + liftPx * m.wpp,
    z: i * 0.03,
    rz: deg(d * -7),
    s,
  });
}

/**
 * How far each card moves aside (world units) when the hand opens at the
 * lifted card `h`: the card on its right slides off it, the one on its left
 * eases away, less further out. Where the stage has no room for that on the
 * right the whole hand gives way to the left, so no card leaves the screen.
 */
export function handParting(vp: Viewport, h: number | null, focus: number): number[] {
  const parting = Array.from({ length: SET_SIZE }, (_, i) => {
    if (h === null || i === h) return 0;
    const part = i > h ? HAND.hoverPartRight : -HAND.hoverPartLeft;
    return (part * CARD.width * handPose(vp, i, focus).s) / Math.abs(i - h);
  });
  if (h === null || oneCardHand(vp)) return parting;
  const { wpp, handCardPx } = metrics(vp);
  const last = SET_SIZE - 1;
  const edge = (vp.width / 2 - HAND_EDGE_PX - outerCardPx(handCardPx) / 2) * wpp;
  const over = Math.max(0, handPose(vp, last, focus).x + parting[last] - edge);
  return parting.map((dx) => dx - over);
}

/**
 * Deal straight to the wide hand. The front card leads the travel slightly,
 * but the stack turns and changes depth together so no two faces cross.
 * Bias the clock in the middle only: all five start and land together.
 */
export function wideDealPose(from: Pose, to: Pose, pack: Pose, i: number, t: number): Pose {
  const travel = t + (i - 2) * 0.14 * t * (1 - t);
  const slide = 1 - (1 - travel * travel) ** 3;
  const turn = 1 - (1 - t * t) ** 5;
  return gatherPose(from, to, pack, slide, turn, 0, turn);
}

/**
 * On a phone, gather into a small fan before focusing in.
 * Keep the whole silhouette in frame on a phone. Depth follows the final
 * hand's stacking order so the faces never trade places as they spread.
 */
export function openingFanPose(vp: Viewport, i: number, slot: number): Pose {
  const d = i - 2;
  const width = Math.min(worldHeight() * 0.345, vp.width * worldPerPx(vp) * 0.39);
  return pose({
    x: d * width * 0.23,
    y: 1.3 - d * d * width * 0.047,
    z: 0.8 + (slot - 2) * 0.09,
    rz: deg(-d * 10),
    s: width / CARD.width,
  });
}

/**
 * A hovered card's lift (world units) along its own up axis: in the fan it
 * slides out along its length, the way a card is drawn from a hand, not
 * straight up across its own edges.
 */
export function liftAlong(rz: number, v: number): { x: number; y: number } {
  return { x: -Math.sin(rz) * v, y: Math.cos(rz) * v };
}

/**
 * The lifted, centred card in inspection. Drawn on (`drawn`) with its words
 * beside it, it has the whole height: the drawing covers the status line.
 */
export function inspectPose(vp: Viewport, drawn = false): Pose {
  const m = metrics(vp);
  const z = 2.5;
  const depth = (CAMERA.distance - z) / CAMERA.distance;
  // On short screens the printed reverse must finish above the controls.
  // Keep the approved composition wherever it fits; constrain only the
  // inspected card, leaving the pack, entrance and hand layouts unchanged.
  // Clear of the status line, so the card never crowds it. With its words
  // beside it the hint and the calendar's range sit beside the controls too,
  // not above them (globals.css), so the card needs clearance for only the
  // status line and one row, which stands higher in a laptop's window.
  // A phone gives the card everything between the status line and its two
  // rows of controls: it is the one thing on the screen.
  const tiny = tinyWindow(vp);
  const short = wordsBeside(vp) || tiny;
  const phone = phoneSpace(vp);
  // The sheet to draw on has no words beside it: it takes the height the
  // window has, in the middle of the smallest ones, over its one button.
  const whole = drawn && short && !tiny;
  // In the tallest of these windows the room is that of a laptop's: the card
  // does not shrink where its words come off its side.
  const tall = Math.min(1, Math.max(0, (vp.height - 600) / 100));
  const top =
    whole || (drawn && tiny)
      ? 14
      : tiny
        ? TINY.top
        : short
          ? 58 + 34 * tall
          : m.mobile
            ? phone.top
            : 92;
  const row = tiny ? TINY.bottom : vp.height <= SHORT_SCREEN_MAX_HEIGHT ? 68 : 80 + 64 * tall;
  const bottom = whole ? 14 : short ? row : m.mobile ? phone.inspectHud + phone.gap : 144;
  const available = Math.max(80, vp.height - top - bottom);
  // Set phone width at the actual camera depth. Keep the same stock on
  // both sides and leave room for the kite to fly off its right edge.
  const desired = whole
    ? ((vp.width * 0.5 - 32) * CARD.height) / CARD.width
    : m.mobile
      ? (0.86 * vp.width * CARD.height) / CARD.width
      : m.inspectCardPx / depth;
  const constrained = desired > available;
  const height = Math.min(desired, available) * depth;
  const s = (height * m.wpp) / CARD.height;
  const y = constrained || m.mobile || short ? ((bottom - top) / 2) * m.wpp * depth : 0.55;
  // Slightly above centre so the hint and the pills sit below the card.
  // Below this height, a readable copy sits beside the physical card.
  const wide = (Math.min(desired, available) * CARD.width) / CARD.height;
  const beside = tiny ? (drawn ? 0 : vp.width / 2 - TINY.side - wide / 2) : vp.width * 0.25;
  const aside = short ? beside : 0;
  const x = -aside * m.wpp * depth;
  return pose({ x, y, z, s });
}

/**
 * The card flown toward the camera until its paper is most of the view: the
 * moment it stops being a card and becomes the page. No nearer: its picture
 * leaves for the page's header on the way, and would only swell and shrink.
 */
export function zoomPose(vp: Viewport): Pose {
  const base = inspectPose(vp);
  return pose({ x: 0, y: 0.35 * base.s, z: CAMERA.distance - 12.5, s: base.s });
}

/** Straight down from where it is until all of it is below the window. */
export function droppedPose(from: Pose): Pose {
  const depth = (CAMERA.distance - from.z) / CAMERA.distance;
  return { ...from, y: (-worldHeight() / 2) * depth - CARD.height * from.s * 0.62 };
}

/** How far a card can fall before its top edge comes into the window (world units). */
export const fallUnseen = ({ y, z, s }: Pose): number =>
  y + (CARD.height * s) / 2 - (worldHeight() / 2) * ((CAMERA.distance - z) / CAMERA.distance);

/** Half the inspection controls' row width (four pills), in CSS px. */
const CONTROLS_HALF_PX = 180;

/**
 * Where the non-selected cards rest while one is inspected: small (.28 of
 * print scale against .9 for the lifted card), along the bottom edge with
 * their top quarter peeking in. They keep the hand's order: what comes before
 * the open card lies to the left of the controls, what comes after it to the
 * right. So the next card is lifted from the right and the old one laid down
 * on the left, the way the arrow points, and back again.
 * In a one-card hand they travel out to either side of the selected card.
 */
export function recededPose(vp: Viewport, i: number, selected: number): Pose {
  const m = metrics(vp);
  const z = -4;
  // Apparent sizes and positions are set at the z = 0 plane, then scaled to depth.
  const depth = (CAMERA.distance - z) / CAMERA.distance;
  const inspect = inspectPose(vp);
  const inspectDepth = (CAMERA.distance - inspect.z) / CAMERA.distance;
  if (m.oneCard) {
    // Keep the cards in reading order and on the same horizontal rail.
    // A later pick can then enter from the thumb's direction without
    // crossing the controls, even when a flip interrupts a step.
    const sign = Math.sign(i - selected);
    const s = inspect.s * 0.82 * (depth / inspectDepth);
    return pose({
      x: sign * (vp.width * 0.5 * m.wpp * depth + CARD.width * s * 0.6),
      y: inspect.y * (depth / inspectDepth),
      z,
      s,
    });
  }
  // The controls own the bottom centre. When the tray cannot fit beside
  // them, it is parked below the edge, on either side of the open card.
  const aside = vp.width >= 900 && !wordsBeside(vp);
  const clearPx = CONTROLS_HALF_PX + 24;
  // All four can come to lie on one side, 3.1 card widths. A tall stage has a
  // large card and little room there, so its width sets the tray's size.
  const roomPx = vp.width / 2 - clearPx - 16;
  const s = Math.min(
    inspect.s * (0.28 / 0.9) * (depth / inspectDepth),
    aside ? ((roomPx / 3.1) * m.wpp * depth) / CARD.width : Infinity,
  );
  const apparentW = (CARD.width * s) / depth;
  const apparentH = (CARD.height * s) / depth;
  const side = Math.sign(i - selected);
  const out = Math.abs(i - selected) - 1; // how many lie between it and the controls
  // The next one on either side stands free, so it is lifted and laid down
  // without touching the rest. Those close up like a fan, the same whichever
  // card is open: a step moves the whole tray along by one place.
  const free = apparentW * 1.1;
  const room = (roomPx - 20) * m.wpp - apparentW - free;
  const spacing = aside ? Math.min(free, room / (SET_SIZE - 3)) : free;
  const held = (CARD.width * inspect.s) / inspectDepth;
  const clear = (aside ? clearPx * m.wpp : held / 2) + apparentW / 2;
  const x = side * (clear + (out > 0 ? free + (out - 1) * spacing : 0));
  const peek = aside ? 0.26 : -0.04; // fraction of the card above the bottom edge
  return pose({
    x: x * depth + (aside ? 0 : inspect.x * (depth / inspectDepth)),
    y: (-(vp.height / 2) * m.wpp - apparentH * (0.5 - peek)) * depth,
    // Each lies on the one to its left, as in the hand.
    z: z - (SET_SIZE - 1 - i) * 0.05,
    rz: aside ? deg(side * (out + 0.5) * -2) : 0,
    s,
  });
}
