import { useEffect, useRef, useState } from "react";
import { details } from "@/lib/pack/illustrations";

/**
 * Plays the picture on a card's reverse, for keyboards and screen readers. A
 * pointer presses the picture itself. What it shows is said once it shows it.
 */
export function DetailButton({ id, onPress }: { id: keyof typeof details; onPress: () => void }) {
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <>
      <button
        type="button"
        className="pack-inspect-action pack-pill sr-only focus-visible:not-sr-only"
        onClick={() => {
          onPress();
          clearTimeout(timer.current);
          // Emptied first: a region that keeps its words stays silent.
          setSaid("");
          timer.current = setTimeout(() => setSaid(details[id].shows), 1000);
        }}
      >
        {details[id].label}
      </button>
      <span className="sr-only" role="status">
        {said}
      </span>
    </>
  );
}
