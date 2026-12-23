/**
 * The two foil prints and a small poster for each card.
 * Give the two prints needed for the entrance priority over the card art.
 * The prints come at the canvas's density: the
 * smaller "-m" set serves every canvas drawn at 1.5x or less (phones,
 * 1x desktops), the full set only 2x screens.
 * No three.js here: this runs in the first load.
 */
import { artSrc, cards, reverseScene } from "@/lib/cards";
import { loadFonts } from "./fonts";
import { portraitCoast, textureDpr } from "./layout";
import { refreshPeriod } from "./refresh";

type Picture = HTMLImageElement | null;

export interface FirstImages {
  print: Picture;
  backPrint: Picture;
  /** Front and back, whenever they do come: `print` and `backPrint` can have been given up on. */
  wrapper: Promise<[Picture, Picture]>;
  /** The foil never waits on a stalled card illustration. */
  posters: Promise<Picture[]>;
}

/** A stalled request must not hold a card link on the loading fan forever: past this it counts as failed. */
const GIVE_UP_MS = 5000;
/**
 * The sealed pack is its print, and its still keeps moving while that comes:
 * on a slow line it is worth waiting for.
 */
const WRAPPER_MS = 60_000;

/** `older` is the same picture for a browser that cannot read `src` (AVIF, before iOS 16). */
const image = (src: string, priority: "high" | "low" | "auto", older?: string) =>
  new Promise<Picture>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (!older) return resolve(null);
      img.onerror = () => resolve(null);
      img.src = older;
    };
    img.fetchPriority = priority;
    img.src = src;
  });

const within = (ms: number, picture: Promise<Picture>) =>
  new Promise<Picture>((resolve) => {
    const deadline = setTimeout(() => resolve(null), ms);
    void picture.then((img) => {
      clearTimeout(deadline);
      resolve(img);
    });
  });

/** Pictures asked for before the scene that lays them down is there. */
const ahead = new Map<string, Promise<Picture>>();
const fetchAhead = (src: string) => {
  if (!ahead.has(src)) ahead.set(src, image(src, "low"));
};
/** A picture for the scene: the one already on its way, or a request of its own. */
export function picture(src: string): Promise<Picture> {
  const coming = ahead.get(src);
  ahead.delete(src);
  return coming ?? image(src, "auto");
}

const small = () => (textureDpr() <= 1.5 ? "-m" : "");
/** The illustration on a card's reverse. */
export const reversePicture = (card: (typeof cards)[number]) =>
  `${reverseScene(card)}${small()}.webp`;
/** The open picture's print cut for this window. */
export const coastPicture = (tall: boolean) => `/art/coast-${tall ? "tall" : "wide"}`;

/** All that the first cards on the stage wait for, on a page that leads to them. */
export function requestCards(id: string | null): void {
  void requestFirstImages();
  void loadFonts();
  void refreshPeriod();
  const card = cards.find((c) => c.id === id);
  if (card) fetchAhead(reversePicture(card));
  const coast = coastPicture(portraitCoast({ width: innerWidth, height: innerHeight }));
  [`${coast}.webp`, `${coast}-wind.webp`, "/art/depth.webp", "/backs/kite.webp"].forEach(
    fetchAhead,
  );
}

let pending: Promise<FirstImages> | null = null;

export function requestFirstImages(): Promise<FirstImages> {
  pending ??= (() => {
    const m = small();
    const dealt = document.documentElement.hasAttribute("data-pack-skip");
    const patience = !dealt && document.querySelector(".pack-poster") ? WRAPPER_MS : GIVE_UP_MS;
    const front = image(
      `/pack-print-front${m}.webp`,
      "high",
      `/pack-print-front${m ? "" : "-m"}.webp`,
    );
    const back = image(`/pack-print-back${m}.avif`, "high", `/pack-print-back${m}.webp`);
    const wrapper = Promise.all([front, back]);
    const prints = Promise.all([within(patience, front), within(patience, back)]);
    // On a first visit the wrapper fills the opening shot. Give both sides
    // the available bandwidth. A direct link or returning hand needs the
    // cards immediately, so it keeps all seven requests in parallel.
    // A small one only has to last until the art moves. Where it never does,
    // the still is all there is, so it comes at the larger size.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const covers = () =>
      Promise.all(
        cards.map((c) =>
          within(GIVE_UP_MS, image(artSrc(c.artAsset)[m && !still ? "small" : "cover"], "low")),
        ),
      );
    const posters = dealt ? covers() : prints.then(covers);
    // A linked card opens on its reverse.
    const linked = cards.find((c) => c.id === document.documentElement.dataset.packDeal);
    if (linked) fetchAhead(reversePicture(linked));
    return prints.then(([print, backPrint]) => ({ print, backPrint, wrapper, posters }));
  })();
  return pending;
}
