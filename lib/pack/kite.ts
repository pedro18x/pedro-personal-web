/**
 * The kite on the Interests reverse. Its flight, and nothing drawn: wind with
 * gusts that travel across the card, a line that goes slack and pulls tight, a
 * sail that slips along its spine and resists across it, a tail that drags.
 * Everything is in the reverse's design units (504 by 704, y down) and
 * seconds, at a fixed step, so it flies the same on every screen and is unit
 * tested.
 */

export const CARD_W = 504;
export const CARD_H = 704;
/** The hands holding the line, as printed. */
export const HAND = { x: 134, y: 470 };
/** Leave both lines of the Interests copy clear for reading and tapping. */
const SKY_TOP = 248;
/** Where the kite stands when nobody leads it. */
export const HOME = { x: 350, y: SKY_TOP + 84 };

/** The sky a kite flies in. */
export interface Sky {
  /** Where it stands when nobody leads it. */
  home: { x: number; y: number };
  /** The middle of the sail may be led anywhere in here. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** How close to the text, or to the picture's top, a loop may climb. */
  top: number;
  /** How quick the hands are with the line, against the card's. */
  pace: number;
  /** The wind blows out from the hands, to the side the kite is on; the picture has no right edge. */
  wide: boolean;
}
const CARD_SKY: Sky = {
  home: HOME,
  x0: 78,
  x1: 440,
  y0: SKY_TOP + 48,
  y1: 606,
  top: SKY_TOP + 20,
  pace: 1,
  wide: false,
};

/** The sail's height along the spine, its width, and where its middle sits from the nose. */
export const SAIL = { w: 64, h: 92, cross: 0.36 };
/** How far the sail stands off the card, in cm. */
export const SAIL_OFF = 0.34;
/** Where the camera sees the sail over the card, in the paper's units (see Sky), and how much nearer it stands than the card. */
export interface Seat {
  x: number;
  y: number;
  near: number;
}
const NOSE = SAIL.h * 0.4;
/** From the middle down the spine to the tip the tail is tied to. */
export const FOOT = SAIL.h - NOSE;
/** From the middle down the spine to where the line is tied. */
const BRIDLE = 5;

export const LINE_NODES = 18;
export const TAIL_NODES = 13;
const LINK = 10.5;

const STEP = 1 / 120;
const GRAVITY = 190;
/** What the wind and the sail's lift pull on the line with at home, units per second squared. */
const PULL = 640;
/** The sail's drag a second, across the spine and along it. */
const DRAG = { across: 4.6, along: 2.1 };
/** The line: it runs through the hands ever slower before it is tight, then takes up softly; it is paid out a little faster than it is reeled in. */
const LINE = { stiff: 110, soft: 34, damp: 9, brake: 7, before: 70, out: 420, in: 240, spare: 5 };
/**
 * Leading: the point it flies to follows the pointer on a spring of its own
 * (`chase`, radians a second, critically damped), so nothing ever pulls at
 * full strength at once; then how firmly the kite follows that point. Across
 * a wide sky (`far`) a touch quicker, or it seemed not to have heard. How fast
 * the hands take it up and give it back (`take`, `give`, a second); and the
 * nose answers first, turned by the pull itself (`nose`, seconds of it).
 */
const LEAD = { chase: 4.4, far: 4.6, k: 21, c: 6.2, max: 2200, take: 14, give: 2.2, nose: 0.07 };
/** A loop: how long it takes and how wide it is. */
const LOOP = { seconds: 1.9, radius: 46, least: 24 };
/** The nose: it leans into the way it flies, never past this unless it loops. */
const NOSE_TURN = { k: 20, c: 7.4, most: 1.15 };
const HOME_REACH = Math.hypot(HOME.x - HAND.x, HOME.y - HAND.y);
/** The line at home: a little short, since it stands pulled tight. */
const lineHome = ({ home }: Sky): number => Math.hypot(home.x - HAND.x, home.y - HAND.y) - 16;

interface Point {
  x: number;
  y: number;
}
interface Node extends Point {
  /** Where it was one step ago. */
  px: number;
  py: number;
}

export interface Kite extends Point {
  vx: number;
  vy: number;
  /** The nose's bearing: 0 up, clockwise, radians; and its rate. */
  a: number;
  w: number;
  /** Line paid out. */
  length: number;
  line: Node[];
  tail: Node[];
  /** How full the sail is, about 0.3 to 1.3, and its rate. */
  full: number;
  fullV: number;
  /** Speed across its own spine, positive to its right. */
  slip: number;
  /** A loop under way: its age, its radius, which way it turns and the bearing it set out on. */
  loop: { age: number; radius: number; dir: 1 | -1; from: number } | null;
  /** What the loop adds to the flight: it rides on top, so the kite can be led through it. */
  ride: { x: number; y: number; a: number };
  /** Where it is flying to, and its pace there; and how far somebody leads it, 0 to 1. */
  goal: { x: number; y: number; vx: number; vy: number };
  led: number;
  t: number;
  acc: number;
  sky: Sky;
}

export interface KiteInput {
  /** Where it is led to; null lets it go home. */
  lead: Point | null;
  /** The card's own turning about the vertical, radians a second: the kite feels it as wind. */
  sway: number;
  /** When the coast is open, the line can pay out beyond the right edge. */
  openSky?: boolean;
}

/** How far past an edge, softened where it begins. */
const edge = (over: number): number => (over > 0 ? (over * over) / (over + 10) : 0);
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const node = (x: number, y: number): Node => ({ x, y, px: x, py: y });

/** The wind at a point: a steady breeze, stronger aloft, with gusts that cross the card. */
export function windAt(x: number, y: number, t: number, out: Point): Point {
  const aloft = 0.72 + 0.4 * clamp((640 - y) / 400, 0, 1);
  const gust = Math.max(0, Math.sin(t * 0.43 - x * 0.0022 + 2.2)) ** 10 * 74;
  out.x =
    (92 +
      gust +
      25 * Math.sin(t * 0.71 - x * 0.005) +
      13 * Math.sin(t * 1.63 - x * 0.011 + 1.3) +
      5 * Math.sin(t * 3.7 - x * 0.021 + y * 0.013)) *
    aloft;
  out.y =
    (-6 -
      gust * 0.22 +
      15 * Math.sin(t * 0.89 + y * 0.008 + 0.7) +
      8 * Math.sin(t * 2.1 - x * 0.013)) *
    aloft;
  return out;
}

/** The sail's drag in an apparent wind, for a nose bearing `a`. */
function sailDrag(ax: number, ay: number, a: number, out: Point): Point {
  const nx = Math.sin(a);
  const ny = -Math.cos(a);
  const along = ax * nx + ay * ny;
  const across = ax * -ny + ay * nx;
  out.x = DRAG.along * along * nx + DRAG.across * across * -ny;
  out.y = DRAG.along * along * ny + DRAG.across * across * nx;
  return out;
}

/** The mean wind at home. */
const MEAN = { x: 92 * 1.066, y: -6 * 1.066 };
const homeDir = { x: (HOME.x - HAND.x) / HOME_REACH, y: (HOME.y - HAND.y) / HOME_REACH };
const HOME_BEARING = 0.26;
/** The steady force that, with the mean wind's drag, pulls straight along the line at home. */
const TRIM = (() => {
  const d = sailDrag(MEAN.x, MEAN.y, HOME_BEARING, { x: 0, y: 0 });
  return { x: homeDir.x * PULL - d.x, y: homeDir.y * PULL - d.y };
})();

const bridleX = (k: Kite): number => k.x - Math.sin(k.a) * BRIDLE;
const bridleY = (k: Kite): number => k.y + Math.cos(k.a) * BRIDLE;
const footX = (k: Kite): number => k.x - Math.sin(k.a) * FOOT;
const footY = (k: Kite): number => k.y + Math.cos(k.a) * FOOT;

function place(k: Kite, x: number, y: number, a: number): void {
  k.x = x;
  k.y = y;
  k.a = a;
  k.vx = k.vy = k.w = 0;
  const bx = bridleX(k);
  const by = bridleY(k);
  k.line.forEach((n, i) => {
    const f = i / (LINE_NODES - 1);
    n.x = n.px = HAND.x + (bx - HAND.x) * f;
    n.y = n.py = HAND.y + (by - HAND.y) * f + Math.sin(f * Math.PI) * 10;
  });
  k.tail.forEach((n, i) => {
    n.x = n.px = footX(k) - i * LINK * 0.35;
    n.y = n.py = footY(k) + i * LINK * 0.93;
  });
}

/** A kite already standing at home, its line and tail settled: what a still page shows. */
export function createKite(openSky = false, sky = CARD_SKY): Kite {
  const k: Kite = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    a: 0,
    w: 0,
    length: lineHome(sky),
    line: Array.from({ length: LINE_NODES }, () => node(0, 0)),
    tail: Array.from({ length: TAIL_NODES }, () => node(0, 0)),
    full: 0.7,
    fullV: 0,
    slip: 0,
    loop: null,
    ride: { x: 0, y: 0, a: 0 },
    goal: { ...sky.home, vx: 0, vy: 0 },
    led: 0,
    t: 0,
    acc: 0,
    sky,
  };
  place(k, sky.home.x, sky.home.y, HOME_BEARING);
  const still: KiteInput = { lead: null, sway: 0, openSky };
  for (let i = 0; i < 360; i++) step(k, still);
  return k;
}

/** Thrown up from the hands: the card has just been turned to it. */
export function launchKite(k: Kite): void {
  place(k, HAND.x + 50, HAND.y - 62, 0.2);
  k.length = 80;
  k.vx = 70;
  k.vy = -80;
  k.loop = null;
  Object.assign(k.ride, { x: 0, y: 0, a: 0 });
  k.led = 0;
  Object.assign(k.goal, { ...k.sky.home, vx: 0, vy: 0 });
  k.full = 0.4;
  k.acc = 0;
}

/** Flies one loop, up from where its nose points. False if it is in one. */
export function loopKite(k: Kite): boolean {
  if (k.loop) return false;
  // Round toward the middle of its sky, so the loop has room.
  const { x0, x1, top, wide } = k.sky;
  const midX = wide ? (x0 + x1) / 2 : CARD_W / 2;
  const dir = Math.cos(k.a) * (midX - k.x) + Math.sin(k.a) * (430 - k.y) >= 0 ? 1 : -1;
  const radius = clamp(k.y - top, LOOP.least, LOOP.radius * (wide ? 1.45 : 1));
  k.loop = { age: 0, radius, dir, from: k.a };
  return true;
}

/** The loop's circle: it sets off and comes back with no speed of its own. */
function rideLoop(k: Kite): void {
  const r = k.ride;
  const L = k.loop;
  if (!L) return;
  L.age += STEP;
  const f = Math.min(1, L.age / LOOP.seconds);
  const phi = Math.PI * 2 * f * f * f * (10 + f * (6 * f - 15));
  const ahead = Math.sin(phi) * L.radius;
  const aside = (1 - Math.cos(phi)) * L.radius * L.dir;
  r.x = Math.sin(L.from) * ahead + Math.cos(L.from) * aside;
  r.y = -Math.cos(L.from) * ahead + Math.sin(L.from) * aside;
  r.a = phi * L.dir;
  if (f < 1) return;
  k.loop = null;
  r.x = r.y = r.a = 0;
}

/** The point of the sky under a reverse uv (u right, v up); null above it, where the text is. */
export function skyAt(u: number, v: number): Point | null {
  const y = (1 - v) * CARD_H;
  if (y < SKY_TOP) return null;
  return { x: u * CARD_W, y };
}

/** Whether a point is on the sail, with a finger's slack. */
export const onSail = (k: Kite, p: Point): boolean => Math.hypot(p.x - k.x, p.y - k.y) < 62;

const wind: Point = { x: 0, y: 0 };
const drag: Point = { x: 0, y: 0 };

function step(k: Kite, input: KiteInput): void {
  const dt = STEP;
  k.t += dt;
  // The flight itself is under whatever loop rides on it.
  k.x -= k.ride.x;
  k.y -= k.ride.y;
  k.a -= k.ride.a;
  const { lead, openSky } = input;
  const breeze = openSky && !lead;
  const { sky } = k;
  const { pace, wide } = sky;
  const homeX = breeze ? 505 + 12 * Math.sin(k.t * 1.9) : sky.home.x;
  const homeY = breeze ? 294 + 11 * Math.cos(k.t * 1.4) : sky.home.y;
  const atHome = breeze ? Math.hypot(homeX - HAND.x, homeY - HAND.y) - 15 : lineHome(sky);
  // The goal follows the pointer on its own spring; how far the kite is led
  // comes and goes just as gently, so taking it and letting go have no seam.
  const g = k.goal;
  const wantX = lead ? clamp(lead.x, sky.x0, sky.x1) : g.x;
  const wantY = lead ? clamp(lead.y, sky.y0, sky.y1) : g.y;
  if (lead && k.led < 0.02) Object.assign(g, { x: k.x, y: k.y, vx: k.vx, vy: k.vy });
  const w = wide ? LEAD.far : LEAD.chase;
  g.vx += ((wantX - g.x) * w * w - g.vx * 2 * w) * dt;
  g.vy += ((wantY - g.y) * w * w - g.vy * 2 * w) * dt;
  g.x += g.vx * dt;
  g.y += g.vy * dt;
  k.led += ((lead ? 1 : 0) - k.led) * Math.min(1, (lead ? LEAD.take : LEAD.give) * dt);

  // The line: paid out as the kite is led away, reeled in as it comes back.
  const wantLine = atHome + (Math.max(58, Math.hypot(g.x - HAND.x, g.y - HAND.y)) - atHome) * k.led;
  k.length += clamp((wantLine - k.length) * 6, -LINE.in * pace, LINE.out * pace) * dt;

  const toX = k.x - HAND.x;
  const toY = k.y - HAND.y;
  const reach = Math.hypot(toX, toY) || 1;
  const ux = toX / reach;
  const uy = toY / reach;

  // Where the picture is wide the wind comes from behind the hands, whichever
  // side the kite is led to: it, its line and its tail all stream away.
  const blows = wide ? clamp(toX / 170, -1, 1) : 1;
  windAt(k.x, k.y, k.t, wind);
  wind.x = wind.x * blows - input.sway * 55;
  const ax = wind.x - k.vx;
  const ay = wind.y - k.vy;
  let trimX = TRIM.x;
  let trimY = TRIM.y;
  if (wide) {
    sailDrag(MEAN.x * blows, MEAN.y, k.a, drag);
    trimX = ux * PULL - drag.x;
    trimY = uy * PULL - drag.y;
  }
  sailDrag(ax, ay, k.a, drag);
  let fx = drag.x + trimX;
  let fy = drag.y + trimY;

  // Steering: against what the breeze does sideways of the line, and toward the goal.
  const side = (fx * -uy + fy * ux) * 0.85 * k.led;
  fx += uy * side;
  fy -= ux * side;
  let lx = (g.x - k.x) * LEAD.k + (g.vx - k.vx) * LEAD.c;
  let ly = (g.y - k.y) * LEAD.k + (g.vy - k.vy) * LEAD.c;
  const pulls = Math.hypot(lx, ly);
  const most = LEAD.max * pace;
  if (pulls > most) {
    lx *= most / pulls;
    ly *= most / pulls;
  }
  // Nobody leads: the hands still work the line a little, back toward home.
  fx += lx * k.led + (homeX - k.x) * (breeze ? 22 : 2.2) * (1 - k.led);
  fy += ly * k.led + (homeY - k.y) * (breeze ? 22 : 2.2) * (1 - k.led);
  // The line: slack, it does nothing at all; nearly run out, the hands brake
  // it; tight, it pulls toward them.
  const over = reach - k.length;
  const out = Math.max(0, k.vx * ux + k.vy * uy);
  const near = clamp(1 + over / LINE.before, 0, 1);
  let tension = LINE.brake * near * near * out;
  if (over > 0) tension += ((LINE.stiff * over + LINE.damp * out) * over) / (over + LINE.soft);
  fx -= ux * tension;
  fy -= uy * tension;
  // Toward the card's edges the air turns it back, harder the further it goes.
  fx += (edge(sky.x0 - 6 - k.x) - edge(k.x - (openSky ? 525 : sky.x1) - 6)) * 16;
  fy += (edge(sky.y0 + 6 - k.y) - edge(k.y - sky.y1 - 6)) * (wide ? 90 : 16);

  k.vx += fx * dt;
  k.vy += fy * dt;
  k.x += k.vx * dt;
  k.y += k.vy * dt;

  // The nose: away from the hands and up, leaning into the way it flies.
  const towardX = k.vx + lx * k.led * LEAD.nose;
  const towardY = k.vy + ly * k.led * LEAD.nose;
  const speed = Math.hypot(towardX, towardY);
  const into = Math.min(1, speed / 330) / (speed || 1);
  const lean = clamp(
    Math.atan2(ux * 0.55 + towardX * into, -(uy * 0.55 - 0.9 + Math.min(0.5, towardY * into))),
    -NOSE_TURN.most,
    NOSE_TURN.most,
  );
  // The tail holds its foot: it turns the sail toward where it streams.
  const t2 = k.tail[2];
  const shown = k.a + k.ride.a;
  const trail =
    ((t2.x - footX(k) - k.ride.x) * Math.cos(shown) +
      (t2.y - footY(k) - k.ride.y) * Math.sin(shown)) /
    (LINK * 2);
  const tug = k.loop ? 0 : trail * 3;
  k.w +=
    ((lean - k.a) * NOSE_TURN.k * (wide ? 1.7 : 1) -
      k.w * NOSE_TURN.c -
      tug +
      ax * 0.005 * Math.cos(k.a)) *
    dt;
  k.a += k.w * dt;

  // The sail fills with what blows on it, and flutters as it does.
  const fill = clamp(0.5 + (Math.hypot(ax, ay) - 60) / 380, 0.3, 1.25);
  k.fullV += ((fill - k.full) * 70 - k.fullV * 8) * dt;
  k.full += k.fullV * dt;
  const slip = k.vx * Math.cos(k.a) + k.vy * Math.sin(k.a);
  k.slip += (slip - k.slip) * Math.min(1, 5 * dt);

  rideLoop(k);
  k.x += k.ride.x;
  k.y += k.ride.y;
  k.a += k.ride.a;

  // The line hangs between the hands and the bridle.
  const line = k.line;
  const last = LINE_NODES - 1;
  const bx = bridleX(k);
  const by = bridleY(k);
  const span = Math.hypot(bx - HAND.x, by - HAND.y) || 1;
  const cx = (bx - HAND.x) / span;
  const cy = (by - HAND.y) / span;
  calm(line, 14);
  for (let i = 1; i < last; i++) {
    const n = line[i];
    windAt(n.x, n.y, k.t, wind);
    const vx = n.x - n.px;
    const vy = n.y - n.py;
    n.px = n.x;
    n.py = n.y;
    // Its weight and the wind bow it across; along it they would only bunch it at one end.
    const across = wind.x * blows * 1.5 * -cy + GRAVITY * cx;
    n.x += vx + (across * -cy - (vx / dt) * 4.2) * dt * dt;
    n.y += vy + (across * cx - (vy / dt) * 4.2) * dt * dt;
  }
  line[0].x = HAND.x;
  line[0].y = HAND.y;
  line[last].px = line[last].x;
  line[last].py = line[last].y;
  line[last].x = bx;
  line[last].y = by;
  const seg = (Math.max(k.length, span) + LINE.spare) / last;
  // A thread has no kinks: each node leans a little toward the middle of its neighbours.
  for (let i = 1; i < last; i++) {
    const n = line[i];
    const mx = (line[i - 1].x + line[i + 1].x) / 2 - n.x;
    const my = (line[i - 1].y + line[i + 1].y) / 2 - n.y;
    // A long line keeps its nodes apart: what is spare must not gather at one end.
    const apart = wide ? (mx * cx + my * cy) * 0.4 : 0;
    n.x += mx * 0.03 + cx * apart;
    n.y += my * 0.03 + cy * apart;
  }
  for (let r = 0; r < 14; r++) {
    for (let j = 0; j < last; j++) {
      // Both ways along it, so neither end is favoured.
      const i = r & 1 ? last - 1 - j : j;
      tie(line, i, i + 1, seg, "most", last);
    }
  }

  // The tail: light, in the same wind, heavier where it holds a bow.
  const tail = k.tail;
  calm(tail, 11);
  for (let i = 1; i < TAIL_NODES; i++) {
    const n = tail[i];
    windAt(n.x, n.y, k.t, wind);
    const c = isBow(i) ? 5 : 3.8;
    // Eddies off the sail run down it: it ripples even in a steady breeze.
    const eddy = Math.sin(k.t * 4.6 - i * 0.78) * (8 + 5 * i) * k.full;
    const vx = n.x - n.px;
    const vy = n.y - n.py;
    n.px = n.x;
    n.py = n.y;
    n.x += vx + (eddy * 0.8 + (wind.x * blows * 0.4 - input.sway * 60 - vx / dt) * c) * dt * dt;
    n.y += vy + (eddy * 0.6 + GRAVITY + (wind.y * 0.4 - vy / dt) * c) * dt * dt;
  }
  for (let i = 1; i < TAIL_NODES - 1; i++) {
    const n = tail[i];
    n.x += ((tail[i - 1].x + tail[i + 1].x) / 2 - n.x) * 0.05;
    n.y += ((tail[i - 1].y + tail[i + 1].y) / 2 - n.y) * 0.05;
  }
  tail[0].x = tail[0].px = footX(k);
  tail[0].y = tail[0].py = footY(k);
  for (let r = 0; r < 12; r++)
    for (let i = 1; i < TAIL_NODES; i++) {
      // It stays over the card.
      if (!wide) {
        tail[i].x = clamp(tail[i].x, 12, openSky ? CARD_W + 40 : CARD_W - 12);
        tail[i].y = Math.min(tail[i].y, CARD_H - 14);
      }
      tie(tail, i - 1, i, LINK, "exactly", -1);
      // It bends like a ribbon: it never folds.
      if (i > 1) tie(tail, i - 2, i, LINK * 1.9, "least", -1);
      if (i > 3) tie(tail, i - 4, i, LINK * 3.1, "least", -1);
    }
}

/** Evens out neighbours' speeds: thread and ribbon lose a wobble along themselves. */
function calm(nodes: Node[], rate: number): void {
  const f = rate * STEP;
  for (let i = 1; i < nodes.length - 1; i++) {
    const a = nodes[i - 1];
    const n = nodes[i];
    const b = nodes[i + 1];
    const vx = n.x - n.px;
    const vy = n.y - n.py;
    n.px = n.x - (vx + ((a.x - a.px + b.x - b.px) / 2 - vx) * f);
    n.py = n.y - (vy + ((a.y - a.py + b.y - b.py) / 2 - vy) * f);
  }
}

/**
 * Holds two nodes a length apart: exactly, at least (it bends, it does not
 * fold) or at most (a thread pulls and never pushes). The first node never
 * moves, nor does `end`; their partner takes the whole correction.
 */
function tie(
  nodes: Node[],
  i: number,
  j: number,
  length: number,
  how: "exactly" | "least" | "most",
  end: number,
): void {
  const a = nodes[i];
  const b = nodes[j];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  if ((how === "least" && d >= length) || (how === "most" && d <= length)) return;
  const e = (d - length) / d;
  const fa = i === 0 ? 0 : j === end ? 1 : 0.5;
  const fb = j === end ? 0 : i === 0 ? 1 : 0.5;
  a.x += dx * e * fa;
  a.y += dy * e * fa;
  b.x -= dx * e * fb;
  b.y -= dy * e * fb;
}

/** The tail's nodes that carry a bow. */
export const BOWS = [3, 6, 9, 12] as const;
const isBow = (i: number): boolean => i % 3 === 0;

/** Advances by real time, in fixed steps; a long gap (a hidden tab) is not made up. */
export function stepKite(k: Kite, input: KiteInput, seconds: number): void {
  k.acc += clamp(seconds, 0, 0.05);
  while (k.acc >= STEP) {
    step(k, input);
    k.acc -= STEP;
  }
}
