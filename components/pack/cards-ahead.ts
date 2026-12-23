import type { MouseEvent } from "react";
import { requestFirstImages } from "@/lib/pack/first-images";

export type SceneComponent = typeof import("./scene").Scene;
let sceneModule: Promise<SceneComponent> | null = null;
/**
 * The WebGL scene's code, fetched once the browser is known to have WebGL2.
 * Loaded by hand rather than through next/dynamic: that goes through
 * React.lazy and Suspense, and React holds a Suspense reveal for up to 300 ms
 * after its fallback, which kept the pack's first frame waiting about 280 ms.
 */
export const loadScene = (): Promise<SceneComponent> =>
  (sceneModule ??= import("./scene").then((m) => m.Scene));
/** three's WebGLRenderer needs WebGL2. */
function detectWebGL2(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

let supported: boolean | undefined;
export const hasWebGL = () => (supported ??= detectWebGL2());

/** Reading time on a page opened directly, before the cards are fetched behind it. */
const CARDS_AHEAD_MS = 2500;
/** How long the visitor's hands are still before the cards are set out behind that page. */
const STILL_MS = 700;
/** And where nothing has moved at all since they were fetched. */
const UNTOUCHED_MS = 8000;
const MOVES = ["pointermove", "pointerdown", "touchmove", "wheel", "scroll", "keydown"];

/**
 * Behind a page opened directly, once it has loaded and been read a little,
 * what the cards need; then the cards themselves (`setOut`), in a pause and
 * never in the way of a scroll or of typing. "Back to the cards" used to start
 * from nothing. Never on a visitor who asked the browser to save data.
 */
export function fetchCardsAhead(setOut?: () => void): () => void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (connection?.saveData) return () => {};
  const whenIdle = (run: () => void) => {
    if (typeof window.requestIdleCallback === "function")
      window.requestIdleCallback(run, { timeout: 2000 });
    else run();
  };
  let timer: ReturnType<typeof setTimeout>;
  let left = false;
  const later = (run: () => void, ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => whenIdle(() => left || run()), ms);
  };
  const moved = () => setOut && later(setOut, STILL_MS);
  const fetchNow = () => {
    if (!hasWebGL()) return;
    requestFirstImages();
    loadScene().then(
      () => {
        if (left || !setOut) return;
        MOVES.forEach((type) => window.addEventListener(type, moved, { passive: true }));
        later(setOut, UNTOUCHED_MS);
      },
      () => {},
    );
  };
  const begin = () => later(fetchNow, CARDS_AHEAD_MS);
  if (document.readyState === "complete") begin();
  else window.addEventListener("load", begin, { once: true });
  return () => {
    left = true;
    clearTimeout(timer);
    window.removeEventListener("load", begin);
    MOVES.forEach((type) => window.removeEventListener(type, moved));
  };
}

/** The page left behind holds this long at most once the stage is there: after that the loader shows. */
const CARRY_MS = 1200;
/** And this long for the stage itself, on a connection that keeps the link waiting. */
const CROSS_MS = 6000;

/**
 * A link inside the app from a page of its own (the kite's two, the 404) to the cards.
 * On a whole page load the root layout reads off the address that the sealed
 * pack is not next; here the link says it, or the pack shows for a moment.
 *
 * The scene needs half a second to draw its first card. The page that leaves
 * holds the place for it: its controls go at once, its picture settles, and it
 * gives way when the cards are there. The page is never empty.
 */
export function towardCards(e: MouseEvent<HTMLElement>) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const root = document.documentElement.dataset;
  root.packSkip = "1";
  const card = /[?&]card=(\w+)/.exec(e.currentTarget.getAttribute("href") ?? "");
  if (card) root.packDeal = card[1];
  else delete root.packDeal;
  const page = e.currentTarget.closest("main");
  if (!page) return;
  const copy = page.cloneNode(true) as HTMLElement;
  const from = [page, ...page.querySelectorAll("*")];
  const to = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
  to.forEach((el) => el.removeAttribute("id"));
  to[from.indexOf(e.currentTarget)].dataset.picked = "";
  // Nothing hovers or presses the copy: the picked print goes on from where it was raised.
  const print = e.currentTarget.querySelector("img");
  if (print) to[from.indexOf(print)].style.translate = getComputedStyle(print).translate;
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("page-carry");
  copy.style.top = `${page.getBoundingClientRect().top}px`;
  document.body.append(copy);
  // The leaves and the kite go on from where they are.
  const twins = copy.getAnimations({ subtree: true });
  const place = (a: Animation, all: Element[]) => {
    const { target, pseudoElement } = a.effect as KeyframeEffect;
    return `${all.indexOf(target!)} ${pseudoElement} ${(a as CSSAnimation).animationName}`;
  };
  const times = new Map(
    page.getAnimations({ subtree: true }).map((a) => [place(a, from), a.currentTime]),
  );
  for (const a of twins) {
    const at = times.get(place(a, to));
    if (at != null) a.currentTime = at;
    // An entrance that is over does not play again.
    else if (!(a as CSSAnimation).animationName.startsWith("page-carry")) a.finish();
  }
  // Two halves held together part again: one card goes back in the pack.
  const whole = copy.querySelector<HTMLElement>('.bay[data-open="true"]');
  if (whole?.offsetWidth) whole.dataset.open = "false";
  let until = performance.now() + CROSS_MS;
  let there = false;
  const wait = () => {
    const stage = document.querySelector<HTMLElement>(".pack-stage");
    if (stage && !there) {
      there = true;
      until = performance.now() + CARRY_MS;
    }
    const { phase } = stage?.dataset ?? {};
    if ((!phase || phase === "loading") && performance.now() < until)
      return requestAnimationFrame(wait);
    copy.dataset.over = "";
    // The kite's print goes round with its card first (CarriedPrint).
    setTimeout(() => copy.remove(), copy.classList.contains("sunset") ? 1600 : 600);
  };
  wait();
}
