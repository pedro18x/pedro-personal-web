// The paper is 1008 × 1100 on every screen, and on the card it goes on for RISE
// more, up to the card's own words. A point is four URL-safe characters: across
// in quarters, and down from that edge in thirds. The fragment never goes to
// the server.
export type Point = { x: number; y: number };
export type Flight = Point[][];
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export const MAX_STROKES = 32;
export const RISE = 130;
/** Whether a drawing needs the taller paper. */
export const isTall = (flight: Flight) => flight.some((stroke) => stroke.some(({ y }) => y < 0));
/** Points in one link: a page of writing. Most drawings need under a hundred. */
const budget = 900;

const across = (x: number) => Math.round(x * 4);
const down = (y: number) => Math.round((y + RISE) * 3);
const placed = (x: number, y: number): Point => ({ x: x / 4, y: y / 3 - RISE });
/** Where a point is after its trip through a link. */
const snap = ({ x, y }: Point) => placed(across(x), down(y));

/** A dot comes first: links from before had no such start (decodeEarlier). */
export function encodeFlight(flight: Flight) {
  const code = ({ x, y }: Point) =>
    [across(x), down(y)].map((n) => alphabet[n >> 6] + alphabet[n & 63]).join("");
  return flight.map((stroke) => "." + stroke.map(code).join("")).join("");
}

export function decodeFlight(code: string): Flight | null {
  if (!code || code.length > budget * 4 + MAX_STROKES || /[^\w.~-]/.test(code)) return null;
  if (code[0] !== ".") return decodeEarlier(code);
  const parts = code.slice(1).split(".");
  const size = parts.join("").length / 4;
  if (parts.length > MAX_STROKES || size > budget) return null;
  const flight: Flight = [];
  for (const part of parts) {
    if (part.length < 8 || part.length % 4 || part.includes("~")) return null;
    const stroke: Point[] = [];
    for (let i = 0; i < part.length; i += 4) {
      const [a, b, c, d] = [0, 1, 2, 3].map((k) => alphabet.indexOf(part[i + k]));
      const p = placed(a * 64 + b, c * 64 + d);
      if (p.x > 1008 || p.y > 1100) return null;
      stroke.push(p);
    }
    flight.push(stroke);
  }
  return flight;
}

/** Links from before: three characters a point, and ~ before a stroke on the taller paper. */
function decodeEarlier(code: string): Flight | null {
  const parts = code.split(".");
  if (parts.length > MAX_STROKES || code.replace(/[.~]/g, "").length > 1440) return null;
  const flight: Flight = [];
  for (const marked of parts) {
    const up = marked[0] === "~" ? RISE : 0;
    const part = up ? marked.slice(1) : marked;
    if (part.length < 6 || part.length % 3 || part.includes("~")) return null;
    const stroke: Point[] = [];
    for (let i = 0; i < part.length; i += 3) {
      const n =
        alphabet.indexOf(part[i]) * 4096 +
        alphabet.indexOf(part[i + 1]) * 64 +
        alphabet.indexOf(part[i + 2]);
      stroke.push({
        x: Math.round(((n >> 9) * 1008) / 511),
        y: Math.round(((n & 511) * (1100 + up)) / 511) - up,
      });
    }
    flight.push(stroke);
  }
  return flight;
}

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const mix = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

type Bend = [from: Point, c: Point, d: Point, to: Point];
const along = ([a, c, d, b]: Bend, t: number) => {
  const m = mix(c, d, t);
  return mix(mix(mix(a, c, t), m, t), mix(m, mix(d, b, t), t), t);
};

/** Two parts of a line that turn by more than this (cosine) meet in a corner. */
const CORNER = Math.cos((55 * Math.PI) / 180);

/**
 * The printed line: one smooth curve through every point of it, straight up to
 * its corners. (A centripetal Catmull-Rom, which makes no loops of its own.)
 */
function bends(points: Point[]): Bend[] {
  const n = points.length - 1;
  const span = Array.from({ length: n }, (_, i) =>
    Math.sqrt(distance(points[i], points[i + 1]) || 1),
  );
  const chord = (i: number): Point => ({
    x: (points[i + 1].x - points[i].x) / span[i],
    y: (points[i + 1].y - points[i].y) / span[i],
  });
  // The way the line goes through each point, but for its ends and corners.
  const ways = points.map((p, i) => {
    if (!i || i === n) return null;
    const [a, b] = [chord(i - 1), chord(i)];
    if (a.x * b.x + a.y * b.y < CORNER * Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y)) return null;
    return mix(a, b, span[i - 1] / (span[i - 1] + span[i]));
  });
  return span.map((s, i) => {
    const [from, to, c] = [points[i], points[i + 1], chord(i)];
    // Out of an end or a corner as the other side of the bend has it.
    const free = (other: Point | null) =>
      other ? { x: 2 * c.x - other.x, y: 2 * c.y - other.y } : c;
    const [out, into] = [ways[i] ?? free(ways[i + 1]), ways[i + 1] ?? free(ways[i])];
    return [
      from,
      { x: from.x + (out.x * s) / 3, y: from.y + (out.y * s) / 3 },
      { x: to.x - (into.x * s) / 3, y: to.y - (into.y * s) / 3 },
      to,
    ];
  });
}

/** Points close together on the line as the pen drew it (penPath). */
function trace(points: Point[]): Point[] {
  const line = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, c] = [line[line.length - 1], points[i]];
    const b = mix(c, points[i + 1], 0.5);
    const steps = Math.min(12, Math.max(2, Math.ceil((distance(a, c) + distance(c, b)) / 8)));
    for (let k = 1; k <= steps; k++)
      line.push(mix(mix(a, c, k / steps), mix(c, b, k / steps), k / steps));
  }
  line.push(points[points.length - 1]);
  return line;
}

/** Without the tremble of a hand and of whole pixels. What is not that small, a corner, stays. */
function steady(line: Point[], passes = 5): Point[] {
  if (!passes) return line;
  const calm = line.map((p, i) => {
    if (!i || i === line.length - 1) return p;
    const to = mix(p, mix(line[i - 1], line[i + 1], 0.5), 0.5);
    return distance(p, to) < 0.8 ? to : p;
  });
  return steady(calm, passes - 1);
}

/** Where the line turns a corner, seen from a little way before and after it. */
function corners(line: Point[]): number[] {
  const found: { i: number; turn: number }[] = [];
  for (let i = 1; i < line.length - 1; i++) {
    let [a, b] = [i, i];
    while (a > 0 && distance(line[a], line[i]) < 14) a--;
    while (b < line.length - 1 && distance(line[b], line[i]) < 14) b++;
    const [to, on] = [distance(line[a], line[i]), distance(line[i], line[b])];
    if (to < 7 || on < 7) continue;
    const turn =
      ((line[i].x - line[a].x) * (line[b].x - line[i].x) +
        (line[i].y - line[a].y) * (line[b].y - line[i].y)) /
      (to * on);
    if (turn > CORNER) continue;
    // One for each corner: the sharpest.
    const last = found[found.length - 1];
    if (!last || distance(line[last.i], line[i]) > 14) found.push({ i, turn });
    else if (turn < last.turn) found[found.length - 1] = { i, turn };
  }
  return found.map(({ i }) => i);
}

function offSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  return distance(p, mix(a, b, Math.min(1, Math.max(0, t))));
}

/**
 * The fewest points whose printed curve stays this close to the drawn line.
 * Each round adds one wherever the curve is furthest off.
 */
function fit(points: Point[], tolerance: number): Point[] {
  // A tap is two endpoints in the same place.
  if (points.length === 1) return [points[0], points[0]];
  const line = steady(trace(points));
  let kept = [0, ...corners(line), line.length - 1];
  for (let round = 0; round < 24; round++) {
    const more: number[] = [];
    bends(kept.map((i) => snap(line[i]))).forEach((bend, k) => {
      const steps = Array.from({ length: 13 }, (_, i) => along(bend, i / 12));
      const [from, to] = [kept[k], kept[k + 1]];
      const off = line.slice(from, to).map((p) => {
        // A tremble of the hand is not worth a point.
        if (distance(p, bend[0]) < 3 || distance(p, bend[3]) < 3) return 0;
        let least = Infinity;
        for (let s = 0; s < 12 && least > tolerance; s++)
          least = Math.min(least, offSegment(p, steps[s], steps[s + 1]));
        return least;
      });
      const worst = Math.max(...off);
      if (worst <= tolerance) return;
      // Of the points about as far off, the one nearest the middle: a zigzag is
      // off by the same all along, and has to be halved to be done in time.
      let at = -1;
      const middle = off.length / 2;
      off.forEach((far, i) => {
        if (far >= worst * 0.8 && (at < 0 || Math.abs(i - middle) < Math.abs(at - middle))) at = i;
      });
      more.push(from + at);
    });
    if (!more.length) break;
    kept = [...kept, ...more].sort((a, b) => a - b);
  }
  return kept.map((i) => line[i]);
}

/** A stroke never changes once it is drawn, and every print of the sheet asks for all of them. */
const fitted = new WeakMap<Point[], Map<number, Point[]>>();
function fitOnce(points: Point[], tolerance: number) {
  const known = fitted.get(points) ?? new Map<number, Point[]>();
  fitted.set(points, known);
  const now = known.get(tolerance) ?? fit(points, tolerance);
  known.set(tolerance, now);
  return now;
}

/** Keep the original pen samples for Undo. Only the print has a point budget. */
export function printFlight(strokes: Flight): Flight {
  if (!strokes.length) return [];
  const count = (flight: Flight) => flight.reduce((n, s) => n + s.length, 0);
  let result: Flight = [];
  // Under a pixel off; a sheet full of writing, a little more.
  for (const tolerance of [1.1, 1.8, 3, 5]) {
    result = strokes.map((line) => fitOnce(line, tolerance));
    if (count(result) <= budget) break;
  }
  const total = count(result);
  if (total > budget) {
    // Reserve both endpoints, then sample the remaining ink proportionally.
    // Raising a global tolerance can erase an entire repeated zigzag at once.
    const ends = result.length * 2;
    const ratio = (budget - ends) / (total - ends);
    result = result.map((line) => {
      const size = 2 + Math.floor((line.length - 2) * ratio);
      return Array.from(
        { length: size },
        (_, i) => line[Math.round((i * (line.length - 1)) / (size - 1))],
      );
    });
  }
  // Author and recipient always see exactly the same marks.
  return decodeFlight(encodeFlight(result))!;
}

/** The line under the pen, as it comes. */
export function penPath(points: Point[]) {
  const first = points[0];
  let path = "M" + first.x + " " + first.y;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1];
    path += "Q" + a.x + " " + a.y + " " + (a.x + b.x) / 2 + " " + (a.y + b.y) / 2;
  }
  const last = points[points.length - 1];
  return path + "L" + last.x + " " + last.y;
}

/** The printed line, from the points a link keeps. */
export function inkPath(points: Point[]) {
  const first = points[0];
  const path = "M" + first.x + " " + first.y;
  // The two round strokes overlap at the centre, leaving a solid spot of ink.
  if (points.length === 2 && !distance(first, points[1])) {
    return path + "m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0";
  }
  const at = ({ x, y }: Point) => `${+x.toFixed(1)} ${+y.toFixed(1)}`;
  return (
    path +
    bends(points)
      .map(([, c, d, to]) => `C${at(c)} ${at(d)} ${at(to)}`)
      .join("")
  );
}

// Let the wind take the kite into open sky. Check the sail, bows and the
// outgoing thread against the drawing once on release, never during a drag.
export function openSky(lines: Flight, tip: Point): Point {
  const marks: Point[] = [];
  for (const line of lines) {
    let a = line[0];
    for (const b of line) {
      const steps = Math.max(1, Math.ceil(distance(a, b) / 40));
      for (let i = 1; i <= steps; i++)
        marks.push({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
      a = b;
    }
  }
  // Favour the upper right, within a short flight of the pen.
  let best = Infinity,
    landing = { x: 825, y: 365 };
  for (const dx of [395, 270, 165, -315, -200]) {
    for (const dy of [-155, -320, -65, 110, 260]) {
      const x = Math.round(Math.max(110, Math.min(895, tip.x + dx)));
      const y = Math.round(Math.max(108, Math.min(690, tip.y + dy)));
      const span = distance(tip, { x, y });
      if (span < 130 || x === tip.x) continue;
      let cost = Math.abs(span - 415) + Math.abs(y - 320) * 0.44 + (x < tip.x ? 80 : 0);
      // The palms on the right reach above the rest of the shore.
      if (x > 780 && y > 400) cost += 240;
      for (const mark of marks) {
        if (mark.x > x - 103 && mark.x < x + 105 && mark.y > y - 78 && mark.y < y + 135)
          cost += 500;
        if (mark.x > x - 62 && mark.x < x + 100 && mark.y > y + 132 && mark.y < y + 295) cost += 90;
        if (cost >= best) break;
        const t = (mark.x - tip.x) / (x - tip.x);
        if (
          t > 0.14 &&
          t < 1 &&
          Math.abs(mark.y - tip.y - (y - tip.y) * t * t - 44 * t * (1 - t)) < 28
        )
          cost += 40;
      }
      if (cost < best) {
        best = cost;
        landing = { x, y };
      }
    }
  }
  return landing;
}
