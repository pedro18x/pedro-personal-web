/** A check drawn stroke by stroke (stroke-dashoffset); see .check-draw in globals.css. */
export function CheckDraw() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="check-draw size-4"
      aria-hidden="true"
    >
      <path d="M4.5 12.5l5 5 10.5-11.5" pathLength={1} />
    </svg>
  );
}
