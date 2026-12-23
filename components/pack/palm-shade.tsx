import type { CSSProperties } from "react";
import { LEAVES } from "@/lib/pack/tunables";

/**
 * The stage's palm (lib/pack/leaves.ts) over a page of paper: the same fronds
 * in the same places, as two small pictures of its shade that swing about
 * their stems. The page is a sheet in front of the stage, so the sun that
 * falls on the pack falls on it too. Compositor only: nothing is repainted.
 */
export function PalmShade() {
  return (
    <div className="palm" aria-hidden="true">
      {LEAVES.fronds.map(({ x, y, turn, size, soft, phase, dark }) => (
        <i
          key={phase}
          data-far={soft > 0.5 || undefined}
          style={
            {
              // From the stage's half-heights, measured from its nearer side.
              [x < 0 ? "left" : "right"]: `${(x < 0 ? x + 1 : 1 - x) * 50}svh`,
              top: `${(1 - y - size / 2) * 50}svh`,
              "--size": `${size * 50}svh`,
              "--turn": `${-turn}deg`,
              "--phase": `${-phase * 1.9}s`,
              opacity: dark,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
