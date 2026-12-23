import { inspectPose, isMobile, packPose, worldPerPx } from "@/lib/pack/layout";
import type { Rig } from "@/lib/pack/rig";
import { CARD, TIMING } from "@/lib/pack/tunables";

/** The first links start appearing here. Ignore taps through the moving hand. */
export const COPY_START = 0.5;
export const RETURN_MS = 550;
const STAGGER = 0.044;
const LAND = 0.75;
/** The cards have settled that far into their rows by here, all five together (scene.tsx). */
const SETTLED = 0.91;
/** The stage's palm shade has given way to the page's by here. */
export const SHADE_OVER = 0.88;

/**
 * One reversible timeline. The cards lead the heading and each row of
 * type by a few frames. Each print is revealed under its
 * own card as they line up. The transparent list leaves the studio untouched.
 */
export function dealList(
  rig: Rig,
  list: HTMLElement,
  canvas: HTMLElement,
  leaving: boolean,
  keyboard: boolean,
  resume: number | null,
  onLeft: () => void,
  picked: number | null,
) {
  const viewport = canvas.getBoundingClientRect();
  const { width, height } = viewport;
  const unit = worldPerPx(viewport);
  const narrow = isMobile(viewport);
  const scroll = window.scrollY;
  const entries = Array.from(list.querySelectorAll<HTMLElement>(".collection-entry"));
  const prints = entries.map((entry) => entry.querySelector<HTMLElement>(".mini-print")!);
  // Read layout once, after the visit's scroll is restored and before any
  // transforms. Keep targets on the camera's zero plane until projection.
  // A card pulled down by a finger sets off for its row from where it was let go.
  const held = picked !== null && !leaving && rig.pulled ? { ...rig.cards[picked] } : null;
  if (held) rig.pulled = null;
  const single = picked === null ? null : { index: picked, pose: held ?? inspectPose(viewport) };
  const targets = prints.map((print, i) => {
    const box = print.getBoundingClientRect();
    const turn = new DOMMatrixReadOnly(getComputedStyle(print).transform);
    return {
      x: (box.left + box.width / 2 - width / 2) * unit,
      y: (height / 2 - box.top - box.height / 2) * unit,
      s: (print.offsetWidth * unit) / CARD.width,
      rz: -Math.atan2(turn.b, turn.a),
      delay: single ? 0 : i * STAGGER,
    };
  });

  const edge = (height / 2 + prints[0].offsetHeight * 0.6) * unit;
  const duration = keyboard ? TIMING.keyboard * 1000 : single ? 500 : leaving ? RETURN_MS : 620;
  const start = (resume ?? (leaving ? 1 : 0)) * duration;
  const animations: Animation[] = [];
  const run = (el: Element, frames: Keyframe[], id = "") => {
    // Only the return holds its final frame (until React drops the list).
    // At rest the scrolling rows need no animated layers.
    const animation = el.animate(frames, { duration, fill: leaving ? "both" : "backwards", id });
    animation.playbackRate = leaving ? -1 : 1;
    animation.currentTime = start;
    animations.push(animation);
    return animation;
  };
  const reveal = (from: number, to: number): Keyframe[] => [
    { opacity: 0, transform: "translateY(10px)" },
    {
      opacity: 0,
      transform: "translateY(10px)",
      offset: from,
      easing: "cubic-bezier(.28,.1,.3,1)",
    },
    { opacity: 1, transform: "none", offset: to },
    { opacity: 1, transform: "none" },
  ];
  const clock = run(
    list,
    [
      { opacity: 0 },
      { opacity: 0, offset: 0.28, easing: "ease-out" },
      { opacity: 1, offset: 0.84 },
      { opacity: 1 },
    ],
    "pack-list-deal",
  );
  run(list.querySelector("header")!, reveal(0.28, 0.68));
  entries.forEach((entry, i) => {
    if (single && single.index !== i) return;
    const delay = targets[i].delay;
    if (!single) run(entry, reveal(COPY_START + delay, 0.82 + delay));
    run(prints[i], [
      { opacity: 0 },
      { opacity: 0, offset: SETTLED },
      { opacity: 1, offset: SETTLED + 0.04 },
      { opacity: 1 },
    ]);
  });
  // Each print comes in under its own card, that lies still by then, and the
  // cards go once it is whole, their contact shadows with them. On return the
  // renderer gets a frame to place the meshes before they show.
  run(canvas, [
    { opacity: 1 },
    { opacity: 1, offset: SETTLED + 0.03 },
    { opacity: 0, offset: 0.985 },
    { opacity: 0 },
  ]);

  // The page's palm comes in as the stage's goes (see Leaves in scene.tsx).
  const palm = list.parentElement?.querySelector(":scope > .palm");
  if (palm) {
    const { opacity } = getComputedStyle(palm);
    run(palm, [{ opacity: 0 }, { opacity, offset: SHADE_OVER }, { opacity }]);
  }

  const progress = () => Number(clock.currentTime) / duration;
  rig.listFlight = {
    targets,
    single,
    progress,
    travel: single ? 0.78 : LAND,
    narrow,
    edge,
    restZ: -0.78 * packPose(viewport).s,
    // A visitor can start scrolling before the last print has settled.
    scrollY: () => (window.scrollY - scroll) * unit,
  };
  clock.onfinish = () => {
    rig.listFlight = null;
    if (leaving) onLeft();
  };
  return () => {
    const at = progress();
    clock.onfinish = null;
    for (const animation of animations) animation.cancel();
    rig.listFlight = null;
    return at;
  };
}
