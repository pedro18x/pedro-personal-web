import type { CardId } from "../cards";
import { WIND } from "./tunables";
import { LOWERED, LOWERING, RAISED_HAND } from "./raised-hand";

/**
 * What answers a press on each reverse, on the 504 × 704 print: `x`, `y` a
 * point on the object itself, `area` everything a visitor would aim at for it
 * (left, top, right, bottom): the bed with the can and whoever waters it, the
 * desk with its lamp, the whole window. Above the printed button, so a near
 * miss of that still opens its page. A drag from any spot turns the card.
 * `shows`: what a screen reader says of it once it has played.
 */
export const details = {
  pedro: {
    label: "Sail across the bay",
    shows: "The boat sails.",
    x: 394,
    y: 520,
    area: [270, 436, 504, 614],
  },
  learning: {
    label: "Raise a hand in class",
    shows: "The hand goes up.",
    x: 178,
    y: 621,
    area: [108, 528, 304, 704],
  },
  github: {
    label: "Brush the flowers",
    shows: "The flowers sway.",
    x: 110,
    y: 562,
    area: [18, 470, 424, 620],
  },
  work: {
    label: "Run the tests on the monitor",
    shows: "The tests pass.",
    x: 363,
    y: 551,
    area: [160, 452, 440, 620],
  },
} as const;

export function onDetail(id: CardId, u: number, v: number) {
  if (id === "interests") return false;
  const [left, top, right, bottom] = details[id].area;
  const x = 504 * u;
  const y = 704 * (1 - v);
  return x >= left && x <= right && y >= top && y <= bottom;
}

export interface PrintDetail {
  trigger: number;
  level: number;
  u?: number;
  /** The front is up: nothing on the reverse needs drawing again. */
  resting?: boolean;
}

type Pen = CanvasRenderingContext2D;
type Play = (press: PrintDetail) => {
  duration: number;
  /**
   * `wind` is the wind's own clock (print-wind.ts), for what it moves in the
   * print. `room` is how much of its place a picture on its way out may still have.
   */
  paint: (ctx: Pen, t: number, wind: number, room: number) => void;
  /** Nothing is left of it once it has played. */
  transient?: boolean;
  /** What is left goes on moving in the wind, whenever the stage is drawn. */
  sways?: boolean;
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (p: number) => p * p * (3 - 2 * p);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
// The monitor's own light, and what the run is written in.
const glow = { yellow: "#ffda39", white: "#fffbea" };

// What moves in a reverse is printed in the reverse's own inks.
const ink = {
  black: "#2c2e32",
  grey: "#74777a",
  paper: "#f7f8f3",
  yellow: "#ffe200",
  navy: "#34357c",
};

// Short gaps in the ink, like the dry brush marks of the two prints.
// Make the pattern once and carry it with the object so it never flickers.
function dryBrush() {
  const flecks = new Path2D();
  let seed = 42;
  function sample() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let i = 0; i < 530; i++) {
    const x = sample() * 66;
    const y = sample() * 74;
    const w = 0.6 + sample() * 2.6;
    flecks.moveTo(x, y);
    flecks.lineTo(x + w, y - w * 0.45);
  }
  return (ctx: Pen, opacity: number) => {
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = opacity;
    ctx.lineWidth = 1.1;
    ctx.stroke(flecks);
  };
}

const left = 322;
const right = 467;

/** A tap on open water sets a course. Press the boat itself or use the
 * keyboard to send it to the far shore. */
export function destination(x: number, u?: number) {
  const to = u === undefined ? x : Math.max(left, Math.min(right, u * 504));
  return Math.abs(to - x) < 30 ? (x < (left + right) / 2 ? right : left) : to;
}

function sailboat(): Play {
  const texture = dryBrush();
  let x = left;
  let wind = 1;
  let phase = 0;
  return ({ trigger, u }) => {
    const start = x;
    const from = wind;
    const to = trigger ? destination(start, u) : start;
    const heading = Math.sign(to - start) || from;
    const distance = Math.abs(to - start);
    const duration = trigger ? 1.15 + distance / 56 : 0;
    const initialPhase = phase;
    return {
      duration,
      paint(ctx, t) {
        const p = duration ? t / duration : 0;
        x = mix(start, to, ease(p));
        wind = mix(from, heading, ease(clamp(t / 0.56)));
        phase = initialPhase + 4.4 * t;
        const speed = Math.sin(p * Math.PI);
        // Keep the wake inside the window and above the glass on the sill.
        ctx.beginPath();
        ctx.rect(287, 457, 213, 110);
        ctx.clip();
        ctx.translate(x, 545 + 1.5 * Math.sin(phase));
        for (let i = 0; i < 13; i++) {
          const s = (i * 0.31 + t * 0.65) % 1;
          const wake = -heading * (20 + 60 * s);
          ctx.globalAlpha = speed * (1 - s) * 0.85;
          ctx.fillStyle = ink.paper;
          ctx.fillRect(wake, (i % 3) + 7 * s, 4 + (i % 6), 1.2);
        }
        // Short broken reflections follow the two sails as the boat rolls.
        for (let i = 0; i < 15; i++) {
          const offset = Math.sin(phase + i * 4) * (3 + i * 0.5);
          ctx.globalAlpha = 0.83 - i * 0.04;
          ctx.fillStyle = i % 2 ? ink.yellow : ink.paper;
          ctx.fillRect(offset - 4 + (i % 2 ? -6 : 5) * wind, 1.5 + i * 1.3, 14 - i * 0.65, 1.4);
        }

        ctx.globalAlpha = 1;
        ctx.rotate(0.055 * Math.sin(phase * 0.9) - wind * speed * 0.055);
        ctx.lineJoin = "round";
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = ink.navy;
        const shape = (d: string, color: string) => {
          const path = new Path2D(d);
          ctx.fillStyle = color;
          ctx.fill(path);
          ctx.stroke(path);
        };
        // When tacking, one sail fills as the other slackens. The hull
        // stays on the water throughout the turn.
        shape("M-1 -64 L1 -64 L1 -6 L-1 -6Z", ink.paper);
        ctx.save();
        ctx.scale(wind, 1);
        shape("M0 -65 L-14 -62 L0 -59Z", ink.yellow);
        ctx.restore();
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.scale(side, 1);
          const full = (1 - wind * side) / 2;
          const top = -48 - 10 * full;
          const foot = 19 + 8 * full;
          const sail = `M2 ${top} Q${foot * 0.52} -38 ${foot} -12 Q14 -15 2 -10Z`;
          shape(sail, `rgb(${247 + 8 * full}, ${248 - 22 * full}, ${243 * (1 - full)})`);
          ctx.restore();
        }
        shape("M-28 -9 Q0 -6 29 -10 L20 -1 L-19 -1Z", ink.paper);
        ctx.fillStyle = ink.navy;
        ctx.fillRect(-19, -5.5, 40, 1.6);
        ctx.translate(-33, -68);
        texture(ctx, 0.62);
      },
    };
  };
}

/** The frame of the raised arm at a moment of the gesture; -1 when it is down. */
export function handFrame(seconds: number) {
  const tick = Math.floor(seconds * 60 + 1e-6);
  if (tick < RAISED_HAND[0][0] || tick >= LOWERED) return -1;
  const next = RAISED_HAND.findIndex(([at]) => at > tick);
  return (next === -1 ? RAISED_HAND.length : next) - 1;
}

/** The reverse's picture is 1260 across the card's 504, and starts 1071 of its pixels down. */
export const HAND_PRINT = { scale: 2.5, top: 1071 };

function classroom(sheet?: HTMLImageElement | ImageBitmap): Play {
  let elapsed = 0;
  return ({ trigger }) => {
    // A second tap during the gesture continues it without jumping back. On its
    // way down the arm turns round where it is: the sheet lowers it as it rose.
    const tick = elapsed * 60;
    const start = !trigger ? 0 : (tick < LOWERING ? tick : LOWERED - 1 - tick) / 60;
    const duration = sheet && trigger ? LOWERED / 60 - start : 0;
    return {
      duration,
      paint(ctx, t) {
        elapsed = t >= duration ? 0 : start + t;
        if (!sheet || t >= duration) return;
        const i = handFrame(elapsed);
        if (i < 0) return;
        const [, sx, sy, w, h, x, y] = RAISED_HAND[i];
        // The smaller sheet is two thirds of the size.
        const k = sheet.width > 1000 ? 1 : 2 / 3;
        const { scale, top } = HAND_PRINT;
        ctx.drawImage(
          sheet,
          sx * k,
          sy * k,
          w * k,
          h * k,
          x / scale,
          (top + y) / scale,
          w / scale,
          h / scale,
        );
      },
    };
  };
}

/** How long the glass takes to redraw itself, top line to last. */
const REDRAW = 0.2;
const LINES = 27;

/** The run on the monitor, in the glass's own 120 × 81 (see WorkMonitor). It
 * comes over the picture a line at a time, as a screen redraws, and goes back
 * the way it came. */
function terminal(ctx: Pen, t: number, left: number) {
  const lines = Math.round(LINES * clamp(Math.min(t, left) / REDRAW));
  if (!lines) return;
  ctx.transform(0.8, 0.128, 0, 0.8, 315.2, 511.2);
  ctx.beginPath();
  ctx.rect(0, 0, 120, 3 * lines);
  ctx.clip();
  ctx.fillStyle = "#141d3f";
  ctx.fillRect(0, 0, 120, 81);
  ctx.fillStyle = "#80b9d724";
  for (let i = 0; i < LINES; i++) ctx.fillRect(0, 3 * i, 120, 1);
  ctx.fillStyle = glow.white;
  ctx.font = "bold 12.5px ui-monospace, Menlo, monospace";
  ctx.fillText("> maestro test".slice(0, Math.floor(t * 28)), 6, 17);
  ctx.lineWidth = 2.7;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const run = clamp((t - 0.48 - 0.21 * i) * 6);
    if (!run) break;
    const y = 29 + 12.5 * i;
    ctx.fillStyle = glow.white;
    ctx.fillRect(22, y, (65 - i * 15) * run, 2.5);
    ctx.strokeStyle = glow.yellow;
    ctx.beginPath();
    ctx.moveTo(7, y);
    ctx.lineTo(10.7, y + 3.7);
    ctx.lineTo(17, y - 3.7);
    ctx.stroke();
  }
  if (t > 1.15) {
    ctx.fillStyle = glow.yellow;
    ctx.fillText("PASS", 6, 75);
    if (t % 0.55 < 0.32) ctx.fillRect(41, 72.5, 7, 2.5);
  }
}

/** Past its height and back, as a stem springs up. Run backwards it dips into
 * the soil after a breath. */
const spring = (p: number) => 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2;

/** Short strokes across a bloom, where the brush ran dry. */
function brushMarks() {
  const marks = new Path2D();
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const r = 2.6 + 7.4 * Math.sqrt(((i * 7) % 26) / 26);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    const w = 0.7 + ((i * 5) % 9) * 0.17;
    marks.moveTo(x, y);
    marks.lineTo(x + w, y - w * 0.55);
  }
  return marks;
}

interface Bed {
  /** Seconds since the first press: all of it is up by GROWN. */
  age: number;
  wind: number;
  /** How far each flower is open. */
  open: number[];
  /** Presses still going through the bed: where, and how long ago. */
  presses: { x: number; age: number }[];
}

/** The way a stem goes when a hand lands in the bed: over, back, and to rest. */
const nod = (t: number) => (t > 0 ? Math.exp(-3 * t) * Math.sin(8.5 * t) : 0);
/** By here it is at rest again. */
const NODDED = 1.6;

function garden(): (ctx: Pen, bed: Bed) => void {
  const marks = brushMarks();
  const breeze = (2 * Math.PI) / WIND.breeze;
  const gust = (2 * Math.PI) / WIND.gust;
  const flutter = (2 * Math.PI) / WIND.flutter;
  return (ctx, { age, wind, open, presses }) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // The bed is a trapezoid. Nearer flowers grow taller and open later.
    for (let i = 0; i < 12; i++) {
      const row = Math.floor(i / 4);
      const p = clamp((age - row * 0.095 - (i % 4) * 0.055) * 2.8);
      if (!p) continue;
      const k = spring(p);
      const x = 76 - row * 9 + (i % 4) * (25 + row * 3);
      const y = 546 + row * 33 + Math.sin(i * 41) * 9;
      // The wind crosses the bed from the left, and comes and goes.
      let bend =
        2.6 * (0.8 + 0.4 * Math.sin(wind * breeze)) * Math.sin(wind * gust - x * 0.03) +
        0.6 * Math.sin(wind * flutter + i * 7);
      let bow = 0;
      for (const press of presses) {
        const away = x - press.x;
        const now = nod(press.age - Math.abs(away) / 700);
        // The one under the hand goes down; the others lean away from it.
        const aside = Math.max(-1, Math.min(1, away / 26));
        bend += 19 * now * aside;
        bow += now * (0.56 - 0.3 * Math.abs(aside));
      }
      bend *= k;
      const h = (18 + row * 4 + 5 * Math.sin(i * 4)) * k * (1 - Math.max(-0.12, bow));
      // Paper with a black edge, so it stands out from the soil and the frame alike.
      const stem = new Path2D();
      stem.moveTo(x, y);
      stem.quadraticCurveTo(x - 2, y - h * 0.52, x + bend, y - h);
      ctx.strokeStyle = ink.black;
      ctx.lineWidth = 3.6;
      ctx.stroke(stem);
      ctx.strokeStyle = ink.paper;
      ctx.lineWidth = 1.6;
      ctx.stroke(stem);
      const side = i % 2 ? -1 : 1;
      const leaf = new Path2D();
      const at = y - h * 0.36;
      leaf.moveTo(x - 0.8, at);
      leaf.quadraticCurveTo(x + side * 3 * k, at - 7 * k, x + side * 10.5 * k, at - 6 * k);
      leaf.quadraticCurveTo(x + side * 8 * k, at + 0.5 * k, x - 0.8, at);
      ctx.strokeStyle = ink.black;
      ctx.lineWidth = 1.8;
      ctx.stroke(leaf);
      ctx.fillStyle = ink.grey;
      ctx.fill(leaf);
      const r = 5.1 * clamp((k - 0.32) * 1.5) * open[i];
      if (r < 0.2) continue;
      ctx.save();
      ctx.translate(x + bend, y - h);
      ctx.rotate(i * 0.9 + bend * 0.05);
      const petals = new Path2D();
      for (let j = 0; j < 5; j++) {
        // No two petals of a hand-cut flower are the same.
        const a = j * Math.PI * 0.4 + 0.12 * Math.sin(i * 5 + j * 3);
        const long = r * (0.78 + 0.1 * Math.sin(i * 3 + j * 7));
        const cx = Math.cos(a) * r;
        const cy = Math.sin(a) * r;
        petals.moveTo(cx + Math.cos(a) * long, cy + Math.sin(a) * long);
        petals.ellipse(cx, cy, long, r * 0.62, a, 0, Math.PI * 2);
      }
      ctx.strokeStyle = ink.black;
      ctx.lineWidth = 1.8;
      ctx.stroke(petals);
      ctx.fillStyle = i % 3 ? ink.yellow : ink.paper;
      ctx.fill(petals);
      ctx.save();
      ctx.clip(petals);
      ctx.scale(r / 5.1, r / 5.1);
      ctx.rotate(-i * 0.9);
      ctx.strokeStyle = i % 3 ? ink.paper : ink.grey;
      ctx.lineWidth = 0.65;
      ctx.stroke(marks);
      ctx.restore();
      ctx.fillStyle = ink.black;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.56, r * 0.48, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };
}

/** Every flower is up by here. */
const GROWN = 0.75;

/**
 * The bed under the calendar. A press grows it, and it stays: later ones go
 * through the flowers like a hand, and a day on the calendar opens as many as
 * that day has. Without a trigger it is up already.
 */
function flowers(): Play {
  const draw = garden();
  const bed: Bed = { age: 0, wind: 0, open: [], presses: [] };
  return ({ trigger, level, u }) => {
    const wanted = Array.from({ length: 12 }, (_, i) => ((i * 7) % 12 < 3 * level ? 1 : 0));
    if (!trigger) bed.age = Math.max(bed.age, GROWN);
    if (!bed.open.length) bed.open = wanted;
    // The calendar's days are counted down from zero: they are not presses.
    else if (trigger > 0 && bed.age > 0.3) {
      // From the keyboard it lands in the middle; from outside the bed, at its near side.
      const x = u === undefined ? 112 : Math.max(40, Math.min(184, u * 504));
      bed.presses = [...bed.presses.slice(-2), { x, age: 0 }];
    }
    let last = 0;
    return {
      duration: Math.max(GROWN - bed.age, NODDED),
      sways: true,
      paint(ctx, t, wind) {
        const dt = t - last;
        last = t;
        bed.age += dt;
        bed.wind = wind;
        bed.presses = bed.presses.filter((press) => (press.age += dt) < NODDED + 0.3);
        const near = 1 - Math.exp(-11 * dt);
        bed.open = bed.open.map((now, i) => now + (wanted[i] - now) * near);
        draw(ctx, bed);
      },
    };
  };
}

export function createIllustration(id: CardId, sheet?: HTMLImageElement | ImageBitmap): Play {
  if (id === "pedro") return sailboat();
  if (id === "learning") return classroom(sheet);
  if (id === "github") return flowers();
  const duration = 2.35;
  let elapsed = 0;
  return ({ trigger }) => {
    // The monitor starts its run again on the glass it has.
    const start = trigger ? Math.min(elapsed, duration - elapsed, REDRAW) : 0;
    return {
      duration: duration - start,
      transient: true,
      paint(ctx, t, _wind, room) {
        elapsed = start + t;
        terminal(ctx, elapsed, Math.min(duration - elapsed, REDRAW * room));
      },
    };
  };
}
