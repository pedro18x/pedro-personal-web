/**
 * Canvas drawing for everything printed on the objects: card fronts, card
 * reverses (full and blank), the pouch, and the tear strip. Browser-only.
 * All text comes from lib/cards.ts; nothing here invents copy.
 */
import {
  cards,
  collectorString,
  pack,
  rarityLabel,
  rarityMark,
  type Card,
  type ReverseRow,
} from "../cards";
import type { Fonts } from "./fonts";
import { lowPowerDevice } from "./layout";
import { CARD, PACK } from "./tunables";
import { drawMark } from "./mark";
import {
  CALENDAR_INK,
  monthLabels,
  rangeLabel,
  rangeWeeks,
  type GithubSnapshot,
} from "./github-card";

const INK = "#272a29";
/**
 * The cards' small labels (subject, rarity, number, the calendar's): the
 * site's grey-green, darker (about 7:1 on the paper; the #65715f it replaces
 * was about 5:1). Sized for the smallest the hand gets: a card about 200 css px
 * wide on a 1x screen is 0.4 px a unit, so a 12 unit label came out about 5 px
 * tall and pale (Pedro, 2026-11-13: "you cant barely read some of the text";
 * at 14 to 15 units, "text still looks iffy"). The front's labels are 17 to 19,
 * the reverse's 16 and its calendar's 15: a phone shows a reverse at 0.66 px a unit.
 */
const LABEL = "#4c5648";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return [c, ctx];
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  // Any whitespace but a no-break space (U+00A0) is a break: the copy glues
  // words with it to keep them on one line.
  const words = text.split(/[^\S\u00A0]+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const probe = line ? `${line} ${word}` : word;
    if (ctx.measureText(probe).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = probe;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The neutral ASCII "PE" plate: a 10×7 bitmap drawn with "+" and ":" in
 * the mono face, over a faint dot grid. Same plate on every card and on
 * the pack, so materials can be judged independently of illustration.
 */
const DW = 504;
const DH = 704;
const DR = 24;
export const PAPER = "#f7f8f3";
/** The front summary's size (design px); two lines close to the foot. */
const FRONT_SIZE = 25;
/** The text plate on the extended and full-art fronts. */
const PLATE_H = 175;
const HAIR = "#dfe3dd";
const SAGE_RULE = "#b8c2b6";
const CHAMP = "#e9dcb4";
const CHAMP_INK = "#a8955c";

export type Layout = "common" | "uncommon" | "rare" | "extended" | "full";

export const layoutOf = (card: Card): Layout =>
  card.finishMask === "border"
    ? "uncommon"
    : card.finishMask === "art-window"
      ? "rare"
      : card.finishMask === "extended"
        ? "extended"
        : card.finishMask === "full-art"
          ? "full"
          : "common";

export interface ArtRect {
  /** Design px, from the card's top-left. */
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

/** Where the art shows through, in design px. */
export function artRect(card: Card): ArtRect {
  switch (layoutOf(card)) {
    case "uncommon":
      return { x: 41, y: 91, w: 422, h: 402, r: 4 };
    case "rare":
      return { x: 0, y: 0, w: DW, h: 500, r: 0 };
    case "extended":
    case "full":
      return { x: 0, y: 0, w: DW, h: DH, r: 0 };
    default:
      return { x: 36, y: 86, w: 432, h: 400, r: 6 };
  }
}

/** The same window as fractions of the card (x, y from the top-left). */
export function artWindow(card: Card): { x: number; y: number; w: number; h: number } {
  const a = artRect(card);
  return { x: a.x / DW, y: a.y / DH, w: a.w / DW, h: a.h / DH };
}

interface TextStyle {
  font: string;
  color: string;
  align?: "left" | "center" | "right";
  baseline?: keyof typeof RISE;
  spacing?: number; // px in design units
  upper?: boolean;
}

/**
 * How far a line's baseline is under its "top" and its "middle", in sizes.
 * Canvas leaves both to the browser, and Safari's lie a few pixels lower than
 * Chrome's, so every line is drawn from the baseline. The same in both faces.
 */
const RISE = { top: 0.7731, middle: 0.2731, alphabetic: 0 };

/** Safari on phones in use today has no `letterSpacing` on a canvas. */
const SPACES =
  typeof CanvasRenderingContext2D !== "undefined" &&
  "letterSpacing" in CanvasRenderingContext2D.prototype;

/** A line's width in the current font, its last letter's spacing too. */
function widthOf(ctx: CanvasRenderingContext2D, str: string, spacing: number): number {
  return ctx.measureText(str).width + spacing * str.length;
}

function text(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  st: TextStyle,
): number {
  ctx.font = st.font;
  ctx.fillStyle = st.color;
  ctx.textAlign = st.align ?? "left";
  ctx.textBaseline = "alphabetic";
  const size = parseFloat(st.font.split(" ")[1]);
  const line = y + size * RISE[st.baseline ?? "alphabetic"];
  const spacing = st.spacing ?? 0;
  const out = st.upper ? str.toUpperCase() : str;
  const w = widthOf(ctx, out, spacing);
  if (!spacing) ctx.fillText(out, x, line);
  else if (SPACES) {
    ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(out, x, line);
    ctx.letterSpacing = "0px";
  } else {
    // Letter by letter, each where the ones before it (and their kerning) put it.
    const from = x - { left: 0, center: w / 2, right: w }[st.align ?? "left"];
    ctx.textAlign = "left";
    for (let i = 0; i < out.length; i++) {
      const before = ctx.measureText(out.slice(0, i + 1)).width - ctx.measureText(out[i]).width;
      ctx.fillText(out[i], from + before + i * spacing, line);
    }
  }
  return w;
}

const mono = (fonts: Fonts, size: number, weight = 400) => `${weight} ${size}px ${fonts.mono}`;
const sans = (fonts: Fonts, size: number, weight = 400) => `${weight} ${size}px ${fonts.sans}`;

export function rrect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * A hairline along a face's outer edge, just inside the rounded boundary,
 * so a paper card still has an outline against the near-white stage.
 */
function edgeLine(ctx: CanvasRenderingContext2D, alpha: number, width: number) {
  ctx.save();
  ctx.lineWidth = width;
  ctx.strokeStyle = `rgba(39,42,41,${alpha})`;
  rrect(ctx, width / 2, width / 2, DW - width, DH - width, DR - width / 2);
  ctx.stroke();
  ctx.restore();
}

function diagonalGradient(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  stops: [number, string][],
): CanvasGradient {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

/**
 * Header row: mark and title. `y` is the row's top. (The collector number
 * is printed once, in the foot row; `right` is kept for the callers' layout.)
 */
function headerRow(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  card: Card,
  x: number,
  y: number,
  _right: number,
  markColor = INK,
  markPaper = PAPER,
) {
  drawMark(ctx, x, y, 26, fonts.sans, markColor, markPaper);
  text(ctx, card.title, x + 26 + 12, y + 13, {
    font: sans(fonts, 20, 500),
    color: INK,
    baseline: "middle",
    spacing: -0.2,
  });
}

/** Foot row: rule, glyph + rarity, "0n / 05". `ruleY` is the rule. */
function footRow(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  card: Card,
  x: number,
  right: number,
  ruleY: number,
  ruleColor: string,
  glyphColor = INK,
) {
  ctx.strokeStyle = ruleColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, ruleY + 0.5);
  ctx.lineTo(right, ruleY + 0.5);
  ctx.stroke();
  const y = ruleY + 12 + 7;
  const gw = text(ctx, rarityMark[card.rarity], x, y, {
    font: mono(fonts, 15),
    color: glyphColor,
    baseline: "middle",
  });
  text(ctx, rarityLabel[card.rarity], x + gw + 8, y, {
    font: mono(fonts, 17, 500),
    color: LABEL,
    baseline: "middle",
    spacing: 0.6,
    upper: true,
  });
  text(ctx, collectorString(card), right, y, {
    font: mono(fonts, 17, 500),
    color: LABEL,
    align: "right",
    baseline: "middle",
    spacing: 0.6,
  });
}

/** Two-line front summary starting at `top` (design px), 1.25 leading. */
function frontLines(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  card: Card,
  x: number,
  top: number,
  size: number,
) {
  const lead = size * 1.25;
  card.frontSummary.split("\n").forEach((line, i) => {
    text(ctx, line, x, top + i * lead + (lead - size) / 2, {
      font: sans(fonts, size),
      color: INK,
      baseline: "top",
      spacing: -0.1,
    });
  });
}

/** Cut the art window out of the face so the video plane shows through. */
function cutout(ctx: CanvasRenderingContext2D, a: ArtRect) {
  ctx.save();
  rrect(ctx, a.x, a.y, a.w, a.h, a.r);
  ctx.clip();
  ctx.clearRect(a.x, a.y, a.w, a.h);
  ctx.restore();
}

/**
 * Card front. Texture size follows CARD.texturePxPerCm × dpr. The print fills
 * the canvas and the card's shape cuts its corners: cut here too, the empty
 * pixels past a corner showed at its rim as dark specks.
 */
export function drawCardFront(card: Card, fonts: Fonts, dpr = 1): HTMLCanvasElement {
  const w = CARD.width * CARD.texturePxPerCm * dpr;
  const h = CARD.height * CARD.texturePxPerCm * dpr;
  const [c, ctx] = canvas(w, h);
  ctx.scale(w / DW, h / DH);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, DW, DH);
  const layout = layoutOf(card);
  const a = artRect(card);

  if (layout === "common") {
    cutout(ctx, a);
    ctx.strokeStyle = "rgba(39,42,41,0.08)";
    ctx.lineWidth = 1;
    rrect(ctx, a.x + 0.5, a.y + 0.5, a.w - 1, a.h - 1, a.r);
    ctx.stroke();
    headerRow(ctx, fonts, card, 36, 36, 468);
    text(ctx, card.subject, 36, 504, {
      font: mono(fonts, 19, 500),
      color: LABEL,
      baseline: "top",
      spacing: 0.7,
      upper: true,
    });
    frontLines(ctx, fonts, card, 36, 534, FRONT_SIZE);
    footRow(ctx, fonts, card, 36, 468, 642, HAIR);
  }

  if (layout === "uncommon") {
    // Sage-silver metallic frame: a band 6 px wide, inset 10 px from the edge.
    rrect(ctx, 10, 10, DW - 20, DH - 20, 16);
    ctx.fillStyle = diagonalGradient(ctx, 10, 10, DW - 20, DH - 20, [
      [0, "#e3e9e0"],
      [0.35, "#b7c1b5"],
      [0.55, "#eef1eb"],
      [0.8, "#c0c9be"],
      [1, "#dfe5dc"],
    ]);
    ctx.fill();
    rrect(ctx, 16, 16, DW - 32, DH - 32, 12);
    ctx.fillStyle = PAPER;
    ctx.fill();
    headerRow(ctx, fonts, card, 36, 40, 468);
    // Metallic mount around the window.
    rrect(ctx, 36, 86, 432, a.h + 10, 8);
    ctx.fillStyle = diagonalGradient(ctx, 36, 86, 432, a.h + 10, [
      [0, "#dfe6dc"],
      [0.4, "#b8c2b6"],
      [0.6, "#e6ebe3"],
      [1, "#c3ccc0"],
    ]);
    ctx.fill();
    cutout(ctx, a);
    // Subject in a tagged box.
    ctx.font = mono(fonts, 17, 500);
    const tw = widthOf(ctx, card.subject.toUpperCase(), 0.7);
    ctx.strokeStyle = SAGE_RULE;
    ctx.lineWidth = 1;
    rrect(ctx, 36.5, 511.5, tw + 20, 31, 3);
    ctx.stroke();
    text(ctx, card.subject, 46, 527, {
      font: mono(fonts, 17, 500),
      color: INK,
      baseline: "middle",
      spacing: 0.7,
      upper: true,
    });
    frontLines(ctx, fonts, card, 36, 551, FRONT_SIZE);
    footRow(ctx, fonts, card, 36, 468, 642, SAGE_RULE);
  }

  if (layout === "rare") {
    cutout(ctx, a);
    // Floating title plate over the art.
    rrect(ctx, 24, 24, 456, 54, 8);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = "rgba(39,42,41,0.06)";
    ctx.lineWidth = 1;
    ctx.stroke();
    headerRow(ctx, fonts, card, 40, 38, 464);
    // Prismatic rule between art and paper.
    const pg = ctx.createLinearGradient(0, 0, DW, 0);
    [
      [0, "#c9d7ff"],
      [0.25, "#ffd6ea"],
      [0.5, "#fff1c8"],
      [0.75, "#c9f0e2"],
      [1, "#c9d7ff"],
    ].forEach(([o, col]) => pg.addColorStop(o as number, col as string));
    ctx.fillStyle = pg;
    ctx.fillRect(0, a.h, DW, 3);
    text(ctx, card.subject, 36, a.h + 20, {
      font: mono(fonts, 19, 500),
      color: LABEL,
      baseline: "top",
      spacing: 0.7,
      upper: true,
    });
    frontLines(ctx, fonts, card, 36, a.h + 52, FRONT_SIZE);
    footRow(ctx, fonts, card, 36, 468, 646, HAIR);
  }

  if (layout === "extended" || layout === "full") {
    const full = layout === "full";
    cutout(ctx, a);
    if (full) {
      // Platinum-champagne edge: a 6 px metallic band between two fine
      // champagne hairlines. The bevel and its highlights come from the
      // finish masks; here it is only ink.
      ctx.save();
      rrect(ctx, 8, 8, DW - 16, DH - 16, 18);
      ctx.clip();
      ctx.fillStyle = diagonalGradient(ctx, 8, 8, DW - 16, DH - 16, [
        [0, "#f1e9d0"],
        [0.3, "#cbbd90"],
        [0.5, "#f7f1de"],
        [0.72, "#bfae7c"],
        [1, "#e9dfbf"],
      ]);
      ctx.fillRect(0, 0, DW, DH);
      ctx.restore();
      cutout(ctx, { x: 14, y: 14, w: DW - 28, h: DH - 28, r: 12 });
      ctx.strokeStyle = "rgba(168,149,92,0.55)";
      ctx.lineWidth = 1;
      rrect(ctx, 7.5, 7.5, DW - 15, DH - 15, 18.5);
      ctx.stroke();
      rrect(ctx, 14.5, 14.5, DW - 29, DH - 29, 11.5);
      ctx.stroke();
    }
    const pad = full ? 28 : 24;
    // The plates are solid paper: no line of the picture shows through the type.
    const edge = full ? CHAMP : "rgba(39,42,41,0.06)";
    // Header plate
    rrect(ctx, pad, pad, DW - pad * 2, 54, 8);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    rrect(ctx, pad + 0.5, pad + 0.5, DW - pad * 2 - 1, 53, 8);
    ctx.stroke();
    if (full) {
      ctx.strokeStyle = "rgba(168,149,92,0.22)";
      rrect(ctx, pad + 3.5, pad + 3.5, DW - pad * 2 - 7, 47, 6);
      ctx.stroke();
    }
    headerRow(
      ctx,
      fonts,
      card,
      pad + 16,
      pad + 14,
      DW - pad - 16,
      full ? CHAMP_INK : INK,
      full ? "#fbf7ea" : PAPER,
    );
    // Text plate at the bottom
    const ph = PLATE_H;
    const py = DH - pad - ph;
    rrect(ctx, pad, py, DW - pad * 2, ph, 8);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = edge;
    rrect(ctx, pad + 0.5, py + 0.5, DW - pad * 2 - 1, ph - 1, 8);
    ctx.stroke();
    if (full) {
      ctx.strokeStyle = "rgba(168,149,92,0.22)";
      rrect(ctx, pad + 3.5, py + 3.5, DW - pad * 2 - 7, ph - 7, 6);
      ctx.stroke();
    }
    const tx = pad + 20;
    // As much paper over the first line as under the last.
    text(ctx, card.subject, tx, py + 19, {
      font: mono(fonts, 19, 500),
      color: LABEL,
      baseline: "top",
      spacing: 0.7,
      upper: true,
    });
    frontLines(ctx, fonts, card, tx, py + 49, FRONT_SIZE);
    footRow(
      ctx,
      fonts,
      card,
      tx,
      DW - pad - 20,
      py + 128,
      full ? CHAMP : HAIR,
      full ? CHAMP_INK : INK,
    );
  }
  edgeLine(ctx, 0.16, 1.5);
  return c;
}

/** White where the art shows, in card UV space; the art plane's alpha map. */
export function drawArtMask(card: Card): HTMLCanvasElement {
  const [c, ctx] = canvas(DW, DH);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, DW, DH);
  const a = artRect(card);
  ctx.fillStyle = "#fff";
  rrect(ctx, a.x, a.y, a.w, a.h, a.r);
  ctx.fill();
  edgeLine(ctx, 0.16, 1.5);
  return c;
}

/** Where the printed calendar sits on a reverse, as fractions of the card (x right, y down from the top-left). */
export interface CalendarLayout {
  x: number;
  y: number;
  cell: number;
  cellY: number;
  gap: number;
  gapY: number;
  cols: number;
  rows: number;
  /** Where the month names over the days begin. */
  top: number;
  /** The line with the first and the last day. */
  dates: { y: number; w: number; h: number };
}
/** Filled in by drawCardBack for cards that print a calendar, keyed "<card>:<range>". */
export const calendarLayouts = new Map<string, CalendarLayout>();

/** The cell under a texture UV (v up), or null outside the grid or in a gap. */
export function calendarCellAt(
  layout: CalendarLayout,
  u: number,
  v: number,
): { week: number; day: number } | null {
  const x = u - layout.x;
  const y = 1 - v - layout.y;
  if (x < 0 || y < 0) return null;
  const px = layout.cell + layout.gap;
  const py = layout.cellY + layout.gapY;
  const week = Math.floor(x / px);
  const day = Math.floor(y / py);
  if (week >= layout.cols || day >= layout.rows) return null;
  // Gaps count as the nearer cell so the pointer never falls through the grid.
  return { week, day };
}

/** Centre of a cell in texture UV (v up). */
export function calendarCellCentre(layout: CalendarLayout, week: number, day: number) {
  const u = layout.x + week * (layout.cell + layout.gap) + layout.cell / 2;
  const v = 1 - (layout.y + day * (layout.cellY + layout.gapY) + layout.cellY / 2);
  return { u, v };
}

/**
 * Word-wrap in the current font to `maxWidth`, returning the lines. A last line
 * left with a word on its own gets company: the lines above are set a little
 * narrower, never more of them.
 */
function wrapLines(ctx: CanvasRenderingContext2D, str: string, maxWidth: number): string[] {
  const lines = wrap(ctx, str, maxWidth);
  const width = (line: string) => ctx.measureText(line).width / maxWidth;
  const last = (set: string[]) => width(set[set.length - 1]);
  if (lines.length < 2 || last(lines) > 0.36) return lines;
  for (let w = maxWidth - 8; w > maxWidth * 0.5; w -= 8) {
    const set = wrap(ctx, str, w);
    // The last line itself may still take the whole width.
    if (set.length > lines.length) set.push(set.splice(-2).join(" "));
    if (set.length > lines.length || last(set) > 1) break;
    if (last(set) > 0.5) return set;
  }
  return lines;
}

/** Something printed on a reverse that is pressed: where it lies, as fractions of the card (x right, y down from the top-left). */
export interface PrintedAction {
  x: number;
  y: number;
  w: number;
  h: number;
  /** All that its answer reaches: x, y, w, h in design px. */
  patch: [number, number, number, number];
  /** Prints the answer over the print at rest: the arrow gone `slide` design px, ink and paper changed over while `held`. */
  answer: (ctx: CanvasRenderingContext2D, slide: number, held: boolean) => void;
  /** What the keyboard's ring goes round, in design px, and how round its corners are. */
  outline: [x: number, y: number, w: number, h: number, r: number];
}
/** Each reverse's printed action, by card. */
export const actionPlates = new Map<string, PrintedAction>();
/** Design px across the card. */
export const PRINT_WIDTH = DW;
/** An arrow's place `slide` px along the way it points. */
const along = (arrow: string, slide: number): [number, number] =>
  arrow === "↗" ? [slide * Math.SQRT1_2, -slide * Math.SQRT1_2] : [slide, 0];

/**
 * Each reverse's title, by card: where its baseline starts (design px) and how
 * it is set (`spacing` in em). Only where it is a single line. Filled in by drawCardBack.
 */
export const headings = new Map<
  number,
  { x: number; y: number; size: number; spacing: number; weight: number }
>();

/** A row that is a link, and where it goes. */
export interface RowLink extends PrintedAction {
  href: string;
}
/** Filled in by drawCardBack, by card. */
export const rowLinks = new Map<string, RowLink[]>();

/**
 * The row link under a texture UV (v up), with a little slack around it; null
 * off every one. A finger's is taller, most of it above the name: the line
 * under it is not the link, and a tap there turns the card.
 */
export function rowLinkAt(cardId: string, u: number, v: number, finger = false): RowLink | null {
  const y = 1 - v;
  const [side, above, below] = finger ? [0.03, 0.036, 0.014] : [0.012, 0.012, 0];
  return (
    rowLinks
      .get(cardId)
      ?.find(
        (r) => u > r.x - side && u < r.x + r.w + side && y > r.y - above && y < r.y + r.h + below,
      ) ?? null
  );
}

/**
 * The reverse's type, in design px. A phone shows the card at about two thirds
 * of a css px a unit, so it is printed there in a larger size: read in the
 * hand, its text is the site's own, and there is paper to spare for it.
 */
const REVERSE_TYPE = {
  desk: {
    x: 40,
    mark: 38,
    small: 16,
    heading: { y: 115, size: 30, lead: 36, gap: 12 },
    body: { size: 20, lead: 28, gap: 10 },
    row: { title: 21, note: 16, spacing: 0.4, titleLead: 30, text: 20, lead: 26, gap: 15, fit: 1 },
    calendar: { month: 17, monthLead: 23, total: 17, totalLead: 32, range: 16, gap: 32 },
    plate: { x: 28, h: 40, size: 19 },
  },
  phone: {
    x: 32,
    mark: 30,
    small: 17,
    heading: { y: 102, size: 34, lead: 40, gap: 10 },
    body: { size: 23, lead: 31, gap: 12 },
    row: {
      title: 23,
      note: 17,
      spacing: 0.1,
      titleLead: 32,
      text: 23,
      lead: 30,
      gap: 14,
      fit: 1.12,
    },
    calendar: { month: 18, monthLead: 24, total: 18, totalLead: 33, range: 16.5, gap: 38 },
    plate: { x: 24, h: 46, size: 22 },
  },
};
type ReverseType = (typeof REVERSE_TYPE)["desk"];
const HEADING_SPACING = -0.4;
const reverseType = (): ReverseType => REVERSE_TYPE[lowPowerDevice() ? "phone" : "desk"];

/** How far each scene runs past the card's foot, in design px. */
const SCENE_BLEED: Partial<Record<Card["id"], number>> = { learning: 14, github: 22 };

/**
 * The scene on a reverse's lower half: the front's own art reprinted in one
 * ink, with his hoodie's yellow, breaking up into paper at the top; then the
 * action's paper plate over it. Drawn when the print has loaded, into a
 * reverse that may already be on a card: the canvas keeps the scale
 * drawCardBack gave it.
 */
export function drawBackScene(
  c: HTMLCanvasElement,
  card: Card,
  fonts: Fonts,
  scene: HTMLImageElement | null,
  /** So far, where it comes up out of the paper: from 0 to 1, over the card as it was `before`. */
  shown = 1,
  before?: HTMLCanvasElement,
): number {
  const ctx = c.getContext("2d");
  if (!ctx) return 0;
  let top = 0;
  if (scene) {
    const h = (DW * scene.naturalHeight) / scene.naturalWidth;
    const y = DH - h + (SCENE_BLEED[card.id] ?? 0);
    top = Math.max(0, Math.floor((y / DH) * c.height) - 1);
    if (before) ctx.drawImage(before, 0, 0, DW, DH);
    ctx.globalAlpha = shown;
    ctx.drawImage(scene, 0, y, DW, h);
    ctx.globalAlpha = 1;
  }
  if (!card.primaryAction) return top;
  const { x, h, size } = reverseType().plate;
  const font = sans(fonts, size, 500);
  ctx.font = font;
  const { label, kind } = card.primaryAction;
  const words = ctx.measureText(label).width;
  const w = words + 33 + size;
  const y = DH - x - h;
  const middle = y + h / 2 + 1;
  ctx.fillStyle = PAPER;
  rrect(ctx, x, y, w, h, 8);
  ctx.fill();
  // The picture is bare paper in places: the ink line keeps the label's edge.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const arrow = kind === "external" ? "↗" : "→";
  const print = (on: CanvasRenderingContext2D, color: string, slide = 0) => {
    const [dx, dy] = along(arrow, slide);
    text(on, label, x + 15, middle, { font, color, baseline: "middle" });
    text(on, arrow, x + 21 + words + dx, middle + dy, {
      font: sans(fonts, size - 2),
      color,
      baseline: "middle",
    });
  };
  print(ctx, INK);
  actionPlates.set(card.id, {
    x: x / DW,
    y: y / DH,
    w: w / DW,
    h: h / DH,
    patch: [x - 8, y - 8, w + 16, h + 16],
    outline: [x, y, w, h, 8],
    answer: (on, slide, held) => {
      // Inside the ink line, which stays as it is; held, up to it.
      const inside = held ? 0 : 2;
      on.fillStyle = held ? INK : PAPER;
      rrect(on, x + inside, y + inside, w - 2 * inside, h - 2 * inside, 8 - inside);
      on.fill();
      print(on, held ? PAPER : INK, slide);
    },
  });
  return top;
}

/**
 * Card reverse: the mark and the number, a heading, a few plain sentences or
 * rows (the On GitHub card adds its calendar), and a scene below
 * (drawBackScene). No frames or rules: they carried nothing (2026-11-30).
 * `blank` keeps only the paper: the clean sheet that flies into the camera
 * when a card unfolds into a page.
 */
export function drawCardBack(
  card: Card,
  fonts: Fonts,
  dpr = 1,
  blank = false,
  github: GithubSnapshot | null = null,
  range: 0 | 1 = 0,
): HTMLCanvasElement {
  const w = CARD.width * CARD.texturePxPerCm * dpr;
  const h = CARD.height * CARD.texturePxPerCm * dpr;
  const [c, ctx] = canvas(w, h);
  ctx.scale(w / DW, h / DH);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, DW, DH);
  // The card's own edge: a hairline the white stage cannot swallow; firmer on the reverse.
  edgeLine(ctx, 0.24, 2);
  if (blank) return c;

  const type = reverseType();
  const x0 = type.x;
  const x1 = DW - x0;
  const inner = x1 - x0;
  // Header: mark and name, collector number and rarity.
  const { mark, small } = type;
  drawMark(ctx, x0, mark, 52, fonts.sans);
  text(ctx, pack.name, x0 + 68, mark + 26, {
    font: mono(fonts, small, 500),
    color: INK,
    baseline: "middle",
    spacing: 0.8,
    upper: true,
  });
  text(ctx, collectorString(card), x1, mark + 7, {
    font: mono(fonts, small, 500),
    color: INK,
    align: "right",
    baseline: "top",
    spacing: 0.8,
  });
  const rw = text(ctx, rarityLabel[card.rarity], x1, mark + 29, {
    font: mono(fonts, small, 500),
    color: LABEL,
    align: "right",
    baseline: "top",
    spacing: 0.8,
    upper: true,
  });
  text(ctx, rarityMark[card.rarity], x1 - rw - 8, mark + 30, {
    font: mono(fonts, 14),
    color: INK,
    align: "right",
    baseline: "top",
  });
  const { heading, body } = type;
  let y = heading.y;
  const title = sans(fonts, heading.size, 500);
  const lines = wrapLines(withFont(ctx, title), card.reverseHeading, inner);
  if (lines.length === 1) {
    const { size } = heading;
    const baseline = y + size * RISE.top;
    headings.set(cards.indexOf(card), {
      x: x0,
      y: baseline,
      size,
      spacing: HEADING_SPACING / size,
      weight: 500,
    });
  }
  for (const line of lines) {
    text(ctx, line, x0, y, { font: title, color: INK, baseline: "top", spacing: HEADING_SPACING });
    y += heading.lead;
  }
  y += heading.gap - 1;
  const font = sans(fonts, body.size);
  for (const [pi, para] of card.reverseBody.entries()) {
    if (pi > 0) y += body.gap;
    for (const line of wrapLines(withFont(ctx, font), para, inner)) {
      text(ctx, line, x0, y + 4, { font, color: INK, baseline: "top" });
      y += body.lead;
    }
  }
  if (card.id === "github" && github)
    y = drawCalendar(ctx, fonts, type, card, github, range, x0, x1, y);
  if (card.reverseRows) drawRows(ctx, fonts, type.row, card.id, card.reverseRows, x0, x1, y);
  return c;
}

/** Sets the font for measuring, and hands the context on. */
function withFont(ctx: CanvasRenderingContext2D, font: string): CanvasRenderingContext2D {
  ctx.font = font;
  return ctx;
}

/** Facts as rows: the name, its date or tag on the right, a line below. A link's name is underlined and arrowed. */
function drawRows(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  type: ReverseType["row"],
  cardId: string,
  rows: readonly ReverseRow[],
  x0: number,
  x1: number,
  top: number,
): void {
  let y = top;
  const links: RowLink[] = [];
  for (const row of rows) {
    const rowTop = y;
    const name = (on: CanvasRenderingContext2D, color: string) =>
      text(on, row.title, x0, rowTop + 2, {
        font: sans(fonts, type.title, 500),
        color,
        baseline: "top",
      });
    const words = name(ctx, INK);
    let named = words;
    text(ctx, row.note, x1, y + 5, {
      font: mono(fonts, type.note, 500),
      color: LABEL,
      align: "right",
      baseline: "top",
      spacing: type.spacing,
      upper: true,
    });
    const arrow = (on: CanvasRenderingContext2D, color: string, slide = 0) => {
      const [dx, dy] = along("↗", slide);
      return text(on, "↗", x0 + words + 5 + dx, rowTop + 4 + dy, {
        font: sans(fonts, 15),
        color,
        baseline: "top",
      });
    };
    if (row.href) {
      ctx.fillStyle = "rgba(39,42,41,0.45)";
      ctx.fillRect(x0, y + type.title + 5, words, 1);
      named += 5 + arrow(ctx, LABEL);
      y += 2;
    }
    y += type.titleLead;
    const nameEnd = y;
    // A line that only just does not fit is set a little smaller, not in two.
    const inner = x1 - x0;
    const over = row.text
      ? withFont(ctx, sans(fonts, type.text)).measureText(row.text).width / inner
      : 0;
    const font = sans(fonts, over > 1 && over < type.fit ? type.text / over : type.text);
    for (const line of row.text ? wrapLines(withFont(ctx, font), row.text, inner) : []) {
      text(ctx, line, x0, y + 2, { font, color: "#41483f", baseline: "top" });
      y += type.lead;
    }
    if (row.href)
      links.push({
        x: x0 / DW,
        y: rowTop / DH,
        w: named / DW,
        h: (nameEnd - rowTop) / DH,
        href: row.href,
        patch: [x0 - 11, rowTop - 9, named + 24, type.title + 21],
        outline: [x0 - 4, rowTop - 2, named + 10, type.title + 7, 4],
        answer: (on, slide, held) => {
          on.fillStyle = held ? INK : PAPER;
          if (held) rrect(on, x0 - 5, rowTop - 3, named + 12, type.title + 9, 4);
          else rrect(on, x0 + words + 3, rowTop - 2, named - words + 2, type.title + 4, 0);
          on.fill();
          if (held) name(on, PAPER);
          arrow(on, held ? PAPER : LABEL, slide);
        },
      });
    y += row.text ? type.gap : 8;
  }
  rowLinks.set(cardId, links);
}

/**
 * The year's total under the heading, then half a year of contributions at a
 * readable cell size: month names above, the range and the legend below.
 * Returns where the next line may start.
 */
function drawCalendar(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  { calendar: type }: ReverseType,
  card: Card,
  github: GithubSnapshot,
  range: 0 | 1,
  x0: number,
  x1: number,
  top: number,
): number {
  // The total keeps to the heading, clear of the months.
  let y = top - 4;
  const inner = x1 - x0;
  const label = {
    font: mono(fonts, type.total, 500),
    color: LABEL,
    baseline: "top",
    upper: true,
  } as const;
  // The range under the squares is of the half year shown, this of the whole one.
  text(ctx, `${github.total} contributions in the last year`, x0, y, { ...label, spacing: 0.4 });
  y += type.totalLead;
  const names = y;
  const { offset, count } = rangeWeeks(github, range);
  const gap = 2;
  const cell = (inner - gap * (count - 1)) / count;
  const step = cell + gap;
  const months = monthLabels(github, range).map((m) => ({ ...m, lx: x0 + m.week * step }));
  for (const [i, { label, lx }] of months.entries()) {
    // The last days of a month at the left edge give their place to the next one's name.
    if ((months[i + 1]?.lx ?? x1 + 8) - lx < 46) continue;
    text(ctx, label, lx, y, {
      font: mono(fonts, type.month, 500),
      color: LABEL,
      baseline: "top",
      spacing: 1,
      upper: true,
    });
  }
  y += type.monthLead;
  const days = y;
  for (let cx = 0; cx < count; cx++) {
    const week = github.weeks[offset + cx] ?? [];
    week.forEach((level, ry) => {
      ctx.fillStyle = CALENDAR_INK[Math.max(0, Math.min(4, level))];
      ctx.beginPath();
      ctx.roundRect(x0 + cx * step, y + ry * step, cell, cell, cell * 0.22);
      ctx.fill();
    });
  }
  y += 7 * step + 9;
  // A size down: a range over two years and the legend only just share the line.
  const small = { ...label, font: mono(fonts, type.range, 500) };
  const w = text(ctx, rangeLabel(github, range), x0, y, { ...small, color: INK });
  // Remember where the cells are (card UV space) so the live card can hit-test them.
  calendarLayouts.set(`${card.id}:${range}`, {
    x: x0 / DW,
    y: days / DH,
    cell: cell / DW,
    cellY: cell / DH,
    gap: gap / DW,
    gapY: gap / DH,
    cols: count,
    rows: 7,
    top: names / DH,
    dates: { y: y / DH, w: w / DW, h: type.range / DH },
  });
  // Legend, right-aligned: less ▢▢▢▢▢ more.
  const sw = 11;
  let lx = x1;
  lx -= text(ctx, "more", lx, y, { ...small, align: "right" }) + 6;
  for (let l = 4; l >= 0; l--) {
    lx -= sw;
    ctx.fillStyle = CALENDAR_INK[l];
    ctx.beginPath();
    ctx.roundRect(lx, y + 1, sw, sw, 2.5);
    ctx.fill();
    lx -= 2;
  }
  text(ctx, "less", lx - 4, y, { ...small, align: "right" });
  return y + type.gap;
}

/** Seeded pixel field for the pouch (design: seed 7, LCG, 28 px grid, 20 × 25 cells). */
interface Pixel {
  x: number;
  y: number;
  s: number;
}
function pouchPixels(): Pixel[] {
  const out: Pixel[] = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let r = 0; r < 25; r++)
    for (let c = 0; c < 20; c++) {
      const y = r * 28 - 6;
      const x = c * 28;
      const t = Math.min(1, Math.max(0, (y - 170 + 18 * Math.sin(x / 70)) / 440));
      const density = t * t * (3 - 2 * t);
      rnd(); // A draw the approved field was seeded with; skipping it would move every cell.
      if (rnd() < density * 0.9) out.push({ x, y, s: 28 });
      else if (rnd() < density * 0.8)
        out.push({ x: x + (rnd() < 0.5 ? 0 : 14), y: y + (rnd() < 0.5 ? 0 : 14), s: 14 });
    }
  return out;
}

/** Design units for the pouch: 560 × 800. */
const PW = 560;
const PH = 800;
const CRIMP_ZIG = 12;
const CRIMP_BAND = 44;
const CRIMP = CRIMP_ZIG + CRIMP_BAND; // 56
const STRIP = 40;
/** The tear line, across the strip. */
const TEAR_Y = CRIMP + STRIP / 2;

/**
 * A finish on the film: printed ink, varnish or foil. Every element of the
 * print is painted once per map with its finish, so colour, height,
 * roughness, metalness and the holographic film always line up.
 */
interface Finish {
  color: string;
  rough: number;
  metal: number;
  /** Holographic thin-film strength and thickness, 0..1. */
  irid?: number;
  thick?: number;
  /** Height, 0.5 = flat. */
  bump?: number;
}

/**
 * The film: the site's ink as a soft-touch matte film, with paper type
 * (Pedro chose ink over paper, which faded into the page at some angles).
 * Non-metallic inks print a little darker than they read: the scene's
 * ambient is tuned for the paper cards and lifts them.
 */
const FILM = {
  body: "#222624",
  type: "#e9ece5",
  muted: "#8f978f",
  hair: "#454c47",
  ribs: ["#1d211f", "#282c2a"],
} as const;

/** Champagne foil, stamped and embossed: the one precious metal on the pack. */
const CHAMPAGNE: Finish = { color: "#d6c391", rough: 0.3, metal: 1, bump: 0.66 };
/** The authenticity seal: a holographic sticker. */
const HOLO: Finish = { color: "#eef1ec", rough: 0.2, metal: 0.85, irid: 1, thick: 0.5, bump: 0.6 };

export interface PouchPrint {
  /** Colour (sRGB). */
  map: HTMLCanvasElement;
  /** Height in R, roughness in G, metalness in B: one texture for three.js's bump, roughness and metalness maps. */
  surface: HTMLCanvasElement;
  /** Holographic film strength in R, thickness in G (three.js's iridescence maps). */
  film: HTMLCanvasElement;
}

/** The same soft-touch film under the full bleed print and the text fallback. */
export function drawPouch(
  fonts: Fonts,
  dpr = 1,
  printed = true,
  /** The front's riso print (the cards' own press): its colour replaces the drawn print. */
  print: HTMLImageElement | null = null,
  souvenir = false,
): PouchPrint {
  const w = PACK.width * 100 * dpr;
  const h = PACK.height * 100 * dpr;
  const [map, colour] = canvas(w, h);
  const [heightC, height] = canvas(w, h);
  const [roughC, rough] = canvas(w, h);
  const [metalC, metal] = canvas(w, h);
  const [film, thin] = canvas(w, h);
  const layers = [colour, height, rough, metal, thin];
  for (const c of layers) c.scale(w / PW, h / PH);
  const byte = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  const inLayer = (i: number, f: Finish): string => {
    if (i === 0) return f.color;
    if (i === 1) return `rgb(${byte(f.bump ?? 0.5)},0,0)`;
    if (i === 2) return `rgb(0,${byte(f.rough)},0)`;
    if (i === 3) return `rgb(0,0,${byte(f.metal)})`;
    return `rgb(${byte(f.irid ?? 0)},${byte(f.thick ?? 0)},${0})`;
  };
  const paint = (
    f: Finish,
    draw: (c: CanvasRenderingContext2D, color: string, layer: number) => void,
  ) =>
    layers.forEach((c, i) => {
      c.save();
      draw(c, inLayer(i, f), i);
      c.restore();
    });
  const rect = (f: Finish, x: number, y: number, rw: number, rh: number) =>
    paint(f, (c, color) => {
      c.fillStyle = color;
      c.fillRect(x, y, rw, rh);
    });
  const words = (f: Finish, str: string, x: number, y: number, st: Omit<TextStyle, "color">) =>
    paint(f, (c, color) => {
      text(c, str, x, y, { ...st, color });
    });

  const C = FILM;
  const BODY: Finish = { color: C.body, rough: 0.8, metal: 0 };
  /** Spot gloss varnish: the body's own colour, glossy and a hair raised. */
  const VARNISH: Finish = { color: C.body, rough: 0.4, metal: 0, bump: 0.53 };
  const TYPE: Finish = { color: C.type, rough: 0.62, metal: 0 };
  const MUTED: Finish = { ...TYPE, color: C.muted };
  const HAIR: Finish = { ...TYPE, color: C.hair };
  const label = (
    str: string,
    x: number,
    y: number,
    f: Finish = TYPE,
    align: TextStyle["align"] = "left",
    size = 12.5,
  ) =>
    words(f, str, x, y, {
      font: mono(fonts, size, 500),
      align,
      baseline: "middle",
      spacing: 2.4,
      upper: true,
    });
  /** The PE mark in champagne foil: outlines and letters stamped, the cards' faces left as film. */
  const foilMark = (x: number, y: number, size: number) =>
    paint(CHAMPAGNE, (c, color, i) => drawMark(c, x, y, size, fonts.sans, color, inLayer(i, BODY)));

  // Film and crimps: one matte ink, the seals pressed into fine ribs.
  rect(BODY, 0, 0, PW, PH);
  for (const y0 of [0, PH - CRIMP])
    for (let x = 0; x < PW; x += 8) {
      rect({ ...BODY, color: C.ribs[0], rough: 0.86 }, x, y0, 4, CRIMP);
      rect({ ...BODY, color: C.ribs[1], rough: 0.78 }, x + 4, y0, 4, CRIMP);
    }

  // The pixel field as spot varnish, tone on tone, densest toward the foot.
  for (const c of layers) {
    c.save();
    c.beginPath();
    c.rect(0, CRIMP, PW, PH - CRIMP * 2);
    c.clip();
  }
  if (!print)
    for (const p of pouchPixels()) rect(VARNISH, p.x + 1, CRIMP + p.y + 1, p.s - 2, p.s - 2);
  for (const c of layers) c.restore();

  const L = 46;
  const R = PW - 46;
  if (print) {
    colour.drawImage(print, 0, 0, PW, PH);
    // The scene's ambient (tuned for the paper cards) lifts ink about a third:
    // tone the print down so it renders at its press values.
    colour.save();
    colour.globalCompositeOperation = "multiply";
    colour.fillStyle = "rgb(190,190,190)";
    colour.fillRect(0, 0, PW, PH);
    colour.restore();
  }
  if (printed && !print) {
    // Tear strip: a perforation, the instruction and the direction.
    for (let x = 12; x < PW - 12; x += 7) rect(MUTED, x, TEAR_Y - 0.5, 3.5, 1);
    label("Tear here", L, TEAR_Y - 11, MUTED, "left", 10.5);
    label("→", R, TEAR_Y - 11, MUTED, "right", 10.5);

    // Header row, as on every card: the mark, the collection, the edition.
    foilMark(L - 2, 102, 34);
    label("Personal collection 01", L + 44, 119);
    label("First edition", R, 119, MUTED, "right");
  }
  if (printed && print && souvenir) {
    // A burgundy ribbon stays tied to the kite's tail after a visit to 03.
    colour.save();
    for (const [x, y, scale, turn] of [
      [307, 366, 1.34, 0.34],
      [299, 376, 0.9, 0.48],
    ]) {
      colour.save();
      colour.translate(x, y);
      colour.rotate(turn);
      colour.scale(scale, scale);
      colour.fillStyle = "#35143d";
      colour.fill(new Path2D("M0 0L-12 -6L-10 1L-14 6L0 2L12 7L10 0L12 -6Z"));
      colour.fillStyle = "#834177";
      colour.fill(new Path2D("M0 0L-12 -6L-4 0L-12 4ZM0 1L11 -4L8 1L9 5Z"));
      colour.restore();
    }
    colour.restore();
  }
  if (printed && !print) {
    // The name and the role, then a hairline and the foot row.
    words(TYPE, "Pedro Ernesto", L - 2, 552, {
      font: sans(fonts, 50, 500),
      baseline: "top",
      spacing: -1.6,
    });
    label(pack.tagline, L, 628, MUTED, "left", 12.5);
    rect(HAIR, L, 662, R - L, 1);
    label("● ◆ ★ ✦ ❖", L, 692, TYPE, "left", 12);
    label("Five cards", L + 124, 692, MUTED);
    label("Brazil", R, 692, MUTED, "right", 12);

    // The fallback uses the holographic seal as its centrepiece.
    seal(PW / 2, PH / 2, 44);
  } else if (!printed && !print) {
    // Back: the fin seam, the contents, how to open it, where it is from.
    const sx = PW / 2 - 15;
    for (let y = CRIMP; y < PH - CRIMP; y += 8) {
      rect({ ...BODY, color: C.ribs[0], rough: 0.86 }, sx, y, 30, 4);
      rect({ ...BODY, color: C.ribs[1], rough: 0.78 }, sx, y + 4, 30, 4);
    }
    const colW = sx - 24 - L;
    const rx = sx + 30 + 24;
    foilMark(L - 2, CRIMP + 34, 34);
    label("Contents", L, CRIMP + 108, MUTED);
    let ly = CRIMP + 128;
    rect(HAIR, L, ly, colW, 1);
    const glyphs = ["●", "◆", "★", "✦", "❖"];
    cards.forEach((card, i) => {
      words(TYPE, `0${i + 1}  ${card.title}`, L, ly + 18, {
        font: mono(fonts, 12.5, 500),
        baseline: "middle",
        spacing: 0.4,
      });
      words(MUTED, glyphs[i], L + colW, ly + 18, {
        font: mono(fonts, 12.5),
        align: "right",
        baseline: "middle",
      });
      ly += 36;
      rect(HAIR, L, ly, colW, 1);
    });
    ["● Common · ◆ Uncommon", "★ Rare · ✦ Ultra rare", "❖ Special rare"].forEach((line, i) =>
      label(line, L, PH - CRIMP - 88 + i * 18, MUTED, "left", 10.5),
    );
    label("Personal collection", rx, CRIMP + 44);
    label("01 · First edition", rx, CRIMP + 62, MUTED);
    colour.font = sans(fonts, 17);
    wrap(
      colour,
      "Open along the top. Pick a card up, turn it over, read it. Each card carries at most one link.",
      R - rx,
    ).forEach((line, i) =>
      words(TYPE, line, rx, CRIMP + 108 + i * 25, { font: sans(fonts, 17), baseline: "top" }),
    );
    label("pedroernesto.me", rx, PH - CRIMP - 70, TYPE, "left", 11.5);
    label("Made in Brazil", rx, PH - CRIMP - 50, MUTED, "left", 11.5);
  }

  /** Holographic seal with the mark; its film thickness rings outwards. */
  function seal(cx: number, cy: number, r: number) {
    paint(HOLO, (c, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.fill();
    });
    const rings = thin.createRadialGradient(cx, cy, 2, cx, cy, r);
    [40, 200, 90, 230, 60].forEach((g, i) => rings.addColorStop(i / 4, `rgb(255,${g},0)`));
    thin.fillStyle = rings;
    thin.beginPath();
    thin.arc(cx, cy, r, 0, Math.PI * 2);
    thin.fill();
    paint({ color: "rgba(39,42,41,0.45)", rough: 0.6, metal: 0 }, (c, color) => {
      c.strokeStyle = color;
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.stroke();
    });
    paint({ color: "#232725", rough: 0.6, metal: 0 }, (c, color, i) =>
      drawMark(c, cx - r * 0.42, cy - r * 0.42, r * 0.84, fonts.sans, color, inLayer(i, HOLO)),
    );
  }

  // Film crinkle in the height channel only (overlay keeps the empty G and B at zero).
  height.save();
  height.setTransform(1, 0, 0, 1, 0, 0);
  height.globalCompositeOperation = "overlay";
  height.globalAlpha = 0.7;
  height.drawImage(crinkle(), 0, 0, w, h);
  height.restore();

  // Height, roughness and metalness into one texture's three channels.
  const [surface, sctx] = canvas(w, h);
  sctx.drawImage(heightC, 0, 0);
  sctx.globalCompositeOperation = "lighter";
  sctx.drawImage(roughC, 0, 0);
  sctx.drawImage(metalC, 0, 0);
  return { map, surface, film };
}

/**
 * The film's outline: white film, black where the crimp teeth are cut, top
 * and bottom. Shared by both sheets, the lid and the inside (three.js reads
 * an alpha map's green channel). Design resolution is enough for the teeth.
 */
export function pouchAlpha(): HTMLCanvasElement {
  const [c, ctx] = canvas(PACK.width * 100, PACK.height * 100);
  ctx.scale((PACK.width * 100) / PW, (PACK.height * 100) / PH);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PW, PH);
  for (const [y0, down] of [
    [0, false],
    [PH - CRIMP_ZIG, true],
  ] as [number, boolean][]) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, y0, PW, CRIMP_ZIG);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    for (let x = 0; x < PW; x += 14) {
      const tip = down ? y0 + CRIMP_ZIG : y0;
      const base = down ? y0 : y0 + CRIMP_ZIG;
      ctx.moveTo(x, base);
      ctx.lineTo(x + 7, tip);
      ctx.lineTo(x + 14, base);
    }
    ctx.closePath();
    ctx.fill();
  }
  // Tear notches: small V cuts at both ends of the tear line.
  ctx.fillStyle = "#000";
  for (const [x0, dir] of [
    [0, 1],
    [PW, -1],
  ] as [number, number][]) {
    ctx.beginPath();
    ctx.moveTo(x0, TEAR_Y - 5);
    ctx.lineTo(x0 + 8 * dir, TEAR_Y);
    ctx.lineTo(x0, TEAR_Y + 5);
    ctx.closePath();
    ctx.fill();
  }
  return c;
}

let crinkleCache: HTMLCanvasElement | null = null;
/**
 * Film crinkle: three octaves of smooth value noise, stretched sideways (a
 * flow-wrapped film wrinkles along its width), as a grey height field around
 * mid-grey. Seeded and drawn once, small (the noise is smooth), then scaled.
 */
function crinkle(): HTMLCanvasElement {
  if (crinkleCache) return crinkleCache;
  const w = 350;
  const h = 500;
  const [c, ctx] = canvas(w, h);
  const img = ctx.createImageData(w, h);
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const acc = new Float32Array(w * h);
  for (const o of [
    { cell: w / 9, stretch: 2.6, amp: 0.5 },
    { cell: w / 26, stretch: 1.9, amp: 0.32 },
    { cell: w / 70, stretch: 1.3, amp: 0.18 },
  ]) {
    const cx = o.cell * o.stretch;
    const cy = o.cell;
    const gx = Math.ceil(w / cx) + 2;
    const gy = Math.ceil(h / cy) + 2;
    const grid = new Float32Array(gx * gy);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    for (let y = 0; y < h; y++) {
      const fy = y / cy;
      const iy = Math.floor(fy);
      const ty = (fy - iy) * (fy - iy) * (3 - 2 * (fy - iy));
      for (let x = 0; x < w; x++) {
        const fx = x / cx;
        const ix = Math.floor(fx);
        const tx = (fx - ix) * (fx - ix) * (3 - 2 * (fx - ix));
        const a = grid[iy * gx + ix];
        const b = grid[iy * gx + ix + 1];
        const d = grid[(iy + 1) * gx + ix];
        const e = grid[(iy + 1) * gx + ix + 1];
        acc[y * w + x] += o.amp * (a + (b - a) * tx + (d - a + (a - b - d + e) * tx) * ty);
      }
    }
  }
  for (let i = 0; i < acc.length; i++) {
    const v = Math.round(128 + (acc[i] - 0.5) * 52);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  crinkleCache = c;
  return c;
}

/**
 * Finish masks per rarity, drawn in the card's UV space. White = full effect.
 * metal: metallic border (uncommon, special). irid: where the foil lives.
 * rough: surface roughness (dark = glossy). bump: emboss/etch height.
 */
export interface FinishMasks {
  metal: HTMLCanvasElement;
  rough: HTMLCanvasElement;
  irid: HTMLCanvasElement;
  bump: HTMLCanvasElement | null;
  /** Thin-film thickness (red channel) for the foil laminate; null on matte cards. */
  thickness: HTMLCanvasElement | null;
  /** Where the laminate lives (its alpha), when it is not simply the art window. */
  foil: HTMLCanvasElement | null;
  /** Emboss height for the laminate: fine structure the sweep reveals. */
  emboss: HTMLCanvasElement | null;
  /** Where the front's clearcoat applies (the metallic edge alone on the Special Rare). */
  clearcoat: HTMLCanvasElement | null;
}

/**
 * How the holographic film varies across the card, as a thickness map: the
 * colour of a thin-film reflection depends on its thickness, so a pattern
 * here becomes a pattern of hues that shifts as the card tilts.
 * Rare: broad diagonal bands. Ultra: one wide sweep down the other diagonal.
 * Special: a large diagonal sweep with soft ripples.
 */
export function drawIridescenceThickness(card: Card): HTMLCanvasElement | null {
  const layout = layoutOf(card);
  if (layout === "common" || layout === "uncommon") return null;
  const [c, ctx] = canvas(DW, DH);
  const img = ctx.createImageData(DW, DH);
  const d = img.data;
  for (let y = 0; y < DH; y++) {
    for (let x = 0; x < DW; x++) {
      const dg = (x + y) / (DW + DH); // 0..1 along the diagonal
      let t: number;
      if (layout === "rare") {
        t = 0.5 + 0.5 * Math.sin(dg * Math.PI * 7);
      } else if (layout === "extended") {
        // One wide sweep, down the other diagonal, with a slow swell in it.
        const across = (DW - x + y) / (DW + DH);
        t = 0.2 + 0.56 * across + 0.06 * Math.sin((x / DW) * Math.PI * 2);
      } else {
        // Special: one smooth sweep, so the film's colour turns in broad,
        // quiet bands rather than ripples.
        t = 0.22 + 0.56 * dg;
      }
      const v = Math.round(Math.max(0, Math.min(1, t)) * 255);
      const o = (y * DW + x) * 4;
      d[o] = v;
      d[o + 1] = v;
      d[o + 2] = v;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function drawFinishMasks(card: Card): FinishMasks {
  const mk = (fill: string) => {
    const [c, ctx] = canvas(DW, DH);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, DW, DH);
    return [c, ctx] as const;
  };
  const [metal, mctx] = mk("#000");
  const [rough, rctx] = mk("#9a9a9a"); // paper ≈ 0.6
  const [irid, ictx] = mk("#000");
  let bump: HTMLCanvasElement | null = null;
  const a = artRect(card);
  let foil: HTMLCanvasElement | null = null;
  let emboss: HTMLCanvasElement | null = null;
  let clearcoat: HTMLCanvasElement | null = null;
  /** A band between two rounded rects; with `ctx` null, on a fresh black canvas. */
  const ring = (
    ctx: CanvasRenderingContext2D | null,
    color: string,
    outer: [number, number, number, number, number],
    inner: [number, number, number, number, number],
  ): HTMLCanvasElement => {
    const [own, c] = ctx ? [null, ctx] : mk("#000");
    c.save();
    c.fillStyle = color;
    rrect(c, ...outer);
    c.fill();
    c.globalCompositeOperation = "destination-out";
    rrect(c, ...inner);
    c.fill();
    c.restore();
    if (own) {
      // destination-out left the band on transparent; flatten onto black.
      const [flat, fctx] = canvas(DW, DH);
      fctx.fillStyle = "#000";
      fctx.fillRect(0, 0, DW, DH);
      fctx.drawImage(own, 0, 0);
      return flat;
    }
    return metal;
  };
  const plates = (ctx: CanvasRenderingContext2D, pad: number, color: string) => {
    ctx.fillStyle = color;
    rrect(ctx, pad, pad, DW - pad * 2, 54, 8);
    ctx.fill();
    rrect(ctx, pad, DH - pad - PLATE_H, DW - pad * 2, PLATE_H, 8);
    ctx.fill();
  };
  switch (layoutOf(card)) {
    case "uncommon":
      // The metallic frame band and the window mount.
      ring(mctx, "#a0a0a0", [10, 10, DW - 20, DH - 20, 16], [16, 16, DW - 32, DH - 32, 12]);
      ring(mctx, "#a0a0a0", [36, 86, 432, a.h + 10, 8], [a.x, a.y, a.w, a.h, a.r]);
      ring(rctx, "#404040", [10, 10, DW - 20, DH - 20, 16], [16, 16, DW - 32, DH - 32, 12]);
      ring(rctx, "#404040", [36, 86, 432, a.h + 10, 8], [a.x, a.y, a.w, a.h, a.r]);
      break;
    case "rare":
      ictx.fillStyle = "#fff";
      ictx.fillRect(0, 0, DW, a.h + 3);
      rctx.fillStyle = "#3a3a3a";
      rctx.fillRect(0, 0, DW, a.h + 3);
      // The floating title plate stays quiet paper.
      ictx.fillStyle = "#222";
      rrect(ictx, 24, 24, 456, 54, 8);
      ictx.fill();
      rctx.fillStyle = "#9a9a9a";
      rrect(rctx, 24, 24, 456, 54, 8);
      rctx.fill();
      break;
    case "extended": {
      ictx.fillStyle = "#fff";
      ictx.fillRect(0, 0, DW, DH);
      rctx.fillStyle = "#4a4a4a";
      rctx.fillRect(0, 0, DW, DH);
      plates(ictx, 24, "#222");
      plates(rctx, 24, "#9a9a9a");
      const [b, bctx] = mk("#808080");
      bctx.fillStyle = "#8c8c8c";
      for (let y = 0; y < DH; y += 4) bctx.fillRect(0, y, DW, 1);
      bump = b;
      break;
    }
    case "full": {
      // The edge band: a proper metal, glossy, with a bevel in the bump.
      ring(mctx, "#d0d0d0", [8, 8, DW - 16, DH - 16, 18], [14, 14, DW - 28, DH - 28, 12]);
      ring(rctx, "#2a2a2a", [8, 8, DW - 16, DH - 16, 18], [14, 14, DW - 28, DH - 28, 12]);
      plates(rctx, 28, "#9a9a9a");
      const [b, bctx] = mk("#808080");
      bctx.lineWidth = 1;
      const profile = ["#6e6e6e", "#7c7c7c", "#8c8c8c", "#9a9a9a", "#8e8e8e", "#7a7a7a"];
      profile.forEach((v, i) => {
        bctx.strokeStyle = v;
        rrect(bctx, 8.5 + i, 8.5 + i, DW - 17 - i * 2, DH - 17 - i * 2, 18 - i);
        bctx.stroke();
      });
      // The plates stand a hair proud of the art.
      bctx.strokeStyle = "#8c8c8c";
      rrect(bctx, 28.5, 28.5, DW - 57, 53, 8);
      bctx.stroke();
      rrect(bctx, 28.5, DH - 28 - PLATE_H + 0.5, DW - 57, PLATE_H - 1, 8);
      bctx.stroke();
      bump = b;
      clearcoat = ring(null, "#fff", [8, 8, DW - 16, DH - 16, 18], [14, 14, DW - 28, DH - 28, 12]);
      foil = specialFoilMask();
      emboss = specialEmboss();
      break;
    }
    default:
      break;
  }
  return {
    metal,
    rough,
    irid,
    bump,
    thickness: drawIridescenceThickness(card),
    foil,
    emboss,
    clearcoat,
  };
}

/* ------------------------------------------------ the Special Rare's layers */

/** 0..1 position along the card's diagonal for a design-px point. */
const diag = (x: number, y: number): number => (x + y) / (DW + DH);

/** Two broad diagonal bands of full foil across otherwise quiet print. */
function foilBands(x: number, y: number): number {
  const d = diag(x, y);
  const band = (c: number, w: number) => Math.exp(-Math.pow((d - c) / w, 2) * 2);
  return Math.min(1, band(0.3, 0.09) + band(0.66, 0.11));
}

/** The laminate's alpha: full in the bands, quiet elsewhere, none on the plates. */
function specialFoilMask(): HTMLCanvasElement {
  const [c, ctx] = canvas(DW, DH);
  const img = ctx.createImageData(DW, DH);
  const d = img.data;
  for (let y = 0; y < DH; y++) {
    for (let x = 0; x < DW; x++) {
      const v = Math.round(255 * (0.3 + 0.7 * foilBands(x, y)));
      const o = (y * DW + x) * 4;
      d[o] = v;
      d[o + 1] = v;
      d[o + 2] = v;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Quiet paper on the plates, up to their own edge, and under the edge band.
  ctx.fillStyle = "#000";
  rrect(ctx, 28, 28, DW - 56, 54, 8);
  ctx.fill();
  rrect(ctx, 28, DH - 28 - PLATE_H, DW - 56, PLATE_H, 8);
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = "#fff";
  rrect(ctx, 15, 15, DW - 30, DH - 30, 11);
  ctx.fill();
  ctx.restore();
  return c;
}

/**
 * Emboss for the laminate: a fine diagonal etch inside the foil bands and
 * the mark, raised, in the middle of the art. Height only; its highlights
 * come from the sweep as the card tilts.
 */
function specialEmboss(): HTMLCanvasElement {
  const [c, ctx] = canvas(DW, DH);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, DW, DH);
  const img = ctx.getImageData(0, 0, DW, DH);
  const d = img.data;
  for (let y = 0; y < DH; y++) {
    for (let x = 0; x < DW; x++) {
      const w = foilBands(x, y);
      if (w < 0.05) continue;
      // Lines every 5 px along the other diagonal, a little deeper in the band's middle.
      const line = (((x - y) % 5) + 5) % 5 < 1.6 ? 1 : 0;
      const v = Math.round(128 + 34 * w * line);
      const o = (y * DW + x) * 4;
      d[o] = v;
      d[o + 1] = v;
      d[o + 2] = v;
    }
  }
  ctx.putImageData(img, 0, 0);
  // The mark, embossed: a plateau whose edges catch the light.
  ctx.fillStyle = "#9c9c9c";
  ctx.strokeStyle = "#9c9c9c";
  ctx.save();
  ctx.translate(DW / 2 - 96, DH / 2 - 118);
  ctx.scale(3, 3);
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  for (const [x, y, rot, cx, cy] of [
    [31, 11, 8, 44, 30],
    [7, 15, -10, 20, 34],
  ] as const) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.translate(-cx, -cy);
    ctx.beginPath();
    ctx.roundRect(x, y, 26, 38, 4);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  return c;
}
