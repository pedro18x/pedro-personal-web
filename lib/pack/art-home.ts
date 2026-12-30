import { cards } from "../cards";
import { PAGE_PICTURE } from "./page-picture";
import type { DetailRoute } from "./routes";
import { indexForRoute } from "./state";

/**
 * A page that was loaded by itself goes back to the cards by a page load, and
 * its picture flies home all the same. The page leaves word of where the
 * picture is (giveArt in components/pack/page-stain.ts). The page of the cards
 * has it there in its first frame, takes it to its card among the still ones
 * (DealtCards), and only then do the scene's own cards take over (takeOver).
 */
const KEPT = "page-art";
export interface KeptArt {
  route: DetailRoute;
  src: string;
  left: number;
  top: number;
  width: number;
  at: number;
}
export function keepArt(art: Omit<KeptArt, "at">): void {
  try {
    sessionStorage.setItem(KEPT, JSON.stringify({ ...art, at: Date.now() }));
  } catch {
    /* no storage: the cards come up without it */
  }
}

/** Where the front of its card lies on each page's picture (PagePicture.front). */
const place = (route: DetailRoute) => {
  const { width, height, front } = PAGE_PICTURE[route];
  const { x, y, w, h } = front;
  return { card: cards[indexForRoute(route)].id, width, height, x, y, w, h };
};
type Places = Record<DetailRoute, ReturnType<typeof place>>;

/** Older than this, the word was for a page that never came (ms). */
const FRESH = 10_000;
/** As long as over the stage (PAGE_TRIP.front.back). */
const HOME = 760;

/**
 * In the page right after the cards, so it may use nothing from outside. The
 * page before is still seen as it falls away, so the picture sets off with
 * that move (`pagereveal`), or at once in a browser that swaps the two.
 */
function artHome(places: Places, key: string, fresh: number, ms: number) {
  const root = document.documentElement;
  let moves: Animation[] = [];
  const go = () => {
    moves.forEach((move) => move.play());
    moves = [];
  };
  const set = () => {
    let kept: KeptArt | null = null;
    try {
      kept = JSON.parse(sessionStorage.getItem(key) ?? "null");
      sessionStorage.removeItem(key);
    } catch {}
    const art = document.querySelector<HTMLElement>(".dealt-art");
    if (!kept || !art || Date.now() - kept.at > fresh) return;
    const { card, width, height, x, y, w, h } = places[kept.route];
    const on = Array.from(
      document.querySelectorAll<HTMLElement>(`.dealt[data-card="${card}"]`),
    ).find((el) => el.offsetHeight && getComputedStyle(el).visibility !== "hidden");
    if (!on) return;
    on.dataset.lands = "";
    root.dataset.packArt = "out";
    const { left, top, width: across, height: down } = on.getBoundingClientRect();
    const own = getComputedStyle(on);
    const [wide, tall] = [parseFloat(own.width), parseFloat(own.height)];
    const middle = [left + across / 2, top + down / 2];
    Object.assign(art.style, {
      left: `${middle[0] - wide / 2}px`,
      top: `${middle[1] - tall / 2}px`,
      width: `${wide}px`,
      height: `${tall}px`,
    });
    const [print, picture] = Array.from(art.querySelectorAll("img"));
    const front = on.querySelector("img")!;
    print.src = front.currentSrc || front.src;
    picture.src = kept.src;
    const [shade, topEdge, sideEdge] = Array.from(art.children) as HTMLElement[];
    const footEdge = topEdge.children[0];
    Object.assign(sideEdge.style, {
      left: `${(-100 * x) / w}%`,
      top: `${(-100 * y) / h}%`,
      width: `${(100 * width) / w}%`,
      height: `${(100 * height) / h}%`,
    });
    const px = kept.width / width;
    const by = [kept.left + (x + w / 2) * px - middle[0], kept.top + (y + h / 2) * px - middle[1]];
    const turn = own.rotate === "none" ? "0deg" : own.rotate;
    const timing = { duration: ms, fill: "both" as const };
    // How far the card's print reaches past the picture, and the picture past the card.
    const past = (part: number, of: number) => Math.max(0, part) / of;
    const over = { x: past(x + w - width, w), top: past(-y, h), foot: past(y + h - height, h) };
    const side = past(x, width);
    const at = (dx: number, dy = 0) => `translate(${100 * dx}%,${100 * dy}%)`;
    /** Keeps one place until one moment, and is in its other one by a later one. */
    const slide = (el: Element, from: string, to: string, begins: number, ends: number) =>
      el.animate(
        [
          { transform: from },
          { transform: from, offset: begins, easing: "ease-in-out" },
          { transform: to, offset: ends },
          { transform: to },
        ],
        timing,
      );
    moves = [
      art.animate(
        [
          { transform: `translate(${by[0]}px,${by[1]}px) rotate(0deg) scale(${(w * px) / wide})` },
          { transform: `translate(0px,0px) rotate(${turn}) scale(1)` },
        ],
        { ...timing, easing: "cubic-bezier(0.36,0.1,0.4,1)" },
      ),
      art.animate(
        [{ scale: 1, easing: "ease-in-out" }, { scale: 1.1, easing: "ease-in-out" }, { scale: 1 }],
        timing,
      ),
      // One picture all the way, as over the stage: its side closes in to the
      // card's, the print comes up inside it, and then it opens to all of the card.
      // An edge that moves is a box that slides over what it holds, which slides
      // back by as much: those run smooth while the scene loads, a clip does not.
      slide(sideEdge, at(0), at(side), 0.06, 0.46),
      slide(picture, at(0), at(-side), 0.06, 0.46),
      sideEdge.animate({ opacity: [1, 1, 0, 0], offset: [0, 0.46, 0.7, 1] }, timing),
      slide(topEdge, at(0, over.top), at(0), 0.46, 0.9),
      slide(footEdge, at(-over.x, -over.top - over.foot), at(0), 0.46, 0.9),
      slide(print, at(over.x, over.foot), at(0), 0.46, 0.9),
      topEdge.animate({ opacity: [0, 0, 1, 1], offset: [0, 0.2, 0.46, 1] }, timing),
      shade.animate({ opacity: [0, 0, 1, 1], offset: [0, 0.6, 0.95, 1] }, timing),
    ];
    moves.forEach((move) => move.pause());
    moves[0].onfinish = () => {
      root.dataset.packArt = "home";
    };
    // Should nothing ever say that the page is up.
    setTimeout(go, 500);
  };
  set();
  addEventListener("pagereveal", (e) => {
    // A page the browser had kept, put back as it was.
    if (!moves.length) set();
    const turn = (e as Event & { viewTransition?: { ready: Promise<void> } }).viewTransition;
    if (turn) turn.ready.then(go, go);
    else go();
  });
  if (!("onpagereveal" in window)) requestAnimationFrame(() => requestAnimationFrame(go));
}
export const ART_HOME_JS = `(${artHome.toString()})(${JSON.stringify({
  "/work": place("/work"),
  "/contact": place("/contact"),
} satisfies Places)},"${KEPT}",${FRESH},${HOME})`;
