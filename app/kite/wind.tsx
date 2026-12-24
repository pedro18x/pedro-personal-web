import { useEffect, useRef } from "react";
import { Bow, bowAt, tailPath } from "@/components/pack/sky";

// A pulse travels down the tail. The first segment of the line is always
// level, even while the sail is moving or a second phone is held alongside.
// Each bow hangs clear of the birds, and all of them over the light sky.
const bows = [
  [190, 362, 0.86],
  [154, 388, 0.77],
  [131, 419, 0.72],
  [118, 457, 0.6],
  [92, 480, 0.48],
  [62, 475, 0.4],
];
const END = [38, 485];
const wave = (seconds: number) =>
  seconds < 0 ? 0 : Math.sin(seconds * 5.3) * Math.exp(-seconds * 1.4);

/** The tail at a moment: from the foot of the sail (its outline is over it), through every bow, to its end. */
function tailAt(time: number) {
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
const still = tailAt(0);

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
      const points = tailAt(time);
      tail.setAttribute("d", tailPath(points));
      bows.forEach(([, , size], i) =>
        knots[i].setAttribute("transform", bowAt(points, i + 1, size)),
      );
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
    </svg>
  );
}
