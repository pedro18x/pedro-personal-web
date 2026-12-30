"use client";

import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useCoastHold } from "./use-coast-hold";
import { useCoastWind } from "./use-coast-wind";
import { useEffect, useLayoutEffect, useRef, type Dispatch } from "react";
import * as THREE from "three";
import {
  gatherPose,
  handPose,
  inspectPose,
  isMobile,
  oneCardHand,
  liftAlong,
  openingFanPose,
  packPose,
  coastPose,
  droppedPose,
  recededPose,
  stackPose,
  wideDealPose,
  worldPerPx,
  zoomPose,
  pose,
  fallUnseen,
  type Pose,
  type Viewport,
} from "@/lib/pack/layout";
import { handRest, nearestTurn, tearY, type Rig } from "@/lib/pack/rig";
import {
  applyEntrance,
  buildEntrance,
  cubicBezier,
  finishEntrance,
  primeEntrance,
  restCamera,
  restGraze,
  settleEntrance,
  type EntranceBeat,
} from "@/lib/pack/entrance";
import { floatedFor } from "@/lib/pack/preroll";
import {
  COAST,
  coastClock,
  coastHoldAt,
  dealtBy,
  openingAt,
  pullSeal,
  pullOn,
  sealGrip,
  sealRelease,
} from "@/lib/pack/opening";
import { DEALT_EASE, takeOver } from "@/lib/pack/dealt";
import { headerBox, headerPicture } from "./page-stain";
import { planPutAway, type PutAway } from "@/lib/pack/put-away";
import { PAGE_PICTURE, type PictureTrip } from "@/lib/pack/page-picture";
import { placeFan, restFan, runFor, runIn, turnFan } from "@/lib/pack/fan-turn";
import { releaseEase } from "@/lib/pack/release";
import { stillSpin } from "@/lib/pack/spin";
import type { PackEvent, PackState } from "@/lib/pack/state";
import { cards } from "@/lib/cards";
import { dissolveStage } from "./dissolve";
import {
  CAMERA,
  CARD,
  DEALT,
  EASE,
  ENTRANCE,
  HAND,
  IDLE,
  PACK,
  PAGE_TRIP,
  PUT_AWAY,
  SPIN,
  TEAR,
  TIMING,
} from "@/lib/pack/tunables";
import {
  playPass,
  resetSeam,
  scoreJoin,
  scoreOpening,
  scoreOpeningBrief,
  scorePart,
  scorePutAway,
  scorePutBack,
  scoreReplay,
  scoreSeal,
} from "@/lib/pack/sound";

interface ChoreographerProps {
  state: PackState;
  dispatch: Dispatch<PackEvent>;
  rig: Rig;
  reducedMotion: boolean;
  /** The visitor has paused the artwork: the joined picture's wind waits too. */
  paused: boolean;
  /** Whether the opening scene plays after readiness: decides the first frame's composition. */
  willArrive: boolean;
  onBeat?: (beat: EntranceBeat) => void;
  /** The joined picture's kite was pressed into a loop. */
  onLoop: () => void;
  /** The sealed pack is whole: a put-away closed its seam, or there was none to wait for. */
  onResealed?: () => void;
}

declare global {
  interface Window {
    /** Development only: scrub the opening scene. */
    __packEntrance?: {
      beats: Record<string, number>;
      duration: number;
      seek: (t: number) => void;
      play: () => void;
      pause: () => void;
      rate: (r: number) => void;
      time: () => number;
    };
    /** Development only: pause the opening scene at this time as soon as it starts. */
    __packEntranceHold?: number;
    /** Development only: the move in progress, to pause, seek or slow. */
    __packTimeline?: gsap.core.Timeline;
    /** Development only: every move starts at this rate; 0 holds it on its first frame. */
    __packRate?: number;
  }
}

const set = (dst: Pose, src: Pose) => Object.assign(dst, src);

/** How fast a move still under way takes this value along (per second). */
function speedOf<K extends string>(value: Record<K, number>, key: K) {
  const tween = gsap
    .getTweensOf(value)
    .find((t) => key in t.vars && t.time() > 0 && t.time() < t.duration());
  if (!tween) return 0;
  const { [key]: to, ease } = tween.vars;
  const go: (t: number) => number =
    typeof ease === "function" ? ease : gsap.parseEase(ease ?? "power1.out");
  const [at, h] = [tween.time() / tween.duration(), 1e-3];
  const slope = (go(at + h) - go(at - h)) / (2 * h);
  return (((to - value[key]) / Math.max(1e-3, 1 - go(at))) * slope) / tween.duration();
}

/** `ease` for a move that begins at a speed of its own: so many of its lengths in its time. */
const underWay =
  (ease: (t: number) => number, speed: number) =>
  (t: number): number =>
    ease(t) + (speed - ease(1e-3) * 1e3) * t * (1 - t) ** 6;

/** A card on edge lies down: quick at first, then softly onto its side. */
const LAY = (t: number) => 1 - (1 - t) ** 4;

/** Has a move's first frame be one frame long, however long it took to set up. */
function fromNextFrame(timeline: gsap.core.Timeline) {
  const start = (time: number) => {
    const root = gsap.globalTimeline;
    // Stopped before its first frame: moving its start would set it going again.
    if (timeline.parent) timeline.startTime((time - 1 / 60 - root.startTime()) * root.timeScale());
  };
  gsap.ticker.add(start, true, true);
}

/**
 * A page that is being built holds up a frame or two of the move that leads
 * to it: the move waits for them at its start, it does not skip them. Once
 * on its way (or on a device where every frame is long) it keeps time.
 */
function evenStart(rig: Rig, timeline: gsap.core.Timeline, score: gsap.core.Timeline) {
  let last = gsap.ticker.time;
  rig.waited = 0;
  const tick = (time: number) => {
    const root = gsap.globalTimeline;
    const late = time - last - 1 / 30;
    last = time;
    if (!timeline.parent || rig.waited > 0.25 || timeline.time() > 0.3)
      return gsap.ticker.remove(tick);
    if (late < 0.02) return;
    rig.waited += late;
    // Its sounds are on it, unless it is a dissolve.
    for (const line of score === timeline ? [timeline] : [timeline, score])
      if (line.parent) line.startTime(line.startTime() + late * root.timeScale());
  };
  gsap.ticker.add(tick, false, true);
}

const depthAt = (z: number) => (CAMERA.distance - z) / CAMERA.distance;

/** The same card nearer to the window (or further), looking just as it does now. */
function atDepth(from: Pose, z: number): Pose {
  const k = depthAt(z) / depthAt(from.z);
  return { ...from, x: from.x * k, y: from.y * k, s: from.s * k, z };
}

/**
 * The ease of one coordinate of a card that also comes nearer, so that what the
 * window shows of the move is `ease` and nothing else. Nearer is further from
 * the window's middle too: cards coming up from its foot went down first.
 * `near`: the depth's own ease, over the first `share` of the move.
 */
function asSeen(
  [from, to]: [number, number],
  [zFrom, zTo]: [number, number],
  ease: (t: number) => number,
  near: (t: number) => number,
  share: number,
) {
  const [a, b] = [from / depthAt(zFrom), to / depthAt(zTo)];
  return (t: number) => {
    if (t >= 1 || Math.abs(to - from) < 1e-4) return t;
    const z = zFrom + (zTo - zFrom) * near(Math.min(1, t / share));
    return ((a + (b - a) * ease(t)) * depthAt(z) - from) / (to - from);
  };
}

/**
 * The way back into the hand for a card that is still on its way to the tray.
 * It takes the tray's own depth and way up, and keeps the bit of its way down
 * that it had left, fading out: so it passes under the card coming back, as
 * the others do, and never through it.
 */
function fromTheTray(c: Pose, tray: Pose, home: Pose, over: number, share: number) {
  set(c, atDepth(c, tray.z));
  const [ease, near] = [gsap.parseEase(EASE.rejoin), gsap.parseEase(EASE.out)];
  const way = (key: "x" | "y" | "s") => {
    const [from, to, start] = [c[key], home[key], tray[key]];
    const path = key === "s" ? ease : asSeen([start, to], [tray.z, home.z], ease, near, share);
    return {
      [key]: to,
      duration: over,
      ease: (t: number) => {
        if (t >= 1 || Math.abs(to - from) < 1e-4) return t;
        const left = (1 - Math.min(1, t / share)) ** 4;
        return (start + (to - start) * path(t) + (from - start) * left - from) / (to - from);
      },
    };
  };
  return [way("x"), way("y"), way("s")];
}

/** A hair to the left on phones, so the kite off the print's edge clears the screen's. */
export function heldCard(
  vp: Viewport,
  state: Extract<PackState, { phase: "inspecting" }>,
  drawn = false,
) {
  const target = inspectPose(vp, drawn);
  if (isMobile(vp) && state.side === "back" && cards[state.index].id === "interests") {
    target.x -= CARD.width * target.s * 0.018;
  }
  return target;
}

/** The card a picture is the front of, as large and as turned as that has it in the window now. */
function picturedCard(vp: Viewport, { route, at, quad }: PictureTrip, z: number): Partial<Pose> {
  const header = at.v < 1 && quad ? null : headerPicture(true);
  if (!header && !quad) return {};
  const { left, right, top, bottom } = header ? headerBox(header) : new DOMRect();
  const [x0, y0, x1, y1, , , x3, y3] = header
    ? [left, top, right, top, right, bottom, left, bottom]
    : quad!;
  const { front, width, height } = PAGE_PICTURE[route];
  const [across, down] = [(front.x + front.w / 2) / width, (front.y + front.h / 2) / height];
  const scale = worldPerPx(vp) * depthAt(z);
  return {
    x: (x0 + (x1 - x0) * across + (x3 - x0) * down - vp.width / 2) * scale,
    y: (vp.height / 2 - y0 - (y1 - y0) * across - (y3 - y0) * down) * scale,
    z,
    rz: -Math.atan2(y1 - y0, x1 - x0),
    s: (Math.hypot(x1 - x0, y1 - y0) * (front.w / width) * scale) / CARD.width,
  };
}

/** The card the kite's page left with, where its copy still stands (towardCards). */
function carriedPose(vp: Viewport): Pose | null {
  const page = document.querySelector(".page-carry");
  const side = page?.querySelector<HTMLElement>(".bay")?.dataset.side;
  const print = page?.querySelector(side === "left" ? ".coast" : ".beacon");
  const seen = print?.getBoundingClientRect();
  if (!seen?.height) return null;
  const wpp = worldPerPx(vp);
  return {
    ...inspectPose(vp),
    x: (seen.left + seen.width / 2 - vp.width / 2) * wpp,
    y: (vp.height / 2 - seen.top - seen.height / 2) * wpp,
    z: 0,
    s: (seen.height * wpp) / CARD.height,
  };
}

/** The five cards where the 404 page left with them, or null when the cards are not come from there. */
function carriedFan(vp: Viewport): Pose[] | null {
  const prints = [...document.querySelectorAll<HTMLElement>(".page-carry .lost-card img")];
  if (prints.length !== cards.length) return null;
  const wpp = worldPerPx(vp);
  return prints.map((img, i) => {
    const box = img.getBoundingClientRect();
    const { a, b } = new DOMMatrix(getComputedStyle(img.parentElement!).transform);
    return pose({
      x: (box.left + box.width / 2 - vp.width / 2) * wpp,
      y: (vp.height / 2 - box.top - box.height / 2) * wpp,
      z: i * 0.05,
      rz: -Math.atan2(b, a),
      s: (img.offsetHeight * wpp) / CARD.height,
    });
  });
}

/**
 * The first cards where their pictures are (DealtCards), on their way up:
 * each one's pose, and how it goes on from there. Null where none show.
 */
function dealtCards(vp: Viewport, to: (i: number) => Pose) {
  const wpp = worldPerPx(vp);
  const dealt = [...document.querySelectorAll<HTMLElement>(".dealt")].filter(
    (el) => el.offsetHeight,
  );
  if (!dealt.length) return null;
  return cards.map(({ id }, i) => {
    const el = dealt.length === 1 ? dealt.find((one) => one.dataset.card === id) : dealt[i];
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const { z } = to(i);
    const scale = (wpp * (CAMERA.distance - z)) / CAMERA.distance;
    const run = el.getAnimations()[0];
    const { duration, progress } = run?.effect?.getComputedTiming() ?? {};
    const done = progress ?? 1;
    const ease = cubicBezier(...DEALT_EASE);
    const [at, left] = [ease(done), 1 - done];
    return {
      from: pose({
        x: (box.left + box.width / 2 - vp.width / 2) * scale,
        y: (vp.height / 2 - box.top - box.height / 2) * scale,
        z,
        rz: (-parseFloat(getComputedStyle(el).rotate) * Math.PI) / 180 || 0,
        s: (el.offsetHeight * scale) / CARD.height,
      }),
      duration: (Number(duration ?? 0) * left) / 1000,
      ease: (t: number) => (at < 1 ? (ease(done + left * t) - at) / (1 - at) : t),
    };
  });
}

/**
 * A put-away in flight (lib/pack/put-away.ts): its plan, how far through it
 * is in seconds, and what it says along the way (its score, and the word to
 * the page that the seam is whole). Each cue plays once, as the clock passes
 * it, so a put-away carried on by a later timeline keeps the rest of them.
 */
interface PutAwayRun {
  plan: PutAway;
  clock: { t: number };
  cues: { at: number; play: () => void }[];
  next: number;
}

const euler = new THREE.Euler();

/**
 * Brings a turned pack back to the front: the scene slerps the spin home
 * along `packReturn` on an ease-out. Its tween runs outside the phase's
 * timeline, so a phase that cuts in (a tear, an opening, a pick from the
 * sealed pack) never leaves the return frozen part way, which would hold
 * the pack turned and keep the renderer drawing every frame. A press on the
 * pack drops it and spins from where the return had it.
 */
function returnHome(rig: Rig, duration: number) {
  const ret = { from: rig.packSpin.clone(), t: 0 };
  rig.packReturn = ret;
  gsap.to(ret, { t: 1, duration, ease: "none" });
}

/**
 * Whether the pack is turned at all, about any axis, by more than about a
 * degree. Where the face points is not enough: a drag that loops (right,
 * up, left) can leave the face square to the camera and the pack rolled
 * about the view axis.
 */
function packTurned(rig: Rig): boolean {
  return Math.abs(rig.packSpin.w) < 0.99995;
}

/**
 * Turns state transitions into GSAP timelines on the rig and reports
 * completion back as events. One master timeline at a time: a new
 * transition kills the previous one, so stale callbacks never fire.
 */
export function Choreographer({
  state,
  dispatch,
  rig,
  reducedMotion,
  paused,
  willArrive,
  onBeat,
  onLoop,
  onResealed,
}: ChoreographerProps) {
  // Read when it is called: a put-away outlives the effect run that began it.
  const resealed = useRef(onResealed);
  resealed.current = onResealed;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const get = useThree((s) => s.get);
  const prev = useRef<PackState | null>(null);
  const tl = useRef<gsap.core.Timeline | null>(null);
  // A GSAP update can arrive just before Fiber consumes its pending draw.
  // Requeuing from inside that draw keeps the next refresh, too. Completed
  // timelines detach from their parent, and a paused coast has its own wind.
  useFrame(() => {
    const timeline = tl.current;
    if (timeline?.parent && timeline.isActive()) return invalidate();
    // The hand's own moves (hover, a swipe's settle) run outside the timeline.
    if ([rig.fan, ...rig.cards, ...rig.lift].some((part) => gsap.isTweening(part))) invalidate();
  });
  const grip = useCoastHold(
    rig,
    state.phase === "opening" && !reducedMotion,
    tl,
    state.phase === "joined" && !state.parting && !reducedMotion,
  );
  useCoastWind(
    rig,
    state.phase === "joined" && !state.parting && !reducedMotion,
    paused,
    reducedMotion,
    onLoop,
  );
  /** How long the opening scene's early settle runs on `tl` (0: none). */
  const settleFor = useRef(0);
  /** The five-card picture has been seen: a later opening passes it at its usual pace. */
  const seenPicture = useRef(false);
  /** The put-away still playing, if one is: a change that cuts into it decides what becomes of it. */
  const putAway = useRef<PutAwayRun | null>(null);
  /** The phase's own move, while it plays. */
  const moving = useRef<gsap.core.Timeline | null>(null);
  /** How fast everything went when the last move was cut short: the next one takes it from there. */
  const speeds = useRef<{ turn: number; x: number; y: number; s: number }[]>([]);
  const vpRef = useRef<Viewport>({ width: size.width, height: size.height });
  vpRef.current = { width: size.width, height: size.height };

  useEffect(() => {
    const vp = vpRef.current;
    const from = prev.current;
    prev.current = state;
    // Pace: reduced motion, a key or a swipe each cap how long a move may take.
    const cap = reducedMotion
      ? TIMING.reducedMotion
      : state.via === "keyboard"
        ? TIMING.keyboard
        : state.via === "gesture"
          ? TIMING.gestureSettle
          : Infinity;
    const d = (s: number) => Math.min(s, cap);
    // Reduced motion: nothing crosses the stage. The view that was there
    // dissolves into the one this change leads to. A tear follows the finger.
    const dissolves =
      reducedMotion &&
      !!from &&
      from !== state &&
      from.phase !== "loading" &&
      from.phase !== "arriving" &&
      // Both have the hand laid out by the time they end.
      !(state.phase === "hand" && (from.phase === "opening" || from.phase === "joined")) &&
      state.phase !== "tearing" &&
      !(from.phase === "tearing" && state.phase === "sealed") &&
      state.via !== "browser";
    if (dissolves) {
      const { gl, scene, camera } = get();
      dissolveStage(gl, scene, camera, TIMING.reducedMotion * 1000);
      // A card still rising to the pointer or to focus would go on writing its place in the hand.
      if (from.phase === "hand" && state.phase !== "hand")
        gsap.killTweensOf([...rig.cards, ...rig.lift]);
    }

    // What is left of an early settle this change cuts into. The cleanup has
    // already stopped its timeline where it stood. The entrance's own values
    // can't tell: a settle cut by an opening leaves them short of 1 for good.
    const settleLeft =
      from?.phase === "arriving" && (state.phase === "tearing" || state.phase === "opening")
        ? d(ENTRANCE.earlySettle)
        : tl.current
          ? settleFor.current - tl.current.time()
          : 0;
    settleFor.current = 0;
    const cut = speeds.current;
    speeds.current = [];
    tl.current?.kill();
    const timeline = gsap.timeline({ defaults: { onUpdate: invalidate, overwrite: "auto" } });
    tl.current = timeline;
    // A dissolve has its poses at once; what is heard keeps its time.
    const score = dissolves ? gsap.timeline() : timeline;
    // The first cards wait until the scene has drawn them under their pictures:
    // on a slow phone those would still be there once a card had begun to turn.
    rig.drawn = null;
    const onceDrawn = (go: () => void) => {
      if (document.documentElement.dataset.packDue === undefined) return go();
      timeline.pause();
      rig.drawn = () => {
        go();
        // From here on, whichever of the two draws next: the scene or the clock.
        timeline.play().time(1e-3);
        invalidate();
      };
    };
    /**
     * The same for what a page of its own carries here (towardCards): it goes on
     * moving until the scene has drawn once, however long a phone takes. `go`
     * then takes it over from where it is by now.
     */
    const onceCarried = (go: () => void) => {
      timeline.pause();
      rig.drawn = () => {
        go();
        layPage();
        invalidate();
        // The page gives way two frames from here, and the move starts with it.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (tl.current !== timeline) return;
            timeline.play().time(1e-3);
            invalidate();
          }),
        );
      };
      setTimeout(() => takeOver(rig), 1500);
    };
    const layPage = () =>
      document.querySelector<HTMLElement>(".page-carry")?.setAttribute("data-laid", "");
    /** The five from the 404: their pictures fade as the cards under them gather pace. */
    const fromFan = (fan: Pose[]) =>
      onceCarried(() => {
        (carriedFan(vpRef.current) ?? fan).forEach((stood, i) => set(rig.cards[i], stood));
        const pace = { timeScale: 1, duration: DEALT.carried, ease: "power2.in" };
        gsap.fromTo(timeline, { timeScale: 0.02 }, pace);
      });
    if (state.phase === "sealed") rig.lastPick = null;
    if (state.phase === "hand") rig.lastPick ??= state.focus;
    if (state.phase === "inspecting" && cards[state.index].id !== "work")
      rig.lastPick = state.index;
    // Back before the hand had the card: nothing has left the desk. A hand
    // still up puts it back.
    const reaching = from?.phase === "unfolded" && rig.reach.v > 0 && rig.reach.v < PAGE_TRIP.letGo;
    const early = reaching && rig.picture.at.v <= 0;
    if (reaching)
      timeline.to(rig.reach, { v: 0, duration: d(PAGE_TRIP.back), ease: "power2.out" }, 0);
    else rig.reach.v = 0;
    // Every move that turns a card starts from the nearest equivalent turn,
    // and any landing still running is stopped first (it would write its old
    // value back for a frame): see nearestTurn.
    const foldTurns = (flipTarget: (i: number) => number) =>
      rig.cards.forEach((_, i) => {
        gsap.killTweensOf(rig.flip[i]);
        gsap.killTweensOf(rig.grab[i]);
        rig.flip[i].v = nearestTurn(rig.flip[i].v, flipTarget(i), 2);
        rig.grab[i].v = nearestTurn(rig.grab[i].v, 0, 2 * Math.PI);
      });
    // A tear begun or let go, or an opening, while the settle runs carries it on.
    const resume =
      settleLeft > 0 &&
      (state.phase === "tearing" ||
        state.phase === "opening" ||
        (state.phase === "sealed" && from?.phase === "tearing"));
    const settle = (duration: number) => {
      settleEntrance(timeline, rig, () => vpRef.current, duration, invalidate);
      settleFor.current = duration;
      fromNextFrame(timeline);
    };
    // The picture a card shares with its page goes back to the card with it.
    // A trip still under way turns round where it is; one cut short by a
    // later move lets go of the picture over the card's own print.
    const trip = rig.picture;
    /** The page folds back into its sheet: when that starts to get smaller, and for how long. */
    let sheet: { at: number; duration: number } | null = null;
    /** The card whose page the top bar opened, now that it goes back to the others. */
    const own = from?.phase === "unfolded" && from.through ? from.index : null;
    /**
     * A card on its way home from its page, its picture laid over it: when it is
     * drawn under that, and where it was as the picture if it was not the card yet.
     */
    let away: { index: number; home: number; from: Partial<Pose> | null; whole: boolean } | null =
      null;
    const comeUp = { duration: d(PAGE_TRIP.front.under), ease: "none" };
    /** The desk is below the window, from where the page it opened left it. */
    let below = false;
    if (state.phase === "unfolded") {
      // It sets off below.
    } else if (
      trip.as === "front" &&
      trip.at.v > 0 &&
      !reducedMotion &&
      (own !== null ? trip.at.v < 1 || headerPicture(true) : trip.to === 0) &&
      (state.phase === "hand" ||
        (state.phase === "inspecting" && (own !== null || state.index !== trip.index)))
    ) {
      // It flies home, wherever a next move has its card go meanwhile.
      const { whole, under, land, over } = PAGE_TRIP.front;
      const home = d(whole) * trip.at.v;
      timeline.to(trip.at, { v: 0, duration: home, ease: "sine.inOut" }, 0);
      timeline.to(
        trip.cover,
        { v: 0, duration: d(land), ease: "none" },
        home + d(under) * (1 - rig.opacity[trip.index].v),
      );
      const from = trip.to === 1 ? picturedCard(vp, trip, over.by) : null;
      away = { index: trip.index, home, from, whole: trip.at.v >= 1 };
      trip.to = 0;
    } else if (trip.as === "front") {
      // Nothing to fly, or no time for it: the card is with the others.
      if (own === null && trip.cover.v > 0) rig.opacity[trip.index].v = 1;
      trip.at.v = trip.cover.v = 0;
      trip.to = 0;
    } else {
      const back = from?.phase === "unfolded" && !reducedMotion && !early;
      const whole = trip.at.v <= 0 || trip.at.v >= 1;
      // Under way it turns round as what it is. Whole on the page, Work's
      // picture goes back into the monitor it came off.
      if (!back) trip.as = early ? "held" : "print";
      else if (whole)
        trip.as = state.phase === "inspecting" && PAGE_PICTURE[trip.route].desk ? "held" : "print";
      const held = trip.as === "held";
      if (held) rig.lastPick ??= trip.index;
      below = back && whole && held;
      const home = d(held ? PAGE_TRIP.held.back : PAGE_TRIP.back);
      if (back) {
        if (trip.to === 0 || trip.at.v <= 0) trip.at.v = trip.cover.v = 1;
        if (state.phase === "inspecting" && !held)
          sheet = { at: whole ? PAGE_TRIP.sheet.at : 0, duration: d(PAGE_TRIP.sheet.back) };
        timeline.to(trip.at, { v: 0, duration: home, ease: PAGE_TRIP.ease }, 0);
        timeline.to(trip.cover, { v: 0, duration: d(PAGE_TRIP.land), ease: "none" }, home);
      } else if (trip.at.v > 0 || trip.cover.v > 0) {
        timeline.to(trip.cover, { v: 0, duration: 0.1, ease: "none" }, 0);
        timeline.set(trip.at, { v: 0 }, 0.1);
      }
      trip.title.v = trip.to = 0;
    }
    // Its paper was let go as it fell below the page (the unfold).
    if (state.phase !== "unfolded" && rig.fallen.v > 0) rig.opacity[trip.index].v = 1;
    // Called back while it was still dropping, it comes up from there.
    if (state.phase !== "unfolded" && !below && rig.fallen.v > 0) {
      const { over } = PAGE_TRIP.held.rise;
      timeline.to(rig.fallen, { v: 0, duration: reducedMotion ? 0 : d(over), ease: EASE.out }, 0);
    }

    // A reverse left blank by an unfold prints back once the page has faded
    // off it, as the card lands: over the last two thirds of 0.36 s, or of
    // the move's cap when shorter (a key, a swipe), so the print never fades
    // in after the card stops. A refold cut short by the next move picks the
    // print up at that move's pace, so it never snaps in under a fading page.
    if (state.phase !== "unfolded") {
      // Its picture lands first, where it comes back too: the lines above it
      // are printed once it has passed them.
      const under = from?.phase === "unfolded" && !reducedMotion;
      const span = sheet ? sheet.at + sheet.duration : d(under ? PAGE_TRIP.back : 0.36);
      const at = under ? span * 0.45 : Math.min(0.12, span / 3);
      if (below) rig.ink[trip.index].v = 1;
      rig.ink.forEach((ink) => {
        if (ink.v < 1) timeline.to(ink, { v: 1, duration: span - at, ease: "power1.out" }, at);
      });
    }

    const pack = packPose(vp);
    const hidePouch = () => {
      rig.cardsInPack = false;
      rig.withdraw = 1;
      rig.pouchOpacity = 0;
      const t = rig.tear;
      t.holding = false;
      rig.transfer = 0;
      t.autoRun = false;
      t.handTarget = { x: TEAR.handEnd.x, y: tearY + TEAR.handEnd.y, z: TEAR.handEnd.z };
      t.hand = { ...t.handTarget };
      t.handVelocity = { x: 0, y: 0, z: 0 };
      t.flight = 1;
      t.recoil = 0;
      t.lean = 0;
      t.edge = 0;
      t.mouth = 1;
    };
    const restRig = () => {
      const t = rig.tear;
      t.holding = false;
      rig.transfer = 0;
      t.autoRun = false;
      t.handTarget = handRest();
      t.hand = handRest();
      t.handVelocity = { x: 0, y: 0, z: 0 };
      // The pouch derives progress from the hand only after the scene has
      // placed the next frame's stack: a torn lid's 1 with the flight reset
      // would lean the stack for that one frame.
      t.progress = 0;
      t.flight = 0;
      t.recoil = 0;
      t.lean = 0;
      t.edge = 0;
      t.mouth = 0;
    };
    /** The stack leaves the pouch: take over its exact world transform, so nothing jumps. */
    const releaseStack = () => {
      rig.cards.forEach((c, i) => {
        const g = rig.objects.cards[i];
        if (!g) return;
        c.x = g.position.x;
        c.y = g.position.y;
        c.z = g.position.z;
        euler.setFromQuaternion(g.quaternion);
        let { x, y, z } = euler;
        // Every turn has two names in these angles: (x, y, z) and
        // (x + 180, 180 - y, z + 180) degrees. Three gives a card turned
        // more than a quarter about Y (a spun pack, opened under reduced
        // motion) as the second kind, 120 degrees as (-180, 60, -180),
        // and the tween to the hand would tumble it over X and Z at once.
        // The name nearer square-on, (0, 120, 0), turns it about Y with
        // the pouch. Never taken when the stack leaves a square pack.
        if (Math.abs(x) + Math.abs(y) + Math.abs(z) > 1.5 * Math.PI) {
          const sgn = (v: number) => (v < 0 ? -1 : 1);
          x -= Math.PI * sgn(x);
          y = Math.PI * sgn(y) - y;
          z -= Math.PI * sgn(z);
        }
        c.rx = x;
        c.ry = y;
        c.rz = z;
      });
      rig.cardsInPack = false;
    };

    // A put-away still playing when this change arrives (lib/pack/put-away.ts).
    // The cleanup has stopped it where it stood; the phase below says what
    // becomes of it.
    const flying = putAway.current;
    putAway.current = null;
    /** Plays a put-away on from where it stands to `until` seconds of it, over `over` seconds. */
    const carry = (run: PutAwayRun, until: number, over: number) => {
      putAway.current = run;
      timeline.to(
        run.clock,
        {
          t: until,
          duration: Math.max(0, over),
          ease: "none",
          onUpdate: () => {
            run.plan.apply(run.clock.t);
            while (run.next < run.cues.length && run.cues[run.next].at <= run.clock.t)
              run.cues[run.next++].play();
            invalidate();
          },
          onComplete: () => {
            if (putAway.current === run) putAway.current = null;
          },
        },
        0,
      );
    };
    // Cut short by a move that takes the cards somewhere else (a link straight
    // to a card): they set off from where they are on screen, and the pack is
    // no longer half closed.
    if (
      flying &&
      state.phase !== "sealed" &&
      state.phase !== "tearing" &&
      state.phase !== "opening"
    ) {
      releaseStack();
      rig.resealing = false;
      rig.give.v = 0;
      rig.tear.relid = false;
    }

    // One owner for the shadow softness: lifted states widen it. The opening
    // scene drives it itself while it plays, and lands it at rest as it
    // settles (no phase it settles into is lifted).
    const entering = state.phase === "loading" || state.phase === "arriving";
    const lifted = state.phase === "inspecting" || state.phase === "unfolded";
    const settlingIn = (state.phase === "sealed" && from?.phase === "arriving") || resume;
    if (!entering && !settlingIn)
      timeline.to(rig, { shadowSoft: lifted ? 1 : 0, duration: d(0.5), ease: EASE.inOut }, 0);
    // The camera belongs to the opening scene while it plays and to nobody
    // afterwards: every interactive phase looks down the product axis. A
    // settle from the scene eases there (below); everything else is there.
    if (!entering && !settlingIn) {
      restCamera(rig);
      restGraze(rig);
      rig.envSpin = 0;
    }

    // The resting sway belongs to the sealed pack only. The opening scene
    // fades it in itself, inside its settle; every other phase lets it go.
    if (state.phase !== "arriving") {
      const idle = state.phase === "sealed" && !reducedMotion;
      if (state.phase === "loading") rig.idle.v = 0;
      else if (idle && from?.phase === "loading" && floatedFor() !== null) {
        // After a slow load its picture floats already: the pack is on the
        // same wave from its first frame (scene.tsx).
        rig.idle.v = 1;
        rig.floating = true;
      } else
        timeline.to(
          rig.idle,
          { v: idle ? 1 : 0, duration: idle ? IDLE.fadeIn : IDLE.fadeOut, ease: "sine.inOut" },
          0,
        );
    }

    /**
     * Back from a page the top bar opened: its card flies from where the page has
     * its picture to its place, and the others come up from below, apart, and close
     * around it. All of them go the one way (EASE.glide), a breath after each other.
     * Those that are `out` of the window as they rest take their place at once.
     */
    const regroup = (home: (i: number) => Pose, side: (i: number) => 0 | 1, out = false) => {
      const { rise, back, over } = PAGE_TRIP.front;
      foldTurns(side);
      rig.cards.forEach((c, i) => {
        const to = home(i);
        const flown = away?.index === i ? away : null;
        const gone = out && i !== (state.phase === "inspecting" ? state.index : i);
        // With no picture to fly home they are all below.
        const unseen = !away || away.whole || gone || rig.opacity[i].v === 0;
        rig.cardTilt[i].tx = 0;
        rig.cardTilt[i].ty = 0;
        timeline.to(rig.lift[i], { v: 0, duration: d(0.2) }, 0);
        const turn = unseen ? 0 : d(0.3);
        timeline.to(rig.flip[i], { v: side(i), duration: turn, ease: EASE.inOut }, 0);
        timeline.to(rig.grab[i], { v: 0, duration: turn, ease: EASE.inOut }, 0);
        if (flown) {
          if (flown.whole) set(c, { ...to, ...flown.from });
          else Object.assign(c, flown.from);
          const { z, ...place } = to;
          const [duration, down] = [d(back), d(over.at)];
          timeline.to(c, { ...place, duration, ease: EASE.glide }, 0);
          timeline.to(c, { z, duration: duration - down, ease: EASE.glide }, down);
          // Under its picture, and only then without it.
          timeline.to(rig.opacity[i], { v: 1, ...comeUp }, flown.home);
          if (gone) timeline.set(rig.opacity[i], { v: 0 }, duration);
          return;
        }
        rig.opacity[i].v = gone ? 0 : 1;
        if (gone) return void set(c, to);
        const steps = i - (own ?? i);
        const part = oneCardHand(vp) ? 0 : Math.sign(steps) * rise.part * CARD.width * to.s;
        const below = droppedPose(to).y;
        // Called back as they fall: each slows down, turns and comes up as one curve.
        const fallen = unseen ? 1 : (c.y - to.y) / (below - to.y);
        const caught = fallen > 0.01 && fallen < 0.99;
        if (unseen) set(c, { ...droppedPose(to), x: to.x + part });
        // The page is gone before they are there, picture or none.
        const at = caught ? 0 : d(rise.at + Math.abs(steps) * rise.each);
        const { x, y, ...rest } = to;
        const duration = d(rise.over);
        const speed = (2 * duration) / (PAGE_TRIP.front.drop * Math.sqrt(fallen));
        timeline.to(c, { ...rest, duration, ease: EASE.glide }, at);
        timeline.to(
          c,
          { y, duration, ease: caught ? underWay(EASE.glide, -speed) : EASE.glide },
          at,
        );
        // Those to its right lie over it, and it comes in over them: they
        // leave it clear until it is down in its place.
        const shut = away && steps > 0 ? Math.max(at, d(rise.shut)) : at;
        timeline.to(c, { x, duration, ease: EASE.glide }, shut);
      });
    };

    switch (state.phase) {
      case "fallback":
        break;

      case "loading": {
        // The first frame the visitor may see (behind the poster) is the
        // opening scene's first frame when the scene will play, and the
        // interactive composition otherwise, so the hand-over never shows
        // another pose.
        rig.cardsInPack = true;
        rig.packSpin.identity();
        if (willArrive) primeEntrance(rig, vp);
        else {
          set(rig.pack, pack);
          rig.cards.forEach((c, i) => set(c, stackPose(i, pack)));
          finishEntrance(rig, vp);
          rig.shadowSoft = 0;
        }
        break;
      }

      case "arriving": {
        // Discover the object: one continuous shot from the sealed corner to
        // the interactive framing (see lib/pack/entrance.ts). The timeline is
        // the only owner of the camera, the pack, the light and the shadow
        // until it hands over.
        rig.cardsInPack = true;
        rig.packSpin.identity();
        buildEntrance(timeline, rig, () => vpRef.current, {
          onUpdate: invalidate,
          onBeat: (beat) => onBeat?.(beat),
          onDone: () => dispatch({ type: "ARRIVED" }),
        });
        // Pressed already, as its still: it is waited for.
        if (document.documentElement.dataset.packEager) timeline.timeScale(ENTRANCE.awaited);
        if (process.env.NODE_ENV !== "production") {
          const tl = timeline;
          window.__packEntrance = {
            beats: { ...ENTRANCE.beats },
            duration: tl.duration(),
            seek: (t) => {
              tl.pause();
              tl.time(Math.max(0, Math.min(tl.duration() - 0.001, t)));
              applyEntrance(rig, vp);
              invalidate();
            },
            play: () => {
              tl.play();
            },
            pause: () => {
              tl.pause();
            },
            rate: (r) => {
              tl.timeScale(r);
            },
            time: () => tl.time(),
          };
          const hold = window.__packEntranceHold;
          if (hold !== undefined) window.__packEntrance.seek(hold);
        }
        break;
      }

      case "sealed": {
        /** The put-away of the cards as `shown`, `wait` seconds from now. */
        const putAwayFrom = (shown: Pose[], wait = 0) => {
          const plan = planPutAway(rig, vp, shown);
          const run: PutAwayRun = { plan, clock: { t: -wait }, cues: [], next: 0 };
          // Its score, then the word to the page once the seam is whole. Ended
          // early (a resize, an opening that hurries it), it is silent from there.
          scorePutAway(
            { call: (fn, _params, at) => run.cues.push({ at: Number(at) || 0, play: fn }) },
            plan.marks,
            rig.cards.length,
          );
          run.cues.push({ at: plan.marks.whole, play: () => resealed.current?.() });
          run.cues.sort((a, b) => a.at - b.at);
          plan.begin();
          carry(run, plan.duration, plan.duration + wait);
          return run;
        };
        if (rig.souvenir && from?.phase === "loading" && !reducedMotion) {
          // From the kite's page: the Interests card is held up there, on the
          // side printed with the kite. The others come in from where they
          // wait beside an open card, and all five go home as ever.
          restRig();
          resetSeam();
          set(rig.pack, pack);
          const held = cards.findIndex((card) => card.id === "interests");
          rig.flip[held].v = 1;
          const start = () =>
            putAwayFrom(
              rig.cards.map((_, i) => {
                if (i === held) return carriedPose(vp) ?? inspectPose(vp);
                rig.opacity[i].v = 0;
                return recededPose(vp, i, held);
              }),
              PUT_AWAY.handOver,
            );
          const first = start();
          onceCarried(() => {
            gsap.killTweensOf(first.clock);
            start();
          });
          break;
        }
        if (flying && from?.phase === "sealed") {
          // The same phase again (a setting changed under it): the put-away
          // plays on from where it was.
          carry(flying, flying.plan.duration, d(flying.plan.duration - flying.clock.t));
          break;
        }
        const settling = from?.phase === "arriving" || resume;
        const replay = !!from && from.phase !== "loading" && from.phase !== "tearing" && !settling;
        // The put-away proper, from the hand or an open card: one deck
        // sliding home (lib/pack/put-away.ts). Reduced motion keeps its short
        // fade in place, below.
        const reseal =
          replay &&
          !reducedMotion &&
          rig.coastReady &&
          (from?.phase === "hand" || from?.phase === "inspecting");
        rig.cardsInPack = true;
        // (A put-away brings the cards set aside back to full as they travel.)
        if (!reseal)
          rig.cards.forEach((_, i) => {
            rig.opacity[i].v = 1;
          });
        stillSpin(rig);
        rig.packGrabbed = false;
        // A tear starts on a pack turned up to about 41 degrees off the front
        // (SPIN.frontFacing). Cancelled, it comes back to the front on the
        // opening's own return instead of jumping there, the stack inside
        // with it, rolled or not. A put-away brings the pack in from out of
        // frame or faded out, so it starts square.
        if (!replay && (packTurned(rig) || rig.packReturn !== null))
          returnHome(rig, d(SPIN.returnDuration));
        else {
          rig.packSpin.identity();
          rig.packReturn = null;
        }
        if (reseal) {
          gsap.killTweensOf(rig.tear);
          gsap.killTweensOf(rig.tear.handTarget);
          resetSeam();
          set(rig.pack, pack);
          // Every card sets off from the pose it shows. A turn starts from its
          // nearest name; a hover's lift goes into the pose (inside the pack
          // the scene places the stack without one); the lean a pointer or
          // the hand's own sway left on it eases out from where it is.
          foldTurns(() => 0);
          const shown = rig.cards.map((c, i) => {
            const up = liftAlong(c.rz, rig.lift[i].v);
            return { ...c, x: c.x + up.x, y: c.y + up.y };
          });
          rig.cards.forEach((c, i) => {
            gsap.killTweensOf(c);
            gsap.killTweensOf(rig.lift[i]);
            gsap.killTweensOf(rig.opacity[i]);
            rig.lift[i].v = 0;
            const lean = rig.objects.cardTiltGroups[i]?.rotation;
            const tilt = rig.cardTilt[i];
            if (lean) {
              tilt.x = lean.x;
              tilt.y = lean.y;
            }
            tilt.tx = 0;
            tilt.ty = 0;
          });
          putAwayFrom(shown);
          break;
        }
        // No put-away to wait for: the pack is whole as it stands.
        resealed.current?.();
        // An opening scene cut short by the visitor finishes from where it
        // is: camera, pack, light and shadow arrive together, in the time it
        // still has when a tear let go under it. A tear let go before a
        // put-away's return had finished (reduced motion fades the pack in
        // place, so the seal is live at once) finishes that return instead of
        // snapping home; otherwise everything is already home.
        const dur = resume
          ? settleLeft
          : settling
            ? d(ENTRANCE.earlySettle)
            : replay
              ? d(0.5)
              : from?.phase === "tearing"
                ? d(0.2)
                : 0;
        if (settling) settle(dur);
        // A fresh lid, hand at the corner, mouth shut. On replay the wrapper
        // rises back into place from below; a cancelled tear just relaxes.
        gsap.killTweensOf(rig.tear);
        gsap.killTweensOf(rig.tear.handTarget);
        resetSeam();
        if (replay) {
          restRig();
          scoreReplay(score, dur, rig.cards.length);
          // Reduced motion restores the target in place before fading it in,
          // so a quick second press cannot miss a still-returning wrapper.
          if (reducedMotion) rig.withdraw = 0;
        } else {
          rig.tear.holding = false;
          rig.tear.autoRun = false;
          timeline.to(rig.tear.handTarget, { ...handRest(), duration: d(0.4), ease: EASE.out }, 0);
          timeline.to(
            rig.tear,
            { mouth: 0, recoil: 0, lean: 0, edge: 0, flight: 0, duration: d(0.4), ease: EASE.out },
            0,
          );
        }
        // Withdrawn, the wrapper is out of frame: it slides back in opaque, so
        // it never shows through the cards (a shadow ignores the fade). It
        // sets off a beat after the cards, still below the frame, and lands
        // with them. Reduced motion keeps its fade in place.
        if (replay && !reducedMotion) {
          rig.pouchOpacity = 1;
          timeline.to(rig, { withdraw: 0, duration: dur - d(0.08), ease: EASE.out }, d(0.08));
        } else {
          timeline.to(rig, { withdraw: 0, pouchOpacity: 1, duration: dur, ease: EASE.out }, 0);
        }
        if (!settling) set(rig.pack, pack);
        // A lifted card takes its lift into the slide instead of dropping it:
        // inside the pack the scene places the stack without it.
        const lifted = rig.cards.map((c, i) => {
          const up = liftAlong(c.rz, rig.lift[i].v);
          return { ...c, x: c.x + up.x, y: c.y + up.y };
        });
        rig.cards.forEach((_, i) => {
          rig.flip[i].v = 0;
          rig.grab[i].v = 0;
          // A hover still easing in would lift the card again under the film.
          gsap.killTweensOf(rig.lift[i]);
          rig.lift[i].v = 0;
        });
        if (replay) {
          // The hand gathers as one body (gatherPose): it squares to the
          // pouch's tilt without two cards trading places, and outside reduced
          // motion waits behind the pouch's face until the rising film covers
          // it, so the film never cuts through a card. The stack's order takes
          // over under the film. A hover still easing in stops where it is,
          // and the cards hold that pose from the first frame.
          rig.cards.forEach((c, i) => {
            gsap.killTweensOf(c);
            set(c, lifted[i]);
          });
          const to = rig.cards.map((_, i) => stackPose(i, pack));
          const turnFor = reducedMotion ? dur : d(0.2);
          const depth = reducedMotion ? 0 : 0.7 * pack.s;
          const out = gsap.parseEase(EASE.out);
          const inOut = gsap.parseEase(EASE.inOut);
          const clock = { t: 0 };
          timeline.to(
            clock,
            {
              t: dur,
              duration: dur,
              ease: "none",
              onUpdate: () => {
                const t = clock.t;
                // Back over the first 30% (the film is still below the cards),
                // forward over the last 40% (it covers them by then).
                const back =
                  t < 0.6 * dur
                    ? out(Math.min(1, t / (0.3 * dur)))
                    : 1 - inOut((t - 0.6 * dur) / (0.4 * dur));
                const u = out(t / dur);
                const r = out(Math.min(1, t / turnFor));
                rig.cards.forEach((c, i) =>
                  Object.assign(c, gatherPose(lifted[i], to[i], pack, u, r, depth * back)),
                );
                invalidate();
              },
            },
            0,
          );
        } else if (!settling) {
          // A cancelled tear settles the stack in place. While settling, the
          // entrance keeps the stack on the moving pack instead.
          rig.cards.forEach((c, i) =>
            timeline.to(c, { ...stackPose(i, pack), duration: dur, ease: EASE.out }, 0),
          );
        }
        break;
      }

      case "tearing": {
        // A tear can begin while a put-away is still bringing the pack home
        // (reduced motion fades it in place): that return carries on under
        // the hand instead of stopping where the press found it. At rest
        // these change nothing.
        timeline.to(rig, { withdraw: 0, pouchOpacity: 1, duration: d(0.2), ease: EASE.out }, 0);
        // So does what a put-away was still doing once its seam had closed
        // (the seal cannot be pinched before): the film's last shiver and
        // the pack's give let go under the hand.
        rig.resealing = false;
        timeline.to(rig.tear, { recoil: 0, duration: d(0.2), ease: "sine.inOut" }, 0);
        timeline.to(rig.give, { v: 0, duration: d(0.2), ease: "sine.inOut" }, 0);
        // The opening scene's early settle carries on the same way, camera
        // included, and places the stack on the moving pack itself.
        if (resume) settle(settleLeft);
        else
          rig.cards.forEach((c, i) => {
            timeline.to(c, { ...stackPose(i, pack), duration: d(0.2), ease: EASE.out }, 0);
          });
        break;
      }

      case "opening": {
        // An opening scene cut short and still settling keeps the pack where
        // the settle has it (below).
        if (!resume) set(rig.pack, pack);
        stillSpin(rig);
        rig.packGrabbed = false;
        const t = rig.tear;
        t.holding = false;
        gsap.killTweensOf(t);
        gsap.killTweensOf(t.handTarget);
        const handEnd = { x: TEAR.handEnd.x, y: tearY + TEAR.handEnd.y, z: TEAR.handEnd.z };
        // Each card's place in the stack, from the back (0) to the front: the
        // depth order of the hand the opening lands on (focus 2), so no two
        // cards trade places in depth on the way out. A phone's hand has the
        // centre card in front; the pairs either side of it end level (left
        // behind right until then) and meet only behind it. On a desktop this
        // is the set's own order.
        const slot: number[] = [];
        rig.cards
          .map((_, i) => i)
          .sort((a, b) => handPose(vp, a, 2).z - handPose(vp, b, 2).z || a - b)
          .forEach((i, k) => {
            slot[i] = k;
          });
        const front = rig.cards.length - 1;
        // A put-away cut into under reduced motion (the setting changed while
        // it played) is simply over: the pack is whole, and opens from rest.
        if (flying && reducedMotion) {
          flying.plan.apply(flying.plan.duration);
          t.hand = handRest();
        }
        if (reducedMotion) {
          rig.transfer = 0;
          // The pack dissolves into the hand: no ceremony.
          if (packTurned(rig)) returnHome(rig, TIMING.reducedMotion);
          releaseStack();
          t.handTarget = { ...handEnd };
          t.hand = { ...handEnd };
          t.handVelocity = { x: 0, y: 0, z: 0 };
          t.flight = t.mouth = 1;
          rig.withdraw = 1;
          rig.pouchOpacity = 0;
          // A phone's hand opens on its first card (runIn).
          const first = oneCardHand(vp) ? 0 : 2;
          rig.cards.forEach((c, i) => {
            set(c, handPose(vp, i, first));
          });
          scoreOpeningBrief(timeline, rig.cards.length);
          timeline.call(
            () => dispatch({ type: "OPENING_COMPLETE", focus: first }),
            undefined,
            TIMING.reducedMotion,
          );
          break;
        }
        // A pack that was spun around comes back to the front first; the hand
        // sets off just before it lands. Every label here is placed explicitly:
        // an appended label would sit after the shadow tween above, half a
        // second after the tap.
        let runAt = 0;
        // Opened again before the put-away had closed the pack: what is left
        // of it plays first, in PUT_AWAY.hurry at most, and the hand sets off
        // from rest as the seam closes. Opened once the seam had closed, only
        // its last shiver is left, and the tear's own takes over from it.
        const hurried = !!flying && rig.resealing;
        if (flying && hurried) {
          const whole = flying.plan.marks.whole;
          const over = Math.min(PUT_AWAY.hurry, Math.max(0, whole - flying.clock.t));
          // (Hurried, it is not scored: the tear's own sounds take over.)
          flying.next = flying.cues.length;
          carry(flying, whole, over);
          runAt = over;
        } else if (flying) {
          timeline.to(t, { recoil: 0, duration: 0.15, ease: "sine.inOut" }, 0);
        }
        // The pack's give under the stack is let go either way (nothing at rest).
        timeline.to(rig.give, { v: 0, duration: 0.2, ease: "sine.inOut" }, runAt);
        // Opened again before a put-away without its ceremony (reduced motion,
        // since changed) brought the pack home: finish that return first
        // (0.2 s), then tear.
        if (!hurried && (rig.withdraw > 0.001 || rig.pouchOpacity < 0.999)) {
          const home = 0.2;
          timeline.to(rig, { withdraw: 0, pouchOpacity: 1, duration: home, ease: EASE.out }, 0);
          rig.cards.forEach((c, i) =>
            timeline.to(c, { ...stackPose(i, pack), duration: home, ease: EASE.out }, 0),
          );
          runAt = home;
        }
        if (packTurned(rig)) {
          returnHome(rig, SPIN.returnDuration);
          runAt = Math.max(runAt, SPIN.returnDuration - 0.15);
        }
        // The hand crosses the seam: the whole way for a tap or a key, the
        // rest of the way after a drag, carrying its pace into the release.
        // After a put-away's last moments it starts from rest, wherever the
        // closing seam stands now.
        const p0 = hurried ? 0 : t.progress;
        const auto = p0 <= 0.02;
        const grip0 = sealGrip(TIMING.autoTear, handEnd.x);
        const handFrom = auto ? grip0.target : t.handTarget.x;
        // Opened while an opening scene cut short still settles: the settle
        // carries on (camera, pack, light and shadow land together) and a tap,
        // a button or a key sets the hand off just before it lands, in the
        // last 0.1 s of its ease, which barely moves. A drag's tear carries on
        // under it; the stack leaves the pouch only once it has landed.
        if (resume) {
          settle(settleLeft);
          if (auto) runAt = Math.max(runAt, settleLeft - 0.1);
        }
        const remaining = Math.max(0, handEnd.x - handFrom);
        const run = auto
          ? TIMING.autoTear
          : Math.max(
              0.14,
              Math.min(
                TIMING.tearRun + 0.24 * (1 - p0),
                remaining / Math.max(16, t.handVelocity.x),
              ),
            );
        const pull = auto ? pullSeal : pullOn((t.handVelocity.x * run) / Math.max(1e-3, remaining));
        // Setting all this up takes a frame or two. A tap's pull may start
        // that far in; a strip already in the hand would leap over it.
        if (!auto && !resume) fromNextFrame(timeline);
        // How the cards come out: as the picture the five make, or straight
        // into the hand where its print is missing. Settled before they move:
        // a late print must never switch the choreography halfway.
        let coast = rig.coastReady ? true : null;
        timeline.addLabel("run", runAt);
        // The seam keeps ticking under the timeline's hand until the strip lets go.
        timeline.call(
          () => {
            t.autoRun = true;
            if (!auto) return;
            t.hand.x = grip0.x;
            t.handVelocity.x = grip0.speed;
            t.handTarget.x = grip0.target;
          },
          undefined,
          "run",
        );
        timeline.to(t.handTarget, { ...handEnd, duration: run, ease: pull }, "run");
        if (auto) {
          const holds = run * TEAR.pull.rip;
          timeline.to(t, { lean: 1, duration: holds * 1.2, ease: "sine.out" }, "run");
        }
        // Release at the edge, while the hand is still travelling past it.
        const k = Math.min(1, Math.max(0, (PACK.width / 2 - handFrom) / Math.max(1e-3, remaining)));
        timeline.addLabel("free", runAt + sealRelease(run, k, pull));
        timeline.call(
          () => {
            t.autoRun = false;
          },
          undefined,
          "free",
        );
        // The lid lets go: a short recoil, a narrow highlight on the torn edge,
        // the lid flicks away along the pull, and the mouth opens.
        timeline.to(t, { recoil: 0.65, duration: 0.1, ease: "sine.out" }, "free");
        timeline.to(
          t,
          { recoil: 0, duration: TIMING.recoil - 0.1, ease: "sine.inOut" },
          "free+=0.1",
        );
        if (auto) {
          const { give, kick } = TEAR.lean;
          const gives = runAt + run * TEAR.pull.rip * 1.2;
          timeline.to(
            t,
            { lean: give, duration: timeline.labels.free - gives, ease: "sine.inOut" },
            gives,
          );
          timeline.to(t, { lean: -kick, duration: 0.12, ease: "sine.out" }, "free");
          timeline.to(t, { lean: 0, duration: 0.3, ease: "sine.inOut" }, "free+=0.12");
        }
        timeline.to(t, { edge: 1, duration: 0.06 }, "free");
        timeline.to(t, { edge: 0.3, duration: 0.5, ease: "power2.out" }, "free+=0.1");
        timeline.to(t, { flight: 1, duration: TIMING.flight, ease: "none" }, "free");
        timeline.to(t, { mouth: 1, duration: TIMING.mouth, ease: "power2.out" }, "free+=0.05");
        scoreSeal(timeline, "free");
        /** Everything from the cards' first move on. */
        const comeOut = (joined: boolean, at: number) => {
          coast = joined;
          if (!coast) timeline.timeScale(TIMING.openingRate);
          const fall = coast ? COAST.clear - TIMING.coast.drop : TIMING.withdraw;
          timeline.addLabel("rise", at);
          // Split the separation between the stack and the foil. The top card
          // stays in frame as the wrapper accelerates off its lower edge.
          timeline.addLabel("drop", `rise+=${coast ? TIMING.coast.drop : TIMING.dropAfterRise}`);
          // The pouch already squares withdrawal to get falling distance.
          // Squaring it twice left almost all the travel for the last two frames.
          timeline.to(
            rig,
            { withdraw: 1, duration: fall, ease: coast ? "none" : "power1.in" },
            "drop",
          );
          timeline.set(rig, { pouchOpacity: 0 }, `drop+=${fall}`);

          // The coast goes straight to the final hand. Only the quick deal
          // without a print needs the phone's intermediate fan.
          const mobile = oneCardHand(vp);
          const spread = { u: 0 };
          restFan(rig, 2);
          const fan = rig.cards.map((_, i) =>
            mobile && !coast ? openingFanPose(vp, i, slot[i]) : handPose(vp, i, 2),
          );
          if (coast) {
            const start = timeline.labels.rise;
            const clock = coastClock(seenPicture.current ? 0 : TIMING.firstLook);
            const { duration } = clock;
            let previous = 0;
            let sentOn = false;
            grip.current.go = false;
            timeline.to(
              spread,
              {
                u: 1,
                duration,
                ease: "none",
                onUpdate: () => {
                  let seconds = clock.at(spread.u * duration);
                  // Catch the grip before drawing or sounding a later beat.
                  if (grip.current.id !== -1 && !grip.current.held && !timeline.paused()) {
                    const at = coastHoldAt(previous, seconds);
                    if (at !== null) {
                      grip.current.held = true;
                      seconds = at;
                      timeline.pause(start + clock.when(at), true);
                    }
                  }
                  previous = seconds;
                  if (seconds > COAST.gather) seenPicture.current = true;
                  // Sent on, the picture's own time runs out at the turn's pace.
                  if (grip.current.go && seconds >= COAST.aligned) {
                    grip.current.go = false;
                    sentOn = seconds < COAST.gather;
                    if (sentOn) gsap.to(timeline, { timeScale: 5.5, duration: 0.05 });
                  }
                  if (sentOn && seconds >= COAST.gather) {
                    sentOn = false;
                    gsap.killTweensOf(timeline);
                    gsap.to(timeline, { timeScale: 1, duration: 0.07 });
                  }
                  rig.transfer = openingAt(seconds);
                  rig.cardsInPack = seconds < COAST.clear;
                  const frame = vpRef.current;
                  runIn(rig, oneCardHand(frame) ? duration * (1 - spread.u) : Infinity);
                  const { at } = rig.fan;
                  rig.cards.forEach((c, i) =>
                    set(
                      c,
                      coastPose(
                        frame,
                        pack,
                        i,
                        rig.transfer,
                        frame === vp && at === 2 ? fan[i] : handPose(frame, i, at),
                      ),
                    ),
                  );
                  invalidate();
                },
              },
              start,
            );
            timeline.addLabel("fan", start + clock.when(COAST.riffle));
          } else {
            const tail = mobile ? TIMING.dropTail.phone : TIMING.dropTail.wide;
            timeline.addLabel("stack", `drop+=${fall - tail}`);
            let released: Pose[] | undefined;
            timeline.to(
              spread,
              {
                u: 1,
                duration: mobile ? TIMING.riffleAt : TIMING.wideDeal,
                ease: mobile ? "sine.inOut" : "none",
                onUpdate: () => {
                  if (!released) {
                    releaseStack();
                    released = rig.cards.map((c) => ({ ...c }));
                  }
                  released.forEach((from, i) =>
                    set(
                      rig.cards[i],
                      mobile
                        ? gatherPose(from, fan[i], pack, spread.u, spread.u, 0)
                        : wideDealPose(from, fan[i], pack, i, spread.u),
                    ),
                  );
                  invalidate();
                },
              },
              "stack",
            );
            timeline.addLabel("fan", `stack+=${TIMING.riffleAt}`);
          }

          // The riffle follows the fastest part of the wide deal. On a phone
          // it cues the move from the compact fan into the focused hand.
          if (mobile && !coast) {
            const [ease, turn] = [gsap.parseEase(EASE.fan), gsap.parseEase("back.out(1.15)")];
            const duration = TIMING.fan + TIMING.fanStagger * front;
            const clock = { s: 0 };
            const middle = rig.cards.map((_, i) => handPose(vp, i, 2));
            timeline.to(
              clock,
              {
                s: duration,
                duration,
                ease: "none",
                onUpdate: () => {
                  // Its last moment is the start of the turn to the first card.
                  runIn(rig, (duration - clock.s) / TIMING.openingRate);
                  rig.cards.forEach((c, i) => {
                    const from = fan[i];
                    const to = middle[i];
                    const on = handPose(vp, i, rig.fan.at);
                    const s = clock.s - TIMING.fanStagger * (front - slot[i]);
                    const u = ease(gsap.utils.clamp(0, 1, s / TIMING.fan));
                    const r = turn(gsap.utils.clamp(0, 1, s / TIMING.fan));
                    const deep = ease(Math.min(1, clock.s / TIMING.fan));
                    const go = (key: keyof Pose, k: number) =>
                      from[key] + (to[key] - from[key]) * k + on[key] - to[key];
                    set(c, {
                      x: go("x", u),
                      y: go("y", u),
                      z: go("z", deep),
                      rx: go("rx", u),
                      ry: go("ry", u),
                      rz: go("rz", r),
                      s: go("s", u),
                    });
                  });
                  invalidate();
                },
              },
              "fan",
            );
          }
          timeline.addLabel("fall", coast ? timeline.labels.rise + COAST.fall : "drop+=0.22");
          scoreOpening(
            timeline,
            { rise: "rise", fall: "fall", fan: "fan" },
            TIMING.fanStagger,
            rig.cards.length,
          );
          // A phone holds one card up: its hand runs on through to the first.
          timeline.call(() => dispatch({ type: "OPENING_COMPLETE", focus: rig.fan.v ? 0 : 2 }));
        };
        const outAt = Math.max(
          timeline.labels.free + TIMING.coast.riseDelay,
          resume ? settleLeft : 0,
        );
        if (coast) comeOut(true, outAt);
        else {
          // Pressed before the prints were in: the pack tears open at once, and
          // its cards wait inside for the picture, or at least their own faces.
          const { picture, most } = TIMING.printWait;
          const waited = { s: 0 };
          const look = () => {
            if (coast !== null) return;
            const plain = waited.s >= (rig.cardsReady ? picture : most);
            if (!rig.coastReady && !plain) return;
            waiting.kill();
            comeOut(rig.coastReady, timeline.time());
          };
          const waiting = gsap.to(waited, {
            s: most,
            duration: most,
            ease: "none",
            onUpdate: look,
            onComplete: look,
          });
          timeline.add(waiting, outAt);
        }
        break;
      }

      case "joined": {
        // The opening's last turn, run back until the five cards make their
        // picture again, and forward into the hand.
        foldTurns(() => 0);
        rig.cards.forEach((_, i) => {
          rig.cardTilt[i].tx = 0;
          rig.cardTilt[i].ty = 0;
          timeline.to(rig.lift[i], { v: 0, duration: d(0.2) }, 0);
          // One just put back may still be on its way round to its front.
          if (reducedMotion) rig.flip[i].v = rig.grab[i].v = 0;
          else timeline.to([rig.flip[i], rig.grab[i]], { v: 0, duration: 0.35, ease: EASE.out }, 0);
        });
        if (from?.phase !== "joined") rig.transfer = 1;
        const u0 = rig.transfer;
        // A phone's hand comes back to the card it had up.
        const front = oneCardHand(vp) ? state.front : 2;
        const leaves = from?.phase === "hand";
        let hand: Pose[] | undefined;
        const lay = (u: number) => {
          const frame = vpRef.current;
          // The hand they leave is the one on screen, mid-move or not. A
          // phone's may still be coming round.
          if (leaves && oneCardHand(frame)) placeFan(rig, frame);
          if (leaves && (!hand || oneCardHand(frame))) hand = rig.cards.map((c) => ({ ...c }));
          rig.transfer = u;
          rig.cards.forEach((c, i) => {
            const home = frame === vp ? hand?.[i] : undefined;
            set(c, coastPose(frame, pack, i, u, home ?? handPose(frame, i, rig.fan.at)));
          });
          invalidate();
        };
        const parted = () => dispatch({ type: "PARTED", focus: front });
        // Called back before the hand had begun to fold: it only comes round again.
        if (state.parting && !reducedMotion && u0 >= 1) {
          timeline.call(parted, undefined, 0);
          break;
        }
        if (reducedMotion || !leaves || !oneCardHand(vp)) restFan(rig, reducedMotion ? front : 2);
        if (reducedMotion) {
          lay(state.parting ? 1 : openingAt(COAST.joined));
          rig.opacity.forEach((opacity) => (opacity.v = 1));
          if (state.parting) timeline.call(parted, undefined, TIMING.reducedMotion);
          break;
        }
        rig.cards.forEach((_, i) => timeline.to(rig.opacity[i], { v: 1, duration: 0.2 }, 0));
        const clock = { s: from?.phase === "joined" ? dealtBy(u0) : COAST.duration };
        if (state.parting) {
          const rest = COAST.duration - clock.s;
          const reach = (1 - u0) / (1 - openingAt(clock.s));
          timeline.to(
            clock,
            {
              s: COAST.duration,
              duration: rest,
              ease: "none",
              onUpdate: () => {
                const left = oneCardHand(vpRef.current) ? COAST.duration - clock.s : Infinity;
                runIn(rig, left, front);
                lay(1 - (1 - openingAt(clock.s)) * reach);
              },
            },
            0,
          );
          const riffle = Math.max(0, COAST.riffle - COAST.duration + rest);
          scorePart(timeline, riffle, TIMING.fanStagger, rig.cards.length);
          timeline.call(parted, undefined, rest);
          break;
        }
        // A phone's hand comes round to its middle card, and the picture
        // folds out from there before it has quite stopped.
        let at = 0;
        const way = oneCardHand(vp) ? Math.abs(2 - rig.fan.at) : 0;
        if (leaves && way > 0.01) {
          const duration = TIMING.fanLand + TIMING.fanLandPer * way;
          const view = () => vpRef.current;
          timeline.add(turnFan(rig, view, 2, { duration, direct: false, onUpdate: invalidate }), 0);
          at = duration * 0.7;
        }
        timeline.to(
          clock,
          {
            s: COAST.joined,
            duration: TIMING.join * ((u0 - 0.54) / 0.46),
            ease: "power1.out",
            onUpdate: () => lay(Math.min(u0, openingAt(clock.s))),
          },
          at,
        );
        scoreJoin(timeline, at, at + TIMING.join * 0.4, rig.cards.length);
        break;
      }

      case "hand": {
        const unfolded = rig.transfer >= 1;
        rig.transfer = 0;
        if (own !== null) {
          restFan(rig, state.focus);
          regroup(
            (i) => handPose(vp, i, state.focus),
            () => 0,
          );
          break;
        }
        foldTurns(() => 0);
        const fromInspect = from?.phase === "inspecting" ? from.index : null;
        rig.cards.forEach((_, i) => {
          // In a one-card hand the others wait past the edge: they slide in whole.
          const tucked = oneCardHand(vp) && fromInspect !== null && fromInspect !== i;
          if (away?.index === i) timeline.to(rig.opacity[i], { v: 1, ...comeUp }, away.home);
          else timeline.to(rig.opacity[i], { v: 1, duration: tucked ? 0 : d(0.3) }, 0);
        });
        const skipped =
          !from || from.phase === "loading" || from.phase === "sealed" || from.phase === "tearing";
        if (skipped) hidePouch();
        // On a visit that starts here their pictures are on the stage already.
        const pictured = () => dealtCards(vp, (i) => handPose(vp, i, state.focus));
        const dealt = from?.phase === "loading" && !reducedMotion ? pictured() : null;
        if (dealt)
          onceDrawn(() =>
            (pictured() ?? dealt).forEach((up, i) => {
              if (!up) return;
              const { duration, ease } = up;
              set(rig.cards[i], up.from);
              timeline.to(rig.cards[i], { ...handPose(vp, i, state.focus), duration, ease }, 0);
            }),
          );
        // Back from the 404 page: its five cards come up out of its pack into the hand.
        const fan = from?.phase === "loading" && !reducedMotion ? carriedFan(vp) : null;
        if (fan) fromFan(fan);
        fan?.forEach((stood, i) => {
          set(rig.cards[i], stood);
          rig.opacity[i].v = 1;
        });
        const dur =
          fromInspect !== null
            ? d(TIMING.putBack)
            : from?.phase === "hand"
              ? d(TIMING.step)
              : skipped
                ? d(fan ? TIMING.pickup : 0.5)
                : 0;
        const landing = dur * TIMING.putBackContact;
        const rejoin = oneCardHand(vp) ? "sine.inOut" : EASE.rejoin;
        const rejoinFor =
          oneCardHand(vp) || dur === 0
            ? dur
            : TIMING.rejoin[state.via === "keyboard" ? "keyboard" : "pointer"];
        // A swipe already has momentum. Let a button step build speed.
        const browse = state.via === "gesture" ? EASE.out : EASE.travel;
        if (fromInspect !== null) scorePutBack(score, landing);
        const pulled = fromInspect !== null && state.via === "gesture" ? rig.pulled : null;
        if (pulled) rig.pulled = null;
        const steppedOut = fromInspect !== null && !oneCardHand(vp) ? rig.steppedOut : null;
        rig.steppedOut = null;
        // From card to card, a phone's hand turns as one (lib/pack/fan-turn.ts).
        const parted = from?.phase === "joined" && oneCardHand(vp);
        const turning =
          (from?.phase === "hand" && oneCardHand(vp)) ||
          (parted && !reducedMotion && unfolded && rig.fan.v === 0 && rig.fan.at !== state.focus);
        // Out of the pack or the joined picture it is still going, from the turn that dealt it.
        const running =
          (parted || (from?.phase === "opening" && oneCardHand(vp))) && rig.fan.v !== 0;
        if (turning) {
          const way = Math.abs(state.focus - rig.fan.at);
          const pace =
            state.via === "gesture" ? TIMING.fanLand + TIMING.fanLandPer * way : TIMING.fanTurn;
          const duration = reducedMotion || state.via === "keyboard" ? d(pace) : pace;
          const onUpdate = invalidate;
          const view = () => vpRef.current;
          timeline.add(
            turnFan(rig, view, state.focus, { duration, direct: reducedMotion, onUpdate }),
            0,
          );
        } else if (running) {
          const duration = runFor(state.focus);
          let front = 2;
          const onUpdate = () => {
            const now = Math.round(rig.fan.at);
            if (now !== front) playPass(front, now);
            front = now;
            invalidate();
          };
          const view = () => vpRef.current;
          timeline.add(turnFan(rig, view, state.focus, { duration, direct: false, onUpdate }), 0);
        } else restFan(rig, state.focus);
        rig.cards.forEach((c, i) => {
          const { z, ...target } = handPose(vp, i, state.focus);
          const returning = fromInspect === i;
          // Set the stacking order while the other cards are still below
          // the returning one. They slide up around it as it turns face-up.
          const travel = fromInspect === null ? browse : returning ? EASE.travel : rejoin;
          const depth = fromInspect !== null ? landing : dur;
          const up = dealt?.[i];
          if (turning || running) {
            // The hand has it.
          } else if (up) {
            // (It goes on from its picture: onceDrawn above.)
            set(c, up.from);
            rig.opacity[i].v = 1;
          } else if (returning && pulled) {
            // Let go by a finger that pulled it down: it carries on the way it
            // was going for a moment, then comes up into the hand.
            const { y, ...rest } = target;
            const way = y - c.y;
            const ease = releaseEase(Math.abs(way) < 1e-3 ? 0 : (pulled.v * dur) / way);
            timeline.to(c, { ...rest, duration: dur, ease: EASE.out }, 0);
            timeline.to(c, { y, duration: dur, ease }, 0);
          } else if (i === steppedOut && fromInspect !== null && dur > 0) {
            const { rx, ry, rz } = target;
            timeline.to(c, { rx, ry, rz, duration: rejoinFor, ease: rejoin }, 0);
            const tray = recededPose(vp, i, fromInspect);
            for (const way of fromTheTray(
              c,
              tray,
              { ...target, z },
              rejoinFor,
              landing / rejoinFor,
            ))
              timeline.to(c, way, 0);
          } else if (fromInspect !== null && !returning) {
            const { x, y, ...rest } = target;
            const [ease, near] = [gsap.parseEase(rejoin), gsap.parseEase(EASE.out)];
            const seen = (a: number, b: number) =>
              asSeen([a, b], [c.z, z], ease, near, landing / rejoinFor);
            timeline.to(c, { ...rest, duration: rejoinFor, ease: rejoin }, 0);
            timeline.to(c, { x, duration: rejoinFor, ease: seen(c.x, x) }, 0);
            timeline.to(c, { y, duration: rejoinFor, ease: seen(c.y, y) }, 0);
          } else timeline.to(c, { ...target, duration: dur, ease: travel }, 0);
          const depthEase = fromInspect === null ? browse : returning ? "sine.inOut" : EASE.out;
          if (!turning && !running && !up)
            timeline.to(c, { z, duration: depth, ease: depthEase }, 0);
          const turn = returning ? landing : dur;
          const ease = returning ? EASE.flip : EASE.inOut;
          timeline.to(rig.flip[i], { v: 0, duration: turn, ease }, 0);
          timeline.to(rig.grab[i], { v: 0, duration: turn, ease }, 0);
          timeline.to(rig.lift[i], { v: 0, duration: d(0.2) }, 0);
          rig.cardTilt[i].tx = 0;
          rig.cardTilt[i].ty = 0;
        });
        break;
      }

      case "inspecting": {
        rig.pulled = null;
        if (own !== null) {
          regroup(
            (i) => (i === state.index ? heldCard(vp, state) : recededPose(vp, i, state.index)),
            (i) => (i === state.index && state.side === "back" ? 1 : 0),
            oneCardHand(vp),
          );
          break;
        }
        const alone = !from || from.phase === "loading" || from.phase === "sealed";
        if (alone) hidePouch();
        // Picked on the 404 page: a pick like one from the hand, from where they stood there.
        const fan = from?.phase === "loading" && !reducedMotion ? carriedFan(vp) : null;
        if (fan) fromFan(fan);
        fan?.forEach((stood, i) => {
          set(rig.cards[i], stood);
          rig.flip[i].v = 0;
          rig.opacity[i].v = 1;
        });
        // A linked card's picture is on the stage already: the card goes on from
        // it, turns over once it is nearly up, and the others come up behind it.
        const pictured = () => dealtCards(vp, () => heldCard(vp, state))?.[state.index];
        const up = from?.phase === "loading" && !reducedMotion && !fan ? pictured() : null;
        const direct = alone && !fan;
        const sameCard = from?.phase === "inspecting" && from.index === state.index;
        const flipOnly = sameCard && from?.phase === "inspecting" && from.side !== state.side;
        const target = state.side === "back" ? 1 : 0;
        // A dragged turn's own landing is under way (the scene's snap): leave it.
        if (!(flipOnly && state.via === "gesture"))
          foldTurns((i) => (i === state.index ? target : 0));
        // In a one-card hand the next card waits out of sight, so it comes in
        // with the side being read already up.
        const step = from?.phase === "inspecting" && !sameCard;
        if (!sameCard) rig.steppedOut = from?.phase === "inspecting" ? from.index : null;
        if (step && oneCardHand(vp) && rig.opacity[state.index].v < 0.01) {
          rig.flip[state.index].v = target;
          rig.grab[state.index].v = 0;
        }
        // A drag-to-flip already left the card on its face: settle immediately.
        const alreadyThere = Math.abs(rig.flip[state.index].v - target) < 0.01;
        // A step between inspected cards and a pick from the hand each have their own pace.
        // One that turns the card on its way takes a little longer.
        const pace = !step ? TIMING.pickup : alreadyThere ? TIMING.step : TIMING.stepTurned;
        const dur = direct || sameCard ? 0 : sheet ? sheet.at + sheet.duration : d(pace);
        const flipDur = alreadyThere ? 0 : d(TIMING.flip);
        // A swap that cuts into a turn, or into another swap, finds a card on
        // edge: it lies down on the side it was turning to, or one would cut
        // through the other. The one that comes in does so before the two meet;
        // the one that leaves takes its time, and the other passes over it.
        const layDown = (i: number) => {
          const [flip, grab] = [rig.flip[i], rig.grab[i]];
          const speed = cut[i]?.turn ?? 0;
          const flat = {
            flip: Math.round(flip.v + speed * 0.03),
            grab: Math.round(grab.v / Math.PI) * Math.PI,
          };
          const off = Math.abs(flip.v - flat.flip) * Math.PI + Math.abs(grab.v - flat.grab);
          const coming = i === state.index;
          if (!step || (coming && oneCardHand(vp)) || reducedMotion || off < 0.05) return 0;
          const duration = coming ? TIMING.stepLevel : d(TIMING.stepLaid);
          const lengths = (speed * duration) / (flat.flip - flip.v || 1);
          timeline.to(flip, { v: flat.flip, duration, ease: underWay(LAY, lengths) }, 0);
          timeline.to(grab, { v: flat.grab, duration, ease: EASE.out }, 0);
          return duration;
        };
        /** A card's way across the window, on from the speed it had. */
        const across = (i: number, to: Partial<Pose>, duration: number, ease: typeof LAY) => {
          for (const key of ["x", "y", "s"] as const) {
            const end = to[key];
            if (end === undefined) continue;
            const lengths = ((cut[i]?.[key] ?? 0) * duration) / (end - rig.cards[i][key] || 1);
            const on = lengths && !reducedMotion ? underWay(ease, lengths) : ease;
            timeline.to(rig.cards[i], { [key]: end, duration, ease: on }, 0);
          }
        };

        rig.cards.forEach((c, i) => {
          rig.cardTilt[i].tx = 0;
          rig.cardTilt[i].ty = 0;
          timeline.to(rig.lift[i], { v: 0, duration: d(0.15) }, 0);
          // A card stepping in from another open card turns solid early, so
          // the one stepping out (under it, see onTop in card-mesh) does not
          // show through it on their shared path.
          const steppingIn = i === state.index && step;
          // The desktop tray keeps its shortcuts. In a one-card hand the
          // others leave whole, past either edge, and are put out only there:
          // printed paper never turns to glass on its way.
          const oneCard = oneCardHand(vp);
          const gone = oneCard && i !== state.index;
          if (away?.index === i)
            timeline.to(rig.opacity[i], { v: gone ? 0 : HAND.aside, ...comeUp }, away.home);
          else
            timeline.to(
              rig.opacity[i],
              {
                v: gone ? 0 : i === state.index ? 1 : HAND.aside,
                duration: direct || oneCard ? 0 : d(steppingIn ? TIMING.step * 0.35 : 0.4),
              },
              gone ? (sameCard ? d(TIMING.flip) : dur) : 0,
            );
          if (i === state.index) {
            if (up) {
              set(c, up.from);
              rig.flip[i].v = 0;
              onceDrawn(() => {
                const { from: stood, duration, ease } = pictured() ?? up;
                set(c, stood);
                const { x, ...place } = heldCard(vp, state);
                // Afloat since it came up (dealt-float), it goes on to its place from there.
                if (duration) timeline.to(c, { ...place, duration, ease }, 0);
                else timeline.to(c, { ...place, duration: DEALT.settle, ease: EASE.inOut }, 0);
                const at = duration ? Math.max(DEALT.turn.up, duration * 0.4) : DEALT.turn.still;
                const turn = { duration: TIMING.flip, ease: EASE.flip };
                timeline.to(rig.flip[i], { v: target, ...turn }, at);
                // The reverse may stand a hair aside of the front (heldCard).
                timeline.to(c, { x, ...turn }, at);
              });
              return;
            }
            if (below) {
              const { at, over } = PAGE_TRIP.held.rise;
              const place = heldCard(vp, state);
              set(c, place);
              rig.fallen.v = place.y - droppedPose(place).y;
              timeline.to(rig.fallen, { v: 0, duration: d(over), ease: EASE.out }, d(at));
            } else if (sheet) {
              const { at, duration } = sheet;
              timeline.to(c, { ...heldCard(vp, state), duration, ease: PAGE_TRIP.ease }, at);
            } else if (!sameCard) {
              // A corner lifts clear before the card travels across the
              // fan. Level it on the way down, still moving into place.
              // From the tray it is over the one it replaces before it moves: the
              // two swap along one line, and would meet half way otherwise.
              const left = from?.phase === "inspecting" && !oneCard ? from.index : null;
              // One that still turns stands up out of its place by so much.
              const stands =
                left === null
                  ? 0
                  : Math.abs(Math.sin(rig.flip[left].v * Math.PI + rig.grab[left].v)) *
                    (CARD.width / 2) *
                    rig.cards[left].s;
              if (left !== null && c.z - recededPose(vp, i, left).z < 1)
                set(c, atDepth(c, rig.cards[left].z + 0.4 + stands));
              const rise = dur * 0.46;
              const weight = reducedMotion ? 0 : dur / pace;
              const { z, rx, x, y, s, ...targetPose } = heldCard(vp, state);
              const over = Math.max(0.68, stands * 0.5) * weight;
              timeline.to(c, { ...targetPose, duration: dur, ease: EASE.travel }, 0);
              across(i, { x, y, s }, dur, EASE.travel);
              timeline.to(
                c,
                { z: z + over, rx: rx - 0.06 * weight, duration: rise, ease: EASE.hover },
                0,
              );
              timeline.to(c, { z, rx, duration: dur - rise, ease: "sine.inOut" }, rise);
            } else {
              // Turned while still lifting or stepping in: it finishes the move
              // as it turns instead of stopping where it was (a no-op at rest).
              timeline.to(
                c,
                {
                  ...heldCard(vp, state),
                  duration: d(TIMING.flip),
                  ease: state.via === "gesture" ? EASE.out : EASE.flip,
                },
                0,
              );
            }
            // A dragged turn is the scene's own snap, already under way.
            if (!(flipOnly && state.via === "gesture")) {
              // A step that keeps the reverse turns the card with its travel:
              // it stands edge-on half way, while the one it replaces is still
              // there to see, and lands turned.
              const stepping = step && !alreadyThere;
              const laid = layDown(i);
              const turning = cut[i]?.turn ?? 0;
              const lengths = (turning * flipDur) / (target - rig.flip[i].v || 1);
              const turn = {
                duration: direct ? 0 : stepping ? dur * 0.84 - laid : flipDur,
                ease: stepping
                  ? "power2.inOut"
                  : flipOnly && lengths < 0
                    ? underWay(EASE.flip, lengths)
                    : EASE.flip,
              };
              const at = sameCard || stepping ? laid : dur * 0.1;
              timeline.to(rig.flip[i], { v: target, ...turn }, at);
              timeline.to(rig.grab[i], { v: 0, ...turn }, at);
            }
          } else {
            // A turn mid-move lets the others finish their way too, not jump there.
            const settle = sameCard ? d(TIMING.flip) : dur;
            const aside = recededPose(vp, i, state.index);
            if (up && !oneCard) {
              set(c, { ...aside, y: aside.y - DEALT.below });
              const at = DEALT.others + i * DEALT.each;
              timeline.to(c, { ...aside, duration: DEALT.rise, ease: EASE.out }, at);
              return;
            }
            const { x, y, s, ...place } = aside;
            timeline.to(c, { ...place, duration: settle, ease: EASE.travel }, 0);
            across(i, { x, y, s }, settle, EASE.travel);
            // Out of a one-card hand it slides as it is, and turns back once
            // unseen. Elsewhere it turns after the one replacing it has, so one
            // of the two always shows a face.
            const laid = layDown(i);
            const [turn, at] = !step
              ? [settle, 0]
              : oneCard
                ? [0, Math.max(settle, laid)]
                : [settle * 0.62, settle * 0.38];
            timeline.to(rig.flip[i], { v: 0, duration: turn, ease: EASE.inOut }, at);
            timeline.to(rig.grab[i], { v: 0, duration: turn, ease: EASE.inOut }, at);
          }
        });
        break;
      }

      case "unfolded": {
        if (state.through) {
          // Opened from the top bar with the cards out: the page's own card
          // is drawn up out of them as they drop below the window, and goes
          // on to the page as its picture.
          const { front } = PAGE_TRIP;
          const direct = state.covered || (from?.phase !== "hand" && from?.phase !== "inspecting");
          // A page loaded again: the stage comes up under it, long since opened.
          if (direct) hidePouch();
          // Called back while it was still on its way home.
          const again = trip.as === "front" && trip.index === state.index && trip.at.v > 0;
          trip.index = state.index;
          trip.route = state.route;
          trip.to = 1;
          trip.as = "front";
          trip.title.v = 0;
          const { behind } = front;
          const under = oneCardHand(vp) && from?.phase === "hand" && from.focus !== state.index;
          // In the wide hand the card to its right lies over it: it slides
          // clear of that one, still under it, before it comes forward.
          const lain =
            !direct &&
            !again &&
            !oneCardHand(vp) &&
            from?.phase === "hand" &&
            state.index < rig.cards.length - 1;
          // A key's trip has no wait: this one comes out of its way across.
          const keyed = state.via === "keyboard";
          const wait = again
            ? 0
            : !keyed
              ? (under ? behind : front).at
              : lain
                ? front.clear.key
                : 0;
          const lift = d((under ? behind : front).lift) * (keyed && lain ? 0.5 : 1);
          const late = keyed && lain ? wait - lift * 0.5 : 0;
          if (direct || reducedMotion) trip.at.v = trip.cover.v = reducedMotion ? 0 : 1;
          else {
            if (!again) trip.at.v = trip.cover.v = 0;
            timeline.to(trip.cover, { v: 1, duration: lift, ease: "none" }, wait);
            timeline.to(
              trip.at,
              {
                v: 1,
                duration: d((under ? behind : front).out) - late - lift * 0.5,
                ease: (under ? behind : front).ease,
              },
              // Not before the card itself is gone: its lettering was seen twice.
              wait + lift,
            );
          }
          rig.cards.forEach((c, i) => {
            const chosen = i === state.index;
            rig.cardTilt[i].tx = 0;
            rig.cardTilt[i].ty = 0;
            timeline.to(rig.lift[i], { v: 0, duration: direct ? 0 : d(0.2) }, 0);
            // A card on its way home when another is called stays with the others.
            if (!chosen && !(oneCardHand(vp) && from?.phase === "inspecting" && i !== from.index))
              rig.opacity[i].v = 1;
            if (direct) set(c, droppedPose(c));
            else if (chosen && under) {
              const { x, y, rz } = c;
              const { straight, up } = behind;
              timeline.to(
                c,
                {
                  x: x * straight,
                  y: y + up,
                  rz: rz * straight,
                  duration: d(behind.turn),
                  ease: EASE.travel,
                },
                0,
              );
            } else if (chosen) {
              const { x, y, z } = c;
              const { by, over } = front.clear;
              timeline.to(c, { y: y + front.up, duration: d(front.raise), ease: EASE.out }, 0);
              if (lain)
                timeline.to(
                  c,
                  { x: x - by * CARD.width * c.s, duration: d(over), ease: EASE.out },
                  0,
                );
              timeline.to(
                c,
                { z: z + front.near, duration: d(0.2), ease: "power1.in" },
                lain ? wait : 0,
              );
            } else {
              const steps = i - state.index;
              const part = Math.sign(steps) * front.part * CARD.width * c.s;
              const at = Math.abs(steps) * front.each;
              const duration = d((under ? behind : front).drop);
              timeline.to(c, { y: droppedPose(c).y, duration, ease: "power1.in" }, d(at));
              timeline.to(c, { x: c.x + part, duration, ease: EASE.out }, 0);
            }
            if (!chosen) return;
            // Its picture has it from here. One that is still on the line
            // keeps nothing waiting: the card drops with the others.
            if (direct || again) timeline.set(rig.opacity[i], { v: 0 }, 0);
            else
              timeline.call(
                () => {
                  if (reducedMotion || headerPicture()) return void (rig.opacity[i].v = 0);
                  gsap.killTweensOf([trip.at, trip.cover]);
                  trip.at.v = trip.cover.v = 0;
                  gsap.killTweensOf(c, "y");
                  timeline.to(
                    c,
                    { y: droppedPose(c).y, duration: d(front.drop), ease: "power1.in" },
                    timeline.time(),
                  );
                },
                undefined,
                wait + lift,
              );
          });
          break;
        }
        foldTurns((i) => (i === state.index ? 1 : 0));
        // The chosen card flies into the camera until its paper is the page.
        const direct = !from || from.phase !== "inspecting";
        if (direct) hidePouch();
        const dur = direct ? 0 : d(TIMING.unfold);
        const reach =
          !direct && !!PAGE_PICTURE[state.route].desk && !reducedMotion && state.via !== "keyboard";
        // The picture leaves the card for the page's header. Where a hand
        // takes the card off the monitor first, it leaves out of the hand.
        trip.index = state.index;
        trip.route = state.route;
        trip.to = 1;
        trip.as = reach ? "held" : "print";
        trip.title.v = reach ? 0 : 1;
        if (direct || reducedMotion) trip.at.v = trip.cover.v = reducedMotion ? 0 : 1;
        else {
          const { held, title } = PAGE_TRIP;
          trip.at.v = trip.cover.v = 0;
          // From the press on: the words fade under it, the picture holds its ink.
          trip.print = "shown";
          if (reach)
            timeline.to(
              trip.title,
              { v: 1, duration: d(title.out), ease: PAGE_TRIP.ease },
              d(title.at),
            );
          // The same card over itself: there is nothing to fade in.
          const lift = reach ? 0 : d(PAGE_TRIP.lift);
          const wait = reach ? d(held.at) : 0;
          timeline.to(trip.cover, { v: 1, duration: lift, ease: "none" }, wait);
          timeline.to(
            trip.at,
            { v: 1, duration: d(reach ? held.out : PAGE_TRIP.out), ease: PAGE_TRIP.ease },
            wait + lift * 0.6,
          );
        }
        // The writing fades first. WorkMonitor holds the desk through contact.
        const { letGo } = PAGE_TRIP;
        if (reach) timeline.to(rig.reach, { v: letGo, duration: dur * letGo, ease: "none" }, 0);
        timeline.to(
          rig.ink[state.index],
          {
            v: 0,
            duration: direct ? 0 : reach ? dur * 0.25 : d(0.15),
            ease: reach ? "power3.out" : "power1.out",
          },
          0,
        );
        if (rig.fallen.v > 0)
          timeline.to(rig.fallen, { v: 0, duration: direct ? 0 : d(0.2), ease: "power2.out" }, 0);
        rig.cards.forEach((c, i) => {
          rig.cardTilt[i].tx = 0;
          rig.cardTilt[i].ty = 0;
          timeline.to(rig.lift[i], { v: 0, duration: 0 }, 0);
          if (i === state.index) {
            // At speed from the press: the card grows from the first frame.
            const target = zoomPose(vp);
            if (reach) {
              target.y = target.s * CARD.height * 0.291;
              target.x = -target.s * CARD.width * (isMobile(vp) ? 0.204 : 0.17);
              const { at, over } = PAGE_TRIP.held.drop;
              const v = target.y - droppedPose(target).y;
              timeline.to(rig.fallen, { v, duration: d(over), ease: "power1.in" }, d(at));
              // Its drawing has left at the foot by the time its top edge comes
              // in. The rest is blank paper on paper: it is let go there, or
              // that edge would run down the page as a line.
              const seen = d(at) + d(over) * Math.sqrt(Math.max(0, fallUnseen(target)) / v);
              timeline.to(rig.opacity[i], { v: 0, duration: 0.05, ease: "none" }, seen - 0.03);
            }
            timeline.to(
              c,
              // Under a page that comes in slowly the desk is still drifting when it goes.
              {
                ...target,
                duration: reach ? dur * letGo : dur,
                ease: reach ? "power1.out" : "power2.out",
              },
              0,
            );
            timeline.to(rig.flip[i], { v: 1, duration: direct ? 0 : Math.min(dur, d(0.3)) }, 0);
            timeline.to(rig.grab[i], { v: 0, duration: direct ? 0 : Math.min(dur, d(0.3)) }, 0);
          } else {
            const r = recededPose(vp, i, state.index);
            timeline.to(
              c,
              { ...r, y: r.y - 4, duration: direct ? 0 : d(0.45), ease: "power2.in" },
              0,
            );
            timeline.to(rig.flip[i], { v: 0, duration: 0 }, 0);
            timeline.to(rig.grab[i], { v: 0, duration: 0 }, 0);
          }
        });
        break;
      }
    }
    if (dissolves && state.phase !== "opening" && state.phase !== "joined") timeline.progress(1);
    // The browser has shown this move itself: it is over as it starts.
    if (state.via === "browser") {
      timeline.progress(1);
      // The card is drawn before the picture's own frame would say so.
      trip.print = trip.at.v >= 1 ? "gone" : "ink";
    }
    if (process.env.NODE_ENV !== "production") {
      window.__packTimeline = timeline;
      const rate = window.__packRate;
      if (rate === 0) timeline.pause();
      else if (rate !== undefined) timeline.timeScale(rate);
    }
    if (["hand", "inspecting", "joined", "unfolded"].includes(state.phase))
      evenStart(rig, timeline, score);
    moving.current = timeline;
    rig.hurry = (over) => {
      const left = timeline.duration() - timeline.time();
      if (left > over) timeline.timeScale(left / over);
    };
    // Make sure the first frame after a change renders even with zero-length tweens.
    invalidate();
    // The page left behind waits for that frame: until now the pack was set out.
    // (A key or tap before the first drawn card leaves the wait for it behind.)
    if (state.phase !== "loading" && !rig.drawn) layPage();
    return () => {
      speeds.current = rig.cards.map((c, i) => ({
        turn: speedOf(rig.flip[i], "v"),
        x: speedOf(c, "x"),
        y: speedOf(c, "y"),
        s: speedOf(c, "s"),
      }));
      gsap.killTweensOf(timeline);
      timeline.kill();
      score.kill();
      if (moving.current === timeline) moving.current = null;
    };
  }, [state, rig, dispatch, invalidate, reducedMotion, willArrive, onBeat, grip, get]);

  // The card under the drawing sheet, which follows it every frame (scene.tsx).
  useLayoutEffect(() => {
    if (state.phase !== "inspecting") return;
    const card = rig.cards[state.index];
    rig.kite.grow = (drawn, duration, ease) => {
      if (rig.kite.drawn === drawn) return;
      rig.kite.drawn = drawn;
      const { x, y, s } = heldCard(vpRef.current, state, drawn);
      if (Math.abs(card.s - s) < 1e-4) return;
      gsap.to(card, {
        ...{ x, y, s, ease, overwrite: "auto" },
        duration: reducedMotion ? 0 : duration,
        onUpdate: invalidate,
      });
      invalidate();
    };
    return () => {
      rig.kite.grow = null;
    };
  }, [state, rig, invalidate, reducedMotion]);

  // Resize: re-lay out the current phase instantly.
  const laidOut = useRef(false);
  useEffect(() => {
    const vp = vpRef.current;
    const pack = packPose(vp);
    // A move still playing would carry the cards on to where the old window
    // had them: it ends here.
    if (laidOut.current && (state.phase === "hand" || state.phase === "inspecting"))
      moving.current?.progress(1, true);
    laidOut.current = true;
    switch (state.phase) {
      case "loading":
        if (willArrive) primeEntrance(rig, vp);
        else {
          set(rig.pack, pack);
          rig.cards.forEach((c, i) => set(c, stackPose(i, pack)));
          finishEntrance(rig, vp);
        }
        break;
      case "arriving":
        // The shot recomposes for the new viewport at its current beat.
        applyEntrance(rig, vp);
        break;
      case "sealed":
      case "tearing": {
        // A put-away still playing was planned for the old size: it ends
        // here, the pack whole at its new place.
        const run = putAway.current;
        if (run) {
          putAway.current = null;
          gsap.killTweensOf(run.clock);
          run.plan.apply(run.plan.duration);
          run.next = run.cues.length;
          rig.tear.hand = handRest();
          rig.tear.handVelocity = { x: 0, y: 0, z: 0 };
          resealed.current?.();
        }
        set(rig.pack, pack);
        rig.cards.forEach((c, i) => set(c, stackPose(i, pack)));
        break;
      }
      case "joined":
        // One still moving lays the cards for the new window itself.
        if (!moving.current?.isActive())
          rig.cards.forEach((c, i) =>
            set(c, coastPose(vp, pack, i, rig.transfer, handPose(vp, i, 2))),
          );
        break;
      case "hand":
        restFan(rig, state.focus);
        rig.cards.forEach((c, i) => set(c, handPose(vp, i, state.focus)));
        break;
      case "inspecting":
        rig.cards.forEach((c, i) => {
          if (i !== state.index) rig.opacity[i].v = oneCardHand(vp) ? 0 : HAND.aside;
          if (i !== state.index) return set(c, recededPose(vp, i, state.index));
          gsap.killTweensOf(c);
          set(c, heldCard(vp, state, rig.kite.drawn));
        });
        break;
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height]);

  return null;
}
