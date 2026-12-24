"use client";
/**
 * The sound toggle: a speaker, its waves drawn while sound is on and a
 * stroke across it while off; the two cross-fade (see .pack-sound in the CSS).
 * Which one shows is html[data-muted], known before the first paint: a page
 * loaded with the sound off never shows it on.
 */
/** The sound switch: the same on the stage, the pages and the list. */
export function SoundToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label="Sound"
      title={on ? "Mute sound" : "Enable sound"}
      aria-pressed={on}
      // -mr: the 44 px target's icon lines up with the column's edge, like the mark.
      className="pack-sound pointer-events-auto press -mr-[13px] flex min-h-[44px] min-w-[44px] items-center justify-center text-[#6a6e69]"
      onClick={onToggle}
    >
      <SoundIcon />
    </button>
  );
}

function SoundIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.75 7h2.5l3.5-3v10l-3.5-3h-2.5a.75.75 0 0 1-.75-.75v-2.5A.75.75 0 0 1 2.75 7Z" />
      <g className="pack-sound-waves">
        <path d="M11.5 6.5a3.5 3.5 0 0 1 0 5" />
        <path d="M13.5 4.5a6.4 6.4 0 0 1 0 9" />
      </g>
      <path className="pack-sound-off" d="M11.75 6.75l4 4.5m0-4.5-4 4.5" />
    </svg>
  );
}
