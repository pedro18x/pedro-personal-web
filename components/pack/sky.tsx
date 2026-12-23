import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { distance, inkPath, openSky, type Flight, type Point } from "@/lib/pack/flight";

import { BOWS, type Kite } from "@/lib/pack/kite";

const home = { x: 724, y: 240 };
const hand = "M146 856";
const breezy = hand + "C224 820 559 527 433 415C294 291 273 595 515 490Q641 435 724 240";
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

// The end of the line moves with the pen. Once released, let out enough
// string to lift the kite clear of the last mark.
function sailAt(svg: SVGSVGElement, p: Point, lift: number, bank = 0, landing = p) {
  const side = landing.x >= p.x ? 1 : -1;
  const x = p.x + (landing.x - p.x) * lift;
  const y = p.y + (landing.y - p.y) * lift;
  const dx = clamp(x, 52, 956) - p.x,
    dy = clamp(y, 64, 1016) - p.y;
  svg
    .querySelector("[data-lead]")!
    .setAttribute("d", `M${p.x} ${p.y}q${dx * 0.67} ${dy * 0.14 + 22 * lift} ${dx} ${dy}`);
  svg
    .querySelector("[data-sail]")!
    .setAttribute(
      "transform",
      `translate(${p.x + dx} ${p.y + dy}) rotate(${16 + side * lift * 11 + bank}) scale(${0.72 + lift * 0.39})`,
    );
}

function showPrint(svg: SVGSVGElement, lines: Flight) {
  svg.querySelector("[data-ink]")!.setAttribute("d", lines.map(inkPath).join(""));
  const start = lines[0]?.[0];
  svg
    .querySelector("[data-string]")!
    .setAttribute(
      "d",
      start
        ? `${hand}Q${146 + (start.x - 146) * 0.64 + Math.min(70, Math.abs(start.y - 856) * 0.15)} ${856 + (start.y - 856) * 0.39} ${start.x} ${start.y}`
        : breezy,
    );
  if (!start) {
    svg.querySelector("[data-lead]")!.setAttribute("d", "");
    svg
      .querySelector("[data-sail]")!
      .setAttribute("transform", `translate(${home.x} ${home.y}) rotate(26) scale(1.32)`);
  }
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

function bowAt(points: Point[], at: number) {
  const a = points[at - 1],
    p = points[at],
    b = points[at + 1] ?? p;
  const angle = (Math.atan2(a.x - b.x, b.y - a.y) * 180) / Math.PI;
  return `translate(${p.x} ${p.y}) rotate(${angle}) scale(${1.06 - at * 0.02})`;
}

// A curve through every knot, so the bows stay on it.
function tailPath(points: Point[]) {
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const before = points[i - 2] ?? a;
    const after = points[i + 1] ?? b;
    d += `C${a.x + (b.x - before.x) / 6} ${a.y + (b.y - before.y) / 6} ${b.x - (after.x - a.x) / 6} ${b.y - (after.y - a.y) / 6} ${b.x} ${b.y}`;
  }
  return d;
}

function followTail(sail: SVGGElement, kite: Kite) {
  const path = sail.querySelector("path")!;
  const bows = sail.querySelectorAll<SVGGElement>("[data-bow]");
  // Undo the sail's rotation and scale to express its tail in ink coordinates.
  const c = (Math.cos(kite.a) * 2) / 1.14,
    s = (Math.sin(kite.a) * 2) / 1.14;
  const wind = kite.tail.map((p) => {
    const x = p.x - kite.x,
      y = p.y - kite.y;
    return { x: x * c + y * s, y: y * c - x * s };
  });
  return (amount: number) => {
    const points = ribbon.map(({ x, y }, i) => ({
      x: x + (wind[i].x - x) * amount,
      y: y + (wind[i].y - y) * amount,
    }));
    path.setAttribute("d", tailPath(points));
    BOWS.forEach((at, i) => bows[i].setAttribute("transform", bowAt(points, at)));
  };
}

// The print on the reverse is the left half of the bay, cropped to the
// figure. Pull back from that crop while paying out the loop in the line.
// The 3D sail's coordinates are in 504 x 704 stock units. Our paper starts
// 154 units down the same card and has twice the resolution.
export function movePrint(svg: SVGSVGElement, kite: Kite | null, onReturn?: () => void) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches) {
    onReturn?.();
    return;
  }
  const shore = svg.querySelector<SVGGElement>("[data-shore]")!;
  const line = svg.querySelector<SVGPathElement>("[data-string]")!;
  const sail = svg.querySelector<SVGGElement>("[data-sail]")!;
  const card = kite
    ? { x: kite.x * 2, y: kite.y * 2 - 308, a: (kite.a * 180) / Math.PI }
    : { ...home, a: 26 };
  // Closing can interrupt the pullback, a replay or a pen lift. Pick up
  // the visible sail exactly where the last frame left it.
  const tail = kite ? followTail(sail, kite) : null;
  const pose = sail.transform.baseVal.consolidate()!.matrix;
  const pen = {
    x: pose.e,
    y: pose.f,
    a: (Math.atan2(pose.b, pose.a) * 180) / Math.PI,
    scale: Math.hypot(pose.a, pose.b),
  };
  const scaleX = 1008 / 552 - 1;
  const scaleY = 468 / 244 - 1;
  const zoom = ((shore.transform.baseVal.consolidate()?.matrix.a ?? 1) - 1) / scaleX;
  const start = performance.now();
  let id = 0;
  const frame = (now: number) => {
    const t = motion.matches ? 1 : clamp((now - start) / (onReturn ? 320 : 540), 0, 1);
    const reel = onReturn ? t * t * (3 - 2 * t) : (1 - t) ** 3 * (1 + 3 * t);
    const rest = onReturn ? zoom + (1 - zoom) * reel : reel;
    const arc = Math.sin(t * Math.PI) ** 2;
    tail?.(rest);
    const x = pen.x + (card.x - pen.x) * reel;
    const y = pen.y + (card.y - pen.y) * reel - 74 * arc;
    const hx = 146 + 122 * rest;
    const hy = 856 - 224 * rest;
    const control = (dx: number, dy: number, at: number) =>
      `${dx + (hx + (x - hx) * at - dx) * rest} ${dy + (hy + (y - hy) * at - dy) * rest}`;
    shore.setAttribute("transform", `scale(${1 + rest * scaleX} ${1 + rest * scaleY})`);
    line.setAttribute(
      "d",
      onReturn
        ? `M${hx} ${hy}Q${(hx + x) / 2} ${(hy + y) / 2 + 112 * (1 - reel)} ${x} ${y}`
        : `M${hx} ${hy}C${control(224, 820, 0.12)} ${control(559, 527, 0.24)} ${control(433, 415, 0.35)}C${control(294, 291, 0.45)} ${control(273, 595, 0.58)} ${control(515, 490, 0.7)}Q${control(641, 435, 0.85)} ${x} ${y}`,
    );
    sail.setAttribute(
      "transform",
      `translate(${x} ${y}) rotate(${pen.a + (card.a - pen.a) * reel - 22 * arc}) scale(${pen.scale + (1.14 - pen.scale) * reel})`,
    );
    if (t < 1) id = requestAnimationFrame(frame);
    else if (onReturn) onReturn();
    else settle();
  };
  function cancel() {
    cancelAnimationFrame(id);
    svg.removeEventListener("pointerdown", settle);
    svg.removeEventListener("keydown", settle);
  }
  function settle() {
    cancel();
    shore.removeAttribute("transform");
    tail?.(0);
    delete svg.dataset.lifting;
    showPrint(svg, []);
  }
  svg.dataset.lifting = "";
  if (!onReturn) {
    svg.addEventListener("pointerdown", settle);
    svg.addEventListener("keydown", settle);
  }
  frame(start);
  return cancel;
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

function replay(svg: SVGSVGElement, lines: Flight, done: () => void) {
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
    current = -1;
  const start = performance.now();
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
      // A zero-length dash with a round cap would print the next dot
      // while the sail is still in the air.
      measure.removeAttribute("d");
      ink.setAttribute(
        "d",
        parts
          .slice(0, i)
          .map((p) => p.d)
          .join(""),
      );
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
      sailAt(svg, tip, 0, clamp(dx * 0.12, -18, 18) * arc);
    } else {
      if (!measure.hasAttribute("d")) measure.setAttribute("d", part.d);
      const progress = part.length * strokeProgress(clamp(elapsed / part.write, 0, 1));
      const tip = measure.getPointAtLength(progress);
      const before = measure.getPointAtLength(Math.max(0, progress - 16));
      const level = Math.min(1, (part.length - progress) / 16);
      measure.style.strokeDasharray = progress + " " + (part.length + 1);
      sailAt(svg, tip, 0, clamp(tip.x - before.x, -16, 16) * level);
    }
    if (t < 1) id = requestAnimationFrame(fly);
    else done();
  }
  fly(start);
  return () => cancelAnimationFrame(id);
}

type Pen = { points: Point[] } & ({ id: "keyboard" } | { id: number; rect: DOMRect });
const directions: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export function Sky({
  paper,
  lines,
  playing,
  readOnly,
  onStroke,
  onEnd,
}: {
  paper: RefObject<SVGSVGElement>;
  lines: Flight;
  playing: boolean;
  readOnly: boolean;
  onStroke: (line: Point[]) => void;
  onEnd: () => void;
}) {
  const [cursor, setCursor] = useState({ x: 504, y: 350 });
  const pen = useRef<Pen | null>(null);
  const bank = useRef(0);
  useLayoutEffect(() => {
    const svg = paper.current!;
    if (readOnly && pen.current) {
      pen.current = null;
      delete svg.dataset.drawing;
    }
    const tilt = bank.current;
    bank.current = 0;
    showPrint(svg, lines);
    if (!lines.length) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (playing && !motion.matches) {
      const stop = replay(svg, lines, onEnd);
      return () => {
        stop();
        const measure = svg.querySelector<SVGPathElement>("[data-measure]")!;
        measure.setAttribute("d", "");
        measure.style.strokeDasharray = "";
      };
    }
    if (playing) onEnd();
    const last = lines[lines.length - 1],
      tip = last[last.length - 1];
    const landing = openSky(lines, tip);
    if (motion.matches) return sailAt(svg, tip, 1, 0, landing);
    let id = 0;
    const start = performance.now();
    const duration = clamp(360 + distance(tip, landing) * 0.86, 480, 790);
    const lift = (now: number) => {
      if (pen.current || svg.parentElement?.dataset.closing) return;
      const t = clamp((now - start) / duration, 0, 1);
      sailAt(
        svg,
        tip,
        (1 - Math.cos(Math.PI * (1 - (1 - t) ** 2))) / 2,
        tilt * (1 - t) ** 4 + 14 * Math.sin(Math.PI * t) ** 2,
        landing,
      );
      if (t < 1) id = requestAnimationFrame(lift);
    };
    id = requestAnimationFrame(lift);
    return () => cancelAnimationFrame(id);
  }, [lines, playing, onEnd, paper, readOnly]);

  function point(e: PointerEvent, rect: DOMRect) {
    return {
      x: Math.round(clamp(((e.clientX - rect.left) * 1008) / rect.width, 6, 1002)),
      y: Math.round(clamp(((e.clientY - rect.top) * 1100) / rect.height, 6, 1094)),
    };
  }

  function start(drag: Pen) {
    if (playing) onEnd();
    // Touch browsers can clear :active as soon as the finger moves.
    paper.current!.dataset.drawing = String(drag.id);
    bank.current = 0;
    pen.current = drag;
  }

  function extend(drag: Pen, p: Point) {
    const prev = drag.points[drag.points.length - 1];
    if (distance(p, prev) < (drag.points.length === 1 ? 10 : 4)) return;
    drag.points.push(p);
    if (drag.points.length > 1000) drag.points = drag.points.filter((_, i) => i % 2 === 0);
    showPrint(paper.current!, [...lines, drag.points]);
    bank.current = clamp((p.x - prev.x) * 0.9, -22, 22);
    sailAt(paper.current!, p, 0, bank.current);
  }

  function end(commit: boolean) {
    const drag = pen.current;
    if (!drag) return;
    pen.current = null;
    const svg = paper.current!;
    delete svg.dataset.drawing;
    if (commit) return onStroke(drag.points);
    bank.current = 0;
    showPrint(svg, lines);
    const tip = lines.at(-1)?.at(-1);
    if (tip) sailAt(svg, tip, 1, 0, openSky(lines, tip));
  }

  function begin(e: PointerEvent<SVGSVGElement>) {
    if (readOnly || e.button !== 0 || !e.isPrimary) return;
    if (pen.current?.id === "keyboard") end(false);
    if (pen.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    start({ id: e.pointerId, points: [point(e, rect)], rect });
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const drag = pen.current;
    if (drag?.id === e.pointerId) extend(drag, point(e, drag.rect));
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
        y: clamp(cursor.y + 24 * direction.y, 8, 1092),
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

  return (
    <svg
      ref={paper}
      viewBox="0 0 1008 1100"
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
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={finish}
      onLostPointerCapture={finish}
      onPointerCancel={finish}
    >
      <defs>
        <linearGradient id="sea-fade">
          <stop offset="0" stopColor="white" stopOpacity="0" />
          <stop offset="0.17" stopColor="white" />
        </linearGradient>
        <mask id="shore">
          <rect x="456" y="396" width="552" height="704" fill="url(#sea-fade)" />
        </mask>
        <g id="flight-ink">
          <path data-ink="" />
          <path data-measure="" />
        </g>
        <clipPath id="flight-crop">
          <path d="M0 0H1008V1052Q1008 1100 960 1100H48Q0 1100 0 1052Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#flight-crop)">
        <g data-shore="">
          <image
            y="396"
            href="/kite/coast.webp"
            width="552"
            height="704"
            preserveAspectRatio="none"
          />
          <image
            x="456"
            y="396"
            href="/kite/beacon.webp"
            width="552"
            height="704"
            preserveAspectRatio="none"
            mask="url(#shore)"
          />
        </g>
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" stroke="#53204e">
        <path data-string="" strokeWidth="3.3" d={breezy} />
        <path data-lead="" strokeWidth="3.3" />
        <use href="#flight-ink" stroke="#f9faf3" strokeWidth="12" opacity="0.8" />
        <use href="#flight-ink" strokeWidth="7.5" />
      </g>
      <g data-sail="" transform="translate(724 240) rotate(26) scale(1.32)">
        <path
          d={tailPath(ribbon)}
          strokeLinejoin="round"
          stroke="#53204e"
          strokeWidth="2.6"
          fill="none"
        />
        {BOWS.map((at) => (
          <g key={at} data-bow="" transform={bowAt(ribbon, at)}>
            <path d="M0 0L-15 -8L-12 0L-17 7L-1 2L18 9L14 1L17 -7Z" fill="#4f244f" />
            <path d="M-3 -2L1 -2L4 3L-1 3Z" fill="#ffda27" />
          </g>
        ))}
        <image href="/backs/kite.webp" x="-61" y="-45" width="122" height="167" />
      </g>
      {!readOnly && (
        <g data-cursor="" transform={`translate(${cursor.x} ${cursor.y})`} aria-hidden="true">
          <circle r="19" fill="none" stroke="#f9faf3" strokeWidth="11" />
          <circle r="19" fill="none" stroke="#53204e" strokeWidth="5" />
          <circle r="6" fill="#53204e" />
        </g>
      )}
    </svg>
  );
}
