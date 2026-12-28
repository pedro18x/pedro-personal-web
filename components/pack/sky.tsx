import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import {
  distance,
  inkPath,
  openSky,
  penPath,
  RISE,
  type Flight,
  type Point,
} from "@/lib/pack/flight";

import { BOWS, SAIL, type Kite, type Seat } from "@/lib/pack/kite";
import { lineRuns, playHit } from "@/lib/pack/sound";
import { BACK_RATE, MIX } from "@/lib/pack/sound-levels";

const home = { x: 724, y: 240 };
/** The hands holding the line, with the whole bay in view. */
const HANDS = { x: 147, y: 866 };
const hand = `M${HANDS.x} ${HANDS.y}`;
/** The string to a kite in the breeze over an empty paper, at x, y. */
const breezyTo = (x: number, y: number) =>
  `${hand}C224 820 559 527 433 415C294 291 273 595 515 490Q${641 + (x - home.x) * 0.4} ${435 + (y - home.y) * 0.4} ${x} ${y}`;
const breezy = breezyTo(home.x, home.y);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** The pen keeps this far inside the paper's edge: half a line, and a little. */
const EDGE = 6;
const onEdge = (p: Point, top: number): Point => ({
  x: Math.round(clamp(p.x, EDGE, 1008 - EDGE)),
  y: Math.round(clamp(p.y, top + EDGE, 1100 - EDGE)),
});

/** How far up the paper, 0 to 1. */
const upTo = (y: number) => (1100 - y) / (1100 + RISE);

/** The part of a move that is over the paper, and whether it `left` it. */
function overPaper(a: Point, b: Point, top: number) {
  let from = 0,
    to = 1;
  for (const [at, by, start, end] of [
    [a.x, b.x - a.x || 1e-9, 0, 1008],
    [a.y, b.y - a.y || 1e-9, top, 1100],
  ]) {
    const [low, high] = [(start + EDGE - at) / by, (end - EDGE - at) / by];
    from = Math.max(from, Math.min(low, high));
    to = Math.min(to, Math.max(low, high));
  }
  if (from > to) return null;
  const at = (t: number) => onEdge({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, top);
  return { from: at(from), to: at(to), left: to < 1 };
}

const leadPath = (p: Point, dx: number, dy: number, lift = 1) =>
  `M${p.x} ${p.y}q${dx * 0.67} ${dy * 0.14 + 22 * lift} ${dx} ${dy}`;

/** How far the sail is from where it was sent: it flies there, it never jumps. */
type Behind = {
  x: number;
  y: number;
  a: number;
  s: number;
  start: number;
  /** Brings the string along, to the pen at `p`. */
  tow?: (p: Point, late: number, lift: number) => void;
};
const level: Behind = { x: 0, y: 0, a: 0, s: 0, start: -Infinity };
const lateness = ({ start }: Behind) => 1 - glide((performance.now() - start) / 240);

/** The string's paths: the line itself and the pale edge under it. */
const strung = (svg: SVGSVGElement, which: "string" | "lead" | "tail", d: string) =>
  svg.querySelectorAll(`[data-${which}]`).forEach((path) => path.setAttribute("d", d));

/**
 * Sends the sail to the pen at `p`, from wherever it is, and the string with
 * it: from the hands to `start`, where the ink begins, and from the pen to the
 * kite. It is on the kite all the way.
 */
function callSail(svg: SVGSVGElement, p: Point, bank: number, start: Point): Behind {
  drop(svg);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return level;
  const was = poseOf(svg);
  const lead = svg.querySelector<SVGPathElement>("[data-lead]")!;
  const string = svg.querySelector<SVGPathElement>("[data-string]")!;
  const loose = string.getAttribute("d") !== stringTo(start);
  const foot = lead.getAttribute("d")
    ? lead.getPointAtLength(0)
    : loose
      ? string.getPointAtLength(string.getTotalLength())
      : null;
  const swing = swingString(svg, stringTo(start));
  const tow = (p: Point, late: number, lift: number) => {
    swing(1 - late);
    if (!foot || !late) return;
    const from = { x: p.x + (foot.x - p.x) * late, y: p.y + (foot.y - p.y) * late };
    followKite(svg, from, Math.max(late, lift));
  };
  sailAt(svg, p, 0, bank);
  const now = poseOf(svg);
  const a = ((was.a - now.a) * 180) / Math.PI;
  return {
    x: was.x - now.x,
    y: was.y - now.y,
    a,
    s: was.sx - now.sx,
    start: performance.now(),
    tow,
  };
}

// The end of the line moves with the pen. Once released, let out enough
// string to lift the kite clear of the last mark.
function sailAt(svg: SVGSVGElement, p: Point, lift: number, bank = 0, landing = p, behind = level) {
  const side = landing.x >= p.x ? 1 : -1;
  const x = p.x + (landing.x - p.x) * lift;
  const y = p.y + (landing.y - p.y) * lift;
  const dx = clamp(x, 52, 956) - p.x,
    dy = clamp(y, "tall" in svg.dataset ? 64 - RISE : 64, 1016) - p.y;
  const late = lateness(behind);
  const near = 1 - late;
  strung(svg, "lead", leadPath(p, dx * near, dy * near, lift));
  svg
    .querySelector("[data-sail]")!
    .setAttribute(
      "transform",
      `translate(${p.x + dx + behind.x * late} ${p.y + dy + behind.y * late}) rotate(${16 + side * lift * 11 + bank + behind.a * late}) scale(${0.72 + lift * 0.39 + behind.s * late})`,
    );
  behind.tow?.(p, late, lift);
}

/** Between two strokes nothing runs from the kite to the paper. */
const unhook = (svg: SVGSVGElement) => strung(svg, "lead", "");

/** The string from the hands to where the ink begins, or to the kite in the breeze. */
const stringTo = (start?: Point) =>
  start
    ? `${hand}Q${HANDS.x + (start.x - HANDS.x) * 0.64 + Math.min(70, Math.abs(start.y - HANDS.y) * 0.15)} ${HANDS.y + (start.y - HANDS.y) * 0.39} ${start.x} ${start.y}`
    : breezy;

/** `pen`: the line still being drawn. */
function showPrint(svg: SVGSVGElement, lines: Flight, pen?: Point[]) {
  const ink = lines.map(inkPath).join("") + (pen ? penPath(pen) : "");
  svg.querySelector("[data-ink]")!.setAttribute("d", ink);
  const start = (lines[0] ?? pen)?.[0];
  strung(svg, "string", stringTo(start));
  if (!start) {
    unhook(svg);
    svg
      .querySelector("[data-sail]")!
      .setAttribute("transform", `translate(${home.x} ${home.y}) rotate(26) scale(1.32)`);
  }
}

/** Ink that is taken off the paper, and the string that ran from it, fade where they were. */
function fadeInk(svg: SVGSVGElement, ink: string, lead: string) {
  if (!ink) return;
  const gone = svg.querySelector<SVGGElement>("[data-gone]")!;
  gone.querySelectorAll("path").forEach((path, i) => path.setAttribute("d", i ? ink : lead));
  gone.animate({ opacity: [1, 0] }, { duration: 180, easing: "ease-out" });
}

// Local to the sail. Use the same knots as the wind simulation so that
// even a tail blown back over the card stays attached during the handoff.
const ribbon = [
  [0, 96],
  [4, 116],
  [15, 129],
  [31, 138],
  [51, 142],
  [70, 147],
  [87, 157],
  [100, 172],
  [106, 191],
  [113, 210],
  [120, 226],
  [132, 238],
  [150, 245],
].map(([x, y]) => ({ x, y }));

export function bowAt(points: Point[], at: number, size = 1.06 - at * 0.02) {
  const a = points[at - 1],
    p = points[at],
    b = points[at + 1] ?? p;
  // Rounded, so the server and the browser write the same.
  const angle = Math.round((Math.atan2(a.x - b.x, b.y - a.y) * 18000) / Math.PI) / 100;
  return `translate(${p.x} ${p.y}) rotate(${angle}) scale(${size})`;
}

// A curve through every knot, so the bows stay on it.
export function tailPath(points: Point[]) {
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const before = points[i - 2] ?? a;
    const after = points[i + 1] ?? b;
    d += `C${a.x + (b.x - before.x) / 6} ${a.y + (b.y - before.y) / 6} ${b.x - (after.x - a.x) / 6} ${b.y - (after.y - a.y) / 6} ${b.x} ${b.y}`;
  }
  return d;
}

/** The sail on the paper: its middle's place there, its turn (radians) and its size each way. */
type Pose = { x: number; y: number; a: number; sx: number; sy: number };

function poseOf(svg: SVGSVGElement): Pose {
  const sail = svg.querySelector<SVGGElement>("[data-sail]")!;
  const m = sail.transform.baseVal.consolidate()!.matrix;
  return {
    x: m.e,
    y: m.f,
    a: Math.atan2(m.b, m.a),
    sx: Math.hypot(m.a, m.b),
    sy: Math.hypot(m.c, m.d),
  };
}

/* ------------------------------------------------ the wind the kite hangs in */

/** The light wind at a moment, -1 to 1. It comes and goes, and is never quite the same. */
export const breath = (s: number) => 0.62 * Math.sin(s * 1.35) + 0.38 * Math.sin(s * 2.3 + 0.9);

/** Between two frames of it, in ms: it is slow, and every frame repaints the sheet. */
const BREATH_MS = 30;

/** What the wind does to the kite on a sheet of paper. */
type Air = {
  /** When it got up; null in still air. */
  since: number | null;
  /** Where the kite came to rest, and when; null while something else moves it. */
  hung: { at: Pose; tip?: Point; since: number } | null;
  /** The card's own kite and this one are changing places, and followTail lays the tail. */
  towed?: boolean;
};
const airs = new WeakMap<SVGSVGElement, Air>();
function airOf(svg: SVGSVGElement) {
  const air = airs.get(svg) ?? { since: null, hung: null };
  airs.set(svg, air);
  return air;
}
const seconds = (since: number) => (performance.now() - since) / 1000;

/** The kite has come to rest where it is: from here it hangs in the wind. `tip`: the last mark, which the string runs from. */
function hang(svg: SVGSVGElement, tip?: Point) {
  airOf(svg).hung = { at: poseOf(svg), tip, since: performance.now() };
}
/** Something else moves it now, from wherever it is. */
function drop(svg: SVGSVGElement) {
  airOf(svg).hung = null;
}

/** How far the wind has a knot of the tail from its place: it runs down the tail, more the further out. */
function flutter(svg: SVGSVGElement, i: number): Point {
  const up = airOf(svg).since;
  if (up === null) return { x: 0, y: 0 };
  const s = seconds(up);
  const by = soft(s / 1.6) * (i / (ribbon.length - 1)) ** 1.3;
  const run = 11 * Math.sin(s * 2.7 - i * 0.5) + 9 * breath(s - i * 0.09);
  return { x: -0.45 * run * by, y: 0.8 * run * by };
}

function layTail(svg: SVGSVGElement, points: Point[]) {
  strung(svg, "tail", tailPath(points));
  svg
    .querySelectorAll("[data-bow]")
    .forEach((bow, i) => bow.setAttribute("transform", bowAt(points, BOWS[i % BOWS.length])));
}

/**
 * A light wind over the paper for as long as it is out: the tail runs in it
 * all the time, and a kite at rest leans and gives on its string.
 */
function blow(svg: SVGSVGElement) {
  const air = airOf(svg);
  air.since = performance.now();
  if (air.hung) air.hung.since = air.since;
  let id = 0,
    last = 0;
  const frame = (now: number) => {
    id = requestAnimationFrame(frame);
    if (now - last < BREATH_MS) return;
    last = now;
    if (!air.towed)
      layTail(
        svg,
        ribbon.map((p, i) => {
          const by = flutter(svg, i);
          return { x: p.x + by.x, y: p.y + by.y };
        }),
      );
    if (!air.hung) return;
    const { at, tip, since } = air.hung;
    const s = seconds(since);
    const by = soft(s / 2);
    const gust = breath(s) * by;
    // It leans over before it gives, and rises as the wind lets go.
    const x = at.x + 11 * breath(s - 0.25) * by,
      y = at.y - 8 * breath(s * 0.8 + 1.9) * by;
    svg
      .querySelector("[data-sail]")!
      .setAttribute(
        "transform",
        `translate(${x} ${y}) rotate(${(at.a * 180) / Math.PI + 3.4 * gust}) scale(${at.sx} ${at.sy})`,
      );
    if (tip) strung(svg, "lead", leadPath(tip, x - tip.x, y - tip.y));
    else strung(svg, "string", breezyTo(x, y));
  };
  id = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(id);
    air.since = null;
  };
}

/**
 * The tail between the paper's own and the one the wind had blown out on the
 * card, which `at` puts under the sail's print: the same knots as the flight's.
 */
function followTail(svg: SVGSVGElement, kite: Kite, seat: Seat) {
  const at = cardPose(kite, seat);
  const c = Math.cos(at.a),
    s = Math.sin(at.a);
  const wind = kite.tail.map((p) => {
    const x = seat.x + (p.x - kite.x) * 2 - at.x,
      y = seat.y + (p.y - kite.y) * 2 - at.y;
    return { x: (x * c + y * s) / at.sx, y: (y * c - x * s) / at.sy };
  });
  return (amount: number) => {
    const points = ribbon.map(({ x, y }, i) => {
      const by = flutter(svg, i);
      return {
        x: x + by.x + (wind[i].x - x - by.x) * amount,
        y: y + by.y + (wind[i].y - y - by.y) * amount,
      };
    });
    layTail(svg, points);
  };
}

/* ------------------------------------------- the reverse becomes the paper */

/** The sail's print: its size against the card's (six units of room round the cloth), and its middle below the pen. */
const CLOTH = ((SAIL.w + 12) * 2) / 122;
const MIDDLE = ((SAIL.h * 0.4 + 6) * 2) / CLOTH - 45;

function cardPose(kite: Kite, seat: Seat): Pose {
  const sx = CLOTH * seat.near;
  // The cloth leans back as it fills.
  const sy = sx * Math.cos(0.1 + 0.16 * kite.full);
  return {
    x: seat.x + Math.sin(kite.a) * sy * MIDDLE,
    y: seat.y - Math.cos(kite.a) * sy * MIDDLE,
    a: kite.a,
    sx,
    sy,
  };
}

/** A string as the way it runs, step by step along its length. */
const STEPS = 48;
type Line = { way: number[]; length: number; end: Point; loop: [number, number] | null };

function readString(path: SVGPathElement): Line {
  const length = path.getTotalLength();
  const points = Array.from({ length: STEPS + 1 }, (_, i) =>
    path.getPointAtLength((length * i) / STEPS),
  );
  let last = 0;
  const way = points.slice(1).map((p, i) => {
    let a = Math.atan2(p.y - points[i].y, p.x - points[i].x);
    if (i) a += Math.round((last - a) / (2 * Math.PI)) * 2 * Math.PI;
    return (last = a);
  });
  return { way, length, end: points[STEPS], loop: findLoop(points) };
}

/** The steps between a string and the place it crosses itself. */
function findLoop(points: Point[]): [number, number] | null {
  const side = (a: Point, b: Point, p: Point) =>
    (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  for (let i = 0; i < STEPS; i++)
    for (let j = i + 2; j < STEPS; j++) {
      const [a, b, c, d] = [points[i], points[i + 1], points[j], points[j + 1]];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return [i, j];
    }
  return null;
}

/**
 * From the string on the paper (`m` 0) to the one the kite holds taut (1),
 * between the hands and the end that is given. A loop is pulled tight: it
 * keeps its turn and loses its length.
 */
function pullString(paper: Line, taut: Line, m: number, from: Point, to: Point): string {
  const [first, last] = paper.loop ?? [STEPS, STEPS];
  const looped = last - first;
  const straight = STEPS - looped;
  const round = looped ? Math.sign(paper.way[last - 1] - paper.way[first]) * 2 * Math.PI : 0;
  const step = paper.length / STEPS + (taut.length / straight - paper.length / STEPS) * m;
  const points = [{ x: 0, y: 0 }];
  for (let i = 0; i < STEPS; i++) {
    const inside = i >= first && i < last;
    const gone = clamp((i - first) / (looped || 1), 0, 1);
    const at = i < first ? i : inside ? first : i - looped;
    const held = taut.way[Math.min(STEPS - 1, Math.floor((at / straight) * STEPS))] + round * gone;
    const way = paper.way[i] + (held - paper.way[i]) * m;
    const size = inside ? (paper.length / STEPS) * (1 - m) ** 1.5 : step;
    const p = points[i];
    points.push({ x: p.x + Math.cos(way) * size, y: p.y + Math.sin(way) * size });
  }
  const end = points[STEPS];
  const d = end.x ** 2 + end.y ** 2 || 1;
  const x = to.x - from.x,
    y = to.y - from.y;
  const c = (x * end.x + y * end.y) / d,
    s = (y * end.x - x * end.y) / d;
  return tailPath(
    points.map((p) => ({ x: from.x + p.x * c - p.y * s, y: from.y + p.x * s + p.y * c })),
  );
}

/**
 * How much larger the bay is where it lies on the card's own print, line for
 * line: that print is the bay's lower left, 1260 by 882 px of it at 504 wide.
 */
const CLOSE = { x: 1008 / 552, y: 705.6 / ((704 * 546) / 1090) };
const soft = (v: number) => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};
/** Off at once from rest, and a long settle. */
export const glide = (v: number) => {
  const t = clamp(v, 0, 1);
  return 1 - (1 - t) ** 3 * (1 + 3 * t);
};

/** What the paper shows: `close` 1 is the card's own print, 0 the whole bay; `open` is how far up the clean sky has risen over the words. */
type View = { close: number; open: number };
const views = new WeakMap<HTMLElement, View>();

function look(surface: HTMLElement, view: View) {
  views.set(surface, view);
  const { close, open } = view;
  const x = 1 + close * (CLOSE.x - 1),
    y = 1 + close * (CLOSE.y - 1);
  const find = (what: string) => surface.querySelector<SVGElement>(what)!;
  find("[data-shore]").setAttribute("transform", `scale(${x} ${y})`);
  // The birds are not on the card. The far shore begins where its print ends,
  // and comes further into it the more of it there is, up to its own edge.
  find("[data-gulls]").style.opacity = `${soft((0.44 - close) / 0.38)}`;
  const out = clamp((1008 / x - 552) / 180, 0, 1);
  const [from, to] = surface.querySelectorAll("#sea-fade stop");
  to.setAttribute("offset", `${0.17 * (1 - out)}`);
  from.setAttribute("offset", `${Math.max(0, 0.17 * (1 - 2 * out))}`);
  if (out < 1) find("[data-far]").setAttribute("mask", "url(#shore)");
  else find("[data-far]").removeAttribute("mask");
  // The card's own string has its edge printed. Its kite has none.
  find("[data-edge]").style.opacity = `${0.8 + 0.2 * close}`;
  find("[data-sail] > g").style.opacity = `${0.8 * (1 - close)}`;
  surface.style.setProperty("--close-x", `${x / CLOSE.x}`);
  surface.style.setProperty("--close-y", `${y / CLOSE.y}`);
  surface.style.setProperty("--open", `${open}`);
}

/** The drawing as it stands: its ink, the string to it, and the sail at the end of it. */
export function rest(svg: SVGSVGElement, lines: Flight) {
  showPrint(svg, lines);
  const tip = lines.at(-1)?.at(-1);
  if (tip) sailAt(svg, tip, 1, 0, openSky(lines, tip));
  hang(svg, tip);
}

/**
 * The print on the reverse is the near corner of a bay. The kite pulls away
 * and the view goes back with it, the sky rising over the words; coming back,
 * the bay closes on the card's print until every line of it is on its own.
 * Nothing changes hands but on that one picture, so neither is ever seen
 * through the other.
 */
export function movePrint(
  surface: HTMLElement,
  lines: Flight,
  kite: Kite,
  seat: () => Seat,
  /** Given, the kite goes back to the card, and this is called once it is there. */
  onReturn?: () => void,
  /** The sheet lies open over the whole card. */
  onOpen?: () => void,
) {
  const svg = surface.querySelector("svg")!;
  const line = svg.querySelector<SVGPathElement>("[data-string]")!;
  const sail = svg.querySelector<SVGGElement>("[data-sail]")!;
  const between = svg.querySelector<SVGPathElement>("[data-between]")!;
  const tip = lines.at(-1)?.at(-1);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  if (!onReturn) {
    rest(svg, lines);
    if (motion.matches) {
      look(surface, { close: 0, open: 1 });
      onOpen?.();
      return;
    }
  }
  // Closing can cut the way in, a replay or a pen lift short: it picks up
  // whatever the last frame left.
  drop(svg);
  const air = airOf(svg);
  air.towed = true;
  const paper = { sail: poseOf(svg), string: readString(line) };
  const seen = seat();
  const card = cardPose(kite, seen);
  const taut = kite.line.map((p) => ({ x: p.x * 2, y: p.y * 2 - 308 }));
  const drawn = line.getAttribute("d")!;
  line.setAttribute("d", tailPath(taut));
  const tight = readString(line);
  line.setAttribute("d", drawn);
  const tail = followTail(svg, kite, seen);
  const was = onReturn ? (views.get(surface) ?? { close: 0, open: 1 }) : { close: 1, open: 0 };
  const start = performance.now();
  let id = 0;
  const mix = (a: number, b: number, m: number) => a + (b - a) * m;

  const frame = (now: number) => {
    const ms = motion.matches ? Infinity : now - start;
    // How much of each is the card's.
    const kept = onReturn ? glide(ms / 480) : 1 - glide(ms / 600);
    const close = onReturn ? mix(was.close, 1, glide(ms / 440)) : 1 - glide((ms - 40) / 560);
    const open = onReturn ? was.open * (1 - soft((ms - 150) / 300)) : soft((ms - 20) / 270);
    look(surface, { close, open });
    tail(onReturn ? mix(was.close, 1, kept) : kept);
    const arc = Math.sin(Math.PI * kept) ** 2;
    const at = {
      x: mix(paper.sail.x, card.x, kept),
      y: mix(paper.sail.y, card.y, kept) - 74 * arc,
    };
    const hands = {
      x: HANDS.x * (1 + close * (CLOSE.x - 1)),
      y: 1100 - (1100 - HANDS.y) * (1 + close * (CLOSE.y - 1)),
    };
    // Under a drawing the string stops where the ink begins; in the air it holds the kite.
    const tied = soft(kept / 0.3);
    const end = {
      x: at.x + mix(paper.string.end.x - paper.sail.x, tight.end.x - card.x, tied),
      y: at.y + mix(paper.string.end.y - paper.sail.y, tight.end.y - card.y, tied),
    };
    strung(svg, "string", pullString(paper.string, tight, kept, hands, end));
    const turn = (mix(paper.sail.a, card.a, kept) * 180) / Math.PI - 22 * arc;
    sail.setAttribute(
      "transform",
      `translate(${at.x} ${at.y}) rotate(${turn}) scale(${mix(paper.sail.sx, card.sx, kept)} ${mix(paper.sail.sy, card.sy, kept)})`,
    );
    if (tip) {
      // What runs from the last mark to the kite goes with the kite.
      strung(svg, "lead", leadPath(tip, at.x - tip.x, at.y - tip.y));
      // On its way to where the ink begins the string still goes on to the
      // kite, and fades as the ink takes its place: its end is never loose.
      between.setAttribute("d", leadPath(end, at.x - end.x, at.y - end.y, 1 - tied));
      between.style.opacity = `${soft(tied * 1.6)}`;
    }
    if (!onReturn && ms > 300) delete svg.dataset.bare;
    if (ms < (onReturn ? 480 : 600)) id = requestAnimationFrame(frame);
    else if (onReturn) onReturn();
    else settle();
  };
  function cancel() {
    cancelAnimationFrame(id);
    surface.removeEventListener("pointerdown", settle);
    svg.removeEventListener("settle", settle);
    svg.removeEventListener("keydown", steer);
    delete svg.dataset.bare;
    between.setAttribute("d", "");
    air.towed = false;
  }
  // A pen that comes down before the view has settled finds the whole paper under it.
  function steer(e: globalThis.KeyboardEvent) {
    if (directions[e.key] || e.key === " " || e.key === "Enter") settle();
  }
  function settle() {
    cancel();
    look(surface, { close: 0, open: 1 });
    tail(0);
    delete svg.dataset.lifting;
    rest(svg, lines);
    onOpen?.();
  }
  svg.dataset.lifting = "";
  if (!onReturn) {
    svg.dataset.bare = "";
    surface.addEventListener("pointerdown", settle);
    svg.addEventListener("settle", settle);
    svg.addEventListener("keydown", steer);
  }
  frame(start);
  return cancel;
}

/**
 * The kite's way onto an empty paper from a small one of itself (0), printed
 * `size` high at x, y in the paper's own units, to its place in the breeze
 * (1), on its string all the way.
 */
export function flySail(svg: SVGSVGElement, from: { x: number; y: number; size: number }) {
  const line = svg.querySelector<SVGPathElement>("[data-string]")!;
  const sail = svg.querySelector<SVGGElement>("[data-sail]")!;
  const string = readString(line);
  const small = from.size / 167;
  return (m: number) => {
    if (m === 1) {
      showPrint(svg, []);
      return hang(svg);
    }
    drop(svg);
    const arc = Math.sin(Math.PI * m);
    const at = {
      x: from.x + (home.x - from.x) * m,
      y: from.y + (home.y - from.y) * m - 70 * arc * (1 - m),
    };
    strung(svg, "string", pullString(string, string, 0, HANDS, at));
    sail.setAttribute(
      "transform",
      `translate(${at.x} ${at.y}) rotate(${26 + 24 * arc * (1 - m)}) scale(${small + (1.32 - small) * m})`,
    );
  };
}

/** Takes the string from the way it runs to `d`: a frame of it for each `m`, 0 to 1. Returns its end. */
function swingString(svg: SVGSVGElement, d: string) {
  const line = svg.querySelector<SVGPathElement>("[data-string]")!;
  const same = line.getAttribute("d") === d;
  const was = readString(line);
  line.setAttribute("d", d);
  const next = readString(line);
  let there = same;
  return (m: number): Point => {
    if (there) return next.end;
    if (m >= 1) {
      there = true;
      strung(svg, "string", d);
      return next.end;
    }
    const end = {
      x: was.end.x + (next.end.x - was.end.x) * m,
      y: was.end.y + (next.end.y - was.end.y) * m,
    };
    strung(
      svg,
      "string",
      next.loop ? pullString(next, was, 1 - m, HANDS, end) : pullString(was, next, m, HANDS, end),
    );
    return end;
  };
}

/** Runs the string on from its end to the kite, wherever that is. */
function followKite(svg: SVGSVGElement, from: Point, slack: number) {
  const { x, y } = poseOf(svg);
  strung(svg, "lead", leadPath(from, x - from.x, y - from.y, slack));
}

/** The kite goes back up to its place in the breeze, over an empty paper. */
function flyHome(svg: SVGSVGElement, taken: () => boolean) {
  const sail = svg.querySelector<SVGGElement>("[data-sail]")!;
  drop(svg);
  const was = poseOf(svg);
  const string = swingString(svg, breezy);
  const start = performance.now();
  const duration = clamp(260 + distance(was, home) * 0.3, 280, 460);
  let id = 0;
  const frame = (now: number) => {
    // A pen that comes down on the way takes the kite with it.
    if (taken() || svg.parentElement?.dataset.closing || "lifting" in svg.dataset) return;
    const t = (now - start) / duration;
    if (t >= 1) {
      showPrint(svg, []);
      return hang(svg);
    }
    const m = glide(t);
    const mix = (a: number, b: number) => a + (b - a) * m;
    const turn = mix((was.a * 180) / Math.PI, 26);
    sail.setAttribute(
      "transform",
      `translate(${mix(was.x, home.x)} ${mix(was.y, home.y)}) rotate(${turn}) scale(${mix(was.sx, 1.32)})`,
    );
    followKite(svg, string(m), 1 - m);
    id = requestAnimationFrame(frame);
  };
  frame(start);
  return () => cancelAnimationFrame(id);
}

// Ease just the ends of a stroke. The middle follows the ink at a
// steady pace, including around tight loops. The pen lifts between marks.
function strokeProgress(t: number) {
  const ramp = 0.13;
  const end = Math.min(t, 1 - t);
  if (end >= ramp) return (t - ramp / 2) / (1 - ramp);
  const eased = (end * end) / (2 * ramp * (1 - ramp));
  return t < 0.5 ? eased : 1 - eased;
}

/** The kite flies to where the ink begins, and lays it down again behind it. */
function replay(svg: SVGSVGElement, lines: Flight, done: () => void) {
  const behind = callSail(svg, lines[0][0], 0, lines[0][0]);
  const ink = svg.querySelector<SVGPathElement>("[data-ink]")!;
  const measure = svg.querySelector<SVGPathElement>("[data-measure]")!;
  let total = 0;
  const parts = lines.map((line, i) => {
    const d = inkPath(line);
    measure.setAttribute("d", d);
    const from = i ? lines[i - 1][lines[i - 1].length - 1] : line[0];
    const gap = distance(from, line[0]);
    const travel = gap ? clamp(65 + 0.45 * gap, 95, 330) : 0;
    const start = total + travel;
    const length = measure.getTotalLength();
    // Give punctuation time to register even beside a long flourish.
    const write = Math.max(155, length * 1.08);
    total = start + write;
    return { d, start, length, write, end: total, from, to: line[0], travel, gap };
  });
  let id = 0,
    current = -1,
    // The ink of the lines that are done, and of this one up to the kite.
    finished = "",
    laid = "",
    reach = 0,
    heard = 0;
  // The pen is off once the kite is nearly at it.
  const start = performance.now() + Math.min(150, Math.hypot(behind.x, behind.y) * 0.4);
  const duration = clamp(total, parts.length === 1 && parts[0].length < 30 ? 220 : 540, 4300);
  function fly(now: number) {
    if (svg.parentElement?.dataset.closing) return;
    const t = clamp((now - start) / duration, 0, 1);
    const pos = total * t;
    const i = parts.findIndex((part) => part.end >= pos);
    const part = parts[i];
    const elapsed = pos - part.start;
    if (current !== i) {
      current = i;
      finished = parts
        .slice(0, i)
        .map((p) => p.d)
        .join("");
      measure.setAttribute("d", part.d);
      const { x, y } = measure.getPointAtLength(0);
      laid = `M${x} ${y}`;
      reach = heard = 0;
      ink.setAttribute("d", finished);
    }
    if (elapsed < 0) {
      const r = 1 + elapsed / part.travel;
      const glide = r * r * (3 - 2 * r);
      const arc = 4 * glide * (1 - glide);
      const dx = part.to.x - part.from.x;
      const tip = {
        x: part.from.x + dx * glide,
        y: part.from.y + (part.to.y - part.from.y) * glide - Math.min(54, part.gap * 0.17) * arc,
      };
      sailAt(svg, tip, 0, clamp(dx * 0.12, -18, 18) * arc, tip, behind);
      unhook(svg);
    } else {
      const progress = part.length * strokeProgress(clamp(elapsed / part.write, 0, 1));
      const tip = measure.getPointAtLength(progress);
      const before = measure.getPointAtLength(Math.max(0, progress - 16));
      const level = Math.min(1, (part.length - progress) / 16);
      lineRuns(progress - heard, upTo(tip.y));
      heard = progress;
      // Safari does not repaint a dash that grows, so the line itself does.
      while (reach + 4 < progress) {
        const { x, y } = measure.getPointAtLength((reach += 4));
        laid += `L${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      if (t) ink.setAttribute("d", `${finished}${laid}L${tip.x} ${tip.y}`);
      sailAt(svg, tip, 0, clamp(tip.x - before.x, -16, 16) * level, tip, behind);
    }
    if (t < 1) id = requestAnimationFrame(fly);
    else done();
  }
  fly(start);
  return () => cancelAnimationFrame(id);
}

/**
 * `crossed`: the hand came in over the paper's edge, or has been out since the
 * press. `more`: this press has left a line already.
 */
type Pen = { points: Point[]; crossed?: boolean; more?: boolean } & (
  | { id: "keyboard" }
  | { id: number; rect: DOMRect; at: Point }
);
const directions: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** A bow of the card's own kite (kite.tsx), in the inks around it (--bow, --yellow). */
const BOW = "M0 0L14.8 7.5V-7.5ZL-14.8 -7.5V7.5Z";
export const Bow = ({ filled }: { filled: boolean }) => (
  <>
    <path d={BOW} fill="var(--bow)" />
    {filled && <path d="M5.3 0L12.1 3.5V-3.5ZM-5.3 0L-12.1 -3.5V3.5Z" fill="var(--yellow)" />}
  </>
);

export function Sky({
  paper,
  lines,
  playing,
  readOnly,
  onCard,
  tall,
  still,
  onStroke,
  onEnd,
}: {
  paper: RefObject<SVGSVGElement>;
  lines: Flight;
  playing: boolean;
  readOnly: boolean;
  /** Drawn over the card's own print, which stays in view under it. */
  onCard?: boolean;
  /** The paper goes on for RISE above the sheet. */
  tall?: boolean;
  /** The kite hangs still when nothing moves it. */
  still?: boolean;
  /** `more`: of the same press as the line before it. */
  onStroke: (line: Point[], more?: boolean) => void;
  onEnd: () => void;
}) {
  const top = tall ? -RISE : 0;
  const [cursor, setCursor] = useState({ x: 504, y: 350 });
  const pen = useRef<Pen | null>(null);
  const bank = useRef(0);
  /** The pen the sail goes with, from the first move of it. */
  const called = useRef<{ p: Point; behind: Behind } | null>(null);
  const [released, release] = useState(0);
  // Up before the first of what follows, which the kite comes to rest after.
  useLayoutEffect(() => {
    if (!still) return blow(paper.current!);
  }, [still, paper]);
  useLayoutEffect(() => {
    const svg = paper.current!;
    if (readOnly && pen.current) {
      pen.current = null;
      delete svg.dataset.drawing;
    }
    if ("landed" in svg.dataset) {
      delete svg.dataset.landed;
      const fades = svg.closest(".flight-table")!.getAnimations({ subtree: true });
      fades.forEach((fade) => fade.finish());
      return rest(svg, lines);
    }
    const tilt = bank.current;
    bank.current = 0;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    // Asked to play before the sheet lies open: it is open, as under a pen.
    if (playing && "lifting" in svg.dataset) svg.dispatchEvent(new Event("settle"));
    const flies = !motion.matches && !pen.current && !("lifting" in svg.dataset);
    const ink = svg.querySelector("[data-ink]")!.getAttribute("d") ?? "";
    const lead = svg.querySelector("[data-lead]")!.getAttribute("d") ?? "";
    if (flies && playing && lines.length) {
      fadeInk(svg, ink, "");
      return replay(svg, lines, onEnd);
    }
    if (flies && !lines.length) {
      fadeInk(svg, ink, lead);
      if (distance(poseOf(svg), home) > 1) {
        if (ink) playHit({ ...MIX.lift, rate: BACK_RATE });
        svg.querySelector("[data-ink]")!.setAttribute("d", "");
        return flyHome(svg, () => !!pen.current && !!called.current);
      }
    }
    const tip = lines.at(-1)?.at(-1);
    // From where the string is now, before it is laid the way it will run.
    const behind =
      tip && !pen.current && !motion.matches ? callSail(svg, tip, tilt, lines[0][0]) : level;
    showPrint(svg, lines);
    // A hand off the paper has ended a stroke and still holds the kite.
    if (pen.current) return;
    if (!tip) return hang(svg);
    if (playing) onEnd();
    // The last line, taken back.
    const left = svg.querySelector("[data-ink]")!.getAttribute("d")!;
    const back = ink.startsWith(left);
    if (flies && back) fadeInk(svg, ink.slice(left.length), "");
    const landing = openSky(lines, tip);
    if (motion.matches) return sailAt(svg, tip, 1, 0, landing);
    // Not as a drawing that was kept is laid out again.
    if (ink) playHit(back ? { ...MIX.lift, rate: BACK_RATE } : MIX.lift);
    sailAt(svg, tip, 0, tilt, landing, behind);
    let id = 0;
    // It takes off once it is nearly at the last mark.
    const start = performance.now() + Math.min(140, Math.hypot(behind.x, behind.y) * 0.35);
    const duration = clamp(360 + distance(tip, landing) * 0.86, 480, 790);
    const lift = (now: number) => {
      if (pen.current || svg.parentElement?.dataset.closing || "lifting" in svg.dataset) return;
      const t = clamp((now - start) / duration, 0, 1);
      sailAt(
        svg,
        tip,
        (1 - Math.cos(Math.PI * (1 - (1 - t) ** 2))) / 2,
        tilt * (1 - t) ** 4 + 14 * Math.sin(Math.PI * t) ** 2,
        landing,
        behind,
      );
      if (t < 1) id = requestAnimationFrame(lift);
      else hang(svg, tip);
    };
    id = requestAnimationFrame(lift);
    return () => cancelAnimationFrame(id);
  }, [lines, playing, onEnd, paper, readOnly, released]);

  function point(e: PointerEvent, rect: DOMRect) {
    const unit = 1008 / rect.width;
    return { x: (e.clientX - rect.left) * unit, y: 1100 - (rect.bottom - e.clientY) * unit };
  }

  function start(drag: Pen) {
    if (playing) onEnd();
    // Touch browsers can clear :active as soon as the finger moves.
    paper.current!.dataset.drawing = String(drag.id);
    bank.current = 0;
    called.current = null;
    pen.current = drag;
  }

  function carry(p: Point, prev: Point) {
    const svg = paper.current!;
    const { points } = pen.current!;
    bank.current = clamp((p.x - prev.x) * 0.9, -22, 22);
    const first = !called.current;
    called.current = {
      p,
      behind: called.current?.behind ?? callSail(svg, p, bank.current, lines[0]?.[0] ?? points[0]),
    };
    if (points.length) showPrint(svg, lines, points);
    const follow = () => {
      if (!pen.current || !called.current) return;
      const at = called.current;
      sailAt(svg, at.p, 0, bank.current, at.p, at.behind);
      if (!pen.current.points.length) unhook(svg);
      // It closes in on a hand that holds still, too.
      if (first && lateness(at.behind)) requestAnimationFrame(follow);
    };
    follow();
  }

  function extend(drag: Pen, p: Point) {
    const prev = drag.points[drag.points.length - 1];
    if (distance(p, prev) < (drag.points.length === 1 ? 10 : 4)) return;
    drag.points.push(p);
    if (drag.points.length > 1000) drag.points = drag.points.filter((_, i) => i % 2 === 0);
    lineRuns(distance(p, prev), upTo(p.y));
    carry(p, prev);
  }

  function end(commit: boolean) {
    const drag = pen.current;
    if (!drag) return;
    pen.current = null;
    const svg = paper.current!;
    delete svg.dataset.drawing;
    // An edge only grazed leaves no dot.
    if (commit && drag.points.length > (drag.crossed ? 1 : 0))
      return onStroke(drag.points, drag.more);
    release((n) => n + 1);
  }

  function begin(e: PointerEvent) {
    if (readOnly || e.button !== 0 || !e.isPrimary) return;
    if (pen.current?.id === "keyboard") end(false);
    if (pen.current) return;
    const svg = paper.current!;
    svg.setPointerCapture(e.pointerId);
    const rect = svg.getBoundingClientRect();
    const at = point(e, rect);
    const crossed = e.currentTarget !== svg;
    start({ id: e.pointerId, points: crossed ? [] : [onEdge(at, top)], crossed, rect, at });
  }
  /** The line ends where the hand leaves the paper, and goes on where it comes back. */
  function move(e: PointerEvent) {
    const drag = pen.current;
    if (drag?.id !== e.pointerId) return;
    const was = drag.at,
      at = point(e, drag.rect);
    // Still a tap.
    if (drag.points.length === 1 && distance(at, was) < 10) return;
    drag.at = at;
    const part = overPaper(was, at, top);
    if (part) {
      if (!drag.points.length) drag.points = [part.from];
      extend(drag, part.to);
      if (!part.left) return;
    }
    const stroke = drag.points;
    drag.points = [];
    drag.crossed = true;
    if (stroke.length > 1) {
      const { more } = drag;
      drag.more = true;
      flushSync(() => onStroke(stroke, more));
    }
    // Before the first mark the string still holds the kite in the air.
    if (pen.current && (lines.length || stroke.length > 1))
      carry(onEdge(at, top), onEdge(was, top));
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    if (pen.current?.id !== e.pointerId) return;
    if (e.type === "pointerup") move(e);
    end(e.type === "pointerup");
  }

  function steer(e: KeyboardEvent<SVGSVGElement>) {
    const drag = pen.current;
    if (readOnly || e.metaKey || e.altKey || e.ctrlKey || (drag && drag.id !== "keyboard")) return;
    const direction = directions[e.key];
    if (direction) {
      e.preventDefault();
      const next = {
        x: clamp(cursor.x + 24 * direction.x, 8, 1000),
        y: clamp(cursor.y + 24 * direction.y, top + 8, 1092),
      };
      setCursor(next);
      if (drag) extend(drag, next);
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (e.repeat) return;
      if (drag) end(true);
      else start({ id: "keyboard", points: [cursor] });
    } else if (e.key === "Escape" && drag) {
      e.preventDefault();
      end(false);
    }
  }

  const sheet = (
    <svg
      ref={paper}
      viewBox="0 0 1008 1100"
      // A taller sheet is more sky over the same picture.
      preserveAspectRatio="xMidYMax"
      role={readOnly ? "img" : "application"}
      tabIndex={readOnly ? undefined : 0}
      aria-label={
        readOnly
          ? "A kite traces a drawing over Pedro and the lighthouse."
          : "Draw with the kite. Drag to draw or tap to dot. Arrow keys move the pen. Space starts or finishes a stroke. Escape cancels it."
      }
      onKeyDown={steer}
      onBlur={() => {
        if (pen.current?.id === "keyboard") end(true);
      }}
      className="flight-paper"
      data-locked={readOnly || undefined}
      data-tall={tall || undefined}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={finish}
      onLostPointerCapture={finish}
      onPointerCancel={finish}
    >
      <defs>
        {onCard && (
          <>
            <linearGradient id="sea-fade">
              <stop offset="0.17" stopColor="white" stopOpacity="0" />
              <stop offset="0.17" stopColor="white" />
            </linearGradient>
            <mask id="shore">
              <rect x="456" y="396" width="552" height="704" fill="url(#sea-fade)" />
            </mask>
          </>
        )}
        <path id="flight-ink" data-ink="" />
        <path data-measure="" />
        <clipPath id="flight-sheet">
          <path
            d={
              onCard
                ? `M0 ${top}H1008V1052Q1008 1100 960 1100H48Q0 1100 0 1052Z`
                : `M45 ${top}H963Q1008 ${top} 1008 ${top + 45}V1055Q1008 1100 963 1100H45Q0 1100 0 1055V${top + 45}Q0 ${top} 45 ${top}Z`
            }
          />
        </clipPath>
      </defs>
      <g clipPath="url(#flight-sheet)">
        <g data-shore="">
          <image
            data-gulls=""
            y="396"
            href={onCard ? "/kite/gulls.webp" : "/kite/bay-left.webp"}
            width="552"
            height={onCard ? (704 * 544) / 1090 : 704}
            preserveAspectRatio="none"
          />
          <image
            data-far=""
            x="456"
            y="396"
            href="/kite/bay-over.webp"
            width="552"
            height="704"
            preserveAspectRatio="none"
          />
        </g>
      </g>
      <g
        clipPath="url(#flight-sheet)"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="var(--ink)"
      >
        <g data-edge="" opacity="0.8" strokeWidth="7" stroke="#f7f8f4">
          <path data-string="" d={breezy} />
          <path data-lead="" />
        </g>
        {/* The ink's pale edge lies under the string, so the string reaches the ink. */}
        <use href="#flight-ink" stroke="#f9faf3" strokeWidth="12" opacity="0.8" />
        <path data-string="" strokeWidth="3.3" d={breezy} />
        <path data-lead="" strokeWidth="3.3" />
        <path data-between="" strokeWidth="3.3" />
        <use href="#flight-ink" strokeWidth="7.5" />
        <g data-gone="" opacity="0">
          <path strokeWidth="3.3" />
          <path strokeWidth="7.5" />
        </g>
      </g>
      <g data-aloft="" clipPath="url(#flight-sheet)">
        <g data-sail="" transform="translate(724 240) rotate(26) scale(1.32)">
          <g opacity="0.8" stroke="#f7f8f4" strokeLinejoin="round">
            <path data-tail="" d={tailPath(ribbon)} strokeWidth="6" fill="none" />
            {BOWS.map((at) => (
              <path
                key={at}
                data-bow=""
                transform={bowAt(ribbon, at)}
                d={BOW}
                strokeWidth="4"
                fill="#f7f8f4"
              />
            ))}
          </g>
          <path
            data-tail=""
            d={tailPath(ribbon)}
            strokeLinejoin="round"
            stroke="var(--ink)"
            strokeWidth="2.6"
            fill="none"
          />
          {BOWS.map((at, i) => (
            <g key={at} data-bow="" transform={bowAt(ribbon, at)}>
              <Bow filled={i % 2 === 1} />
            </g>
          ))}
          <image href="/backs/kite-lit.webp" x="-61" y="-45" width="122" height="167" />
        </g>
      </g>
      {!readOnly && (
        <g clipPath="url(#flight-sheet)">
          <g data-cursor="" transform={`translate(${cursor.x} ${cursor.y})`} aria-hidden="true">
            <circle r="19" fill="none" stroke="#f9faf3" strokeWidth="11" />
            <circle r="19" fill="none" stroke="var(--ink)" strokeWidth="5" />
            <circle r="6" fill="var(--ink)" />
          </g>
        </g>
      )}
    </svg>
  );
  return (
    <>
      {onCard && !readOnly && <div className="flight-above" onPointerDown={begin} />}
      {sheet}
    </>
  );
}
