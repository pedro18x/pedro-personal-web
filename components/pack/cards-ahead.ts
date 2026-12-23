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

/**
 * Behind a page opened directly, once it has loaded and been read a little,
 * what the cards need: "Back to the cards" used to start from nothing.
 * Never on a visitor who asked the browser to save data.
 */
export function fetchCardsAhead(): () => void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (connection?.saveData) return () => {};
  const fetchNow = () => {
    if (!hasWebGL()) return;
    loadScene().catch(() => {});
    requestFirstImages();
  };
  let timer: ReturnType<typeof setTimeout>;
  const begin = () => {
    timer = setTimeout(() => {
      if (typeof window.requestIdleCallback === "function")
        window.requestIdleCallback(fetchNow, { timeout: 2000 });
      else fetchNow();
    }, CARDS_AHEAD_MS);
  };
  if (document.readyState === "complete") begin();
  else window.addEventListener("load", begin, { once: true });
  return () => {
    clearTimeout(timer);
    window.removeEventListener("load", begin);
  };
}

/** The page left behind holds this long at most: after that the loader shows. */
const CARRY_MS = 1000;

/**
 * A link inside the app from a page of its own (the kite's two) to the cards.
 * On a whole page load the root layout reads off the address that the sealed
 * pack is not next; here the link says it, or the pack shows for a moment.
 *
 * The scene needs half a second to draw its first card. The page that leaves
 * holds the place for it: its controls go at once, its picture settles, and it
 * gives way when the cards are there. The page is never empty.
 */
export function towardCards(e: MouseEvent<HTMLElement>) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  document.documentElement.dataset.packSkip = "1";
  const page = e.currentTarget.closest("main");
  if (!page) return;
  const copy = page.cloneNode(true) as HTMLElement;
  const from = [page, ...page.querySelectorAll("*")];
  const to = [copy, ...copy.querySelectorAll("*")];
  to.forEach((el) => el.removeAttribute("id"));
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
  }
  const since = performance.now();
  const wait = () => {
    const { phase } = document.querySelector<HTMLElement>(".pack-stage")?.dataset ?? {};
    if ((!phase || phase === "loading") && performance.now() - since < CARRY_MS)
      return requestAnimationFrame(wait);
    copy.dataset.over = "";
    setTimeout(() => copy.remove(), 400);
  };
  wait();
}
