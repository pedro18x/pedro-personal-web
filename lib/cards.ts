/**
 * The five cards. Single source of truth for everything printed on a card
 * (canvas textures) and everything read on a card (the HTML reading surface).
 * Copy rules: plain and factual, the way he writes (his LinkedIn, his GitHub
 * README): short sentences, no lists of three, no taglines, no invented
 * hobbies, no metrics, no em dashes; his employer gets a line. Rarity is a finish, never a measure of importance.
 */
import { site } from "./content";

export type Rarity = "common" | "uncommon" | "rare" | "ultra" | "special";

export type CardId = "pedro" | "learning" | "interests" | "github" | "work";

/** Where a primary action leads. `unfold` grows the card into a page. */
export type PrimaryAction =
  | { kind: "unfold"; label: string; route: "/work" | "/contact" }
  | { kind: "external"; label: string; href: string };

export interface ReverseRow {
  title: string;
  note: string;
  text?: string;
  /** Opens in a new tab when the row is pressed. */
  href?: string;
}

export interface Card {
  id: CardId;
  /** Printed title on the front head and used as the accessible name. */
  title: string;
  /** Small uppercase descriptor above the front one-liner. */
  subject: string;
  rarity: Rarity;
  /** 1-based position in the set; printed as "0n / 05". */
  collectorNumber: number;
  /** One or two short lines on the front. Line breaks are literal. */
  frontSummary: string;
  reverseHeading: string;
  /** The reverse's paragraphs, few and short: its scene takes the card's lower half. */
  reverseBody: string[];
  /** Facts printed as rows under the paragraphs: a name, a date or tag beside it, a line below. */
  reverseRows?: ReverseRow[];
  /** What the unfolded page says under its heading; the reverse body when absent. */
  pageIntro?: string[];
  primaryAction?: PrimaryAction;
  /** Looping video in /public/art (id.mp4 + id.jpg poster). */
  artAsset: ArtId;
  /** Which finish masks the material pass should apply. */
  finishMask: "none" | "border" | "art-window" | "extended" | "full-art";
  /** Route rendered when this card is unfolded, if any. */
  detailRoute?: "/work" | "/contact";
}

export type ArtId = "desk" | "lecture" | "trail" | "greenhouse" | "stack";

export const artSrc = (id: ArtId) => ({
  /** The loop at 30 fps, 800 × 1000 (the print's own size). */
  webm: `/art/${id}.webm`,
  /** The same loop at 60 fps, for screens of 100 Hz and up. */
  webmFast: `/art/${id}-60.webm`,
  /** A 30 fps fallback for browsers without VP9. */
  mp4: `/art/${id}.mp4`,
  poster: `/art/${id}.jpg`,
  /**
   * The poster at the size the fan on the pack's cover needs (420 × 525),
   * so the sealed pack waits on less (see build-light.mjs).
   */
  cover: `/art/${id}-cover.webp`,
  /** The same print at 300 × 375 for the small wrapper and thumbnails. */
  small: `/art/${id}-small.webp`,
});

export const rarityLabel: Record<Rarity, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  ultra: "Ultra rare",
  special: "Special rare",
};

/** Small glyph printed next to the rarity label. */
export const rarityMark: Record<Rarity, string> = {
  common: "●",
  uncommon: "◆",
  rare: "★",
  ultra: "✦",
  special: "❖",
};

export const SET_SIZE = 5;

/** What is printed on the pack itself. */
export const pack = {
  name: site.name,
  /** Printed under the name on the pouch, in the live site's words. */
  tagline: "Software engineer.",
};

export const cards: Card[] = [
  {
    id: "pedro",
    title: "Pedro Ernesto",
    subject: "About me",
    rarity: "common",
    collectorNumber: 1,
    frontSummary: "Software engineer\nfrom Brazil.",
    reverseHeading: "Hi, I’m Pedro.",
    reverseBody: [
      "I’m a software engineer from Brazil, working at Maestro. I\u00A0go\u00A0wherever\u00A0the\u00A0problem\u00A0is.",
      "No holographic version of me exists. Yet.",
    ],
    primaryAction: { kind: "unfold", label: "Write to me", route: "/contact" },
    artAsset: "desk",
    finishMask: "none",
    detailRoute: "/contact",
  },
  {
    id: "learning",
    title: "Education",
    subject: "B.S. Computer Science",
    rarity: "uncommon",
    collectorNumber: 2,
    frontSummary: "Graduated from UNIPÊ.\nClass of 2026.",
    reverseHeading: "Education.",
    reverseBody: [],
    reverseRows: [
      {
        title: "Computer Science",
        note: "2023 to 2026",
        text: "Bachelor’s at UNIPÊ. Thesis with highest honors.",
      },
      {
        title: "Computing tutor",
        note: "Aug to Dec 2023",
        text: "First computing classes for kids.",
      },
      {
        title: "Software Factory, UNIPÊ",
        note: "Feb to Jun 2023",
        text: "REST APIs, on my first team.",
      },
    ],
    artAsset: "lecture",
    finishMask: "border",
  },
  {
    id: "interests",
    title: "Interests",
    subject: "Outside work",
    rarity: "rare",
    collectorNumber: 3,
    frontSummary: "Hiking, the beach,\ngames, trading cards.",
    reverseHeading: "Outside work.",
    reverseBody: [
      "I like hiking, the beach, games, and trading cards.",
      "That last one got a little out of hand.",
    ],
    artAsset: "trail",
    finishMask: "art-window",
  },
  {
    id: "github",
    title: "On GitHub",
    subject: "Activity",
    rarity: "ultra",
    collectorNumber: 4,
    frontSummary: "Contribution activity,\nlast 26 weeks.",
    reverseHeading: "On GitHub.",
    reverseBody: [],
    reverseRows: [
      {
        title: "mobile-dev-inc/Maestro",
        note: "open source",
        text: "Painless E2E automation for mobile and web.",
        href: "https://github.com/mobile-dev-inc/Maestro",
      },
    ],
    primaryAction: { kind: "external", label: "Open GitHub", href: site.github },
    artAsset: "greenhouse",
    finishMask: "extended",
  },
  {
    id: "work",
    title: "Work",
    subject: "Career",
    rarity: "special",
    collectorNumber: 5,
    frontSummary: "Full stack engineering.\nWeb apps and developer tools.",
    reverseHeading: "Work.",
    reverseBody: [],
    reverseRows: [
      {
        title: "Maestro",
        note: "Mar 2026 to now",
        text: "I work across Maestro Studio, our\u00A0open-source\u00A0CLI, and the tools that\u00A0let\u00A0AI\u00A0agents test apps.",
        href: "https://maestro.dev",
      },
      {
        title: "ServiceNet",
        note: "Aug 2025 to Mar 2026",
        text: "I built tools for tracking transactions and commissions.",
      },
    ],
    pageIntro: ["At Maestro, I build tools that help developers test their mobile and web apps."],
    primaryAction: { kind: "unfold", label: "Work and projects", route: "/work" },
    artAsset: "stack",
    finishMask: "full-art",
    detailRoute: "/work",
  },
];

/** The reverse as plain sentences, for the list and for screen readers. */
export const reverseText = (card: Card): string[] => [
  ...card.reverseBody,
  ...(card.reverseRows ?? []).map((r) => `${r.title}, ${r.note}.${r.text ? ` ${r.text}` : ""}`),
];

/** The one-ink scene printed on a card's lower reverse. */
export const reverseScene = (card: Card): string => `/backs/${card.id}`;

/** "01 / 05" */
export const collectorString = (card: Card): string =>
  `${String(card.collectorNumber).padStart(2, "0")} / ${String(SET_SIZE).padStart(2, "0")}`;
