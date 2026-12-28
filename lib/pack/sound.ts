/**
 * UI sounds: semantic cues from uisfx, synthesized locally with Web Audio (no
 * audio files), played on state transitions, on what is laid or torn as far as it
 * goes, and on a few HTML moments. Rules: nothing before the first trusted gesture
 * (browsers refuse it anyway, so the entrance stays silent), nothing on hover,
 * focus or the calendar's days, keys sound like gestures, and a sound answers
 * what is seen when it is seen: a landing at the landing. How loud each plays
 * is in sound-levels.ts.
 */
import {
  createUISFX,
  type CueName,
  type PackName,
  type PlayOptions,
  type UISFXPlayer,
} from "uisfx";
import { BACK_RATE, gainFor, MASTER, MIX, riffleRate, type Hit } from "./sound-levels";
import type { PackState } from "./state";
import { COAST, pullSeal, sealGrip, sealRelease } from "./opening";
import { PACK, TEAR, TIMING } from "./tunables";

export const SOUND = {
  /** "zen": paper folds, soft brush, warm wood. Dev: `?sound=<pack>` auditions another. */
  pack: "zen" as PackName,
  /** Master volume; the mix (sound-levels.ts) is measured against it. */
  volume: MASTER,
  enabledByDefault: true,
  /** localStorage key for the visitor's choice: "on" | "off". */
  storageKey: "pack-sound",
} as const;

const PACKS: readonly PackName[] = [
  "minimal",
  "soft",
  "glass",
  "arcade",
  "mechanical",
  "organic",
  "dreamy",
  "scifi",
  "rubber",
  "cinematic",
  "studio",
  "zen",
];

let player: UISFXPlayer | null = null;
let muting = 0;

/** Development only: `?sound=<pack>` auditions another sound pack. */
function devPack(): PackName | null {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
  const wanted = new URLSearchParams(window.location.search).get("sound");
  return wanted && (PACKS as readonly string[]).includes(wanted) ? (wanted as PackName) : null;
}

function storedChoice(): boolean | null {
  try {
    const v = localStorage.getItem(SOUND.storageKey);
    return v === "on" ? true : v === "off" ? false : null;
  } catch {
    return null;
  }
}

let output: AudioContext | null = null;
const openOutput = (): AudioContext =>
  (output ??= new AudioContext({ latencyHint: "interactive" }));

/**
 * What the player renders into and plays through, in place of an AudioContext
 * of its own: it gives a cue its buffer with no audio output open, so the
 * cues are ready before the gesture that may open one. The output opens with
 * the first call that needs it. A buffer at 48 kHz plays right on any output.
 */
function lateContext(): AudioContext | undefined {
  if (typeof AudioContext === "undefined" || typeof AudioBuffer === "undefined") return undefined;
  const late: Pick<
    AudioContext,
    | "sampleRate"
    | "state"
    | "currentTime"
    | "destination"
    | "createBuffer"
    | "createBufferSource"
    | "createGain"
    | "resume"
  > = {
    sampleRate: 48000,
    get state() {
      return output?.state ?? "suspended";
    },
    get currentTime() {
      return output?.currentTime ?? 0;
    },
    get destination() {
      return openOutput().destination;
    },
    createBuffer: (numberOfChannels, length, sampleRate) =>
      new AudioBuffer({ numberOfChannels, length, sampleRate }),
    createBufferSource: () => openOutput().createBufferSource(),
    createGain: () => openOutput().createGain(),
    resume: () => openOutput().resume(),
  };
  return late as AudioContext;
}

/** The one player, created on first use in the browser. */
export function soundPlayer(): UISFXPlayer | null {
  if (typeof window === "undefined") return null;
  if (!player) {
    player = createUISFX({
      pack: devPack() ?? SOUND.pack,
      volume: SOUND.volume,
      enabled: storedChoice() ?? SOUND.enabledByDefault,
      context: lateContext(),
    });
  }
  return player;
}

let warmed = false;

/**
 * Everything the first sound needs, made while the pack loads: the gesture
 * that unlocks sound is the tap that opens the pack, and whatever is left to
 * it holds the tear back. The cues are rendered ahead (warmCues), and the
 * browser's audio output is started without a sound:
 *
 * - Chrome's first AudioContext opens its audio service, about 100 ms. A
 *   muted blip of silence, which media may play without a gesture, opens it
 *   here; the context then costs 1 ms in the gesture, still 3 ms half a
 *   minute later (measured).
 * - iOS takes about 30 ms to make one. It is made here and left suspended,
 *   which plays nothing and leaves the visitor's own music alone; a blip
 *   would not.
 *
 * Nothing at all when the visitor turned sound off.
 */
export function warmAudio(): void {
  if (typeof window === "undefined" || warmed) return;
  warmed = true;
  const p = soundPlayer();
  if (!p || !p.isEnabled()) return;
  const ios =
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (typeof AudioContext !== "undefined" && typeof AudioBuffer !== "undefined") {
    if (ios) whenIdle(openOutput);
    warmCues(p);
  }
  if (ios) return;
  try {
    // 50 ms of silence: a mono 16-bit WAV at 48 kHz, built here (no file).
    const n = 2400;
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const tag = (at: number, s: string) =>
      [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
    tag(0, "RIFF");
    v.setUint32(4, 36 + n * 2, true);
    tag(8, "WAVE");
    tag(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 48000, true);
    v.setUint32(28, 96000, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    tag(36, "data");
    v.setUint32(40, n * 2, true);
    const url = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
    const blip = new Audio(url);
    blip.muted = true;
    blip
      .play()
      .catch(() => {})
      .finally(() => setTimeout(() => URL.revokeObjectURL(url), 1000));
  } catch {
    /* no warm-up: the first gesture pays for the audio service instead */
  }
}

/** When a gesture first unlocked sound (performance.now). */
let unlockedAt = -Infinity;

/**
 * Call from every trusted gesture. The first one unlocks sound; a later one
 * takes it back after a call, Siri or the lock screen interrupted it (iOS
 * leaves the context stopped, and only a gesture may start it again). With
 * sound off nothing is opened.
 */
export function unlockSound(): void {
  const p = soundPlayer();
  if (!p || !p.isEnabled()) return;
  if (unlockedAt < 0) unlockedAt = performance.now();
  p.unlock()
    .then((ok) => {
      if (ok) warmCues(p);
    })
    .catch(() => {});
}

function whenIdle(fn: () => void): void {
  if (typeof window.requestIdleCallback === "function")
    window.requestIdleCallback(fn, { timeout: 500 });
  else setTimeout(fn, 50);
}

let warming = false;

/**
 * A cue is synthesised on the main thread the first time it plays, which can
 * cost a frame at the very moment it answers (2 to 12 ms each here, four
 * times that on a slow phone). Every cue in the mix is rendered ahead, one
 * per idle moment, the opening's own first. Should the first tap come before
 * they are done, the others wait until the opening has played.
 */
function warmCues(p: UISFXPlayer): void {
  if (warming) return;
  warming = true;
  const opening = new Set<CueName>([
    ...Object.values(MOMENTS).map((m) => m.hit.cue),
    MIX.fall.cue,
    MIX.settle.cue,
    MIX.settleClick.cue,
  ]);
  const queue = Array.from(
    new Set<CueName>([...Array.from(opening), ...Object.values(MIX).map((h: Hit) => h.cue)]),
  );
  const next = () => {
    const cue = queue[0];
    if (!cue) return;
    const wait = opening.has(cue) ? 0 : unlockedAt + OPENING_MS - performance.now();
    if (wait > 0) {
      setTimeout(next, wait);
      return;
    }
    queue.shift();
    p.preload([cue])
      .catch(() => {})
      .finally(() => whenIdle(next));
  };
  whenIdle(next);
}

/** The opening lasts about four seconds from its first gesture. */
const OPENING_MS = 5000;

/**
 * Until the first tap or key the browser keeps the output silent, and a cue
 * started then is not lost: it waits, and sounds when the output opens. On
 * iPhones a drag does not count, so a pack torn open by hand saved its whole
 * score up for the next tap, all at once. A cue is heard in its moment or not
 * at all.
 */
const mayBeHeard = (): boolean =>
  output?.state === "running" || navigator.userActivation?.hasBeenActive !== false;

function playSound(cue: CueName, options?: PlayOptions): void {
  const p = soundPlayer();
  if (!p || !p.isEnabled() || !mayBeHeard()) return;
  try {
    p.play(cue, options);
  } catch {
    /* a sound is never worth an error */
  }
}

/** Plays a hit of the mix. */
export function playHit(h: Hit, options?: PlayOptions): void {
  playSound(h.cue, { volume: gainFor(h.cue, h.lufs), playbackRate: h.rate, ...options });
}

type PageCue = "expand" | "collapse";
const PAGE_CUE = "page-cue";

/**
 * A press that loads its page whole: the sheet comes up, or goes. The browser
 * ends this page's sound some 50 ms after the press. Chrome lets the site's
 * next page sound without a gesture of its own, so there the cue comes in with
 * that page (playCarried); elsewhere it answers the press, for what there is
 * of it.
 */
export function playAcross(cue: PageCue): void {
  if ("chrome" in window)
    try {
      sessionStorage.setItem(PAGE_CUE, `${cue} ${Date.now()}`);
      return;
    } catch {
      /* no storage: on the press then */
    }
  playHit(MIX[cue]);
}

/** The cue the page before left for this one: with it on screen, or not at all. */
export function playCarried(): void {
  let left: string | null = null;
  try {
    left = sessionStorage.getItem(PAGE_CUE);
    sessionStorage.removeItem(PAGE_CUE);
  } catch {
    return;
  }
  const [cue, at] = left?.split(" ") ?? [];
  if ((cue !== "expand" && cue !== "collapse") || Date.now() - Number(at) > 4000) return;
  const shown = performance.getEntriesByType("paint")[0]?.startTime;
  if (shown !== undefined && performance.now() - shown > 350) return;
  unlockSound();
  playHit(MIX[cue]);
}

export function soundEnabled(): boolean {
  return soundPlayer()?.isEnabled() ?? storedChoice() ?? SOUND.enabledByDefault;
}

/** The toggle: on plays its own confirmation; off lets the "off" cue finish first. */
export function setSoundEnabled(on: boolean): void {
  // What the speaker in the bar shows (see SOUND_OFF in app/layout.tsx).
  document.documentElement.toggleAttribute("data-muted", !on);
  const p = soundPlayer();
  if (!p) return;
  try {
    localStorage.setItem(SOUND.storageKey, on ? "on" : "off");
  } catch {
    /* no storage: the choice lasts the session */
  }
  if (on) {
    muting++;
    p.setEnabled(true);
    playHit(MIX.toggleOn);
    return;
  }
  const token = ++muting;
  const { cue: off, lufs } = MIX.toggleOff;
  const cue = p.play(off, { volume: gainFor(off, lufs) });
  const mute = () => {
    if (token === muting) p.setEnabled(false);
  };
  if (cue) cue.ended.then(mute, mute);
  else mute();
}

/**
 * The opening and the put-away are scored on their timelines, not on state
 * changes: one physical event, every sound answering something visible, all
 * in the cards' own vocabulary (movement, selection, input) so the sequence
 * reads as one language with the hand. Development only: `?cue=tick:typing,
 * seal:release` overrides a moment, `?soundlab=1` shows the lab. Production
 * plays the mix.
 */
export type Moment = "grip" | "tick" | "seal" | "rise" | "fan" | "release";

interface MomentSpec {
  label: string;
  /** When it plays. */
  when: string;
  hit: Hit;
  candidates: readonly CueName[];
}

export const MOMENTS: Record<Moment, MomentSpec> = {
  grip: {
    label: "Grip",
    when: "the hand pinches the strip's corner",
    hit: MIX.grip,
    candidates: ["drag-start", "press", "long-press", "focus"],
  },
  tick: {
    label: "Seam",
    when: "every twelfth of the seam torn, following the hand, rising in pitch",
    hit: MIX.tick,
    candidates: ["typing", "hover", "progress-step", "seek", "check"],
  },
  seal: {
    label: "Seal gives",
    when: "the last of the seam rips and the strip lets go",
    hit: MIX.seal,
    candidates: ["snap", "release", "drop", "reorder", "open"],
  },
  rise: {
    label: "Stack rises",
    when: "the cards slide up through the mouth",
    hit: MIX.rise,
    candidates: ["swipe", "drag-start", "seek", "hover"],
  },
  fan: {
    label: "Fan",
    when: "each card lands in the hand, five in a riffle (the hand's own cue)",
    hit: MIX.fan,
    candidates: ["select", "reorder", "check", "hover", "typing"],
  },
  release: {
    label: "Tear abandoned",
    when: "the strip is let go before the seam commits and lies back down",
    hit: MIX.release,
    candidates: ["release", "cancel", "undo", "drop", "deselect"],
  },
};

const momentOverrides: Partial<Record<Moment, CueName>> = {};
let urlOverridesRead = false;

function readUrlOverrides(): void {
  if (urlOverridesRead || process.env.NODE_ENV === "production" || typeof window === "undefined")
    return;
  urlOverridesRead = true;
  const raw = new URLSearchParams(window.location.search).get("cue");
  if (!raw) return;
  for (const part of raw.split(",")) {
    const [m, c] = part.split(":");
    const spec = MOMENTS[m as Moment];
    if (spec && c && (spec.candidates as readonly string[]).includes(c))
      momentOverrides[m as Moment] = c as CueName;
  }
}

export function momentCue(moment: Moment): CueName {
  readUrlOverrides();
  return momentOverrides[moment] ?? MOMENTS[moment].hit.cue;
}

/** A moment's hit, with the lab's cue when it chose another. */
const hitFor = (moment: Moment): Hit => ({ ...MOMENTS[moment].hit, cue: momentCue(moment) });

/** Development only: the lab sets a moment's cue for this page and writes it to the URL. */
export function setMomentCue(moment: Moment, cue: CueName): void {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return;
  readUrlOverrides();
  momentOverrides[moment] = cue;
  const url = new URL(window.location.href);
  const parts = (Object.keys(MOMENTS) as Moment[])
    .filter((m) => momentOverrides[m] && momentOverrides[m] !== MOMENTS[m].hit.cue)
    .map((m) => `${m}:${momentOverrides[m]}`);
  if (parts.length) url.searchParams.set("cue", parts.join(","));
  else url.searchParams.delete("cue");
  window.history.replaceState(window.history.state, "", url);
}

/** Development only: hear a moment as it would play now. */
export function playMoment(moment: Moment, cue?: CueName): void {
  const h = hitFor(moment);
  playHit(cue ? { ...h, cue } : h);
}

export const SOUND_PACKS = PACKS;

/** Development only: switch the pack live (the lab's pack row). */
export function setSoundPack(pack: PackName): void {
  if (process.env.NODE_ENV === "production") return;
  soundPlayer()?.setPack(pack);
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (pack === SOUND.pack) url.searchParams.delete("sound");
  else url.searchParams.set("sound", pack);
  window.history.replaceState(window.history.state, "", url);
}

/* ------------------------------------------------------------ the seam */

/** The seam ticks in twelfths; each tick a little higher than the last. */
const SEAM = { steps: 12, rateFrom: 0.9, rateTo: 1.35, gapMs: 14 } as const;

let seamStep = 0;

/**
 * The pouch calls this with the tear progress while the hand is on the strip
 * or the timeline runs it. A frame that crosses two twelfths still ticks
 * twice, a moment apart.
 */
export function tearProgress(p: number): void {
  const step = Math.floor(p * SEAM.steps + 1e-6);
  if (step <= seamStep) {
    if (step < seamStep) seamStep = step; // the strip laid back down a little
    return;
  }
  const from = seamStep + 1;
  seamStep = step;
  const tick = (k: number) =>
    playHit(hitFor("tick"), {
      playbackRate: SEAM.rateFrom + ((SEAM.rateTo - SEAM.rateFrom) * k) / (SEAM.steps - 1),
      retrigger: "overlap",
      cooldownMs: 0,
    });
  // The last twelfth is the seal giving.
  for (let k = from; k <= Math.min(step, SEAM.steps - 1); k++) {
    if (k === from) tick(k);
    else setTimeout(() => tick(k), (k - from) * SEAM.gapMs);
  }
}

export function resetSeam(): void {
  seamStep = 0;
}

/* ------------------------------------------------------- the kite's line */

/** It ticks as the seam does, once every so much of it (units of the sheet, 1008 across), higher the higher the kite. */
const LINE = { every: 64, gapMs: 42, rateFrom: 0.86, rateTo: 1.3 } as const;

let run = 0;
let ticked = -Infinity;

/** `by` more of the line is laid, with the kite `up` the sheet (0 its foot, 1 its top). */
export function lineRuns(by: number, up: number): void {
  run += by;
  const now = performance.now();
  if (run < LINE.every || now - ticked < LINE.gapMs) return;
  run = 0;
  ticked = now;
  playHit(MIX.line, {
    playbackRate: LINE.rateFrom + (LINE.rateTo - LINE.rateFrom) * up,
    retrigger: "overlap",
    cooldownMs: 0,
  });
}

/* -------------------------------------------------------- the timelines */

/** A minimal view of a GSAP timeline, so this module needs no GSAP import. */
interface Scorable {
  call: (fn: () => void, params?: unknown[], position?: string | number) => unknown;
}

/** Five quick cues, one per card, the fan's own stagger; rising as they land, falling as they gather. */
function riffle(
  tl: Scorable,
  at: string | number,
  stagger: number,
  count: number,
  rising: boolean,
): void {
  const h = hitFor("fan");
  for (let i = 0; i < count; i++) {
    const pos = typeof at === "number" ? at + stagger * i : `${at}+=${(stagger * i).toFixed(3)}`;
    tl.call(
      () =>
        playHit(h, {
          playbackRate: riffleRate(i, count, rising),
          retrigger: "overlap",
          cooldownMs: 0,
        }),
      undefined,
      pos,
    );
  }
}

/** Something lands: the wood and the click over it, together. */
const landing = (wood: Hit, click: Hit) => () => {
  playHit(wood, { retrigger: "overlap" });
  playHit(click, { retrigger: "overlap" });
};

/** The opening, from the choreographer's labels: the seal gives at `free`. */
export function scoreSeal(tl: Scorable, free: string): void {
  tl.call(() => playHit(hitFor("seal")), undefined, free);
}

/**
 * Then the stack rises at `rise`, the empty wrapper falls away under it at
 * `fall`, the stack lands as the fan takes it, and the cards riffle out from
 * `fan`.
 */
export function scoreOpening(
  tl: Scorable,
  labels: { rise: string; fall: string; fan: string },
  fanStagger: number,
  count: number,
): void {
  tl.call(() => playHit(hitFor("rise")), undefined, labels.rise);
  tl.call(() => playHit(MIX.fall, { retrigger: "overlap" }), undefined, labels.fall);
  tl.call(landing(MIX.settle, MIX.settleClick), undefined, `${labels.fan}-=0.05`);
  riffle(tl, labels.fan, fanStagger, count, true);
}

/** Reduced motion: no ceremony, so the seal and the riffle land together. */
export function scoreOpeningBrief(tl: Scorable, count: number): void {
  tl.call(() => playHit(hitFor("seal")), undefined, 0);
  riffle(tl, 0.04, 0.035, count, true);
}

/** The put-away without its ceremony (reduced motion): the cards gather in a falling riffle, then the pack is whole again. */
export function scoreReplay(tl: Scorable, duration: number, count: number): void {
  riffle(tl, 0, Math.min(0.05, duration / (count + 2)), count, false);
  tl.call(landing(MIX.settle, MIX.wholeAgain), undefined, Math.max(0, duration - 0.06));
}

/**
 * The put-away, at the moments its plan gives (lib/pack/put-away.ts): the
 * opening's own cues, backward. The cards gather in a falling riffle, the
 * stack slides back in a shade lower than it rose and lands in the pack, the
 * seam closes in the tear's ticks, falling, and the pack is whole again.
 */
export function scorePutAway(
  tl: Scorable,
  marks: { slide: number; landed: number; seam: number[]; whole: number },
  count: number,
): void {
  riffle(tl, 0, 0.05, count, false);
  tl.call(() => playHit({ ...hitFor("rise"), rate: BACK_RATE }), undefined, marks.slide);
  tl.call(landing(MIX.settle, MIX.settleClick), undefined, marks.landed);
  const last = SEAM.steps - 1;
  marks.seam.forEach((at, k) => {
    const rate = SEAM.rateFrom + ((SEAM.rateTo - SEAM.rateFrom) * (last - k)) / last;
    tl.call(
      () => playHit(hitFor("tick"), { playbackRate: rate, retrigger: "overlap", cooldownMs: 0 }),
      undefined,
      at,
    );
  });
  tl.call(() => playHit(MIX.wholeAgain), undefined, marks.whole);
}

/** The hand joined into its picture: it gathers in a falling riffle and lies down edge to edge. */
export function scoreJoin(tl: Scorable, at: number, laid: number, count: number): void {
  riffle(tl, at, 0.05, count, false);
  tl.call(landing(MIX.settle, MIX.settleClick), undefined, laid);
}

/** And dealt from it again, as at the end of the opening. */
export function scorePart(tl: Scorable, at: number, stagger: number, count: number): void {
  tl.call(landing(MIX.settle, MIX.settleClick), undefined, Math.max(0, at - 0.05));
  riffle(tl, at, stagger, count, true);
}

/** A card put back sounds as it leaves and as it comes flat in the hand. */
export function scorePutBack(tl: Scorable, landAt: number): void {
  tl.call(() => playHit(MIX.leave), undefined, 0);
  tl.call(landing(MIX.land, MIX.landClick), undefined, landAt);
}

/**
 * Development only: the lab's "In sequence", with the real timeline's gaps:
 * the opening, then the put-away at the moments its plan gives (`putAway`).
 */
export function previewOpening(putAway: Parameters<typeof scorePutAway>[1]): void {
  resetSeam();
  const from = sealGrip(TIMING.autoTear, TEAR.handEnd.x).target;
  /** When the hand passes `p` of the seam. */
  const passes = (p: number) => {
    const x = -PACK.width / 2 + TEAR.bite + (PACK.width - TEAR.bite) * p;
    const k = Math.max(0, (x - from) / (TEAR.handEnd.x - from));
    return sealRelease(TIMING.autoTear, k, pullSeal);
  };
  const run = passes(1) * 1000;
  for (let i = 1; i < SEAM.steps; i++) {
    const at = passes(i / SEAM.steps);
    setTimeout(() => tearProgress(i / SEAM.steps), at * 1000);
  }
  const tl: Scorable = {
    call: (fn, _p, at) => setTimeout(fn, run + Number(at ?? 0) * 1000),
  };
  const rise = TIMING.coast.riseDelay;
  const fan = rise + COAST.riffle;
  tl.call(() => playHit(hitFor("seal")), undefined, 0);
  tl.call(() => playHit(hitFor("rise")), undefined, rise);
  tl.call(() => playHit(MIX.fall, { retrigger: "overlap" }), undefined, rise + COAST.fall);
  tl.call(landing(MIX.settle, MIX.settleClick), undefined, fan - 0.05);
  riffle(tl, fan, TIMING.fanStagger, 5, true);
  setTimeout(() => {
    const fake: Scorable = { call: (fn, _p, at) => setTimeout(fn, Number(at ?? 0) * 1000) };
    scorePutAway(fake, putAway, 5);
  }, run + 3800);
}

export const currentSoundPack = (): PackName => devPack() ?? SOUND.pack;

/** Back and left sit a shade lower than on and right. */
const toward = (h: Hit, from: number, to: number): Hit =>
  to < from ? { ...h, rate: BACK_RATE } : h;

/** A card passing the front of a phone's hand as it runs on through. */
export function playPass(from: number, to: number): void {
  playHit(toward(MIX.browse, from, to), { retrigger: "overlap", cooldownMs: 0 });
}

/**
 * The hit a transition earns, if any. Reading the state machine keeps every
 * sound in one place and out of the gesture code.
 */
export function hitForTransition(prev: PackState, next: PackState): Hit | null {
  if (prev === next) return null;
  // The tear, the opening and a put back are scored on the choreographer's timeline.
  if (next.phase === "tearing") return prev.phase === "sealed" ? hitFor("grip") : null;
  // A page opened from the top bar closes onto whatever is under it,
  // or brings its card back to the others.
  if (prev.phase === "unfolded" && prev.over && next.phase !== "unfolded")
    return next.phase === "fallback" ? null : MIX.collapse;
  if (next.phase === "opening") return null;
  if (next.phase === "inspecting") {
    if (prev.phase === "hand") return MIX.pick;
    if (prev.phase === "unfolded") return MIX.collapse;
    if (prev.phase === "inspecting") {
      if (prev.side !== next.side) return MIX.turn;
      if (prev.index !== next.index) return toward(MIX.step, prev.index, next.index);
    }
    return null;
  }
  if (next.phase === "hand") {
    // A swipe or a pill moves the fan; keys and Tab focus stay silent.
    if (prev.phase === "hand" && prev.focus !== next.focus && next.via !== "keyboard")
      return toward(MIX.browse, prev.focus, next.focus);
    return null;
  }
  // Page to page (Write to me from /work) is the same cue, quieter: the paper
  // stays up and only its page changes.
  if (next.phase === "unfolded") {
    if (prev.phase !== "unfolded") return MIX.expand;
    return prev.route === next.route ? null : MIX.pageSwap;
  }
  if (next.phase === "sealed" && prev.phase === "tearing") return hitFor("release");
  // A put-away is scored on its timeline (the riffle back, then the seal).
  return null;
}
