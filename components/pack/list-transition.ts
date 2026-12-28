import { inspectPose, isMobile, packPose, worldPerPx } from "@/lib/pack/layout";
import type { Rig } from "@/lib/pack/rig";
import { CAMERA, CARD, TIMING, UNSEEN } from "@/lib/pack/tunables";

/** The first links start appearing here. Ignore taps through the moving hand. */
export const COPY_START = 0.5;
export const RETURN_MS = 550;
const STAGGER = 0.044;
const LAND = 0.75;
/**
 * Each print rides under its own card for the last of the way, whole from
 * UNDER, and the cards fade off them between there and OFF. The change of
 * print is spent on the move: nothing changes once they lie still.
 */
const UNDER = 0.72;
const OFF = 0.92;
/** The way back sets off from here: played backwards, the end is only stillness. */
export const AWAY = 0.86;
/** Sent back half way, the cards slow down and turn round in this time (ms). */
const ROUND = 140;

/**
 * One reversible timeline. The cards lead the heading and each row of
 * type by a few frames. The transparent list leaves the studio untouched.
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
  const start = (leaving ? Math.min(resume ?? 1, AWAY) : (resume ?? 0)) * duration;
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
    { opacity: UNSEEN, transform: "translateY(10px)" },
    {
      opacity: UNSEEN,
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
      { opacity: UNSEEN },
      { opacity: UNSEEN, offset: 0.28, easing: "ease-out" },
      { opacity: 1, offset: UNDER },
      { opacity: 1 },
    ],
    "pack-list-deal",
  );
  run(list.querySelector("header")!, reveal(0.28, 0.68));
  entries.forEach((entry, i) => {
    if (single && single.index !== i) return;
    const delay = targets[i].delay;
    if (!single)
      for (const words of entry.children)
        if (!words.contains(prints[i])) run(words, reveal(COPY_START + delay, 0.82 + delay));
    run(prints[i], [
      { opacity: UNSEEN },
      { opacity: UNSEEN, offset: UNDER - 0.1 },
      { opacity: 1, offset: UNDER },
      { opacity: 1 },
    ]);
  });
  // The cards' own shadows go with them. On the way back nothing of them shows
  // until the renderer has laid them on their rows: what it drew last is the
  // whole hand, from before the list.
  const back = leaving && start >= AWAY * duration;
  const stage = run(canvas, [
    { opacity: 1 },
    { opacity: 1, offset: UNDER },
    { opacity: 0, offset: back ? AWAY : OFF },
    { opacity: 0 },
  ]);
  if (back) stage.pause();
  let steering = 0;
  if (resume !== null && start > ROUND / 2 && start < AWAY * duration) {
    const [way, since] = [leaving ? -1 : 1, performance.now()];
    const steer = () => {
      const t = Math.min(1, (performance.now() - since) / ROUND);
      for (const animation of animations) animation.playbackRate = way * (2 * t - 1) || 0.01;
      if (t < 1) steering = requestAnimationFrame(steer);
    };
    steer();
  }

  const progress = () => Number(clock.currentTime) / duration;
  // A visitor can start scrolling before the last print has settled. On the
  // way back there is nothing to scroll, but Safari on a phone still names
  // the list's old place for a few frames.
  const scrollY = () => (leaving ? 0 : (window.scrollY - scroll) * unit);
  const down = () => {
    rig.listFlight = null;
    for (const print of prints) print.style.transform = "";
  };
  rig.listFlight = {
    targets,
    single,
    progress,
    travel: single ? 0.78 : LAND,
    narrow,
    edge,
    restZ: -0.78 * packPose(viewport).s,
    scrollY,
    follow(i, at, scale, turn) {
      if (back && stage.playState === "paused") {
        stage.currentTime = clock.currentTime;
        stage.play();
      }
      if ((single && single.index !== i) || progress() < UNDER - 0.12) return;
      const near = 1 / (1 - at.z / CAMERA.distance);
      const to = targets[i];
      const x = (at.x * near - to.x) / unit;
      const y = (to.y + scrollY() - at.y * near) / unit;
      prints[i].style.transform =
        `translate(${x}px, ${y}px) rotate(${-turn}rad) scale(${(scale * near) / to.s})`;
    },
  };
  clock.onfinish = () => {
    down();
    if (leaving) onLeft();
  };
  return () => {
    const at = progress();
    cancelAnimationFrame(steering);
    clock.onfinish = null;
    for (const animation of animations) animation.cancel();
    down();
    return at;
  };
}
