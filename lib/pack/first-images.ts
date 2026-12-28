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
import { PAGE_PICTURE } from "./page-picture";
import { refreshPeriod } from "./refresh";

type Picture = HTMLImageElement | null;

export interface FirstImages {
  print: Picture;
  backPrint: Picture;
  /** Front and back, whenever they do come: `print` and `backPrint` can have been given up on. */
  wrapper: Promise<[Picture, Picture]>;
  /** One a card. The foil never waits on a stalled card illustration. */
  posters: Promise<Picture>[];
  /** The same, whenever they do come: `posters` can have been given up on. */
  late: Promise<Picture>[];
  /** The card a link opens, which comes before all others; -1 where there is none. */
  linked: number;
}

/** A stalled request must not hold a card link on the loading fan forever: past this it counts as failed. */
const GIVE_UP_MS = 5000;
/**
 * The sealed pack is its print, and its still keeps moving while that comes:
 * on a slow line it is worth waiting for.
 */
const WRAPPER_MS = 60_000;

/** The fronts wait this long for the open picture's print. */
const COAST_MS = 2500;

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

/** Pictures the first cards do not wait for, on their way: each by its address. */
const coming = new Map<string, { img: HTMLImageElement; here: Promise<Picture> }>();
/** The open card's reverse while it is on its way, with the line to itself. */
let openReverse: Promise<void> | null = null;
const laterImage = (src: string, priority: "high" | "low" | "auto") => {
  const img = new Image();
  const here = new Promise<Picture>((resolve) => {
    const done = (picture: Picture) => {
      coming.delete(src);
      resolve(picture);
    };
    img.onload = () => done(img);
    img.onerror = () => done(null);
  });
  img.fetchPriority = priority;
  coming.set(src, { img, here });
  if (!openReverse || priority === "high") img.src = src;
  return here;
};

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
const fetchAhead = (src: string, priority: "high" | "low" = "low") => {
  const asked = ahead.get(src) ?? laterImage(src, priority);
  ahead.set(src, asked);
  // One that failed is asked for again by whoever needs it next.
  void asked.then((img) => {
    if (!img && ahead.get(src) === asked) ahead.delete(src);
  });
  return asked;
};
/** A picture for the scene: the one already on its way, or a request of its own. */
export function picture(src: string, priority: "high" | "auto" = "auto"): Promise<Picture> {
  const asked = ahead.get(src);
  ahead.delete(src);
  return asked ?? laterImage(src, priority);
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
  [`${coast}.webp`, `${coast}-wind.webp`, "/art/depth.webp", "/backs/kite.webp"].forEach((src) =>
    fetchAhead(src),
  );
}

const sparing = () =>
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/**
 * While the pack is still sealed and the line is free: the two small pictures
 * the top bar's pages open on, one press away from here. Then the first
 * card's reverse, the one most visitors turn over first. Laid down where it
 * always was, once the hand is still (Scene, `prepare`).
 */
export async function fetchAheadOfHand(): Promise<void> {
  if (sparing()) return;
  await Promise.all(
    [PAGE_PICTURE["/work"], PAGE_PICTURE["/contact"]].map(({ src }) => fetchAhead(src)),
  );
  await fetchAhead(reversePicture(cards[0]));
}

let reverses: Promise<unknown> = Promise.resolve();
/** The reverse in front of the visitor, or the next one to be. */
export function reverseAsked(coming: Promise<unknown>): void {
  reverses = Promise.all([reverses, coming]);
}
/** The next card's reverse comes right behind the open one's. Resolves once it is here. */
export async function fetchReverse(card: (typeof cards)[number]): Promise<void> {
  if (sparing()) return;
  const own = fetchAhead(reversePicture(card));
  reverseAsked(own);
  await within(GIVE_UP_MS, own);
}
/** For what only a press on a card needs: it never shares the line with a reverse. */
export async function afterReverses(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await reverses;
}

/**
 * A card is picked up and its reverse is not here yet: it is a press away from
 * being read, so it goes before everything that is only for later. What is
 * already on its way lets go of the line, and is asked for again after it.
 */
export function reverseFirst(card: (typeof cards)[number]): void {
  const src = reversePicture(card);
  const own = coming.get(src);
  if (!own) return;
  if (!own.img.hasAttribute("src")) own.img.src = src;
  for (const [other, { img }] of coming) if (other !== src) img.removeAttribute("src");
  const mine: Promise<void> = within(GIVE_UP_MS, own.here).then(() => {
    // Another card was picked up meanwhile: that one's has the line now.
    if (openReverse !== mine) return;
    openReverse = null;
    for (const [other, { img }] of coming) if (!img.hasAttribute("src")) img.src = other;
  });
  openReverse = mine;
}
/** Resolves once the open card's reverse is here: at once, where it was already. */
export const afterOpenReverse = (): Promise<void> => openReverse ?? Promise.resolve();

let pending: Promise<FirstImages> | null = null;

export function requestFirstImages(): Promise<FirstImages> {
  pending ??= (() => {
    const m = small();
    const root = document.documentElement;
    const dealt = root.hasAttribute("data-pack-skip");
    const patience = !dealt && document.querySelector(".pack-poster") ? WRAPPER_MS : GIVE_UP_MS;
    const prints = (priority: "high" | "low") =>
      [
        image(`/pack-print-front${m}.webp`, priority, `/pack-print-front${m ? "" : "-m"}.webp`),
        image(`/pack-print-back${m}.avif`, priority, `/pack-print-back${m}.webp`),
      ] as const;
    // On a first visit the wrapper fills the opening shot. Give both sides
    // the available bandwidth.
    // A small one only has to last until the art moves. Where it never does,
    // the still is all there is, so it comes at the larger size.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const late: Promise<Picture>[] = [];
    const cover = (c: (typeof cards)[number]) => {
      const whole = image(artSrc(c.artAsset)[m && !still ? "small" : "cover"], "low");
      late[cards.indexOf(c)] = whole;
      return within(GIVE_UP_MS, whole);
    };
    const linked = cards.findIndex((c) => c.id === root.dataset.packDeal);
    if (dealt && root.dataset.packDeal) {
      // A visit that starts on a card, or on the hand, shows no pack: its prints
      // come last. A linked card opens on its reverse: that and its own front
      // have the line to themselves, and the other four follow.
      const own = cards[linked];
      const reverse = own && fetchAhead(reversePicture(own), "high");
      const front = own && cover(own);
      const first = Promise.all([reverse && within(GIVE_UP_MS, reverse), front]);
      const posters = cards.map((c) => (c === own ? front : first.then(() => cover(c))));
      const wrapper = Promise.all(posters).then(() => Promise.all(prints("low")));
      return Promise.resolve({ print: null, backPrint: null, wrapper, posters, late, linked });
    }
    const [front, back] = prints("high");
    const wrapper = Promise.all([front, back]);
    const both = Promise.all([within(patience, front), within(patience, back)]);
    // Out of a torn pack the cards come as one picture, before any of them is
    // looked at: that print is next, on its own, and the five fronts follow.
    const coast = async () => {
      await both;
      const name = coastPicture(portraitCoast({ width: innerWidth, height: innerHeight }));
      await within(COAST_MS, fetchAhead(`${name}.webp`, "high"));
    };
    const turn = dealt ? null : coast();
    const posters = cards.map(async (c) => {
      await turn;
      return cover(c);
    });
    return both.then(([print, backPrint]) => ({
      print,
      backPrint,
      wrapper,
      posters,
      late,
      linked: -1,
    }));
  })();
  return pending;
}
