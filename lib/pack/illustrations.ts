import type { CardId } from "../cards";

// Centres and radii on the 504 × 704 print. Keep the lower edge well above
// the printed links. A drag from any spot still turns the card.
export const details = {
  pedro: { label: "Sail across the bay", x: 394, y: 520, rx: 112, ry: 70 },
  learning: { label: "Raise a hand in class", x: 178, y: 621, rx: 68, ry: 78 },
  github: { label: "Grow the garden", x: 110, y: 562, rx: 61, ry: 51 },
  work: { label: "Run the tests on the monitor", x: 363, y: 551, rx: 69, ry: 59 },
} as const;

export function onDetail(id: CardId, u: number, v: number) {
  if (id === "interests") return false;
  const { x, y, rx, ry } = details[id];
  return ((504 * u - x) / rx) ** 2 + ((704 * (1 - v) - y) / ry) ** 2 <= 1;
}

export interface PrintDetail {
  trigger: number;
  level: number;
  u?: number;
}

type Pen = CanvasRenderingContext2D;
type Play = (press: PrintDetail) => {
  duration: number;
  paint: (ctx: Pen, t: number) => void;
  transient?: boolean;
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (p: number) => p * p * (3 - 2 * p);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const yellow = "#ffda39";
const white = "#fffbea";
const navy = "#16355d";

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
          ctx.fillStyle = white;
          ctx.fillRect(wake, (i % 3) + 7 * s, 4 + (i % 6), 1.2);
        }
        // Short broken reflections follow the two sails as the boat rolls.
        for (let i = 0; i < 15; i++) {
          const offset = Math.sin(phase + i * 4) * (3 + i * 0.5);
          ctx.globalAlpha = 0.83 - i * 0.04;
          ctx.fillStyle = i % 2 ? yellow : white;
          ctx.fillRect(offset - 4 + (i % 2 ? -6 : 5) * wind, 1.5 + i * 1.3, 14 - i * 0.65, 1.4);
        }

        ctx.globalAlpha = 1;
        ctx.rotate(0.055 * Math.sin(phase * 0.9) - wind * speed * 0.055);
        ctx.lineJoin = "round";
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = "#3f3c7a";
        const shape = (d: string, color: string) => {
          const path = new Path2D(d);
          ctx.fillStyle = color;
          ctx.fill(path);
          ctx.stroke(path);
        };
        // When tacking, one sail fills as the other slackens. The hull
        // stays on the water throughout the turn.
        shape("M-1 -64 L1 -64 L1 -6 L-1 -6Z", white);
        ctx.save();
        ctx.scale(wind, 1);
        shape("M0 -65 L-14 -62 L0 -59Z", yellow);
        ctx.restore();
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.scale(side, 1);
          const full = (1 - wind * side) / 2;
          const top = -48 - 10 * full;
          const foot = 19 + 8 * full;
          const sail = `M2 ${top} Q${foot * 0.52} -38 ${foot} -12 Q14 -15 2 -10Z`;
          shape(sail, `rgb(255, ${250 - 31 * full}, ${234 - 179 * full})`);
          ctx.restore();
        }
        shape("M-28 -9 Q0 -6 29 -10 L20 -1 L-19 -1Z", white);
        ctx.fillStyle = "#39366e";
        ctx.fillRect(-19, -5.5, 40, 1.6);
        ctx.translate(-33, -68);
        texture(ctx, 0.62);
      },
    };
  };
}

// The yellow sleeve from lecture-60.webm, printed in the reverse's two
// inks. The 6 × 6 sheet keeps the fast motion at 24 fps and holds the
// quieter poses while the student waits to be called on.
const handTimes = [
  6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 23, 26, 30, 34, 38, 40, 41, 42, 43, 44,
  45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55,
];
const handDuration = (56 - handTimes[0]) / 24;
/** From here to its end the arm comes down. */
const lowering = (44 - handTimes[0]) / 24;

export function handFrame(seconds: number) {
  if (seconds < 0 || seconds >= handDuration) return -1;
  const tick = Math.round(seconds * 24) + handTimes[0];
  const next = handTimes.findIndex((time) => time > tick);
  return (next === -1 ? handTimes.length : next) - 1;
}

function classroom(sheet?: HTMLImageElement): Play {
  let elapsed = 0;
  return ({ trigger }) => {
    // A second tap during the gesture continues it without jumping back. On its
    // way down the arm turns round where it is: the sheet lowers it as it rose.
    const start = trigger ? (elapsed < lowering ? elapsed : handDuration - 1 / 24 - elapsed) : 0;
    const duration = sheet && trigger ? handDuration - start : 0;
    return {
      duration,
      paint(ctx, t) {
        elapsed = t >= duration ? 0 : start + t;
        if (!sheet || t >= duration) return;
        const i = handFrame(elapsed);
        if (i < 0) return;
        // The reverse is cropped from y=470 of the 800 × 1000 original.
        // This patch starts at (260,584) and includes the shoulder.
        const scale = 504 / 800;
        ctx.drawImage(
          sheet,
          (i % 6) * 108,
          Math.floor(i / 6) * 240,
          108,
          240,
          260 * scale,
          428.4 + (584 - 470) * scale,
          144 * scale,
          320 * scale,
        );
      },
    };
  };
}

function terminal(ctx: Pen, t: number) {
  // Shear the little run log into the perspective of the illustrated screen.
  ctx.transform(1, 0.15, 0, 1, 318, 513);
  ctx.fillStyle = "rgba(14,32,60,.97)";
  ctx.fillRect(0, 0, 94, 65);
  ctx.fillStyle = white;
  ctx.font = "bold 10px monospace";
  ctx.fillText("> maestro test".slice(0, Math.floor(t * 28)), 4, 13);
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const run = clamp((t - 0.48 - 0.21 * i) * 6);
    if (!run) break;
    const y = 23 + 10 * i;
    ctx.fillStyle = white;
    ctx.fillRect(17, y, (52 - i * 12) * run, 2);
    ctx.strokeStyle = yellow;
    ctx.beginPath();
    ctx.moveTo(5, y);
    ctx.lineTo(8, y + 3);
    ctx.lineTo(13, y - 3);
    ctx.stroke();
  }
  if (t > 1.15) {
    ctx.fillStyle = yellow;
    ctx.fillText("PASS", 5, 60);
    if (t % 0.55 < 0.32) ctx.fillRect(33, 58, 6, 2);
  }
}

function garden(ctx: Pen, t: number, level: number, breeze: number) {
  // The bed is a trapezoid. Nearer flowers grow taller and open later.
  for (let i = 0; i < 12; i++) {
    const row = Math.floor(i / 4);
    const k = clamp((t - row * 0.095 - (i % 4) * 0.055) * 2.8);
    const x = 76 - row * 9 + (i % 4) * (25 + row * 3);
    const y = 546 + row * 33 + Math.sin(i * 41) * 9;
    const h = (18 + row * 4 + 5 * Math.sin(i * 4)) * k;
    const bend = Math.sin((t + breeze) * 4 + i * 7) * 3;
    ctx.strokeStyle = "#bdda80";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - 2, y - h * 0.52, x + bend, y - h);
    ctx.stroke();
    ctx.fillStyle = "#bdda80";
    ctx.beginPath();
    ctx.ellipse(x + 4 * k, y - h * 0.45, 7 * k, 3 * k, -0.6, 0, 2 * Math.PI);
    ctx.fill();
    if ((i * 7) % 12 >= 3 * level) continue;
    const r = 5.1 * clamp((k - 0.32) * 1.5);
    ctx.fillStyle = i % 3 ? yellow : white;
    for (let j = 0; j < 5; j++) {
      const a = j * Math.PI * 0.4;
      ctx.beginPath();
      ctx.arc(x + bend + Math.cos(a) * r, y - h + Math.sin(a) * r, r * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = navy;
    ctx.beginPath();
    ctx.arc(x + bend, y - h, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Every flower is open by here, and stays up until the bed fades. */
const GROWN = 0.75;

export function createIllustration(id: CardId, sheet?: HTMLImageElement): Play {
  if (id === "pedro") return sailboat();
  if (id === "learning") return classroom(sheet);
  const duration = 2.35;
  let elapsed = 0;
  let shown = 0;
  let breeze = 0;
  return ({ trigger, level }) => {
    // A press on a bed in flower keeps it up: it does not start from seed again.
    const up = id === "github" && trigger > 0 && shown > 0.1;
    const start = up ? Math.min(elapsed, GROWN) : 0;
    const from = up ? shown : 1;
    breeze = up ? breeze + elapsed - start : 0;
    return {
      duration: duration - start,
      transient: true,
      paint(ctx, t) {
        elapsed = start + t;
        shown = Math.min(clamp((duration - elapsed) * 2.6), clamp(from + t * 5));
        ctx.globalAlpha = shown;
        if (id === "work") terminal(ctx, elapsed);
        if (id === "github") garden(ctx, elapsed, level, breeze);
      },
    };
  };
}
