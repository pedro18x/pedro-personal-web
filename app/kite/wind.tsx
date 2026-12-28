import { type RefObject, useEffect, useRef } from "react";
import { Bow, bowAt, breath, tailPath } from "@/components/pack/sky";
import { readArtPaused } from "@/lib/pack/dealt";

// Both halves are drawn on sheets of 504 by 704. The string crosses from one to
// the other at 352, always there and always level, even while the kite is moving
// or a second phone is held alongside.
const ACROSS = 352;

// A pulse travels down the tail. Each bow hangs clear of the birds, and all of
// them over the light sky.
const bows = [
  [190, 362, 0.86],
  [154, 388, 0.77],
  [131, 419, 0.72],
  [118, 457, 0.6],
  [92, 480, 0.48],
  [62, 475, 0.4],
];
const END = [38, 485];
const gust = (seconds: number) =>
  seconds < 0 ? 0 : Math.sin(seconds * 5.3) * Math.exp(-seconds * 1.4);
/** How long a gust is felt. */
const GUST = 4.4;
type Wave = (seconds: number) => number;
const calm: Wave = () => 0;

/** The tail at a moment: from the foot of the sail (its outline is over it), through every bow, to its end. */
function tailAt(time: number, wave: Wave) {
  const sway = wave(time);
  const angle = ((32 + sway * 5) * Math.PI) / 180;
  return [
    [291 + sway * 19 - 134 * Math.sin(angle), 201 - sway * 26 + 134 * Math.cos(angle)],
    ...bows.map(([x, y], i) => {
      const flow = wave(time - i * 0.116);
      return [x + flow * (30 + i * 4), y + flow * (i * 4 - 22)];
    }),
    [END[0] + wave(time - 0.76) * 50, END[1]],
  ].map(([x, y]) => ({ x, y }));
}
const still = tailAt(0, calm);

/** Pedro's hand, and where on the string its one bow is tied. */
const HAND = [133.7, 471];
const TIED = 0.725;

/** The string from his hand at a moment, and its bow. The kite's pull reaches it a little late. */
function stringAt(time: number, wave: Wave) {
  const pull = wave(time - 0.14);
  const from = [238, 430 - pull * 19];
  const to = [331 - pull * 58, ACROSS];
  const back = 1 - TIED;
  const [x, y] = [0, 1].map(
    (i) =>
      back ** 3 * HAND[i] +
      3 * back * back * TIED * from[i] +
      3 * back * TIED * TIED * to[i] +
      TIED ** 3 * [504, ACROSS][i],
  );
  const [dx, dy] = [0, 1].map(
    (i) =>
      back * back * (from[i] - HAND[i]) +
      2 * back * TIED * (to[i] - from[i]) +
      TIED * TIED * ([504, ACROSS][i] - to[i]),
  );
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return {
    line: `M${HAND}C${from} ${to} 504 ${ACROSS}H507`,
    // Rounded, so the server and the browser write the same.
    bow: `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(2)}) scale(.76)`,
  };
}
const slack = stringAt(0, calm);

/** Paints the kite's half at a moment. */
function kiteOn(sheet: Element) {
  const sail = sheet.querySelector("[data-sail]")!;
  const knots = sheet.querySelectorAll("[data-knot]");
  const line = sheet.querySelector("[data-line]")!;
  const tail = sheet.querySelector("[data-tail]")!;
  return (time: number, wave: Wave) => {
    const sway = wave(time);
    const dx = sway * 19;
    const dy = -sway * 26;
    const turn = sway * 5;
    sail.setAttribute(
      "transform",
      `translate(${291 + dx},${201 + dy}) rotate(${32 + turn}) scale(1.23)`,
    );
    line.setAttribute(
      "d",
      `M-3 ${ACROSS}H24C135 ${ACROSS} ${190 + dx} ${242 + dy} ${290 + dx} ${207 + dy}`,
    );
    const points = tailAt(time, wave);
    tail.setAttribute("d", tailPath(points));
    bows.forEach(([, , size], i) => knots[i].setAttribute("transform", bowAt(points, i + 1, size)));
  };
}

/** Paints the half with his hand. */
function stringOn(sheet: Element) {
  const line = sheet.querySelector("[data-line]")!;
  const knot = sheet.querySelector("[data-knot]")!;
  return (time: number, wave: Wave) => {
    const now = stringAt(time, wave);
    line.setAttribute("d", now.line);
    knot.setAttribute("transform", now.bow);
  };
}

/** One wind over the bay: it moves the halves in view together, and gets up as another comes into view. */
export function useWind(bay: RefObject<HTMLElement>, left: boolean, whole: boolean) {
  /** When it got up, and each gust since: a new one adds to what is left of the last. */
  const air = useRef<{ since: number; gusts: number[] } | null>(null);
  useEffect(() => {
    if (!bay.current) return;
    const [hand, kite] = bay.current.querySelectorAll(".thread svg");
    const halves = [
      ...(left || whole ? [stringOn(hand)] : []),
      ...(!left || whole ? [kiteOn(kite)] : []),
    ];
    const motion = matchMedia("(prefers-reduced-motion:reduce)");
    const sail = kite.querySelector("[data-sail]")!;
    let id = 0;
    let last = 0;
    air.current ??= { since: performance.now(), gusts: [] };
    const { since, gusts } = air.current;
    // Paused over the cards: still, but for a gust that is asked for.
    const paused = readArtPaused();
    // Under the gusts it is a light wind, which never quite stops.
    const wave: Wave = (time) => {
      const blown = gusts.reduce((sum, at) => sum + gust(time - at), 0);
      const light = time < 0 || paused ? 0 : 0.3 * breath(time) * Math.min(1, time / 3) ** 2;
      return 1.2 * Math.tanh((blown + light) / 1.2);
    };
    const paint = (time: number, wave: Wave) => halves.forEach((half) => half(time, wave));
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      const time = (now - since) / 1000;
      while (gusts.length && time - gusts[0] > GUST) gusts.shift();
      if (paused && !gusts.length) {
        cancelAnimationFrame(id);
        return paint(0, calm);
      }
      // The light wind alone is slow: every other frame is enough.
      if (!gusts.length && now - last < 30) return;
      last = now;
      paint(time, wave);
    };
    const blow = () => {
      cancelAnimationFrame(id);
      if (motion.matches) return paint(0, calm);
      gusts.push((performance.now() - since) / 1000);
      id = requestAnimationFrame(tick);
    };
    if (paused) paint(0, calm);
    else blow();
    motion.addEventListener("change", blow);
    sail.addEventListener("pointerdown", blow);
    return () => {
      cancelAnimationFrame(id);
      motion.removeEventListener("change", blow);
      sail.removeEventListener("pointerdown", blow);
    };
  }, [bay, left, whole]);
}

function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 504 704" width="100%" height="100%" aria-hidden>
      {children}
    </svg>
  );
}
const thread = {
  fill: "none",
  stroke: "var(--ink)",
  strokeWidth: 2,
  strokeLinecap: "round",
} as const;

export const HandLine = () => (
  <Sheet>
    <path data-line d={slack.line} {...thread} />
    <g data-knot transform={slack.bow}>
      <Bow filled />
    </g>
  </Sheet>
);

export const Kite = () => (
  <Sheet>
    <g {...thread}>
      <path data-line d={`M-3 ${ACROSS}H24C135 ${ACROSS} 190 242 290 207`} />
      <path data-tail d={tailPath(still)} />
    </g>
    {bows.map(([x, , size], i) => (
      <g key={x} data-knot transform={bowAt(still, i + 1, size)}>
        <Bow filled={i % 2 === 1} />
      </g>
    ))}
    <g data-sail transform="translate(291,201) rotate(32) scale(1.23)">
      <image
        href="/backs/kite-lit.webp"
        x="-61"
        y="-45"
        width="122"
        height="167"
        preserveAspectRatio="none"
        style={{ filter: "drop-shadow(-1px 14px 9px #36213640)" }}
      />
    </g>
  </Sheet>
);
