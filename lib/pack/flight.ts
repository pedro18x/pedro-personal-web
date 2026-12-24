// The paper is 1008 × 1100 on every screen. Encode two 9-bit coordinates in
// three URL-safe characters. The fragment never goes to the server.
// On the card the paper goes on for RISE more, up to the card's own words: a
// stroke that reaches in there is marked with ~ and measured from that edge.
export type Point = { x: number; y: number };
export type Flight = Point[][];
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export const MAX_STROKES = 32;
export const RISE = 130;
const rises = (stroke: Point[]) => stroke.some(({ y }) => y < 0);
/** Whether a drawing needs the taller paper. */
export const isTall = (flight: Flight) => flight.some(rises);
const budget = 480;

export function encodeFlight(flight: Flight) {
  return flight
    .map((stroke) => {
      const up = rises(stroke) ? RISE : 0;
      const code = stroke.map(({ x, y }) => {
        const n = Math.round((x * 511) / 1008) * 512 + Math.round(((y + up) * 511) / (1100 + up));
        return alphabet[n >> 12] + alphabet[(n >> 6) & 63] + alphabet[n & 63];
      });
      return (up ? "~" : "") + code.join("");
    })
    .join(".");
}

export function decodeFlight(code: string): Flight | null {
  if (!code || code.length > budget * 3 + MAX_STROKES * 2) return null;
  const parts = code.split(".");
  if (parts.length > MAX_STROKES || code.replace(/[.~]/g, "").length > budget * 3) return null;
  const flight: Flight = [];
  for (const marked of parts) {
    const up = marked[0] === "~" ? RISE : 0;
    const part = up ? marked.slice(1) : marked;
    if (part.length < 6 || part.length % 3 || /[^A-Za-z0-9_-]/.test(part)) return null;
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

// Discard samples close to a straight line. Preserve corners, reversals and
// both ends of every stroke, even when a very long drawing fills the link.
function simplify(points: Point[], tolerance: number) {
  // A tap uses two coincident endpoints in the existing link format.
  if (points.length === 1) return [points[0], points[0]];
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = result[result.length - 1],
      b = points[i + 1],
      p = points[i];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const t = Math.min(
      1,
      Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
    );
    if (Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) > tolerance) result.push(p);
  }
  result.push(points[points.length - 1]);
  return result;
}

/** Keep the original pen samples for Undo. Only the print has a point budget. */
export function printFlight(strokes: Flight): Flight {
  if (!strokes.length) return [];
  let result = strokes.map((line) => simplify(line, 1.35));
  const total = result.reduce((n, s) => n + s.length, 0);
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

export function inkPath(points: Point[]) {
  const first = points[0];
  let path = "M" + first.x + " " + first.y;
  // The two round strokes overlap at the centre, leaving a solid spot of ink.
  if (points.length === 2 && !distance(first, points[1])) {
    return path + "m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0";
  }
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1];
    path += "Q" + a.x + " " + a.y + " " + (a.x + b.x) / 2 + " " + (a.y + b.y) / 2;
  }
  const last = points[points.length - 1];
  return path + "L" + last.x + " " + last.y;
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
