import type { CueName } from "uisfx";

/**
 * How loud each sound plays. uisfx's `volume` replaces a cue's own level, it
 * does not scale it, so a "quiet" 0.55 played five times louder than the same
 * cue left alone (about 0.2): until 2026-11-30 every repeat was louder than
 * the move it repeated. Levels are set by ear-weighted loudness instead.
 */

/** The player's master volume. */
export const MASTER = 0.35;

/**
 * Each cue at full gain: its loudest 100 ms, K-weighted (LUFS), from the
 * library's own renderer in the "zen" pack. tests/unit/sound.spec.ts measures
 * them again, so a new uisfx that changes one fails there.
 */
export const CUE_LOUDNESS: Partial<Record<CueName, number>> = {
  select: -19.3,
  swipe: -24.3,
  drop: -19.4,
  snap: -22.7,
  "drag-start": -19.1,
  release: -22.5,
  typing: -33,
  expand: -19.4,
  collapse: -20,
  open: -17.7,
  close: -18.5,
  send: -19,
  success: -17.9,
  error: -18,
  "toggle-on": -19.6,
  "toggle-off": -19.9,
};

/** A cue, how loud it lands, and its pitch. */
export interface Hit {
  cue: CueName;
  lufs: number;
  rate?: number;
}

const hit = (cue: CueName, lufs: number, rate?: number): Hit => ({ cue, lufs, rate });

/**
 * The mix, from loudest to quietest by what a move means: the seal giving is
 * the opening's peak, the moves of one row of buttons are level, a repeat is
 * quieter than what it repeats, an error is under a success.
 */
export const MIX = {
  seal: hit("snap", -32),
  pick: hit("select", -34),
  sent: hit("success", -34),
  error: hit("error", -35),
  expand: hit("expand", -35),
  turn: hit("swipe", -36),
  step: hit("select", -36),
  send: hit("send", -36),
  /** A card home in the hand: the wood, and a click over it that a phone's speaker can play (the wood is at 180 Hz). */
  land: hit("drop", -36),
  landClick: hit("snap", -41),
  /** A smaller landing: the stack into the hand, the pack whole again. */
  settle: hit("drop", -38),
  settleClick: hit("snap", -44),
  wholeAgain: hit("snap", -35),
  collapse: hit("collapse", -37),
  open: hit("open", -37),
  toggleOn: hit("toggle-on", -37),
  toggleOff: hit("toggle-off", -37),
  rise: hit("swipe", -37),
  close: hit("close", -38),
  browse: hit("select", -38),
  grip: hit("drag-start", -38),
  release: hit("release", -38),
  /** The empty wrapper falling away, under the rise. */
  fall: hit("swipe", -39, 0.84),
  fan: hit("select", -39),
  /** The kite's loop. */
  loop: hit("swipe", -39, 1.12),
  pageSwap: hit("expand", -39),
  leave: hit("swipe", -41, 0.9),
  range: hit("swipe", -42),
  tick: hit("typing", -43),
  /** The kite's line running out as it draws, for as long as the visitor draws: under the seam's tick. */
  line: hit("typing", -46),
  /** The kite off the paper, once the line is down. */
  lift: hit("swipe", -43, 1.12),
} satisfies Record<string, Hit>;

/** The gain that lands a cue at `lufs`; the cue's own level where it was never measured. */
export function gainFor(cue: CueName, lufs: number): number | undefined {
  const raw = CUE_LOUDNESS[cue];
  if (raw === undefined) return undefined;
  return Math.min(1, 10 ** ((lufs - raw - 20 * Math.log10(MASTER)) / 20));
}

/** Back, left and out sit a shade lower than on, right and in. */
export const BACK_RATE = 0.94;

/** The fan's riffle rises as the cards land and falls as they gather. */
export const riffleRate = (i: number, count: number, rising: boolean): number =>
  0.94 + 0.04 * (rising ? i : count - 1 - i);
