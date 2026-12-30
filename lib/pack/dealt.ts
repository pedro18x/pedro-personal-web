import { cards } from "../cards";

/**
 * A visit that skips the pack starts on a card (a shared link) or on the hand
 * (a session that has opened it). The scene takes half a second to draw them.
 * Until then their pictures stand in for them, in the very places the scene
 * will have them: DealtCards has the markup, globals.css the places.
 *
 * `data-pack-skip` keeps the sealed pack's still away, and `data-pack-out` is
 * the same as the page found it (towardCards sets the other). `data-pack-deal` says
 * what comes instead: a card's id, or "hand". Not over the list, which comes
 * back by itself. Before the first paint, in the layout.
 *
 * `data-pack-over`: a page opened from the sealed pack, which its Back leads to.
 */
export const DEALT_JS =
  `try{(function(){var d=document.documentElement.dataset,q=location.search,` +
  `c=/[?&]card=(${cards.map((card) => card.id).join("|")})(&|$)/.exec(q),k=/[?&]return=kite/.test(q);` +
  `if(!c&&!k&&sessionStorage.getItem("pack-opened")!=="1"){` +
  `if(((history.state||{}).packOver||{}).phase==="loading"||sessionStorage.getItem("pack-under")==="pack")d.packOver="1";return}` +
  `d.packSkip=d.packOut="1";if(!k&&!(history.state||{}).packList)d.packDeal=c?c[1]:"hand";` +
  `if(d.packDeal==="hand")document.documentElement.style.setProperty("--front",sessionStorage.getItem("pack-front")||2)` +
  `})()}catch(e){}`;

/** The one card's picture, in the size its place on this screen asks for. */
export const linkedPicture = (n: number) => ({
  src: `/projects/card-${n}@2x.webp`,
  srcSet: `/projects/card-${n}@2x.webp 504w, /projects/card-${n}@3x.webp 880w`,
  sizes: "(max-width: 599px) 84vw, 52vh",
});

/**
 * They come up whole: once every one that shows is decoded, or 6 s after at
 * most (`data-pack-dealt`: "up", then "still"; "over" where the cards take over
 * in between, see takeOver). In the page right after them,
 * so it may use nothing from outside.
 */
export function showDealt() {
  const root = document.documentElement.dataset;
  if (!root.packDeal) return;
  const go = () => {
    if (root.packDealt) return;
    root.packDealt = "up";
    setTimeout(() => {
      root.packDealt = "still";
    }, 640);
  };
  const prints = Array.from(document.querySelectorAll<HTMLImageElement>(".dealt img")).filter(
    (img) => img.offsetParent,
  );
  prints.forEach((img) => {
    img.loading = "eager";
  });
  Promise.all(prints.map((img) => img.decode().catch(() => {}))).then(go);
  setTimeout(go, 6000);
}
export const DEALT_READY_JS = `(${showDealt.toString()})()`;

/**
 * The scene has drawn the cards where their pictures stand (`data-pack-due`,
 * set as it comes up, or a page that carries them here): the pictures go, and
 * the cards set off, together. While they still come up fast that is one
 * frame's work. Nearly up, the light and the shadow would be seen to switch
 * on: the cards come through their pictures instead, which go on up with them.
 */
export function takeOver(rig: { drawn: (() => void) | null }): void {
  const root = document.documentElement.dataset;
  // A page's picture is on its way to one of the pictures (artHome): it lands there first.
  if (root.packArt === "out") return void setTimeout(() => takeOver(rig), 30);
  if (root.packDue && root.packDealt === "up") {
    const picture = Array.from(document.querySelectorAll<HTMLElement>(".dealt")).find(
      (el) => el.offsetHeight,
    );
    const gone = Number(picture?.getAnimations()[0]?.currentTime ?? 0);
    if (gone > DEALT_NEAR_MS) root.packDealt = "over";
  }
  delete root.packDue;
  rig.drawn?.();
  rig.drawn = null;
}

/** sessionStorage can throw with cookies blocked; treat that as "not opened". */
export function readSessionOpened(): boolean {
  try {
    return sessionStorage.getItem("pack-opened") === "1";
  } catch {
    return false;
  }
}
export function writeSessionOpened(): void {
  try {
    sessionStorage.setItem("pack-opened", "1");
  } catch {
    /* no storage: the next visit simply opens the pack again */
  }
}
/** Put away again: a page loaded now starts on the sealed pack. */
export function forgetSessionOpened(): void {
  try {
    sessionStorage.removeItem("pack-opened");
    sessionStorage.removeItem("pack-front");
  } catch {}
}

/** Pause artwork holds for the visit, through a refresh and the pages' own loads. */
export function readArtPaused(): boolean {
  try {
    return sessionStorage.getItem("art-paused") === "1";
  } catch {
    return false;
  }
}
export function keepArtPaused(paused: boolean): void {
  try {
    if (paused) sessionStorage.setItem("art-paused", "1");
    else sessionStorage.removeItem("art-paused");
  } catch {}
}

/** The card in front of a one-card hand, for a page loaded again: the middle one if none is known. */
export function readFront(): number {
  try {
    return Number(sessionStorage.getItem("pack-front") ?? 2);
  } catch {
    return 2;
  }
}
export function writeFront(index: number): void {
  try {
    sessionStorage.setItem("pack-front", `${index}`);
  } catch {}
}
/** And for the pictures that stand in for the hand (`--front` in globals.css). */
export const placeFront = () =>
  document.documentElement.style.setProperty("--front", `${readFront()}`);

/** Their way up is all but done this long into it (ms, of 620). */
const DEALT_NEAR_MS = 200;

/** How they come up (`dealt-in` in globals.css), and the scene goes on with it. */
export const DEALT_EASE = [0.16, 1, 0.3, 1] as const;
