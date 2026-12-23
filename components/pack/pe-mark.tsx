/**
 * The PE mark as inline SVG for HTML surfaces. Same geometry as
 * lib/pack/mark.ts (the canvas version used on the printed textures).
 */
export function PEMark({
  size = 26,
  color = "#272a29",
  inverse = "#f7f8f3",
  className,
}: {
  size?: number;
  color?: string;
  inverse?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      style={{ display: "block", flex: "none", overflow: "visible" }}
      aria-hidden="true"
    >
      <g>
        <g transform="rotate(8 44 30)">
          <rect
            x="31"
            y="11"
            width="26"
            height="38"
            rx="4"
            fill={inverse}
            stroke={color}
            strokeWidth="3"
          />
          <text
            x="44"
            y="37"
            textAnchor="middle"
            fontFamily="var(--font-geist-sans), Geist, system-ui, sans-serif"
            fontWeight="600"
            fontSize="19"
            fill={color}
          >
            E
          </text>
        </g>
      </g>
      <g>
        <g transform="rotate(-10 20 34)">
          <rect
            x="7"
            y="15"
            width="26"
            height="38"
            rx="4"
            fill={inverse}
            stroke={color}
            strokeWidth="3"
          />
          <text
            x="20"
            y="41"
            textAnchor="middle"
            fontFamily="var(--font-geist-sans), Geist, system-ui, sans-serif"
            fontWeight="600"
            fontSize="19"
            fill={color}
          >
            P
          </text>
        </g>
      </g>
    </svg>
  );
}
