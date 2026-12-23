/**
 * The two foil prints and a small poster for each card.
 * Give the two prints needed for the entrance priority over the card art.
 * The prints come at the canvas's density: the
 * smaller "-m" set serves every canvas drawn at 1.5x or less (phones,
 * 1x desktops), the full set only 2x screens.
 * No three.js here: this runs in the first load.
 */
import { artSrc, cards } from "@/lib/cards";
import { textureDpr } from "./layout";

export interface FirstImages {
  print: HTMLImageElement | null;
  backPrint: HTMLImageElement | null;
  /** The foil never waits on a stalled card illustration. */
  posters: Promise<(HTMLImageElement | null)[]>;
}

/** `older` is the same picture for a browser that cannot read `src` (AVIF, before iOS 16). */
const image = (src: string, priority: "high" | "low", older?: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    // A stalled wrapper or cover request must not hold a card link on the
    // loading fan forever. Use the same print fallback as a failed request.
    const finish = (result: HTMLImageElement | null) => {
      clearTimeout(deadline);
      img.onload = img.onerror = null;
      resolve(result);
    };
    const deadline = setTimeout(() => finish(null), 5000);
    img.onload = () => finish(img);
    img.onerror = () => {
      if (!older) return finish(null);
      img.onerror = () => finish(null);
      img.src = older;
    };
    img.fetchPriority = priority;
    img.src = src;
  });

let pending: Promise<FirstImages> | null = null;

export function requestFirstImages(): Promise<FirstImages> {
  pending ??= (() => {
    const m = textureDpr() <= 1.5 ? "-m" : "";
    const prints = Promise.all([
      image(`/pack-print-front${m}.webp`, "high"),
      image(`/pack-print-back${m}.avif`, "high", `/pack-print-back${m}.webp`),
    ]);
    // On a first visit the wrapper fills the opening shot. Give both sides
    // the available bandwidth. A direct link or returning hand needs the
    // cards immediately, so it keeps all seven requests in parallel.
    // A small one only has to last until the art moves. Where it never does,
    // the still is all there is, so it comes at the larger size.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const covers = () =>
      Promise.all(
        cards.map((c) => image(artSrc(c.artAsset)[m && !still ? "small" : "cover"], "low")),
      );
    const posters = document.documentElement.hasAttribute("data-pack-skip")
      ? covers()
      : prints.then(covers);
    return prints.then(([print, backPrint]) => ({ print, backPrint, posters }));
  })();
  return pending;
}
