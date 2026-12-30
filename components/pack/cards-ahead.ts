import { useRouter } from "next/navigation";
import { useEffect, type MouseEvent } from "react";
import { linkedPicture, placeFront, readSessionOpened } from "@/lib/pack/dealt";
import { requestCards, requestFirstImages } from "@/lib/pack/first-images";
import { packPose, worldPerPx } from "@/lib/pack/layout";
import { playHit, unlockSound } from "@/lib/pack/sound";
import { BACK_RATE, MIX } from "@/lib/pack/sound-levels";
import { PACK } from "@/lib/pack/tunables";

export type SceneComponent = typeof import("./scene").Scene;
let sceneModule: Promise<SceneComponent> | null = null;
/**
 * The WebGL scene's code, fetched once the browser is known to have WebGL2.
 * An attempt that failed (behind a page, on a line that dropped) is forgotten,
 * so the way to the cards asks again.
 * Loaded by hand rather than through next/dynamic: that goes through
 * React.lazy and Suspense, and React holds a Suspense reveal for up to 300 ms
 * after its fallback, which kept the pack's first frame waiting about 280 ms.
 */
export const loadScene = (): Promise<SceneComponent> =>
  (sceneModule ??= import("./scene")
    .then((m) => m.Scene)
    .catch((error) => {
      sceneModule = null;
      throw error;
    }));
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
/** The same where the page was loaded again, and leads back to the cards it was opened from. */
export const AGAIN_MS = 300;
/** How long the visitor's hands are still before the cards are set out behind that page. */
const STILL_MS = 700;
/** And where nothing has moved at all since they were fetched. */
const UNTOUCHED_MS = 3000;
const MOVES = ["pointermove", "pointerdown", "touchmove", "wheel", "scroll", "keydown"];

/**
 * Behind a page opened directly, once it has loaded and been read a little,
 * what the cards need; then the cards themselves (`setOut`), in a pause and
 * never in the way of a scroll or of typing. "Back to the cards" used to start
 * from nothing. Never on a visitor who asked the browser to save data.
 * Before all that, as soon as the page is whole, the picture of the card its
 * Back leads to (`back`, by number): pressed too early for the rest, that way
 * is a page load, and the picture is the first thing there.
 */
export function fetchCardsAhead(
  setOut?: () => void,
  also?: () => void,
  reading = CARDS_AHEAD_MS,
  back?: number,
): () => void {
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
    also?.();
    loadScene().then(
      () => {
        if (left || !setOut) return;
        MOVES.forEach((type) => window.addEventListener(type, moved, { passive: true }));
        later(setOut, reading < CARDS_AHEAD_MS ? STILL_MS : UNTOUCHED_MS);
      },
      () => {},
    );
  };
  const begin = () => {
    if (back) {
      const { src, srcSet, sizes } = linkedPicture(back);
      Object.assign(new Image(), { fetchPriority: "low", sizes, srcset: srcSet, src });
    }
    later(fetchNow, reading);
  };
  if (document.readyState === "complete") begin();
  else window.addEventListener("load", begin, { once: true });
  return () => {
    left = true;
    clearTimeout(timer);
    window.removeEventListener("load", begin);
    MOVES.forEach((type) => window.removeEventListener(type, moved));
  };
}

/**
 * The same behind a page of its own (the kite's two, the 404) whose links lead
 * to the cards through the app: the stage itself as well, and what the card
 * under `href` shows. A hand on its way to such a link has them fetched at once.
 * `reading` is the time left to read the page first (ms), where not the usual.
 */
export function useCardsAhead(href: string | null, reading?: number): void {
  const router = useRouter();
  useEffect(() => {
    if (href === null || !hasWebGL()) return;
    const fetchFor = (to: string) => {
      const [, name, value] = /[?&](card|return)=(\w+)/.exec(to) ?? [];
      void loadScene().catch(() => {});
      requestCards(name === "return" ? "interests" : (value ?? null));
      router.prefetch(to);
    };
    const reach = (e: Event) => {
      const to = (e.target as Element)
        .closest?.('a[href="/"], a[href^="/?"]')
        ?.getAttribute("href");
      if (to) fetchFor(to);
    };
    const ways = ["pointerover", "pointerdown", "focusin"];
    ways.forEach((type) => window.addEventListener(type, reach));
    const stop = fetchCardsAhead(undefined, () => fetchFor(href), reading);
    return () => {
      stop();
      ways.forEach((type) => window.removeEventListener(type, reach));
    };
  }, [href, reading, router]);
}

/** The still of the pack is this much taller than the pack drawn in it. */
const STILL_ROOM = 1.3;

/** Where the 404's pack goes: where the stage has it at rest. */
function towardStage(page: HTMLElement, copy: HTMLElement) {
  const still = page.querySelector(".lost-pouch")!.getBoundingClientRect();
  const { top, width, height } = page.getBoundingClientRect();
  const vp = { width, height };
  const [rest, wpp] = [packPose(vp), worldPerPx(vp)];
  const rise = height / 2 - rest.y / wpp - (still.top - top + still.height / 2);
  copy.style.setProperty("--rise", `${rise}px`);
  copy.style.setProperty("--grow", `${(rest.s * PACK.height * STILL_ROOM) / wpp / still.height}`);
  copy.dataset.home = "";
}

/**
 * One id is enough on a page, so the copy has none; but its drawings are put
 * together by theirs, and have names of their own. They went blank with the
 * page they were copied from.
 */
function renameIds(all: Element[]) {
  const parts = new Set(all.filter((el) => el.closest("svg")).map((el) => el.id));
  parts.delete("");
  for (const el of all) {
    if (!el.closest("svg")) el.removeAttribute("id");
    else
      for (const { name, value } of [...el.attributes]) {
        const own = (id: string) => (parts.has(id) ? `${id}-carried` : id);
        const now =
          name === "id" ? own(value) : value.replace(/#([\w-]+)/g, (_, id) => "#" + own(id));
        if (now !== value) el.setAttribute(name, now);
      }
  }
}

/** The page left behind holds this long at most for the stage: after that the loader shows. */
const CARRY_MS = 12_000;

/**
 * A link inside the app from a page of its own (the kite's two, the 404) to the cards.
 * On a whole page load the root layout reads off the address that the sealed
 * pack is not next; here the link says it, or the pack shows for a moment.
 *
 * The scene needs a third of a second to draw its first card, and a slow phone
 * a whole one. The page that leaves holds the place for it: its controls go at
 * once, its picture is picked up, and it gives way when the cards are there.
 * The page is never empty.
 *
 * From the 404 to the pack itself, still sealed ("/"), the page is that move:
 * the cards slide back in and the pack goes to its place on the stage.
 */
export function towardCards(e: MouseEvent<HTMLElement>) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const root = document.documentElement.dataset;
  root.packSkip = "1";
  const href = e.currentTarget.getAttribute("href") ?? "";
  const card = /[?&]card=(\w+)/.exec(href);
  const opened = readSessionOpened();
  if (card) root.packDeal = card[1];
  else if (href === "/" && opened) {
    root.packDeal = "hand";
    placeFront();
  } else delete root.packDeal;
  const page = e.currentTarget.closest("main");
  if (!page) return;
  // A card out of the pack, all of them, all of them back in, or a sheet put away.
  unlockSound();
  if (!page.classList.contains("lost")) playHit(MIX.collapse);
  else if (card) playHit(MIX.pick);
  else playHit(opened ? MIX.rise : { ...MIX.rise, rate: BACK_RATE });
  // A second press on the link, before the router has moved: one copy is enough.
  document.querySelectorAll(".page-carry").forEach((el) => el.remove());
  const copy = page.cloneNode(true) as HTMLElement;
  const from = [page, ...page.querySelectorAll("*")];
  const to = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
  renameIds(to);
  to[from.indexOf(e.currentTarget)].dataset.picked = "";
  // Nothing hovers or presses the copy: the picked print goes on from where it was raised.
  const print = e.currentTarget.querySelector("img");
  if (print) to[from.indexOf(print)].style.translate = getComputedStyle(print).translate;
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("page-carry");
  copy.style.top = `${page.getBoundingClientRect().top}px`;
  if (href === "/" && !opened) towardStage(page, copy);
  // Into the hand all five start out of the pack.
  else if (href === "/")
    copy.querySelectorAll<HTMLElement>(".lost-card").forEach((el) => (el.dataset.picked = ""));
  // Two halves held together part again: one card goes back in the pack. The
  // copy is laid out parted, and its move is transforms only: on a phone the
  // stage starts under it and holds up everything else.
  const whole = copy.querySelector<HTMLElement>('.bay[data-open="true"]');
  if (whole) {
    whole.dataset.open = "false";
    whole.dataset.parting = "";
  }
  document.body.append(copy);
  if (whole) {
    const [was, is] = [page, copy].map((el) => el.querySelector<HTMLElement>(".diptych")!);
    whole.style.setProperty("--was", `${was.offsetWidth / is.offsetWidth}`);
  }
  // The kite goes on from where it is.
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
  const move = twins.find((a) => (a as CSSAnimation).animationName === "page-carry-home");
  const until = performance.now() + CARRY_MS;
  let reached = false;
  const wait = () => {
    if (!copy.isConnected) return;
    const stage = document.querySelector<HTMLElement>(".pack-stage");
    // The browser's Back while the cards were loading: the page itself is there again.
    if (reached && !stage) return copy.remove();
    reached ||= !!stage;
    const { phase } = stage?.dataset ?? {};
    // Set out by the choreographer, and one frame on from there drawn.
    const early = phase !== "fallback" && !("laid" in copy.dataset);
    // Pressed on its way already, the pack tears: the real one then.
    const moving = phase === "sealed" && move?.playState === "running";
    if ((early || moving) && performance.now() < until) return requestAnimationFrame(wait);
    requestAnimationFrame(() => {
      copy.dataset.over = "";
      // The kite's print goes round with its card first (CarriedPrint).
      setTimeout(() => copy.remove(), early ? 280 : copy.classList.contains("sunset") ? 1600 : 600);
    });
  };
  wait();
}
