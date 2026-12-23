import { useEffect, useRef } from "react";
import { Bow } from "@/components/pack/sky";

// A pulse travels down the tail. The first segment of the line is always
// level, even while the sail is moving or a second phone is held alongside.
const bows = [
  [221, 334, 19, 0.86],
  [188, 380, 44, 0.77],
  [138, 418, 36, 0.72],
  [111, 461, 3, 0.6],
  [110, 516, 4, 0.48],
  [95, 547, 37, 0.4],
];
const wave = (seconds: number) =>
  seconds < 0 ? 0 : Math.sin(seconds * 5.3) * Math.exp(-seconds * 1.4);
export function Wind({ joined, hidden }: { joined: boolean; hidden: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const node = svg.current;
    if (!node || hidden) return;
    const motion = matchMedia("(prefers-reduced-motion:reduce)");
    const sail = node.querySelector("[data-sail]")!;
    const knots = node.querySelectorAll("[data-knot]");
    const line = node.querySelector("[data-line]")!;
    const tail = node.querySelector("[data-tail]")!;
    let id = 0;
    function paint(time: number) {
      const sway = wave(time);
      const dx = sway * 19;
      const dy = -sway * 26;
      const turn = sway * 5;
      sail.setAttribute(
        "transform",
        `translate(${291 + dx},${201 + dy}) rotate(${32 + turn}) scale(1.23)`,
      );
      line.setAttribute("d", `M-3 352H24C135 352 ${190 + dx} ${242 + dy} ${290 + dx} ${207 + dy}`);
      const angle = ((32 + turn) * Math.PI) / 180;
      const end = [291 + dx - 146 * Math.sin(angle), 201 + dy + 146 * Math.cos(angle)];
      const points = bows.map(([x, y, a, s], i) => {
        const flow = wave(time - i * 0.116);
        const X = x + flow * (30 + i * 4),
          Y = y + flow * (i * 4 - 22);
        knots[i].setAttribute(
          "transform",
          `translate(${X},${Y}) rotate(${a + flow * 40}) scale(${s})`,
        );
        return [X, Y];
      });
      const path = [end, ...points, [80 + wave(time - 0.76) * 50, 561]];
      let d = "M" + end;
      for (let i = 1; i < path.length - 1; i++) {
        const [x, y] = path[i],
          next = path[i + 1];
        d += "Q" + x + " " + y + " " + (x + next[0]) / 2 + " " + (y + next[1]) / 2;
      }
      tail.setAttribute("d", d + "L" + path[path.length - 1]);
    }
    const blow = () => {
      cancelAnimationFrame(id);
      if (motion.matches) {
        paint(0);
        return;
      }
      const start = performance.now();
      const tick = (now: number) => {
        const elapsed = (now - start) / 1000;
        paint(elapsed);
        if (elapsed < 4.4) id = requestAnimationFrame(tick);
      };
      id = requestAnimationFrame(tick);
    };
    blow();
    motion.addEventListener("change", blow);
    sail.addEventListener("pointerdown", blow);
    return () => {
      cancelAnimationFrame(id);
      motion.removeEventListener("change", blow);
      sail.removeEventListener("pointerdown", blow);
    };
  }, [hidden, joined]);
  return (
    <svg ref={svg} viewBox="0 0 504 704" width="100%" height="100%" aria-hidden>
      <g fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round">
        <path data-line d="M-3 352H24C135 352 190 242 290 207" />
        <path data-tail d="M213 327C225 365 118 388 110 463C106 498 120 534 80 561" />
      </g>
      {bows.map(([x, y, a, s], i) => (
        <g key={y} data-knot transform={`translate(${x},${y}) rotate(${a}) scale(${s})`}>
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
    </svg>
  );
}
