import { cards } from "@/lib/cards";
import { boxToQuad, type Quad } from "@/lib/pack/page-picture";
import type { Rig } from "@/lib/pack/rig";
import { headings } from "@/lib/pack/textures";
import { CARD } from "@/lib/pack/tunables";

/** A line of type: where its baseline starts and how it is set (em, but for the size). */
interface Line {
  x: number;
  y: number;
  size: number;
  spacing: number;
  weight: number;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * Where a card and its page have the same title, it is one word that goes
 * from the one to the other: it sets off as fast as the card comes up, but
 * straight for the page's head, so there is something to read all the way.
 * The card and the page each keep theirs back while it is under way.
 */
export function titleFlight(rig: Rig) {
  let word: HTMLElement | null = null;
  /** The page's own title. */
  let own: HTMLElement | null = null;
  let page: Line | null = null;
  /** The word's box where it left the card, and how far across and up the card has taken it (0..1). */
  let start: Quad | null = null;
  let taken = [0, 0];

  const end = (called = false) => {
    const last = word;
    // Called back on its way, it lets the card's own come up in its place.
    if (called && last)
      last.animate({ opacity: 0 }, { duration: 90, fill: "forwards" }).onfinish = () =>
        last.remove();
    else last?.remove();
    word = start = null;
    taken = [0, 0];
    if (own) {
      own.style.opacity = "";
      for (const a of own.getAnimations()) a.cancel();
    }
    own = null;
    rig.picture.word = false;
  };

  /** The page's title, as long as it says what the card does and is there to see. */
  const find = () => {
    const title = document.querySelector<HTMLElement>(".pack-page h1.paper-title");
    const { index } = rig.picture;
    if (!title || title.textContent !== cards[index].reverseHeading || !headings.has(index))
      return null;
    return title.getBoundingClientRect().bottom > 0 ? title : null;
  };

  const lift = () => {
    const title = find();
    const layer = rig.objects.picture;
    if (!title || !layer) return;
    word = title.cloneNode(true) as HTMLElement;
    word.removeAttribute("tabindex");
    word.style.cssText =
      "position:absolute;left:0;top:0;transform-origin:0 0;white-space:nowrap;will-change:transform";
    const foot = document.createElement("i");
    foot.style.cssText = "display:inline-block;width:0;height:0";
    word.append(foot);
    layer.append(word);
    const { fontSize, letterSpacing, fontWeight } = getComputedStyle(title);
    const size = parseFloat(fontSize);
    page = {
      x: 0,
      y: foot.getBoundingClientRect().bottom - word.getBoundingClientRect().top,
      size,
      spacing: (parseFloat(letterSpacing) || 0) / size,
      weight: +fontWeight,
    };
    foot.remove();
    rig.picture.word = true;
  };

  /** `corners` projects points of the card's own plane on to the screen; `flying`: the picture is still on its way. */
  const frame = (corners: (at: [number, number][]) => Quad, flying: boolean) => {
    const { title, to, as, index } = rig.picture;
    if (to === 0 || as === "front" || (title.v === 1 && !(word && flying))) {
      if (word) end(to === 0);
      return;
    }
    if (!word) lift();
    const card = headings.get(index);
    // The page has not come, or is scrolled past its title: each keeps its own.
    if (!word || !page || !card) {
      title.v = 1;
      return;
    }
    if (!own?.isConnected) own = find();
    if (!own) return;
    // (Not `visibility`: it takes the focus as the page comes in.)
    own.style.opacity = "0";
    // The page's em on the card: one box in both places, its baseline on theirs.
    const em = card.size / page.size;
    const w = page.size * 2;
    const h = page.size;
    const top = card.y - page.y * em;
    const unit = CARD.width / 504;
    const at = (x: number, y: number): [number, number] => [
      (card.x + x * em) * unit - CARD.width / 2,
      CARD.height / 2 - (top + y * em) * unit,
    ];
    const from = corners([at(0, 0), at(w, 0), at(w, h), at(0, h)]);
    const { left, top: y } = own.getBoundingClientRect();
    const there = [left, y, left + w, y, left + w, y + h, left, y + h];
    start ??= from;
    const [across, up] = (taken = taken.map((k, i) => {
      const way = there[i] - start![i] || 1;
      return Math.max(k, 1 - Math.exp(-Math.max(0, (from[i] - start![i]) / way)));
    }));
    const v = lerp(across, 1, title.v);
    const lag = (there[1] - start[1]) * (lerp(up, 1, title.v) - v);
    word.style.letterSpacing = `${lerp(card.spacing, page.spacing, v).toFixed(4)}em`;
    word.style.fontWeight = lerp(card.weight, page.weight, v).toFixed(0);
    word.style.transform = boxToQuad(
      w,
      h,
      start.map((k, i) => lerp(k, there[i], v) + (i % 2 ? lag : 0)) as Quad,
    );
  };

  return { frame, end };
}
