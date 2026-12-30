"use client";

import dynamic from "next/dynamic";
import {
  forgetSessionOpened,
  keepArtPaused,
  placeFront,
  readArtPaused,
  readFront,
  readSessionOpened,
  showDealt,
  takeOver,
  writeFront,
  writeSessionOpened,
} from "@/lib/pack/dealt";
import { usePathname } from "next/navigation";
import {
  Fragment,
  memo,
  type ComponentProps,
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
} from "react";
import { flushSync } from "react-dom";
import { cards, pack, rarityLabel, reverseText } from "@/lib/cards";
import {
  countLabel,
  dayOf,
  longDate,
  rangeLabel,
  rangeWeeks,
  type GithubSnapshot,
} from "@/lib/pack/github-card";
import type { CalendarCell } from "./scene";
import { oneCardHand } from "@/lib/pack/layout";
import { PAGE_PICTURE } from "@/lib/pack/page-picture";
import { createRig } from "@/lib/pack/rig";
import {
  HOME_ROUTE,
  isDetailRoute,
  PAGE_LINKS,
  pageTitle,
  type DetailRoute,
} from "@/lib/pack/routes";
import {
  indexForRoute,
  initialPackState,
  stageUnder,
  packReducer,
  pickSide,
  type EventVia,
  type PackState,
} from "@/lib/pack/state";
import { wake } from "@/components/alive";
import { useMorphedValue } from "@/components/use-morphing-text";
import { giveFocus, onKeyboard } from "@/lib/give-focus";
import { settleHover } from "@/lib/settle-hover";
import { toTop } from "@/lib/page-top";
import { afterReverses, requestFirstImages } from "@/lib/pack/first-images";
import { learnPace } from "@/lib/pack/pace";
import {
  CSS_EASE_STRONG,
  ONE_CARD_QUERY,
  ENTRANCE,
  GESTURE,
  PAGE_TRIP,
  SHEET,
  STILL_READY_JS,
  TIMING,
  UNSEEN,
  WORDS_SHOWN_QUERY,
} from "@/lib/pack/tunables";
import { PREROLL_CSS, settleKeyframes } from "@/lib/pack/preroll";
import type { EntranceBeat } from "@/lib/pack/entrance";
import { EntranceScrubber } from "@/components/pack/entrance-scrubber";
import { SoundLab } from "@/components/pack/sound-lab";
import { hitForTransition, playAcross, playHit, warmAudio } from "@/lib/pack/sound";
import { BACK_RATE, MIX } from "@/lib/pack/sound-levels";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import { SoundToggle, useSound } from "./sound-toggle";
import { ListPrint, RowName, StillPrint } from "./collection-tools";
import { DealtCards } from "./dealt-cards";
import { DetailButton } from "./detail-button";
import { settleLines, tied, whole } from "./list-lines";
import { AWAY, dealList, COPY_START, RETURN_MS } from "./list-transition";
import { giveArt, holdPicture } from "./page-stain";
import {
  addressedCard,
  loadEntry,
  oneStage,
  stageEntry,
  useStageHistory,
  type Step,
} from "./stage-history";
import { SceneBoundary } from "./scene-boundary";
import { readKiteLink, type KiteRow } from "./kite-link";
import { AGAIN_MS, fetchCardsAhead, hasWebGL, loadScene, type SceneComponent } from "./cards-ahead";
import { PackAtRest } from "./pack-at-rest";

/**
 * Client boundary for the whole experience. Owns the discrete state machine
 * and the HTML layer: the status line, the controls outside the card, the
 * text-first list and the unfolded pages. The WebGL scene loads only in the
 * browser; everything a search engine or a no-WebGL visitor needs is real
 * HTML here.
 */

type UnfoldedPageComponent = typeof import("./unfolded-page").UnfoldedPage;
let unfoldedPage: UnfoldedPageComponent | null = null;
/**
 * The long-form pages (experience, contact form) stay out of the first load
 * until a card leads to one. A file lost on the way is asked for again: until
 * it is here the server's page stays on screen.
 */
const loadUnfoldedPage = (tries = 3): Promise<UnfoldedPageComponent> =>
  import("./unfolded-page").then(
    (m) => (unfoldedPage = m.UnfoldedPage),
    (lost) => {
      if (tries <= 1) throw lost;
      return new Promise<void>((again) => setTimeout(again, 700)).then(() =>
        loadUnfoldedPage(tries - 1),
      );
    },
  );
type PageProps = ComponentProps<UnfoldedPageComponent>;
/** The page as the server drew it. It says so once React has taken it over. */
const LazyUnfoldedPage = dynamic(
  () =>
    loadUnfoldedPage().then(
      (Page) =>
        function ServedPage({ onAlive, ...props }: PageProps & { onAlive: () => void }) {
          useLayoutEffect(onAlive, [onAlive]);
          return <Page {...props} />;
        },
    ),
  { ssr: true },
);
/**
 * On /work and /contact the server's HTML of the page stays on screen until
 * this code arrives, but only while nothing about it changes: new props before
 * that made React drop the HTML and build the page again, 23 s of a blank page
 * over 3G, and with the sound switched off (known only in the browser) on
 * every visit. So until the page is alive it stays the very element it was
 * served as, and is memoized with stable props after (see the stage).
 */
const UnfoldedPage = memo(function UnfoldedPage(props: PageProps) {
  // Out of a card, with its code already here, the page is drawn directly: the
  // lazy one waits out React's 300 ms Suspense reveal (see loadScene). The
  // server's HTML is always the lazy one's, so hydration finds the same.
  const [Page] = useState(() => (typeof window === "undefined" ? null : unfoldedPage));
  const [alive, setAlive] = useState(false);
  const onAlive = useCallback(() => {
    wake("2");
    setAlive(true);
  }, []);
  useEffect(() => {
    if (Page) wake("2");
  }, [Page]);
  const [served] = useState(<LazyUnfoldedPage {...props} onAlive={onAlive} />);
  if (Page) return <Page {...props} />;
  return alive ? <LazyUnfoldedPage {...props} onAlive={onAlive} /> : served;
});

const loadPostcard = () => import("./postcard").then((m) => m.Postcard);
/** How long the cards lie as they were dealt before a refresh opens what was open. */
const REOPEN_MS = 800;
/** The drawing sheet opens and closes on the cues a page does. */
const scoreSheet = (opens: boolean) => playHit(opens ? MIX.expand : MIX.collapse);

/** The poster's CSS animation by name (PREROLL_CSS), or null when it is not running. */
function posterAnimation(name: string): CSSAnimation | null {
  const run = document
    .getAnimations()
    .find((a): a is CSSAnimation => a instanceof CSSAnimation && a.animationName === name);
  return run ?? null;
}

/** What the still is in the middle of, by name: the live pack takes over once it has come to rest. */
const posterMoving = (...names: string[]) =>
  names.map(posterAnimation).find((run) => run && run.playState !== "finished");

// Pages opened directly are plain paper: they come first, and what the
// scene needs is fetched behind them (fetchCardsAhead).
if (
  typeof window !== "undefined" &&
  document.documentElement.hasAttribute("data-pack-skip") &&
  !isDetailRoute(window.location.pathname) &&
  hasWebGL()
) {
  loadScene().catch(() => {});
  requestFirstImages();
}

// Sound gets ready while the pack loads, so the first touch of the pack (the
// gesture that unlocks it) does not pay for it mid-tear.
if (typeof window !== "undefined") warmAudio();

// On paper a page is shorter, and the window would keep that page's last place:
// after printing it stands where it was.
if (typeof window !== "undefined") {
  let y = 0;
  window.addEventListener("beforeprint", () => (y = window.scrollY));
  window.addEventListener("afterprint", () => window.scrollTo({ top: y, behavior: "instant" }));
}

/** The move under way is a swipe the browser has shown (see data-swiped in the layout). */
const swiped = () => document.documentElement.dataset.swiped === "1";

/** What is on the page is there: its entry fades are over. */
const endFades = (page: HTMLElement | null) =>
  page?.getAnimations({ subtree: true }).forEach((fade) => {
    if (fade instanceof CSSAnimation && fade.animationName.startsWith("pack-fade-in"))
      fade.finish();
  });
/** The same for a page about to be kept: Safari starts finished fades again as it brings one back. */
const dropFades = (page: HTMLElement | null) =>
  page
    ?.querySelectorAll<HTMLElement>(".pack-fade-in, .pack-fade-in-place, .pack-list")
    .forEach((part) => (part.style.animation = "none"));

/**
 * Work and Write to me load whole from the list, and from the top bar while
 * the stage is not up. The click leaves word, and the page notes on its own
 * entry that this one lies under it (packUnder): its Back then returns here,
 * the list where it was left, instead of loading the stage at the page's card.
 */
/**
 * A sentence that is tied together stands on one line while there is room for
 * it; very large type gets two. Plain text where there always is room: Firefox
 * balances the lines around a block without looking at how wide it is.
 */
const tiedLines = (text: string) =>
  tied(whole(text)).map((part, k) =>
    k % 2 ? (
      <span key={part} className="inline-block max-w-full sm:inline sm:whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );

const UNDER = "pack-under";
/** `from`: what the page's Back returns to: the sealed pack, the cards in the hand, or their list. */
function leaveUnder(e: React.MouseEvent, from: "pack" | "hand" | "list" = "list") {
  // A new tab or window has nothing under it.
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  noteList(null);
  playAcross("expand");
  try {
    sessionStorage.setItem(UNDER, from);
  } catch {}
}
/**
 * Where the list stands goes on its entry, with the link in it that was pressed
 * (null: another one), and a step before it may have left the scroll to the site.
 */
function noteList(link?: string | null) {
  if (!stageEntry().packList) return;
  window.history.scrollRestoration = "auto";
  const to = link === undefined ? stageEntry().packListTo : link;
  window.history.replaceState(
    { ...stageEntry(), packListY: window.scrollY, packListTo: to ?? undefined },
    "",
  );
}
function takeUnder() {
  try {
    const from = sessionStorage.getItem(UNDER);
    if (!from) return;
    sessionStorage.removeItem(UNDER);
    const packOver = from === "pack" ? initialPackState : undefined;
    const packUnder = from === "hand" ? from : true;
    window.history.replaceState({ ...window.history.state, packUnder, packOver }, "");
  } catch {
    return;
  }
  // Its heading takes the focus, as over the stage: unless Tab has set off already.
  if (document.activeElement === document.body)
    giveFocus(document.querySelector<HTMLElement>(".pack-page h1"));
}

/** How many pages lie on the stage's own entry: Write to me, opened from Work, is the second. */
const pagesDeep = (): number => window.history.state?.packDepth ?? 1;

/** Whether the visitor moved by keyboard, kept over a page load (Back from the list loads the stage). */
const KEYED = "pack-keyed";
const wasKeyed = (): boolean => {
  try {
    return sessionStorage.getItem(KEYED) === "1";
  } catch {
    return false;
  }
};
const noteKeyed = (keyed: boolean) => {
  try {
    if (keyed) sessionStorage.setItem(KEYED, "1");
    else sessionStorage.removeItem(KEYED);
  } catch {}
};

/**
 * A control row's box without its own transform (the small rise of an entry
 * fade): the copy it leaves behind replays that fade, rise included.
 */
function rowBox(el: HTMLElement): DOMRect {
  const box = el.getBoundingClientRect();
  const shift = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return new DOMRect(box.left - shift.m41, box.top - shift.m42, box.width, box.height);
}

/**
 * Holds back an element's entry fades (its CSS animations and its subtree's)
 * by `delay` ms. Only a fade that has not started is held, and only for this
 * mount: the timing is set on the running animation, so a later mount, or a
 * row shown again after being hidden, starts from the CSS. A fade that would
 * end after `end` ms is shortened to end then, and by 0.2 s under reduced
 * motion; a wait of its own leaves it half of that to be seen in. What it sets
 * is noted in `held`, so a copy of the row is held the same.
 */
function holdFade(
  el: Element,
  delay: number,
  reducedMotion: boolean,
  held: WeakMap<Element, OptionalEffectTiming>,
  end = Infinity,
) {
  const by = reducedMotion ? Math.min(end, 200) : end;
  for (const a of el.getAnimations({ subtree: true })) {
    if (!(a instanceof CSSAnimation) || !a.pending) continue;
    const effect = a.effect;
    if (!(effect instanceof KeyframeEffect) || !effect.target) continue;
    const t = effect.getTiming();
    const wait = Math.max(Math.min(Number(t.delay) || 0, end / 2), delay);
    const timing: OptionalEffectTiming =
      wait + (Number(t.duration) || 0) > by
        ? { delay: wait, duration: Math.max(0, by - wait) }
        : { delay: wait };
    effect.updateTiming(timing);
    held.set(effect.target, timing);
  }
}

/**
 * Runs an animation by the frames drawn, not by the clock: where the first of
 * them is late on screen, it still starts from its first.
 */
function byFrames(animation: Animation) {
  const end = Number(animation.effect!.getComputedTiming().endTime);
  let at = 0;
  let last: number | null = null;
  animation.pause();
  const step = (now: number) => {
    if (last !== null) at += Math.min(now - last, 34);
    last = now;
    if (at >= end) return animation.finish();
    animation.currentTime = at;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** How long the hand's rows wait for the cards coming up out of the tray. */
const RISEN_MS = TIMING.putBack * 1000 * 0.68;
/** Held sideways a phone has the hand right over them: the cards cross them to the last. */
const RISEN_OVER_MS = TIMING.putBack * 1000 * 0.92;
/** And for those that come up around the card that was a page. */
const REGROUPED_MS = (PAGE_TRIP.front.rise.at + PAGE_TRIP.front.rise.over / 2) * 1000;
/** A card's picture plays by itself this long after its reverse is asked for: the turn, then a breath. */
const PICTURE_PLAYS_MS = 1100;

const FALLBACK_INTRO = "This browser can’t show the pack in 3D, so here are the cards as text.";

/** How long a pack pressed before it was there waits for the opening's picture, once it has landed. */
const EAGER_WAIT_MS = 1600;
/** The still's last trace, over the live pack (.pack-poster[data-cut]). */
const STILL_FADES_MS = 90;
/** Its rocking goes out as the hand sets off. */
const REST = { duration: 280, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" };
/** This far into the loading picture's move the line under the pack no longer waits for the scene. */
const LATE_SCENE_MS = 1200;
/** And this far in, the settled pack's own picture is asked for: the move rests at 8 s. */
const REST_ASKED_MS = 6000;

interface PackExperienceProps {
  /** Render already unfolded into this route (direct load of /work or /contact). */
  initialRoute?: DetailRoute;
  /** Server-fetched contribution snapshot for the On GitHub card; null when unavailable. */
  github?: GithubSnapshot | null;
}

export function PackExperience({ initialRoute: servedRoute, github = null }: PackExperienceProps) {
  const pathname = usePathname();
  // Back and Forward can lead to a page that was opened from the one the server sent.
  const [initialRoute] = useState(isDetailRoute(pathname) ? pathname : servedRoute);
  /**
   * `screen` is what the visitor looks at. A page opened from the top bar
   * while the cards are in their pack lies over the stage, and `state` is then
   * the stage's own, going on under it.
   */
  const [screen, dispatch] = useReducer(
    packReducer,
    initialRoute,
    (route): PackState =>
      route ? { phase: "unfolded", index: indexForRoute(route), route } : initialPackState,
  );
  const over = screen.phase === "unfolded" && !screen.through ? screen.over : undefined;
  const state: PackState = over ?? screen;
  const [webgl, setWebgl] = useState<"unknown" | "yes" | "no">("unknown");
  const [SceneView, setSceneView] = useState<SceneComponent | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [artPaused, setArtPaused] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [narrow, setNarrow] = useState(false);
  /** A touch screen, whatever its width (a phone held sideways gets the wide layout). */
  const [coarse, setCoarse] = useState(false);
  /** "View as a list": a second arrangement of the hand on the same stage. */
  const [listOpen, setListOpen] = useState(false);
  /** After Back to the cards: the list stays drawn while it fades out over the stage. */
  const [listLeaving, setListLeaving] = useState(false);
  const listSection = useRef<HTMLElement>(null);
  // A card lifted from a row goes back to that list, including after a flip
  // or a visit to the work or contact page.
  const [listPick, setListPick] = useState<number | null>(null);
  const miniatures = useRef<(HTMLButtonElement | null)[]>([]);
  const [listFromHand, setListFromHand] = useState(false);
  const listProgress = useRef<number | null>(null);
  /** How far the list was scrolled when it closed, and the page's width then: it fades out from there. */
  const listScroll = useRef({ y: 0, width: 0 });
  /** Noted on every scroll while the list is open: a Back puts the page's scroll back before the list can read it. */
  const listTracking = useRef(false);
  /** This page added the list's history entry, so leaving the list goes back through it. */
  const listPushed = useRef(false);
  /** That Back is on its way: a second Escape must not go back past the list. */
  const listBackPending = useRef(false);
  /** Where a list opened again from history scrolls to; null opens it at its start. */
  const listReturnY = useRef<number | null>(null);
  // The page itself loaded back onto the list (Back from Work).
  const listLanded = useRef(false);
  /** The last pointer press that swapped the bottom row: when and where it landed. */
  const swapPress = useRef({ t: -Infinity, x: 0, y: 0 });
  const cardPress = useRef<{ t: number; x: number; y: number } | null>(null);
  const [rig] = useState(() => createRig(cards.length));
  const cardButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const flipButton = useRef<HTMLButtonElement>(null);
  /** The keyboard is on a card of the hand: the scene lifts it. */
  const [keyFocused, setKeyFocused] = useState(false);
  /** The printed button or row of the open card that the keyboard is on: the scene rings it. */
  const [printFocused, setPrintFocused] = useState<string | null>(null);
  const printed = (name: string) => ({
    "data-printed": "",
    onFocus: (e: ReactFocusEvent<HTMLElement>) =>
      setPrintFocused(e.currentTarget.matches(":focus-visible") ? name : null),
    onBlur: () => setPrintFocused(null),
  });
  const listHeading = useRef<HTMLHeadingElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  /** Into the picture the five cards make, and back out of it. */
  const joinButton = useRef<HTMLButtonElement>(null);
  const partButton = useRef<HTMLButtonElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  /** Where a control row that just left fades out (see "Rows that leave fade out where they stood"). */
  const ghostLayer = useRef<HTMLDivElement>(null);
  const pictureLayer = useCallback(
    (el: HTMLDivElement | null) => {
      rig.objects.picture = el;
    },
    [rig],
  );
  /** Every row on screen at the last commit, and where it stood. */
  const shownRows = useRef<{ el: HTMLElement; rect: DOMRect }[]>([]);
  /** When each element of a row was first drawn: the clock of its entry fade. */
  const drawnAt = useRef(new WeakMap<Element, number>());
  /** The control a pointer just pressed, as it looked at the press. */
  const pressedLook = useRef<{ el: Element; style: Partial<CSSStyleDeclaration> } | null>(null);
  /** The focused control's keyboard ring, read while it is on screen. */
  const focusRing = useRef<{ el: Element; style: Partial<CSSStyleDeclaration> } | null>(null);
  /** The control a resting pointer hovers, as it looked when a key or click acted. */
  const hoverLook = useRef<{ el: Element; style: Partial<CSSStyleDeclaration> } | null>(null);
  /** Entry fades held back this mount (see holdFade), by element. */
  const heldFade = useRef(new WeakMap<Element, OptionalEffectTiming>());
  /** The fades of the copies that are leaving (see "Rows that leave fade out where they stood"). */
  const fadingCopies = useRef<Animation[]>([]);
  /** When the cards put back have risen past the hand's rows. */
  const risenAt = useRef(0);
  /** A page is open that its card became, so that card is out of its place. */
  const regroups = useRef(false);
  const risenIn = useRef<string | null>(null);
  /** The hand card that owns hover, written straight to the DOM (no render per pointer move). */
  const onHover = useCallback((i: number | null) => {
    const el = stage.current;
    if (!el) return;
    if (i === null) delete el.dataset.hover;
    else el.dataset.hover = String(i);
  }, []);
  /** Once every card texture is drawn: written to the DOM, where probes and tests wait on it. */
  const cardsDrawn = useRef(false);
  const enterAfterPrint = useRef<(() => void) | null>(null);
  const onTexturesReady = useCallback(() => {
    cardsDrawn.current = true;
    const el = stage.current;
    if (el) el.dataset.textures = "ready";
    enterAfterPrint.current?.();
    enterAfterPrint.current = null;
    // Set out behind a page: the canvas is put on screen once, unseen, while
    // the page rests. The first time costs a laptop up to 0.2 s, which would
    // hold the first frames of the way back.
    const canvas = initialRoute ? el?.querySelector<HTMLElement>(".pack-canvas") : null;
    if (!canvas) return;
    canvas.dataset.unseen = "";
    window.setTimeout(() => delete canvas.dataset.unseen, 500);
  }, [initialRoute]);
  const calendarGrid = useRef<HTMLDivElement>(null);
  /** The calendar day shown on the On GitHub card: hovered, tapped or focused. */
  const [calendar, setCalendar] = useState<CalendarCell | null>(null);
  /** Which half year the calendar prints: 0 the latest, 1 the one before. */
  const [calendarRange, setCalendarRange] = useState<0 | 1>(0);
  /** The print turning to the other half year: earlier a shade lower. */
  const rangeSound = (range: 0 | 1) =>
    playHit(range === 1 ? { ...MIX.range, rate: BACK_RATE } : MIX.range);
  const showRange = (range: 0 | 1) => {
    rangeSound(range);
    setCalendar(null);
    setCalendarRange(range);
  };
  /** Keep the horizontal point of a tap so the boat can sail to it. */
  const [printAction, setPrintAction] = useState<{
    state: PackState;
    run: number;
    u?: number;
  } | null>(null);
  /** The reverses whose picture has played. */
  const played = useRef(new Set<number>());
  const onDetailPress = useCallback(
    (u?: number) => {
      if (state.phase === "inspecting") played.current.add(state.index);
      setPrintAction((prev) => ({ state, run: (prev?.run ?? 0) + 1, u }));
    },
    [state],
  );
  // The first time a card shows its reverse, the picture on it plays once by
  // itself: a still print gives no sign that it answers a press. With the
  // artwork paused it waits, and plays once it goes on.
  useEffect(() => {
    if (reducedMotion || artPaused) return;
    if (state.phase !== "inspecting" || state.side !== "back") return;
    if (cards[state.index].id === "interests" || played.current.has(state.index)) return;
    const { index } = state;
    const timer = setTimeout(() => {
      played.current.add(index);
      // A press got there first: its own run goes on.
      setPrintAction((prev) =>
        prev?.state === state ? prev : { state, run: (prev?.run ?? 0) + 1 },
      );
    }, PICTURE_PLAYS_MS);
    return () => clearTimeout(timer);
  }, [state, reducedMotion, artPaused]);
  /** The kite on the Interests reverse goes into a loop. */
  const onLoop = useCallback(() => playHit(MIX.loop), []);
  const onCalendar = useCallback((cell: CalendarCell | null, source: "pointer" | "keyboard") => {
    setCalendar((cur) => {
      // A pointer leaving never dismisses a day chosen from the keyboard.
      if (!cell && cur && cur.source !== source) return cur;
      return cell;
    });
  }, []);

  /**
   * Whether the opening scene plays: decided here, before the scene mounts,
   * so its first frame is the shot's first frame (behind the still) and not
   * another pose. A plain first visit with motion allowed; never for a
   * direct card link, an opened session, a page that starts unfolded, a pack
   * come from the 404 or reduced motion. Development states that inspect the scene keep it.
   */
  const [arrivePlan, setArrivePlan] = useState(false);
  const arrivePlanRef = useRef(false);
  const entryParams = useRef<URLSearchParams | null>(null);
  const standing = useRef(false);
  /** The scene, with the prints it shows first. */
  const mountStage = useCallback(() => {
    if (standing.current) return;
    standing.current = true;
    setWebgl("yes");
    requestFirstImages();
    loadScene().then(
      (scene) => setSceneView(() => scene),
      () => dispatch({ type: "SCENE_FAILED" }),
    );
  }, []);
  // While there is little else to draw.
  useEffect(learnPace, []);
  useEffect(() => {
    const asks: [MediaQueryList, (matches: boolean) => void][] = [
      [matchMedia("(prefers-reduced-motion: reduce)"), setReducedMotion],
      [matchMedia(ONE_CARD_QUERY), setNarrow],
      [matchMedia("(pointer: coarse)"), setCoarse],
      [matchMedia(WORDS_SHOWN_QUERY), setLandscape],
    ];
    const sync = () => asks.forEach(([query, set]) => set(query.matches));
    sync();
    setArtPaused(readArtPaused());
    asks.forEach(([query]) => query.addEventListener("change", sync));
    return () => asks.forEach(([query]) => query.removeEventListener("change", sync));
  }, []);
  useEffect(() => {
    // Next commits a client navigation's address after render, before effects.
    const params = new URLSearchParams(window.location.search);
    entryParams.current = params;
    const devState = process.env.NODE_ENV !== "production" ? params.get("state") : null;
    const wanted = params.get("card");
    const wantedIndex = wanted ? cards.findIndex((c) => c.id === wanted) : -1;
    const devScene = devState === "hold" || devState?.startsWith("beat:") === true;
    rig.souvenir = params.get("return") === "kite";
    const returning = rig.souvenir || wantedIndex >= 0 || readSessionOpened();
    // The 404's own pack is on its way to its place here (towardCards).
    const carried = document.querySelector(".page-carry[data-home]") !== null;
    const plan =
      !initialRoute &&
      (!devState || devScene) &&
      !returning &&
      !carried &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    arrivePlanRef.current = plan;
    setArrivePlan(plan);
    if (initialRoute) {
      takeUnder();
      // Opened from the list, it goes back to that by a page load of its own.
      if (window.history.state?.packUnder) return;
      // Loaded again, a page still leads back to what it was opened from.
      const under: PackState | undefined = window.history.state?.packOver;
      if (under) {
        const opened = under.phase === "loading" && readSessionOpened();
        dispatch({ type: "UNDER", over: opened ? { phase: "hand", focus: 2 } : under });
      }
      const stopFetching = fetchCardsAhead(
        mountStage,
        undefined,
        // They were out already: they are set out again as soon as the page rests.
        under ? AGAIN_MS : undefined,
        under ? undefined : indexForRoute(initialRoute) + 1,
      );
      // A hand on its way to Back wants them now.
      const page = stage.current;
      const reach = (e: Event) => {
        if ((e.target as Element).closest?.(".pack-back") && hasWebGL()) mountStage();
      };
      const ways = ["pointerover", "pointerdown", "focusin"];
      ways.forEach((type) => page?.addEventListener(type, reach));
      return () => {
        stopFetching();
        ways.forEach((type) => page?.removeEventListener(type, reach));
      };
    }
    const root = document.documentElement;
    root.toggleAttribute("data-pack-skip", returning || carried);
    // As the layout's script had it, or for a link that did not load the page again.
    if (!returning || rig.souvenir || stageEntry().packList) delete root.dataset.packDeal;
    else root.dataset.packDeal = wantedIndex >= 0 ? cards[wantedIndex].id : "hand";
    if (root.dataset.packDeal === "hand") placeFront();
    showDealt();
    const webgl2 = hasWebGL();
    let frame = 0;
    if (webgl2) {
      setWebgl("yes");
      // Let the browser present the first still before the renderer and
      // full-size prints compete for bandwidth. The focus pull covers
      // this frame. A card link has no still and starts immediately.
      if (plan) {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(mountStage);
        });
      } else mountStage();
    } else {
      setWebgl("no");
      dispatch({ type: "SCENE_FAILED" });
    }
    // Back onto the list's entry from a page opened in the list loads this
    // page again: the list comes back where it was left.
    const entry = stageEntry();
    if (webgl2 && entry.packPick && wantedIndex >= 0) {
      setListPick(wantedIndex);
      listScroll.current = { y: entry.packListY ?? 0, width: document.documentElement.clientWidth };
    }
    if (webgl2 && entry.packList) {
      listReturnY.current = entry.packListY ?? 0;
      listLanded.current = true;
      listTracking.current = true;
      setListOpen(true);
    }
    return () => cancelAnimationFrame(frame);
    // Once, at mount: the route the page started on never changes underneath it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production")
      (window as unknown as { __packRig?: unknown }).__packRig = rig;
  }, [rig]);

  /**
   * Development only: `?state=hold` keeps the scene at the shot's first frame
   * (for the still); `?state=beat:<name>[:<offset s>]` pauses the scene at a
   * beat; `?debug=entrance` adds the scrubber.
   */
  const [hold, setHold] = useState(false);
  const onSceneReady = useCallback(() => {
    const params = entryParams.current ?? new URLSearchParams();
    const devState = process.env.NODE_ENV !== "production" ? params.get("state") : null;
    if (devState === "hold") {
      // Exactly frame one: without the still's own move.
      rig.preroll = false;
      setHold(true);
      return;
    }
    if (devState?.startsWith("beat:")) {
      const [, name, offset] = devState.split(":");
      const at = ENTRANCE.beats[name as EntranceBeat] ?? 0;
      window.__packEntranceHold = at + Number(offset ?? 0);
      dispatch({ type: "SCENE_READY", arrive: true });
      return;
    }
    const wanted = params.get("card");
    const wantedIndex = wanted ? cards.findIndex((c) => c.id === wanted) : -1;
    const opened = readSessionOpened();
    // The opening scene plays once, on a plain first visit with motion
    // allowed (decided before the first frame, see arrivePlan). Direct card
    // links, an opened session, a page that starts unfolded and reduced
    // motion all go straight to their state with the pack settled.
    // Into the opening shot the cut waits until the still has finished
    // arriving (the focus pull, which itself waits for the image): the live
    // frame is the still's pixels sharp and opaque, never a soft or faded
    // one. Never longer than 6 s, should the image never come.
    // Pressed just now, the still gives in the hand first (globals.css). That is
    // waited out once: somebody who goes on pressing is not kept waiting for it.
    let gave = false;
    const giving = () => {
      const give = gave ? undefined : posterMoving("pack-give-1", "pack-give-2");
      gave ||= !!give;
      return give;
    };
    const focus = arrivePlanRef.current ? posterAnimation("pack-focus") : null;
    if (focus && focus.playState !== "finished") {
      let sent = false;
      const send = () => {
        if (sent) return;
        const give = giving();
        if (give) {
          give.finished.then(send, send);
          return;
        }
        sent = true;
        dispatch({ type: "SCENE_READY", arrive: arrivePlanRef.current });
      };
      focus.finished.then(send, send);
      setTimeout(send, 6000);
      return;
    }
    // The foil is often ready first. For a deep link or an open hand,
    // keep the still up until the cards can actually show their print.
    const enter = () => {
      // After a slow load the still is on its way round to the settled pack
      // for a second (slowLoad): the live one takes over when it is there. So
      // it does when the still was pressed just now and gives in the hand.
      const round = posterMoving("pack-wait-in") ?? giving();
      if (round) {
        round.finished.then(enter, enter);
        return;
      }
      const root = document.documentElement.dataset;
      if (root.packDeal && !initialRoute && !document.querySelector(".page-carry")) {
        root.packDue = "1";
        setTimeout(() => takeOver(rig), 1500);
      }
      dispatch({ type: "SCENE_READY", arrive: arrivePlanRef.current });
      if (initialRoute) return;
      if (devState) {
        const [kind, n] = devState.split(":");
        const index = Number(n ?? 0);
        if (kind === "hand") dispatch({ type: "SHOW_HAND" });
        if (kind === "inspect") dispatch({ type: "PICK", index, side: "front" });
        if (kind === "back") dispatch({ type: "PICK", index, side: "back" });
        return;
      }
      if (rig.souvenir) {
        setSealing(!matchMedia("(prefers-reduced-motion:reduce)").matches);
        return;
      }
      if (wantedIndex >= 0) {
        dispatch({ type: "PICK", index: wantedIndex, side: "back" });
        return;
      }
      if (!opened) return;
      const oneCard = oneCardHand({ width: window.innerWidth, height: window.innerHeight });
      dispatch({ type: "SHOW_HAND", focus: oneCard ? readFront() : undefined });
    };
    if (!cardsDrawn.current && !arrivePlanRef.current) {
      enterAfterPrint.current = enter;
    } else enter();
  }, [initialRoute, rig]);
  /** The opening scene reached its invitation: the affordance may show while it settles. */
  const [invited, setInvited] = useState(false);
  /** The still has been up a while without it (LATE_SCENE_MS). */
  const [lateScene, setLateScene] = useState(false);
  /** Tab reached Open the pack before the pack was ready: its line shows at once. */
  const [tabbed, setTabbed] = useState(false);
  const onBeat = useCallback((beat: EntranceBeat) => {
    if (beat === "invite") setInvited(true);
  }, []);
  useEffect(() => {
    if (state.phase !== "arriving") setInvited(false);
  }, [state.phase]);
  /** A put-away is playing: the sealed pack's words wait until its seam is whole (the scene says when). */
  const [sealing, setSealing] = useState(false);
  // Pressed before the invitation had come: it would only show up to leave
  // again. It waits until the press is let go and has not opened the pack.
  const [pressedFirst, setPressedFirst] = useState(false);
  useEffect(() => {
    if (!pressedFirst) return;
    let id: ReturnType<typeof setTimeout>;
    const letGo = () => {
      id = setTimeout(() => setPressedFirst(false), 150);
    };
    window.addEventListener("pointerup", letGo, { once: true });
    window.addEventListener("pointercancel", letGo, { once: true });
    return () => {
      clearTimeout(id);
      window.removeEventListener("pointerup", letGo);
      window.removeEventListener("pointercancel", letGo);
    };
  }, [pressedFirst]);
  const onResealed = useCallback(() => setSealing(false), []);
  useEffect(() => {
    if (state.phase !== "sealed") setSealing(false);
  }, [state.phase]);

  // Remember that the pack was opened, for the rest of this session or until it is put away.
  useEffect(() => {
    if (state.phase === "hand" || state.phase === "inspecting") writeSessionOpened();
    else if (state.phase === "sealed") forgetSessionOpened();
  }, [state.phase]);
  // And which card was in front.
  const front =
    state.phase === "hand" ? state.focus : state.phase === "inspecting" ? state.index : -1;
  useEffect(() => {
    if (front >= 0) writeFront(front);
  }, [front]);

  const onSceneFailed = useCallback(() => dispatch({ type: "SCENE_FAILED" }), []);

  // Any change of card, side or phase dismisses the calendar day; a card left
  // goes back to the latest half year once its reverse is out of sight.
  useEffect(() => {
    setCalendar(null);
  }, [state]);
  const inspectedIndex = state.phase === "inspecting" ? state.index : -1;
  useEffect(() => {
    if (cards[inspectedIndex]?.id === "github") return;
    const timer = setTimeout(() => setCalendarRange(0), 600 * TIMING.putBack);
    return () => clearTimeout(timer);
  }, [inspectedIndex]);

  /* ---------- URL ↔ state: pushState keeps Next's usePathname in sync ---------- */
  /** How far down a page was read when its link to the other one was pressed. */
  const pageLeftAt = useRef<number | null>(null);
  /** The site's own way out of a page is under way in the browser's history. */
  const refolding = useRef(false);
  const unfoldedRoute = screen.phase === "unfolded" ? screen.route : null;
  const opened = useRef(screen);
  opened.current = screen;

  // A page come back to scrolled there itself (packY). A refresh of it, or a
  // visit elsewhere and back, is the browser's to put where it was.
  useEffect(() => {
    const left = () => {
      if (isDetailRoute(window.location.pathname)) window.history.scrollRestoration = "auto";
      else noteList();
    };
    const kept = (e: PageTransitionEvent) => {
      if (e.persisted && window.history.state?.packY !== undefined)
        window.history.scrollRestoration = "manual";
    };
    window.addEventListener("pagehide", left);
    window.addEventListener("pageshow", kept);
    return () => {
      window.removeEventListener("pagehide", left);
      window.removeEventListener("pageshow", kept);
    };
  }, []);

  useLayoutEffect(oneStage, []);
  /**
   * On a page that was loaded by itself there may be nothing to go back to yet,
   * not even a still. A page load of its own has that at once.
   */
  const undrawn = () => !!initialRoute && !cardsDrawn.current;

  // State → URL.
  useEffect(() => {
    if (typeof window === "undefined") return;
    document.title = pageTitle(unfoldedRoute);
    if (unfoldedRoute) {
      if (window.location.pathname === unfoldedRoute) return;
      if (isDetailRoute(window.location.pathname)) {
        // A page swapped in from another goes on top of it: the browser's Back
        // leads to that page, where it was left (packY; the page scrolls there
        // itself). The page's own Back goes past both (pagesDeep).
        if (pageLeftAt.current === null) return;
        const { packPage, packUnder, packOver } = window.history.state ?? {};
        const packDepth = pagesDeep() + 1;
        window.history.scrollRestoration = "manual";
        window.history.replaceState({ ...window.history.state, packY: pageLeftAt.current }, "");
        window.history.pushState({ packPage, packUnder, packOver, packDepth }, "", unfoldedRoute);
        pageLeftAt.current = null;
        window.history.scrollRestoration = "auto";
      } else {
        const packOver = stageUnder(opened.current);
        window.history.pushState({ packPage: true, packOver }, "", unfoldedRoute);
      }
    } else if (isDetailRoute(window.location.pathname)) {
      // Forward restores this marker too, so refolding always reveals the
      // original card entry, including its return position in the list.
      if (window.history.state?.packPage) {
        // The page stands at its top by now, and the browser would glide there
        // on its Forward: readTo has the place it was left at.
        window.history.scrollRestoration = "manual";
        refolding.current = true;
        window.history.go(-pagesDeep());
      } else {
        window.history.replaceState(null, "", HOME_ROUTE);
      }
    }
  }, [unfoldedRoute]);

  // URL → state (browser Back/Forward). The router hears of a swipe first, so
  // one is left to onPop, which knows the browser has shown the move already.
  useEffect(() => {
    if (screen.phase === "unfolded" && !isDetailRoute(pathname) && undrawn()) return;
    if ((swiped() || readAgain(pathname) > 80) && webgl === "yes") return;
    if (isDetailRoute(pathname)) {
      if (!(screen.phase === "unfolded" && screen.route === pathname))
        dispatch({ type: "UNFOLD", route: pathname });
    } else if (screen.phase === "unfolded") {
      dispatch({ type: "REFOLD" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  /* ---------- Page presence: fade in after the card fills the viewport ---------- */
  const [presenceSet, setPresence] = useState<"entering" | "present" | "leaving" | "gone">(
    initialRoute ? "present" : "gone",
  );
  // It leaves in the very render that folds it: set by the effect below, one
  // frame showed the page at its top and in the way still.
  const presence = screen.phase !== "unfolded" && presenceSet !== "gone" ? "leaving" : presenceSet;
  const shownCard = useRef(
    state.phase === "unfolded" || state.phase === "inspecting" ? cards[state.index] : cards[0],
  );
  const shownRoute = useRef<DetailRoute>(unfoldedRoute ?? "/work");
  const wasUnfolded = useRef(!!initialRoute);
  /** The page on screen, or the last one there, is a sheet over the stage. */
  const lastSheet = useRef(false);
  /** The page's card comes back up over it from below; the other kind is the sheet the page folds into. */
  const comesUp = useRef<"through" | "desk" | null>(null);
  /** Still on the page the address opened, with no card unfolded yet. */
  const directPage = useRef(!!initialRoute);
  /** How far down each page was read when it folded: the browser's Forward opens it there. */
  const readTo = useRef<Partial<Record<DetailRoute, number>>>({});
  const readAgain = (route: string) =>
    (isDetailRoute(route) && screen.phase !== "unfolded" && readTo.current[route]) || 0;
  useLayoutEffect(() => {
    const page = stage.current?.querySelector<HTMLElement>(".page-body");
    if (wasUnfolded.current && screen.phase !== "unfolded") {
      // Restore the stage before the first refold frame, even from a page's foot.
      const y = window.scrollY;
      readTo.current[shownRoute.current] = y;
      toTop();
      // Hold the leaving page where the visitor left it while it goes. Only
      // what was in the window is the sheet.
      const root = document.documentElement;
      const wide = root.clientWidth;
      const off = page?.closest<HTMLElement>(".pack-page");
      off?.setAttribute("data-off", "");
      // It keeps the room of the scrollbar that went with it: nothing in it moves over.
      off?.style.setProperty("--gutter", `${Math.max(0, root.clientWidth - wide)}px`);
      if (comesUp.current && !lastSheet.current) off?.setAttribute("data-falls", comesUp.current);
      page?.style.setProperty("--read", `${-y}px`);
      // Its bar rode up with the scroll: the stage's, in its place now, comes
      // back down from there.
      const bars = stage.current?.querySelectorAll<HTMLElement>(".pack-page-bar, .pack-status");
      const up = bars?.length ? Math.max(-y, parseFloat(getComputedStyle(bars[0]).top) || 0) : 0;
      // What was out of sight under it stays so while the page goes.
      if (y && bars?.length)
        page?.parentElement?.style.setProperty(
          "--under-bar",
          `${bars[0].getBoundingClientRect().bottom + up + 14}px`,
        );
      bars?.forEach((bar) => {
        if (up < 0)
          bar.animate([{ transform: `translateY(${up}px)` }, { transform: "none" }], {
            duration: SHEET.down,
            easing: CSS_EASE_STRONG,
          });
      });
    } else if (screen.phase === "unfolded") {
      page?.closest(".pack-page")?.removeAttribute("data-off");
      page?.closest(".pack-page")?.removeAttribute("data-falls");
      page?.parentElement?.style.removeProperty("--under-bar");
    }
    wasUnfolded.current = screen.phase === "unfolded";
  }, [screen.phase]);
  const sheet = screen.phase === "unfolded" ? !!over : lastSheet.current;
  const sheetMs = (way: keyof typeof SHEET) =>
    screen.via === "keyboard" ? TIMING.keyboard * 1000 : SHEET[way];
  useEffect(() => {
    if (screen.phase === "unfolded") {
      shownCard.current = cards[screen.index];
      shownRoute.current = screen.route;
      const through = !!screen.through;
      lastSheet.current = !!screen.over && !through;
      comesUp.current = through ? "through" : PAGE_PICTURE[screen.route].desk ? "desk" : null;
      setPresence((p) => (p === "present" ? p : "entering"));
      if (lastSheet.current) {
        // The sheet sets off once its page is drawn below the frame, two frames on.
        let id: ReturnType<typeof setTimeout>;
        let gone = false;
        const rise = () => {
          if (!gone) id = setTimeout(() => setPresence("present"), 34);
        };
        loadUnfoldedPage().then(rise, rise);
        return () => {
          gone = true;
          clearTimeout(id);
        };
      }
      // The page fades in under the picture on its way to it. A key's flight
      // is capped (TIMING.keyboard), so its page comes in sooner too.
      const { page, pageAfterReach, pageThrough } = PAGE_TRIP;
      let id = 0;
      let waited = 0;
      const show = () => {
        // As late as the cards: under them while they still part, it showed through.
        const more = (rig.waited - waited) * 1000;
        waited = rig.waited;
        if (more > 0 && !reducedMotion) id = window.setTimeout(show, more);
        else setPresence("present");
      };
      id = window.setTimeout(
        show,
        reducedMotion
          ? 60
          : screen.via === "keyboard"
            ? 120
            : through
              ? pageThrough
              : screen.route === "/work"
                ? pageAfterReach
                : page,
      );
      return () => clearTimeout(id);
    }
    directPage.current = false;
    setPresence((p) => (p === "gone" ? p : "leaving"));
    const id = setTimeout(
      () => setPresence("gone"),
      reducedMotion ? 220 : lastSheet.current ? SHEET.down : comesUp.current ? 280 : 220,
    );
    return () => clearTimeout(id);
  }, [screen, reducedMotion, rig]);
  // Its picture leaves before the page does, on its way back to the card.
  const wasPresent = useRef(false);
  useLayoutEffect(() => {
    const { v } = rig.picture.at;
    if (
      presence === "leaving" &&
      wasPresent.current &&
      !lastSheet.current &&
      !reducedMotion &&
      (screen.phase === "inspecting" || screen.phase === "hand") &&
      (v <= 0 || v >= 1)
    )
      holdPicture(rig.objects.picture, shownRoute.current);
    wasPresent.current = presence === "present";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presence]);
  /** The sheet covers the stage: the stage rests, and its controls leave the page. */
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (presence !== "present") return;
    const id = setTimeout(() => setSettled(true), SHEET.up + 40);
    return () => {
      clearTimeout(id);
      setSettled(false);
    };
  }, [presence]);
  const buried = settled && !!over;
  // The cards came out under it (Work, pressed while the pack was opening): its
  // way back is theirs from here, the picture to its card and the others around it.
  const dealtUnder = buried && (over?.phase === "hand" || over?.phase === "inspecting");
  useEffect(() => {
    if (dealtUnder && over) dispatch({ type: "UNDER", over });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealtUnder]);

  // The page's own code comes in while the cards are out, so it is there when
  // one of them leads to it.
  const pageAhead = state.phase === "hand" || state.phase === "inspecting";
  useEffect(() => {
    if (pageAhead) void loadUnfoldedPage().catch(() => {});
  }, [pageAhead]);
  // The top bar leads to the pages from the sealed pack too: their code is
  // there as soon as the pack is.
  useEffect(() => {
    if (state.phase !== "sealed") return;
    const id = setTimeout(() => void loadUnfoldedPage().catch(() => {}), 120);
    return () => clearTimeout(id);
  }, [state.phase]);
  // Not while the pack is on its way in, which it would hold up.
  const hoverSettled = useRef(false);
  const calm = state.phase === "sealed" || pageAhead;
  useEffect(() => {
    if (calm && !hoverSettled.current) return settleHover(() => (hoverSettled.current = true));
  }, [calm]);

  /* ---------- Presses that swap the bottom row ---------- */
  /** The pressed control as it looks under the pointer (pressed ink, hover), for the copy its row leaves. */
  const holdPressed = (e: React.MouseEvent<HTMLElement>) => {
    if (e.detail === 0) return;
    const s = getComputedStyle(e.currentTarget);
    pressedLook.current = {
      el: e.currentTarget,
      style: {
        opacity: s.opacity,
        transform: s.transform,
        color: s.color,
        backgroundColor: s.backgroundColor,
        textDecorationColor: s.textDecorationColor,
      },
    };
  };
  /**
   * A click that brings other words under the mouse: they neither light up nor
   * take a click until the mouse moves, a key is pressed or a moment has gone
   * by, so a double click never undoes itself. Only the mouse rests anywhere;
   * a finger's next tap is always meant.
   */
  const restMouse = useCallback(() => {
    const el = stage.current;
    if (lastInput.current !== "pointer" || !lastPress.current.mouse || !el) return;
    el.dataset.mouseRests = "now";
    clearTimeout(resting.current);
    resting.current = setTimeout(() => {
      if (el.dataset.mouseRests) el.dataset.mouseRests = "";
    }, 500);
  }, []);
  /** A pointer press that swaps the bottom row. Enter and Space (detail 0) are never stamped. */
  const stampSwap = (e: React.MouseEvent<HTMLElement>) => {
    if (e.detail === 0) return;
    restMouse();
    swapPress.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    holdPressed(e);
  };
  /**
   * The second press of a double click or tap on a control that just swapped
   * the row: it lands on whatever took that spot. A key press always acts.
   */
  const onSwapSpot = (e: React.MouseEvent) =>
    e.detail > 0 &&
    e.timeStamp - swapPress.current.t < GESTURE.clickSuppressMs &&
    Math.abs(e.clientX - swapPress.current.x) < 24 &&
    Math.abs(e.clientY - swapPress.current.y) < 24;

  /* ---------- The list ---------- */
  /** The card in front as the list was laid over the hand. */
  const listFront = useRef<number | null>(null);
  const openList = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (onSwapSpot(event)) return;
    if (state.phase === "hand") listFront.current = state.focus;
    holdPressed(event);
    setListPick(null);
    showList();
    // Its own history entry on the same URL: Back closes the list.
    if (!stageEntry().packList) {
      window.history.pushState({ packList: true }, "");
      listPushed.current = true;
    }
  };
  const showList = () => {
    if (listLeaving) listReturnY.current = listScroll.current.y;
    setListFromHand(state.phase === "hand" && !reducedMotion);
    setCalendar(null);
    setListLeaving(false);
    setListOpen(true);
    listTracking.current = true;
    playHit(MIX.open);
  };
  /** `scrolled`: where the list stood, when the page's scroll has already been put back (a Back). */
  const closeList = (scrolled?: number) => {
    listTracking.current = false;
    listBackPending.current = false;
    listScroll.current = {
      y: scrolled ?? window.scrollY,
      width: document.documentElement.clientWidth,
    };
    // The page is short again from here on, so the bar that rode up with its
    // scroll comes back down over the list's fade.
    const bar = stage.current?.querySelector<HTMLElement>("[data-row='status']");
    const rode = bar && getComputedStyle(bar).translate;
    if (rode && rode !== "none" && !reducedMotion)
      bar.animate(
        { translate: [rode, "0px 0px"] },
        { duration: 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    setListOpen(false);
    setListLeaving(true);
    playHit(MIX.close);
  };
  const pickPrint = (index: number, forward = false) => {
    if (state.phase !== "hand" || !listOpen || listBackPending.current) return;
    if (!forward) {
      const packListY = window.scrollY;
      window.history.replaceState({ packList: true, packListY }, "");
      window.history.pushState({ packPick: true, packListY }, "", `?card=${cards[index].id}`);
    }
    setListPick(index);
    closeList(forward ? listScroll.current.y : undefined);
    dispatch({ type: "PICK", index, via: keyed() });
  };
  /** Back to the cards and Escape: back through the list's entry when this page added it. */
  const leaveList = () => {
    if (listBackPending.current) return;
    if (listPushed.current && stageEntry().packList) {
      listBackPending.current = true;
      // (Past the drawing's entry, when one is open.)
      window.history.go(stageEntry().packSteps?.includes("drawing") ? -2 : -1);
      return;
    }
    // An entry this page did not add (the list came back with the page):
    // going back through it would load the page again, so it is unmarked.
    setListPick(null);
    if (stageEntry().packList)
      window.history.replaceState({ ...stageEntry(), packList: false }, "");
    closeList();
  };
  useEffect(() => {
    const settle = (event: PageTransitionEvent) => {
      if (event.persisted) dropFades(stage.current);
    };
    window.addEventListener("pagehide", settle);
    return () => window.removeEventListener("pagehide", settle);
  }, []);
  // The list's scroll, noted while it is open (see closeList).
  useEffect(() => {
    if (!listOpen) return;
    const note = () => {
      if (listTracking.current)
        listScroll.current = { y: window.scrollY, width: document.documentElement.clientWidth };
    };
    note();
    window.addEventListener("scroll", note, { passive: true });
    return () => window.removeEventListener("scroll", note);
  }, [listOpen]);
  /** The browser's Back and Forward over what lies on the hand (set below, with the drawing). */
  const steps = useRef<{
    wasOurs?: () => boolean;
    follow?: (land?: (move: () => void) => void) => void;
  }>({});
  /** The scene's own way to take a state at once (see its props). */
  const takeState = useRef<((move?: () => void) => void) | null>(null);
  // Back and Forward through the list's entry close and open it again.
  useEffect(() => {
    /**
     * A swipe back or forward on a phone: the browser has moved the pages
     * across already, so the site goes straight to where its own move ends.
     * The hand comes back as it was left, which is how the swipe showed it.
     */
    const land = (move: () => void) => {
      const page = stage.current;
      page?.setAttribute("data-still", "");
      // Page and stage change in the same frame.
      const now = () => flushSync(move);
      if (takeState.current) takeState.current(now);
      else now();
      endFades(page);
      void page?.offsetHeight;
      page?.removeAttribute("data-still");
    };
    const onSwipe = () => {
      const { packList: onList, packPick } = stageEntry();
      const route = window.location.pathname;
      const y = readAgain(route);
      const id = new URLSearchParams(window.location.search).get("card");
      const picked = packPick ? cards.findIndex((c) => c.id === id) : -1;
      if (isDetailRoute(route)) {
        if (screen.phase !== "unfolded" || screen.route !== route)
          land(() => {
            setPresence("present");
            dispatch({ type: "UNFOLD", route, via: "browser" });
          });
        if (y) window.scrollTo({ top: y, behavior: "instant" });
      } else if (screen.phase === "unfolded") {
        land(() => {
          setPresence("gone");
          dispatch({ type: "REFOLD", via: "browser", asLeft: true });
        });
        toTop();
      } else if (listOpen && !onList) {
        land(() => {
          listTracking.current = listBackPending.current = listPushed.current = false;
          setListPick(null);
          setListOpen(false);
          if (picked >= 0) dispatch({ type: "PICK", index: picked, via: "browser" });
          else if (listFront.current !== null)
            dispatch({ type: "FOCUS", index: listFront.current, via: "browser" });
        });
        toTop();
      } else if (onList && !listOpen) {
        land(() => {
          listTracking.current = true;
          listReturnY.current = stageEntry().packListY ?? listScroll.current.y;
          setListPick(null);
          setListFromHand(false);
          setListLeaving(false);
          setCalendar(null);
          setListOpen(true);
          if (state.phase === "inspecting") dispatch({ type: "PUT_BACK", via: "browser" });
          else {
            if (state.phase === "hand") listFront.current = state.focus;
            listPushed.current = true;
          }
        });
      } else steps.current.follow?.(land);
    };
    const onPop = () => {
      if (screen.phase === "unfolded" && !isDetailRoute(window.location.pathname) && undrawn()) {
        // Its card comes to the front of the hand, as when the stage was here (REFOLD).
        if (!swiped() && screen.over?.phase === "hand") writeFront(screen.index);
        // A swipe has shown its move already.
        if (swiped()) return window.location.reload();
        // It stays where it was read: the browser would scroll it to the cards' place first.
        window.history.scrollRestoration = "manual";
        if (!stageEntry().packList) giveArt(screen.route);
        document.documentElement.dataset.leaving = screen.route;
        return loadEntry();
      }
      if (steps.current.wasOurs?.()) {
        // A drawing opened again by a refresh went after its list did: the
        // list's own entry comes up under it, and is unmarked as leaveList does.
        if (!listOpen && stageEntry().packList)
          window.history.replaceState({ ...stageEntry(), packList: false }, "");
        return;
      }
      const { packList: onList, packPick } = stageEntry();
      // The card on the stage is the page's own. The entry under a page swapped
      // in from another can still name that one's, and is not followed.
      if (refolding.current) {
        refolding.current = false;
        if (!onList) {
          window.history.scrollRestoration = "auto";
          return;
        }
      }
      // A card picked with the list's drawing open leaves the drawing's entry
      // behind: on the way out of the list that one is passed too.
      if (onList && listOpen && listBackPending.current) return window.history.back();
      // Forward to a page read some way down opens it there, and at once: its
      // card has only the head of it to turn into.
      if ((swiped() || readAgain(window.location.pathname) > 80) && webgl === "yes") {
        const shown = swiped();
        delete document.documentElement.dataset.swiped;
        onSwipe();
        if (!shown)
          stage.current
            ?.querySelector(".page-body")
            ?.animate([{ opacity: UNSEEN }, { opacity: 1 }], {
              duration: 240,
              easing: CSS_EASE_STRONG,
            });
        return;
      }
      // What lay over the stage leaves from where it was read. The browser puts
      // the scroll back next, and on a phone Safari showed the top of the page
      // for a moment. It keeps out of it this once only: on an entry marked for
      // good, a swipe back finds blank paper under the page.
      if (
        (listOpen ? !onList : screen.phase === "unfolded") &&
        !isDetailRoute(window.location.pathname) &&
        window.history.scrollRestoration === "auto"
      ) {
        window.history.scrollRestoration = "manual";
        setTimeout(() => {
          if (!isDetailRoute(window.location.pathname)) window.history.scrollRestoration = "auto";
        });
      }
      if (listOpen && packPick) {
        const id = new URLSearchParams(window.location.search).get("card");
        const index = cards.findIndex((c) => c.id === id);
        if (index >= 0) pickPrint(index, true);
        return;
      }
      if (!onList && listOpen) {
        listPushed.current = false;
        setListPick(null);
        closeList(listScroll.current.y);
      } else if (onList && !listOpen && webgl === "yes" && screen.phase !== "unfolded") {
        listBackPending.current = false;
        if (state.phase === "inspecting" && stageEntry().packListY !== undefined) {
          setListPick(state.index);
          dispatch({ type: "PUT_BACK", via: keyed() });
        } else {
          setListPick(null);
          listPushed.current = true;
        }
        listReturnY.current = stageEntry().packListY ?? listScroll.current.y;
        showList();
      } else steps.current.follow?.();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // showList reads the phase, motion preference and any in-progress return.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listOpen, listLeaving, webgl, screen, reducedMotion]);
  const dealing =
    !reducedMotion &&
    (listPick !== null
      ? state.phase === "hand" || (state.phase === "inspecting" && state.index === listPick)
      : (listFromHand || listLeaving) && state.phase === "hand");
  // Take the list out of flow but hold the rows exactly where they were
  // while the controls return to the foot of the viewport.
  useLayoutEffect(() => {
    if (!listLeaving) return;
    const list = listSection.current;
    const { y, width } = listScroll.current;
    toTop();
    // Out of the flow the list no longer gives the page a scrollbar. Where a
    // scrollbar takes room, the list keeps that room, so its column does not
    // shift sideways as the fade starts.
    const gutter = Math.max(0, document.documentElement.clientWidth - width);
    if (list) {
      list.style.paddingRight = gutter ? `${gutter}px` : "";
      list.style.transform = y ? `translateY(${-y}px)` : "";
      // The bar gives up its paper at once, for the cards that pass under it
      // on their way back. The rows it was covering stay out of sight.
      const bar = document.querySelector(".pack-status")?.getBoundingClientRect().bottom ?? 0;
      list.style.clipPath = y ? `inset(${y + bar + 12}px 0 0 0)` : "";
    }
    const id = dealing ? undefined : setTimeout(() => setListLeaving(false), 200);
    return () => {
      clearTimeout(id);
      if (list) {
        list.style.transform = "";
        list.style.clipPath = "";
        list.style.paddingRight = "";
      }
    };
  }, [listLeaving, dealing]);

  /* ---------- Sounds: on transitions, unlocked by the first gesture ---------- */
  const soundPrev = useRef(screen);
  useEffect(() => {
    const prev = soundPrev.current;
    soundPrev.current = screen;
    const hit = hitForTransition(prev, screen);
    if (hit) playHit(hit);
  }, [screen]);
  const [sound, toggleSound] = useSound();
  // Sounds play on the pages and the list too (unfold, send, the list's
  // open and close), so the switch goes with them.
  const soundToggle = useMemo(
    () => <SoundToggle on={sound} onToggle={toggleSound} />,
    [sound, toggleSound],
  );
  // The last kind of input, so moved focus draws a ring only for keyboards.
  const lastInput = useRef<"pointer" | "keyboard">("pointer");
  /** Until when what comes up under a resting mouse takes no click (see restMouse). */
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Where the last press was, on the screen, and whether a mouse made it (see restMouse). */
  const lastPress = useRef({ mouse: false, x: 0, y: 0 });
  useLayoutEffect(() => {
    // (Or with a key pressed on the still, before this was here.)
    if (wasKeyed() || document.documentElement.dataset.keyed) {
      lastInput.current = "keyboard";
      onKeyboard();
    }
    const leave = () => noteKeyed(lastInput.current === "keyboard");
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);
  // Browser history can restore the list over a direct card link.
  const listOrigin = inspectedIndex >= 0 ? flipButton : listButton;
  const listWasOpen = useRef(false);
  // Before anything reads where the rows are.
  const listInPlace = state.phase === "fallback" || listOpen;
  useLayoutEffect(() => {
    const list = listSection.current;
    if (!listInPlace || !list) return;
    settleLines(list);
    let width = list.clientWidth;
    const resized = new ResizeObserver(() => {
      if (list.clientWidth === width) return;
      width = list.clientWidth;
      settleLines(list);
    });
    resized.observe(list);
    return () => resized.disconnect();
  }, [listInPlace]);
  useLayoutEffect(() => {
    if (listWasOpen.current === listOpen) return;
    listWasOpen.current = listOpen;
    if (listOpen) {
      const print = listPick === null ? null : miniatures.current[listPick];
      // Back from a page: on the link that led there.
      const { packListTo } = stageEntry();
      const link = packListTo && listLanded.current;
      giveFocus(
        print ??
          (link
            ? listSection.current?.querySelector<HTMLElement>(`a[href="${packListTo}"]`)
            : null) ??
          listHeading.current,
      );
      const y = listReturnY.current;
      listReturnY.current = null;
      if (y !== null) window.scrollTo({ top: y, behavior: "instant" });
      // The list is back as it was left, so its bar is simply there: fading
      // in over scrolled rows it would let them show through.
      if (listLanded.current) {
        listLanded.current = false;
        endFades(stage.current);
      }
      if (print) {
        const rect = print.getBoundingClientRect();
        if (rect.top < 80 || rect.bottom > window.innerHeight - 10)
          print.scrollIntoView({ block: "center", behavior: "instant" });
      }
    } else {
      // Its next entry fades again (dropFades).
      listSection.current?.style.removeProperty("animation");
      giveFocus(listOrigin.current);
    }
  }, [listOpen, listOrigin, listPick]);
  useEffect(() => {
    if (screen.phase === "unfolded") setListOpen(false);
  }, [screen.phase]);

  /* ---------- Focus management ---------- */
  const lastPutBack = useRef<number | null>(null);
  /** The state a page opened from the top bar closed into: that link has the focus. */
  const broughtBack = useRef<PackState | null>(null);
  useEffect(() => {
    if (state.phase === "hand" && lastPutBack.current !== null) {
      giveFocus(cardButtons.current[lastPutBack.current]);
      lastPutBack.current = null;
    }
    // Refolding keeps the HUD hidden until the paper's exit completes.
    // Focusing a hidden control is ignored by the browser.
    // An arrow that brought the next card keeps it, for the one after that.
    if (
      state.phase === "inspecting" &&
      presence === "gone" &&
      broughtBack.current !== state &&
      !document.activeElement?.closest(".pack-inspect-controls > [data-carry]")
    ) {
      giveFocus(flipButton.current);
    }
  }, [state, presence]);

  const previousFlight = useRef<number | null>(null);
  // The hand deals into the list. Reduced motion uses the short fade.
  useLayoutEffect(() => {
    const list = listSection.current;
    const canvas = stage.current?.querySelector<HTMLElement>(".pack-canvas");
    if (!dealing || !list || !canvas || (!listOpen && !listLeaving)) {
      listProgress.current = null;
      return;
    }
    const stop = dealList(
      rig,
      list,
      canvas,
      listLeaving,
      lastInput.current === "keyboard",
      previousFlight.current === listPick ? listProgress.current : null,
      () => setListLeaving(false),
      listPick,
    );
    return () => {
      previousFlight.current = listPick;
      listProgress.current = stop();
    };
  }, [dealing, listOpen, listLeaving, rig, listPick]);

  // "Open the pack" shows at the invitation beat, just before the
  // opening shot lands, and the reducer opens only a sealed pack: a press in
  // that interval is kept and carried out once the pack is at rest.
  const openQueued = useRef(false);
  useEffect(() => {
    if (state.phase === "sealed" && openQueued.current) {
      openQueued.current = false;
      dispatch({ type: "OPEN" });
    } else if (state.phase !== "arriving" && state.phase !== "sealed") {
      openQueued.current = false;
    }
  }, [state.phase]);
  // One begun on the still and let go on the live pack (STILL_READY_JS).
  useEffect(() => {
    const onPress = () => {
      if (state.phase === "arriving") {
        openQueued.current = true;
        dispatch({ type: "ARRIVED" });
      } else if (state.phase === "sealed") dispatch({ type: "OPEN" });
    };
    window.addEventListener("pack-press", onPress);
    return () => window.removeEventListener("pack-press", onPress);
  }, [state.phase]);
  // So is a press on the still the page loads with (STILL_READY_JS). That one
  // was early, so the connection is slow: the picture on the cards' reverses
  // gets a moment more to come in, or the opening would go without it.
  useEffect(() => {
    const { dataset } = document.documentElement;
    if (!dataset.packEager || state.phase === "loading") return;
    const arriving = state.phase === "arriving";
    if (!arriving && state.phase !== "sealed") {
      // It has rocked in the hand since the press (globals.css), and comes to
      // rest under the tear.
      const canvas = stage.current?.querySelector(".pack-canvas");
      if (canvas && +dataset.packEager) {
        const { transform } = getComputedStyle(canvas);
        if (transform !== "none") canvas.animate([{ transform }, { transform: "none" }], REST);
      }
      if (state.phase === "opening") dataset.packEager = "0";
      else delete dataset.packEager;
      return;
    }
    // With the picture in, the arrival is not waited out: it goes on into the
    // opening, as under a press on the live pack.
    if (!arriving && rig.coastReady) {
      dispatch({ type: "OPEN" });
      return;
    }
    const now = performance.now();
    // The arrival is cut short once the still has faded out over it: any sooner
    // and the pack moves away under its own picture.
    const after = arriving ? now + STILL_FADES_MS : 0;
    const until = arriving ? Infinity : now + EAGER_WAIT_MS;
    const id = setInterval(() => {
      if (performance.now() < after || (!rig.coastReady && performance.now() < until)) return;
      clearInterval(id);
      dispatch({ type: arriving ? "ARRIVED" : "OPEN" });
    }, 40);
    return () => clearInterval(id);
  }, [state.phase, rig]);

  // The moves that take away the control that had focus hand it on, so a
  // keyboard or screen-reader visitor never lands on the page's body: the
  // hand's current card after the opening, Open the pack after a reseal,
  // the list's heading when a page whose scene failed folds back.
  // A press on the pack itself takes no control away, so Tab still starts at
  // card 01: only the Open the pack button's opening hands focus on.
  const openedByButton = useRef(false);
  // Its button was reached, and maybe pressed, before this could hear it.
  useEffect(() => {
    if (document.activeElement !== openButton.current) return;
    setTabbed(true);
    openedByButton.current = document.documentElement.dataset.packEager !== undefined;
  }, []);
  // Another card has come to the front of the phone's hand since it was dealt.
  const dealtFront = useRef<number | null>(null);
  const [stepped, setStepped] = useState(false);
  const inFront = state.phase === "hand" ? state.focus : null;
  useEffect(() => {
    if (inFront === null || dealtFront.current === null) dealtFront.current = inFront;
    const other = inFront !== dealtFront.current;
    setStepped((before) => inFront !== null && (before || other));
  }, [inFront]);
  const phaseBefore = useRef(state.phase);
  const [resealed, setResealed] = useState(false);
  useEffect(() => {
    const from = phaseBefore.current;
    phaseBefore.current = state.phase;
    if (from === state.phase) return;
    if (state.phase === "hand" && from === "opening") {
      if (openedByButton.current) giveFocus(cardButtons.current[state.focus]);
      openedByButton.current = false;
    }
    if (state.phase === "sealed" && (from === "hand" || from === "inspecting"))
      giveFocus(openButton.current);
    if (state.phase === "fallback" && from === "unfolded") giveFocus(listHeading.current);
    // Into the joined picture and out of it, from the one control to the other.
    if (state.phase === "joined") giveFocus(partButton.current);
    if (state.phase === "hand" && from === "joined") giveFocus(joinButton.current);
    setResealed(state.phase === "sealed" && (from === "hand" || from === "inspecting"));
    // Only a change of phase moves focus; the rest of the state is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);
  useEffect(() => {
    // A key swaps a row as often as a pointer does: the ring on the focused
    // control is noted while it shows, so the copy its row leaves keeps it.
    const noteRing = () => {
      const el = document.activeElement;
      const s = el instanceof HTMLElement && el !== document.body ? getComputedStyle(el) : null;
      focusRing.current =
        el && s && s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0
          ? {
              el,
              style: {
                outline: s.outline,
                outlineOffset: s.outlineOffset,
                borderRadius: s.borderRadius,
                // A control shown only while focused (sr-only until then)
                // keeps its focused box: a copy never matches :focus-visible.
                position: s.position,
                width: s.width,
                height: s.height,
                margin: s.margin,
                padding: s.padding,
                overflow: s.overflow,
                clipPath: s.clipPath,
                whiteSpace: s.whiteSpace,
              },
            }
          : null;
    };
    // A key, or a click with no press under it (assistive tech), can swap a
    // row while the pointer rests on one of its controls: that control's
    // hover look is noted too. A copy is a clone and never matches :hover.
    const noteHover = () => {
      const deepest = [...(stage.current?.querySelectorAll("[data-row] :hover") ?? [])].pop();
      const el = deepest?.closest("button, a");
      const s = el ? getComputedStyle(el) : null;
      hoverLook.current =
        el && s
          ? {
              el,
              style: {
                color: s.color,
                backgroundColor: s.backgroundColor,
                textDecorationColor: s.textDecorationColor,
              },
            }
          : null;
    };
    const onMove = (e: PointerEvent) => {
      const { x, y } = lastPress.current;
      // Chrome also sends moves of nothing when what is under the mouse changes.
      if (
        stage.current?.dataset.mouseRests !== undefined &&
        Math.hypot(e.screenX - x, e.screenY - y) > 3
      )
        delete stage.current.dataset.mouseRests;
    };
    const onPointer = (e: PointerEvent) => {
      lastInput.current = "pointer";
      lastPress.current = { mouse: e.pointerType === "mouse", x: e.screenX, y: e.screenY };
      // A press on the control that shows the ring leaves it on through the
      // click, so the copy its row leaves keeps it too.
      if (!(e.target instanceof Node && focusRing.current?.el.contains(e.target)))
        focusRing.current = null;
      hoverLook.current = null;
      // A press anywhere else ends the double press a row swap guards against.
      const swap = swapPress.current;
      if (Math.abs(e.clientX - swap.x) >= 24 || Math.abs(e.clientY - swap.y) >= 24)
        swap.t = -Infinity;
    };
    const onKey = (e: KeyboardEvent) => {
      // A shortcut held with Control, Alt or Meta is not keyboard use: the
      // browser draws no ring for it either.
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      delete stage.current?.dataset.mouseRests;
      // A control focused by a click shows its ring from this key on, so the
      // ring was never on screen: a row this key swaps leaves without it.
      const ringShown =
        lastInput.current === "keyboard" || focusRing.current?.el === document.activeElement;
      lastInput.current = "keyboard";
      // A card in the hand draws its ring in the scene.
      if (cardButtons.current.some((el) => el && el === document.activeElement))
        setKeyFocused(true);
      if (ringShown) noteRing();
      else focusRing.current = null;
      noteHover();
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("pointermove", onMove, { capture: true, passive: true });
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("focusin", noteRing, true);
    window.addEventListener("click", noteHover, true);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("focusin", noteRing, true);
      window.removeEventListener("click", noteHover, true);
    };
  }, []);
  /** A button pressed with Enter or Space starts its move at the keyboard's pace. */
  const keyed = useCallback(
    (): EventVia | undefined => (lastInput.current === "keyboard" ? "keyboard" : undefined),
    [],
  );
  const sheetUp = useRef(false);
  sheetUp.current = !!over;
  /**
   * Work and Write to me in the top bar. Ordinary links until the stage is up
   * (and for a new tab); then the page slides over it, or its card comes out
   * of the others for it. Cards still on their way out of the list are left to land.
   */
  const visit = (e: React.MouseEvent<HTMLAnchorElement>, route: DetailRoute) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (state.phase === "loading" || state.phase === "fallback" || listOpen) {
      if (state.phase !== "loading" || listOpen) return leaveUnder(e);
      return leaveUnder(e, readSessionOpened() ? "hand" : "pack");
    }
    e.preventDefault();
    if (screen.phase === "unfolded") return;
    cardPress.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    dispatch({ type: "UNFOLD", route, via: keyed(), ...(listLeaving && { over: true }) });
  };
  // The link that opened a page has the focus back once the page is closed.
  const visited = useRef<DetailRoute | null>(null);
  const fromBar = screen.phase === "unfolded" && !!screen.over;
  useEffect(() => {
    if (fromBar) {
      visited.current = unfoldedRoute;
      return;
    }
    // Its bar is hidden behind the page's own until the page is on its way out.
    if (presence === "present" || presence === "entering") return;
    const route = visited.current;
    visited.current = null;
    if (!route || screen.phase === "unfolded") return;
    const link = stage.current?.querySelector<HTMLElement>(`[data-visit="${route}"]`);
    giveFocus(link);
    broughtBack.current = screen;
  }, [fromBar, unfoldedRoute, screen, presence]);
  // The page's handlers keep their identity across renders (see UnfoldedPage).
  const underAt = useRef(-Infinity);
  const onPageReturn = useCallback(
    (e?: React.MouseEvent<HTMLAnchorElement>) => {
      // A new tab or window opens the card there.
      if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
      restMouse();
      if (window.history.state?.packUnder) {
        e?.preventDefault();
        // Once: a second press while the page under this one loads would go back past it.
        if (performance.now() - underAt.current < 3000) return;
        underAt.current = performance.now();
        playAcross("collapse");
        // Off the still cards, before the scene had them: its picture goes back to its own.
        if (window.history.state.packUnder === "hand") giveArt(shownRoute.current);
        // Asked for on the page, so it slides away in Safari too (PAGE_TURN).
        document.documentElement.dataset.leaving = "1";
        window.history.go(-pagesDeep());
        return;
      }
      const via = keyed();
      if (cardsDrawn.current || !initialRoute) {
        e?.preventDefault();
        return dispatch({ type: "REFOLD", via });
      }
      // Loaded again: back to the entry it was opened from, which loads itself (undrawn).
      if (window.history.state?.packPage) {
        e?.preventDefault();
        document.documentElement.dataset.leaving = "1";
        window.history.go(-pagesDeep());
        return;
      }
      // A page opened directly, and the cards behind it are not drawn yet: Back is
      // the plain link it is, to the card's own address. The card's picture
      // stands there until the scene has it.
      giveArt(shownRoute.current);
      if (e) return;
      document.documentElement.dataset.leaving = "1";
      window.location.assign(`${HOME_ROUTE}?card=${cards[indexForRoute(shownRoute.current)].id}`);
    },
    [initialRoute, keyed, restMouse],
  );
  const onPageSwap = useCallback((route: DetailRoute, leftAt: number) => {
    pageLeftAt.current = leftAt;
    dispatch({ type: "UNFOLD", route });
  }, []);

  // The other page is asked for while this one's card is still on its way: that
  // lands at once, and the pages trade places from there.
  const whenPageIn = useCallback(
    (then: () => void) => {
      const { picture } = rig;
      const coming = () => picture.to === 1 && picture.at.v < 1;
      if (reducedMotion || !coming()) return then();
      rig.hurry?.(0.24);
      const up = () => setPresence((p) => (p === "entering" ? "present" : p));
      const half = setTimeout(up, 60);
      const until = performance.now() + 400;
      const look = () => {
        if (coming() && performance.now() < until) return void requestAnimationFrame(look);
        clearTimeout(half);
        up();
        then();
      };
      requestAnimationFrame(look);
    },
    [reducedMotion, rig],
  );

  // The hand's and the open card's hints would otherwise
  // repeat a control on every visit: Pick a card up gives way after the
  // visit's first pick, the turn hint after the first turn by any route
  // (drag, pill, Space). Worked out in the render the move lands in, so a
  // hint that has done its job never shows for a frame first; one on screen
  // fades out like any cleared line.
  const [learnt, setLearnt] = useState({ from: state, picked: false, turned: false });
  let { picked, turned } = learnt;
  if (learnt.from !== state) {
    const prev = learnt.from;
    picked ||= prev.phase === "hand" && state.phase === "inspecting";
    turned ||=
      prev.phase === "inspecting" &&
      state.phase === "inspecting" &&
      prev.index === state.index &&
      prev.side !== state.side;
    setLearnt({ from: state, picked, turned });
  }

  const putBack = (e?: React.MouseEvent<HTMLElement>, via: EventVia | undefined = keyed()) => {
    if (e) {
      if (onSwapSpot(e)) return;
      stampSwap(e);
    }
    if (listPick !== null && stageEntry().packPick) {
      if (!listBackPending.current) window.history.back();
      listBackPending.current = true;
      return;
    }
    if (state.phase === "inspecting") lastPutBack.current = state.index;
    dispatch({ type: "PUT_BACK", via });
  };
  const putBackNow = useRef(putBack);
  putBackNow.current = putBack;
  /** The scene's own way to put the card back: a finger that pulls it down. */
  const onPutDown = useCallback(() => putBackNow.current(undefined, "gesture"), []);

  const drawButton = useRef<HTMLButtonElement>(null);
  const [Postcard, setPostcard] = useState<Awaited<ReturnType<typeof loadPostcard>> | null>(null);
  const [editing, setEditing] = useState<"card" | "list" | null>(null);
  const canDraw =
    state.phase === "inspecting" && state.side === "back" && cards[state.index].id === "interests";
  const fromList = listOpen || state.phase === "fallback";
  const inCard = editing === "card" && canDraw && !fromList;
  const inList = editing === "list" && fromList;
  const drawing = inCard || inList;
  // The list takes its open drawing with it when it goes.
  const keepDrawing = editing === "list" && (fromList || listLeaving);
  const kiteRow = useRef<KiteRow>();
  const restoreDrawFocus = useRef(false);
  useLayoutEffect(() => {
    if (!editing && restoreDrawFocus.current) {
      restoreDrawFocus.current = false;
      giveFocus(drawButton.current);
    }
  }, [editing]);
  /** The browser's Back went on past the card while its drawing was closing. */
  const downToo = useRef(false);
  const closeDrawing = useCallback(() => {
    const paper = rig.kite.paper;
    const done = () => {
      restoreDrawFocus.current = !downToo.current;
      setEditing(null);
      if (downToo.current) dispatch({ type: "PUT_BACK" });
      downToo.current = false;
    };
    if (paper) paper.close(done);
    else if (kiteRow.current?.close) kiteRow.current.close(done);
    else done();
  }, [rig]);
  const drawSheet = { onClose: closeDrawing, onMove: scoreSheet, paused: artPaused };
  useEffect(() => {
    if (editing && !drawing && !keepDrawing) setEditing(null);
  }, [drawing, editing, keepDrawing]);
  const preparePostcard = useCallback(() => {
    void loadPostcard().then(
      (view) => setPostcard(() => view),
      () => setEditing(null),
    );
  }, []);
  // Prepare the paper only on the reverse. The entrance and fan pay
  // nothing for the editor or the second half of the illustration.
  useEffect(() => {
    if (!canDraw || fromList || Postcard) return;
    preparePostcard();
    // The reverse that is being read has the line first.
    void afterReverses().then(() => {
      for (const file of ["kite/gulls", "kite/bay-over", "backs/kite-lit"]) {
        const image = new Image();
        image.src = `/${file}.webp`;
      }
    });
  }, [canDraw, fromList, preparePostcard, Postcard]);
  // In the list, once its link is in sight.
  useEffect(() => {
    const link = drawButton.current;
    if (!fromList || Postcard || !link) return;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      preparePostcard();
      for (const file of ["kite/bay-left", "kite/bay-over", "backs/kite-lit"]) {
        const image = new Image();
        image.src = `/${file}.webp`;
      }
    });
    seen.observe(link);
    return () => seen.disconnect();
  }, [fromList, preparePostcard, Postcard]);
  const startDrawing = () => {
    if (!Postcard) preparePostcard();
    if (fromList && drawButton.current)
      kiteRow.current = { link: readKiteLink(drawButton.current), close: null };
    setEditing(fromList ? "list" : "card");
  };

  /* ---------- The browser's Back: one step for each thing on the hand ---------- */
  const lifted = state.phase === "inspecting" && listPick === null;
  const inPicture = state.phase === "joined" && !state.parting;
  const onHand = useMemo(
    () =>
      [lifted && "card", inPicture && "joined", drawing && "drawing"].filter(
        (step): step is Step => !!step,
      ),
    [lifted, inPicture, drawing],
  );
  const { giveBack, wasOurs } = useStageHistory(
    {
      steps: onHand,
      card: state.phase === "inspecting" ? cards[state.index].id : null,
      up: screen.phase !== "unfolded" && state.phase !== "loading",
    },
    pathname,
  );
  steps.current.wasOurs = wasOurs;
  // `land` for a swipe the browser has shown already.
  steps.current.follow = (land) => {
    if (screen.phase === "unfolded" || isDetailRoute(window.location.pathname)) return;
    window.history.scrollRestoration = "auto";
    const { packSteps: at = [] } = stageEntry();
    if (drawing) {
      downToo.current = inCard && addressedCard() !== cards[state.index].id;
      if (at.includes("drawing")) downToo.current = false;
      else if (land)
        land(() => {
          setEditing(null);
          if (downToo.current) dispatch({ type: "PUT_BACK", via: "browser" });
          downToo.current = false;
        });
      else closeDrawing();
      return;
    }
    if (at.includes("drawing")) return canDraw || fromList ? startDrawing() : giveBack(1);
    if (listOpen || listLeaving) return;
    const move = land ?? ((now: () => void) => now());
    const via = land ? "browser" : keyed();
    const index = cards.findIndex((card) => card.id === addressedCard());
    if (state.phase === "inspecting") {
      if (index === state.index) return;
      if (index < 0) lastPutBack.current = state.index;
      move(() =>
        dispatch(
          index < 0 ? { type: "PUT_BACK", via } : { type: "PICK", index, side: state.side, via },
        ),
      );
    } else if (state.phase === "joined") {
      if (at.includes("joined") || state.parting) return;
      move(() => {
        dispatch({ type: "PART" });
        if (land) dispatch({ type: "PARTED", focus: narrow ? state.front : 2, via });
      });
    } else if (state.phase === "hand") {
      if (index >= 0) move(() => dispatch({ type: "PICK", index, side: pickSide(narrow), via }));
      else if (at.includes("joined")) move(() => dispatch({ type: "JOIN", via }));
    } else if (at.length) giveBack(at.length);
  };
  // A refresh in the joined picture or in a drawing opens it again once the
  // cards are at rest, as the browser's Forward would.
  const reloaded = useRef(true);
  const uncovered = screen.phase !== "unfolded" && (state.phase === "hand" || canDraw || fromList);
  useEffect(() => {
    if (!reloaded.current || !uncovered) return;
    const { packSteps: at = [] } = stageEntry();
    if (at.includes("joined") || at.includes("drawing")) {
      const reopen = setTimeout(() => {
        reloaded.current = false;
        steps.current.follow?.();
      }, REOPEN_MS);
      return () => clearTimeout(reopen);
    }
    reloaded.current = false;
  }, [uncovered]);
  const invitation = (
    <button
      type="button"
      className="plain press postcard-link"
      ref={listLeaving ? undefined : drawButton}
      tabIndex={listLeaving ? -1 : undefined}
      onClick={startDrawing}
      aria-busy={drawing && !Postcard}
    >
      <KiteMark /> <span>Draw with the kite</span>
    </button>
  );

  // Keys work wherever focus is (after a browser Back it often sits on <body>),
  // but never while typing in a field.
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      )
        return;
      // Shortcuts belong to the browser: Cmd+Left and Alt+Left go back.
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      // The pen owns arrows and Space. Escape cancels a stroke or closes
      // a manual share dialog before it can leave the drawing.
      if (drawing) {
        if (e.key === "Escape" && !e.defaultPrevented && !target?.closest("dialog[open]")) {
          e.preventDefault();
          closeDrawing();
        }
        return;
      }
      // The text collection owns its keys while it covers the cards.
      if (listOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          leaveList();
        }
        return;
      }
      // A page owns its keys; Escape closes it.
      if (screen.phase === "unfolded") {
        // A message being sent finishes first: folding the page would abort
        // it (contact-form.tsx marks the form data-busy while it sends).
        if (e.key !== "Escape" || document.querySelector("form[data-busy]")) return;
        e.preventDefault();
        onPageReturn();
        return;
      }
      // A deliberate key during the opening scene finishes it; it never opens the pack.
      if (state.phase === "arriving" && e.key !== "Tab" && e.key !== "Shift") {
        dispatch({ type: "ARRIVED" });
        return;
      }
      if (e.key === "Escape") {
        if (calendar) {
          e.preventDefault();
          setCalendar(null);
          flipButton.current?.focus({ preventScroll: true });
        } else if (state.phase === "inspecting") {
          e.preventDefault();
          putBack();
        } else if (state.phase === "joined") {
          e.preventDefault();
          dispatch({ type: "PART" });
        }
      } else if (
        (e.key === "ArrowRight" || e.key === "ArrowLeft") &&
        (state.phase === "hand" || state.phase === "inspecting")
      ) {
        e.preventDefault();
        const delta = e.key === "ArrowRight" ? 1 : -1;
        dispatch({ type: "STEP", delta, via: "keyboard" });
        if (state.phase === "hand") {
          const next = Math.max(0, Math.min(cards.length - 1, state.focus + delta));
          cardButtons.current[next]?.focus({ preventScroll: true });
        }
      } else if (e.key === " " && state.phase === "inspecting" && target?.tagName !== "BUTTON") {
        // Space turns the card, unless a button has focus (it presses that).
        e.preventDefault();
        dispatch({ type: "FLIP", via: "keyboard" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, state, listOpen, listPick, calendar, onPageReturn, drawing, closeDrawing]);

  /* ---------- The joined picture stands still: a click on it deals the cards again ---------- */
  const joined =
    reducedMotion && state.phase === "joined" && !state.parting && screen.phase !== "unfolded";
  useEffect(() => {
    const canvas = stage.current?.querySelector<HTMLElement>(".pack-canvas");
    if (!joined || !canvas) return;
    const click = () => dispatch({ type: "PART" });
    canvas.addEventListener("click", click);
    return () => canvas.removeEventListener("click", click);
  }, [joined]);

  /* ---------- The calendar grid for the keyboard: one tab stop, arrows move ---------- */
  const calendarShown =
    state.phase === "inspecting" &&
    state.side === "back" &&
    cards[state.index].id === "github" &&
    !!github;
  const span = github ? rangeWeeks(github, calendarRange) : { offset: 0, count: 0 };
  const cols = span.count;
  const printDetail = useMemo(() => {
    if (reducedMotion || listOpen || state.phase !== "inspecting") return null;
    const id = cards[state.index].id;
    // Keep the boat in the print and preload the classroom gesture during the
    // turn. A garden that has been grown is there for the rest of the visit.
    const grown = id === "github" && played.current.has(state.index);
    const still =
      id === "pedro" || id === "learning" || grown ? { trigger: 0, level: grown ? 4 : 0 } : null;
    if (state.side !== "back") return still && { ...still, resting: true };
    if (calendarShown && calendar && github) {
      const week = span.offset + calendar.week;
      return {
        trigger: -(1 + week * 7 + calendar.day),
        level: github.weeks[week]?.[calendar.day] ?? 0,
      };
    }
    return printAction?.state === state
      ? { trigger: printAction.run, level: 4, u: printAction.u }
      : still;
  }, [reducedMotion, listOpen, state, calendarShown, calendar, github, span.offset, printAction]);
  // The grid's day names (7 × 26) change only with the snapshot and the half
  // year, never with the day under the pointer, which renders once per day
  // crossed.
  const dayLabels = useMemo(() => {
    if (!calendarShown || !github) return null;
    const { offset, count } = rangeWeeks(github, calendarRange);
    return Array.from({ length: 7 }, (_, day) =>
      Array.from({ length: count }, (_, w) => {
        const abs = offset + w;
        const n = countLabel(github.counts[abs]?.[day] ?? null, github.weeks[abs]?.[day] ?? 0);
        return `${longDate(dayOf(github, abs, day))}, ${n}`;
      }),
    );
  }, [calendarShown, github, calendarRange]);
  const canGoEarlier = !!github && github.weeks.length > cols && calendarRange === 0;
  const activeCell = calendar ?? {
    week: Math.max(0, cols - 1),
    day: 6,
    source: "keyboard" as const,
  };
  const focusCell = (week: number, day: number) => {
    const el = calendarGrid.current?.querySelector<HTMLButtonElement>(
      `[data-week="${week}"][data-day="${day}"]`,
    );
    el?.focus({ preventScroll: true });
  };
  const onGridKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const { week, day } = activeCell;
    let next: { week: number; day: number } | null = null;
    if (e.key === "ArrowRight") next = { week: Math.min(cols - 1, week + 1), day };
    else if (e.key === "ArrowLeft") next = { week: Math.max(0, week - 1), day };
    else if (e.key === "ArrowDown") next = { week, day: Math.min(6, day + 1) };
    else if (e.key === "ArrowUp") next = { week, day: Math.max(0, day - 1) };
    else if (e.key === "Home") next = { week: 0, day };
    else if (e.key === "End") next = { week: cols - 1, day };
    else if (e.key === "PageUp" && canGoEarlier) {
      e.preventDefault();
      rangeSound(1);
      setCalendarRange(1);
      setCalendar({ week, day, source: "keyboard" });
      return;
    } else if (e.key === "PageDown" && calendarRange === 1) {
      e.preventDefault();
      rangeSound(0);
      setCalendarRange(0);
      setCalendar({ week, day, source: "keyboard" });
      return;
    }
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    setCalendar({ ...next, source: "keyboard" });
    focusCell(next.week, next.day);
  };
  const calendarDay =
    calendar && github ? dayOf(github, span.offset + calendar.week, calendar.day) : null;
  const calendarCount =
    calendar && github
      ? countLabel(
          github.counts[span.offset + calendar.week]?.[calendar.day] ?? null,
          github.weeks[span.offset + calendar.week]?.[calendar.day] ?? 0,
        )
      : "";

  const current =
    state.phase === "inspecting" || state.phase === "unfolded" ? cards[state.index] : null;
  const action =
    state.phase === "inspecting" && state.side === "back" ? current?.primaryAction : null;
  const rowActions =
    state.phase === "inspecting" && state.side === "back"
      ? (current?.reverseRows?.filter((row) => row.href) ?? [])
      : [];
  // The invitation: functional, quiet, once the composition is ready. Where
  // the scene is late it comes with the pack's picture: a press on that counts.
  // For the keyboard its button is there from the first paint, unseen.
  const coming = state.phase === "loading" || state.phase === "arriving";
  const invitedNow =
    (coming && (lateScene || tabbed)) ||
    state.phase === "sealed" ||
    state.phase === "tearing" ||
    (state.phase === "arriving" && invited);
  function stageHint() {
    // (On a phone the dots, the arrows and Pick up say it all.)
    if (state.phase === "hand") return narrow || picked ? "" : "Pick a card up.";
    if (state.phase === "inspecting") {
      if (state.side === "front" && !turned)
        return coarse ? "Tap to turn it over." : "Drag to turn it over.";
    }
    return "";
  }
  const hint = stageHint();
  // The hint changes in place through the blur crossfade, never a hard swap.
  const hintM = useMorphedValue(hint);
  /** Where the line was read (the rows' layout effect). */
  const hintStood = useRef<DOMRect | null>(null);
  /** The card that has come up out of the hand, until it is turned or put away. */
  const raised = useRef("");
  const phaseSeen = useRef(state.phase);
  const face = state.phase === "inspecting" && current ? current.id + state.side : "";
  if (face && phaseSeen.current === "hand") raised.current = face;
  else if (raised.current !== face) raised.current = "";
  useLayoutEffect(() => {
    phaseSeen.current = state.phase;
  }, [state.phase]);
  const showScene = webgl === "yes" && state.phase !== "fallback";
  const listShown = state.phase === "fallback" || listOpen;
  const ListHeading = listShown || (webgl === "unknown" && !initialRoute) ? "h1" : "h2";
  const listDrawn = listShown || listLeaving;
  const listAccessible = listShown || (webgl === "unknown" && !initialRoute);
  const listTabIndex = listAccessible ? undefined : -1;
  const hudHidden =
    state.phase === "fallback" ||
    listOpen ||
    (sheet ? buried : screen.phase === "unfolded" || presence === "leaving");
  /**
   * The bar stays where it is while a page comes and goes: the page's own
   * takes its place at once, and only what differs between them fades
   * (.pack-status in globals.css).
   */
  const underPage =
    (!initialRoute || showScene) && (screen.phase === "unfolded" || presence === "leaving");
  // On a phone the arrow pills stand in the same place in the hand and on an
  // open card, so between those two they carry over; anywhere else they fade
  // in with their row, also when a finger pulled the card down over them.
  // Decided as a phase begins and reset while the controls are hidden, never on a pill already shown: a fade added there would blink it.
  const [rowEntry, setRowEntry] = useState({ phase: state.phase, carry: false });
  if (rowEntry.phase !== state.phase) {
    const swap =
      (rowEntry.phase === "hand" && state.phase === "inspecting") ||
      (rowEntry.phase === "inspecting" && state.phase === "hand" && state.via !== "gesture");
    setRowEntry({ phase: state.phase, carry: narrow && swap && !hudHidden && !listLeaving });
  } else if (rowEntry.carry && hudHidden) {
    setRowEntry({ phase: state.phase, carry: false });
  }
  const arrowFade = rowEntry.carry ? "" : " pack-fade-in-place";

  /* ---------- Rows that leave fade out where they stood ---------- */
  // React drops a control row (or the hint, or the status line) in the same
  // commit that brings its replacement, and hides them all at once for the
  // list or a page. After every commit this notes where each one stands; one
  // that is gone at the next commit is cloned into the ghost layer at its
  // last place, inert and out of the accessibility tree, and fades out there
  // while the next row fades in. The copy carries on any entry fade the row
  // was still in, and keeps the look of the control that was just pressed
  // (or hovered, or focused from the keyboard).
  useLayoutEffect(() => {
    const host = stage.current;
    const layer = ghostLayer.current;
    if (!host || !layer) return;
    const now = performance.now();
    const pressed = pressedLook.current;
    pressedLook.current = null;
    const hovered = hoverLook.current;
    hoverLook.current = null;
    const ring = focusRing.current;
    const rows = [...host.querySelectorAll<HTMLElement>("[data-row]")].filter(
      (el) => !el.closest("[hidden]"),
    );
    // With the phase the hint's row may have another place: the line on its way
    // out fades where it was read.
    const line = rows.find((el) => el.dataset.row === "hint");
    if (!line) hintStood.current = null;
    else {
      line.style.translate = "";
      const box = rowBox(line);
      const stood = hintStood.current;
      if (hintM.text === hint || !stood) hintStood.current = box;
      else line.style.translate = `${stood.left - box.left}px ${stood.top - box.top}px`;
      line.toggleAttribute("data-moved", !!line.style.translate.replace(/0px ?/g, ""));
    }
    const was = new Set(shownRows.current.map((r) => r.el));
    // After a swipe the browser has shown they are gone already: no copies.
    const left = host.hasAttribute("data-still")
      ? []
      : shownRows.current.filter((r) => !rows.includes(r.el));
    // On a phone the arrows carry over: the next row's own stand in their place.
    const carried = rowEntry.carry && rows.some((el) => el.querySelector("[data-carry]"));
    // Rows that come up while a copy has just begun to leave wait until its
    // fade is this far along (the copy is almost transparent by then, blurred,
    // or 7% under reduced motion): late enough that two rows never print over
    // each other, early enough that the row is never empty. Read off the fade
    // itself, so two commits before one paint hold alike.
    const holdMs = reducedMotion ? 40 : 55;
    const age = (fade: Animation) => Number(fade.currentTime ?? Infinity);
    const fading = fadingCopies.current.filter((fade) => age(fade) < holdMs);
    for (const r of left) {
      // The calendar's range leaves inside its card's controls.
      if (left.some((o) => o !== r && o.el.contains(r.el))) continue;
      // The hint fades itself out before it goes; it is cut only when the
      // controls are hidden at once.
      if (r.el.dataset.row === "hint" && !hudHidden) continue;
      // The line under a card turned by hand has stepped aside already.
      if (r.el.matches(".pack-draw-hint, .pack-calendar-range") && host.hasAttribute("data-edge"))
        continue;
      const copy = r.el.cloneNode(true) as HTMLElement;
      const from = [r.el, ...r.el.querySelectorAll("*")];
      const to = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
      const twin = new Map<Element, Element>();
      to.forEach((el, i) => {
        twin.set(el, from[i]);
        el.removeAttribute("id");
        el.removeAttribute("data-row");
        el.style.transition = "none";
        el.style.pointerEvents = "none";
        // A carried arrow is not drawn twice: a dimmed (disabled) one would darken.
        if (carried && el.hasAttribute("data-carry")) el.style.visibility = "hidden";
        // A control the pointer rests on fades out hovered; a pressed look wins.
        if (hovered && from[i] === hovered.el) Object.assign(el.style, hovered.style);
        if (pressed && from[i] === pressed.el) Object.assign(el.style, pressed.style);
        // A control focused from the keyboard fades out with its ring on.
        if (ring && from[i] === ring.el) Object.assign(el.style, ring.style);
      });
      copy.style.margin = "0";
      const ghost = document.createElement("div");
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      Object.assign(ghost.style, {
        position: "fixed",
        left: `${r.rect.left}px`,
        top: `${r.rect.top}px`,
        width: `${r.rect.width}px`,
        height: `${r.rect.height}px`,
      });
      ghost.append(copy);
      layer.append(ghost);
      // Visibility, not opacity, says whether it was on screen: a row's opacity
      // is mid-fade at the commit it mounts, and the sealed row stays laid out,
      // invisible, through the opening.
      if (getComputedStyle(copy).visibility === "hidden") {
        ghost.remove();
        continue;
      }
      // The copy's entry fades would start over on insertion: they pick up
      // where the row's own were instead (finished ones change nothing).
      for (const a of ghost.getAnimations({ subtree: true })) {
        const target = (a.effect as KeyframeEffect | null)?.target;
        const own = target ? twin.get(target) : undefined;
        if (!own) continue;
        // The pressed look already holds whatever that control's fade was at.
        if (own === pressed?.el) {
          a.cancel();
          continue;
        }
        // A fade that was held back is held the same in the copy.
        const held = heldFade.current.get(own);
        if (held) a.effect?.updateTiming(held);
        a.currentTime = now - (drawnAt.current.get(own) ?? now);
      }
      const fade = ghost.animate(
        [
          { opacity: 1, filter: "blur(0px)" },
          { opacity: 0, filter: reducedMotion ? "blur(0px)" : "blur(2px)" },
        ],
        {
          duration: reducedMotion ? 100 : 120,
          easing: CSS_EASE_STRONG,
          fill: "forwards",
        },
      );
      // The list and the pages take a phone longer to put on screen than the
      // whole fade lasts.
      if (hudHidden) byFrames(fade);
      fade.finished.then(
        () => ghost.remove(),
        () => ghost.remove(),
      );
      fading.push(fade);
    }
    // A row that comes up where a copy is leaving waits until the copy is
    // nearly gone, so two sets of labels never draw over each other. Every row
    // that comes up then waits alike, so a row and the hint above it (a commit
    // later, the same paint) still fade in together, by 0.2 s under reduced
    // motion. A key's rows land with its move, by 0.22 s, whether or not a
    // copy is leaving (the calendar's range keeps its wait for the hint and
    // fades over the rest). A row back from hidden left no copy; a carried
    // arrow has no fade.
    const youngest = Math.min(...fading.map(age));
    const rowsBy = lastInput.current === "keyboard" ? TIMING.keyboard * 1000 : Infinity;
    // The last lines of a scrolled list can sit under the controls.
    // Wait only for the part of their exit that is still ahead of us.
    const listWait =
      dealing && listLeaving
        ? Math.max(0, Math.min(listProgress.current ?? 1, AWAY) - COPY_START) *
          Math.min(RETURN_MS, rowsBy)
        : 0;
    // Above a phone's width the other cards rise from the tray, over the place
    // these rows take: the rows (and the hint, a commit later) come up behind
    // them, not under them.
    // A card a finger pulled down lies over the place on a phone too.
    const covered = !narrow || host.hasAttribute("data-pulled");
    if (screen.phase === "unfolded" || reducedMotion || rowsBy < Infinity) {
      risenAt.current = 0;
      regroups.current = screen.phase === "unfolded" && (!screen.over || !!screen.through);
    } else if (regroups.current) {
      // Back from a page: its card is still on its way to its place, or the hand is.
      risenAt.current = now + REGROUPED_MS;
      risenIn.current = state.phase;
      regroups.current = false;
    } else if (state.phase !== "hand") {
      if (risenIn.current !== state.phase) risenAt.current = 0;
    } else {
      risenIn.current = null;
      if (covered && left.some((r) => r.el.dataset.row === "inspect"))
        risenAt.current = now + (landscape ? RISEN_OVER_MS : RISEN_MS);
    }
    const wait = Math.max(listWait, risenAt.current - now, holdMs - youngest);
    if (wait > 0 || rowsBy < Infinity)
      for (const el of rows)
        if (!was.has(el)) holdFade(el, Math.max(0, wait), reducedMotion, heldFade.current, rowsBy);
    // A hidden HUD starts its rows' entry fades over, from the CSS, when it
    // shows again: nothing it left behind holds them.
    if (hudHidden) {
      drawnAt.current = new WeakMap();
      heldFade.current = new WeakMap();
    }
    fadingCopies.current = hudHidden ? [] : fading;
    for (const row of rows)
      for (const el of [row, ...row.querySelectorAll("*")])
        if (!drawnAt.current.has(el)) drawnAt.current.set(el, now);
    shownRows.current = rows.map((el) => ({ el, rect: rowBox(el) }));
  });
  // A resize moves the rows without a commit.
  useEffect(() => {
    const measure = () => {
      for (const r of shownRows.current) r.rect = rowBox(r.el);
    };
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // The live scene is shown only once it has rendered its first correct frame
  // (the poster stands in until then); the two cross-fade on the same pose.
  // The list is transparent. Its deal owns the canvas opacity in motion,
  // then leaves the canvas hidden, including after a resize or redraw.
  const sceneHidden =
    listOpen || (sheet ? buried : presence === "present") || (state.phase === "loading" && !hold);
  /** Solid at once, and over what is left of the page. */
  const sceneOver = presence === "leaving" && !sheet && !reducedMotion && comesUp.current;
  const showPoster =
    !listOpen && !initialRoute && webgl !== "no" && state.phase === "loading" && !hold;
  /**
   * A slow load. The still is the opening shot's first frame, and its own
   * move rests at ENTRANCE.preroll's end (8 s). Over 3G the scene came 40 to
   * 55 s later, and the visitor watched a frozen frame (then a sliver of the
   * pack edge-on).
   * So once that move has run out with no scene, the pack turns to the
   * visitor: the still cross-fades to the settled pack, which floats and
   * turns slowly (the sealed sway, in CSS) until the live pack takes over,
   * settled, without the opening shot (as on a return visit). Decided here,
   * before the scene can arrive, so the poster and the plan always agree.
   */
  const [slowLoad, setSlowLoad] = useState(false);
  const poster = useRef<HTMLDivElement>(null);
  const restStill = useRef<HTMLImageElement>(null);
  const phaseNow = useRef(state.phase);
  phaseNow.current = state.phase;
  useEffect(() => {
    if (!arrivePlan || state.phase !== "loading") return;
    if (process.env.NODE_ENV !== "production" && entryParams.current?.get("state")) return;
    const run = posterAnimation("pack-preroll");
    if (!run) return;
    let img: HTMLImageElement | null = null;
    let cancelled = false;
    const turn = () => {
      if (cancelled || phaseNow.current !== "loading") return;
      arrivePlanRef.current = false;
      setArrivePlan(false);
      setSlowLoad(true);
    };
    // Not onto a still that has not loaded yet (a blank stage), and decoded
    // first: decoding it as it showed held a slow phone's frames for 130 ms.
    const decoded = () => {
      img?.decode().then(turn, turn);
    };
    // Asked for while the first one still moves, on a line slow enough to need it.
    let ask = 0;
    const askLater = () => {
      if (cancelled) return;
      const left = REST_ASKED_MS - Number(run.currentTime ?? 0);
      ask = window.setTimeout(
        () => {
          const still = restStill.current;
          if (!still || phaseNow.current !== "loading") return;
          still.fetchPriority = "high";
          still.loading = "eager";
        },
        Math.max(0, left),
      );
    };
    run.ready.then(askLater, () => {});
    const whenRestShows = () => {
      if (cancelled) return;
      img = restStill.current;
      if (!img) turn();
      else if (img.complete && img.naturalWidth > 0) decoded();
      else {
        img.addEventListener("load", decoded, { once: true });
        img.loading = "eager";
      }
    };
    // When the still's move has run out on its own clock, which starts with the
    // image (STILL_READY_JS), not at the first paint.
    run.finished.then(whenRestShows, () => {});
    return () => {
      cancelled = true;
      window.clearTimeout(ask);
      img?.removeEventListener("load", decoded);
    };
  }, [arrivePlan, state.phase]);
  // A second into the still's move and no invitation yet: the line under the
  // pack comes up now, or a slow phone has a pack and no word of what to do.
  useEffect(() => {
    if (!arrivePlan || !coming || lateScene) return;
    if (process.env.NODE_ENV !== "production" && entryParams.current?.get("state")) return;
    const run = posterAnimation("pack-preroll");
    if (!run) return;
    let id = 0;
    let gone = false;
    void run.ready.then(
      () => {
        if (gone) return;
        const left = LATE_SCENE_MS - Number(run.currentTime ?? 0);
        id = window.setTimeout(() => setLateScene(true), Math.max(0, left));
      },
      () => {},
    );
    return () => {
      gone = true;
      window.clearTimeout(id);
    };
  }, [arrivePlan, coming, lateScene]);
  // The arrival waits for the still's image (STILL_READY_JS). Where the
  // inline script did not run (a render on the client), release it here.
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.packStill) return;
    const img = poster.current?.querySelector<HTMLImageElement>(".pack-poster-motion img");
    const go = () => {
      root.dataset.packStill = "1";
    };
    if (!img) return go();
    const ok = () => {
      img.decode().then(go, go);
    };
    if (img.complete) ok();
    else {
      img.addEventListener("load", ok, { once: true });
      img.addEventListener("error", go, { once: true });
    }
  }, []);
  // A slow load: the opening still goes round to where the settled pack is,
  // and the settled pack's picture takes over once they agree (see the CSS).
  useLayoutEffect(() => {
    const el = poster.current;
    if (!slowLoad || !el) return;
    const frames = settleKeyframes({
      width: window.innerWidth,
      height: el.clientHeight,
    });
    const timing: KeyframeAnimationOptions = {
      duration: ENTRANCE.preroll.settle * 1000,
      easing: "cubic-bezier(0.45, 0, 0.15, 1)",
      fill: "forwards",
    };
    el.querySelector(".pack-poster-motion img")?.animate(frames.still, timing);
    el.querySelector(".pack-poster-shade")?.animate(frames.shade, timing);
  }, [slowLoad]);
  // The poster never shows again once it has gone (nothing returns to
  // "loading"): once it has hidden its stills are dropped, and with them its
  // layer and the decoded images. The element itself stays, hidden, as it was. Not
  // while the opening shot's camera still runs on the still's clock
  // (`rig.preroll`, see entranceZoom): removing the still would stop that
  // clock and cut the zoom in one frame. Checked again every 700 ms.
  const [posterGone, setPosterGone] = useState(false);
  useEffect(() => {
    if (showPoster || posterGone) return;
    // Twice in a row: the cards may be coming through their pictures just now.
    let clear = false;
    const id = setInterval(() => {
      const free = !rig.preroll && !document.documentElement.dataset.packDue;
      if (free && clear) setPosterGone(true);
      clear = free;
    }, 700);
    return () => clearInterval(id);
  }, [showPoster, posterGone, rig]);
  // The pictures of the first cards leave under the ones that take them over,
  // and at once when no scene is coming to do it: the list is there instead.
  const dealt = !listOpen && !initialRoute && webgl === "yes" && state.phase !== "fallback";
  // Into the opening shot the still and the live frame are as good as the
  // same pixels, so the hand-over is a cut, softened over 80 ms (see the
  // CSS), before the pack starts to turn (ENTRANCE.beats). A press within those
  // moves the pack at once, and the still goes with that frame.
  const cutToScene = state.phase === "arriving";
  const [cutBegun, setCutBegun] = useState(false);
  if (cutToScene && !cutBegun) setCutBegun(true);
  // So is it from the first cards' pictures to the cards, once the scene has
  // drawn them in the pictures' places (data-pack-due). At rest there the
  // light comes onto them over a moment (--dealt-over).
  const cutToCards =
    dealt &&
    !posterGone &&
    !reducedMotion &&
    (state.phase === "hand" || state.phase === "inspecting");
  // The canvas is a React root of its own: it renders what this commit gave
  // it in a task of its own, and Chrome holds such tasks back after a tap
  // until a frame has been drawn, so every tap lost a frame before anything
  // moved. It renders within the tap instead. Last of the effects here, so
  // the scene still follows everything they set.
  useEffect(() => takeState.current?.(), [state]);
  const settleEarly = () => {
    if (state.phase !== "arriving") return;
    // In its first frame or two the scene does not feel a press yet.
    if (!rig.packGrabbed && !rig.tear.holding) window.dispatchEvent(new Event("pack-missed"));
    dispatch({ type: "ARRIVED" });
  };

  return (
    <main
      ref={stage}
      onPointerUpCapture={(e) => {
        if (state.phase === "inspecting") {
          cardPress.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
        }
      }}
      className="pack-stage relative min-h-[100svh] overflow-x-clip bg-[#f7f8f3] text-[#272a29]"
      data-phase={state.phase}
      data-list={listLeaving ? "leaving" : listDrawn ? "" : undefined}
      data-drawing={inCard && Postcard ? "" : undefined}
    >
      {/* The scene's views have no visible heading; this names the page for
          heading navigation. The list and the pages bring their own. */}
      {webgl === "yes" && !listShown && screen.phase !== "unfolded" && (
        <h1 className="sr-only">{pack.name}</h1>
      )}
      {/* The stage: a white studio sweep, brightest behind the pack. It is
          there under the still too, so the hand-over changes nothing behind
          the pack. */}
      <div
        className="pack-backdrop pointer-events-none fixed inset-y-0 left-0 w-screen"
        aria-hidden="true"
        style={{
          opacity:
            (presence === "present" && !sheet) || state.phase === "inspecting" || listShown ? 0 : 1,
        }}
      />
      {/* Under a held card the stage dims a little, so the card's paper is the
          brightest thing on it and its outline holds all the way round. */}
      <div
        className="pack-dim pointer-events-none fixed inset-y-0 left-0 w-screen"
        aria-hidden="true"
        data-shown={state.phase === "inspecting" && !listOpen ? "" : undefined}
      />
      {/* The pack, as a still of the entrance's first frame (or its rest under
          reduced motion), from the moment the HTML arrives until the live
          scene has rendered the same pose. Hidden up front for card links and
          opened sessions (see the inline script in the layout). */}
      {!initialRoute && (
        <div
          ref={poster}
          className="pack-poster"
          data-shown={showPoster ? "1" : "0"}
          data-cut={cutToScene ? "1" : cutBegun ? "2" : undefined}
          data-slow={slowLoad ? "" : undefined}
          style={{ "--settle": `${ENTRANCE.preroll.settle}s` } as CSSProperties}
          aria-hidden="true"
        >
          {!posterGone && (
            <>
              {/* The shot's first frame, rendered by the scene itself at the camera's
                  vertical field: height-matched it is the live frame, pixel for
                  pixel. Plain img by design (no optimizer round trip on the
                  critical path). It pushes in from its first paint
                  (PREROLL_CSS, in the HTML so it runs before any script), and the
                  scene's lens follows the same clock, so the cut lands mid-move. */}
              <style>{PREROLL_CSS}</style>
              <div className="pack-poster-motion">
                <span className="pack-poster-shade" />
                <picture>
                  <source
                    type="image/avif"
                    media="(max-width: 599px)"
                    srcSet="/pack-first-m@2x.avif"
                  />
                  <source media="(max-width: 599px)" srcSet="/pack-first-m@2x.webp" />
                  <source type="image/avif" srcSet="/pack-first.avif 1x, /pack-first@2x.avif 2x" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/pack-first.webp"
                    srcSet="/pack-first.webp 1x, /pack-first@2x.webp 2x"
                    alt=""
                    decoding="async"
                    fetchPriority="high"
                  />
                </picture>
              </div>
              {/* Releases the arrival once the image is in (see STILL_READY_JS). */}
              <script dangerouslySetInnerHTML={{ __html: STILL_READY_JS }} />
              {/* The settled pack: the still under reduced motion, and on a slow
                  load once that move has run out (slowLoad), where it floats
                  and turns slowly, one wrapper per motion. */}
              <div className="pack-poster-rest">
                <div className="pack-poster-turn">
                  <PackAtRest
                    ref={restStill}
                    className="pack-poster-still"
                    loading="lazy"
                    decoding="async"
                    // Low: React would otherwise preload it at the head's
                    // priority on every visit, though it shows only on a slow
                    // load or under reduced motion.
                    fetchPriority="low"
                  />
                  {/* The same still without its shadow, held while the live pack
                      fades in (see the CSS). */}
                  <PackAtRest
                    className="pack-poster-still pack-poster-solid"
                    loading="lazy"
                    decoding="async"
                    fetchPriority="low"
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}
      {(showPoster || (dealt && !posterGone)) && <DealtCards shown={showPoster} />}
      {/* As wide as the window, scrollbar and all: a page or the list brings one
          where they take room, and it going with the press that leads back here
          was a resize, which puts every card in its place at once. */}
      {showScene && (
        <div
          className="pack-canvas fixed left-0 top-0 h-[100svh] w-screen transition-opacity duration-300 [transition-timing-function:var(--ease-strong)]"
          style={{
            opacity: sceneHidden ? 0 : 1,
            // Moving cards pass over the hint, and over the emerging copy or the
            // leaving page, under the status line.
            zIndex: (dealing && listDrawn) || sceneOver ? 21 : 1,
            pointerEvents: sceneHidden || inCard || (listLeaving && dealing) ? "none" : "auto",
            ...(cutToCards
              ? {
                  transitionDelay: "0ms",
                  transitionDuration: "var(--dealt-over)",
                  transitionTimingFunction: "ease",
                }
              : {
                  transitionDelay: presence === "present" && !sheet ? "150ms" : "0ms",
                  transitionDuration:
                    cutToScene ||
                    (dealing && listDrawn) ||
                    sceneOver ||
                    (sheet && presence !== "gone")
                      ? "0ms"
                      : listDrawn
                        ? "180ms"
                        : undefined,
                }),
          }}
          aria-hidden="true"
          // The other buttons, and Ctrl on a Mac, open the browser's own menu.
          onPointerDownCapture={(e) => {
            const menu = e.ctrlKey && navigator.platform.startsWith("Mac");
            if (e.button !== 0 || menu) e.stopPropagation();
            else if (state.phase === "arriving" && !invitedNow) setPressedFirst(true);
          }}
          onPointerDown={settleEarly}
        >
          {SceneView && (
            <SceneBoundary onFailed={onSceneFailed}>
              <SceneView
                state={state}
                github={github}
                dispatch={dispatch}
                rig={rig}
                reducedMotion={reducedMotion}
                covered={listOpen || (inCard && !!Postcard) || buried}
                shut={listLeaving && dealing}
                underPage={settled}
                pageUp={screen.phase === "unfolded"}
                artPaused={artPaused}
                calendar={calendar}
                calendarRange={calendarRange}
                onCalendar={onCalendar}
                takeState={takeState}
                onLoop={onLoop}
                onDetailPress={onDetailPress}
                onPutDown={onPutDown}
                printDetail={printDetail}
                tooltipRef={tooltip}
                onHover={onHover}
                keyFocused={keyFocused}
                printFocused={printFocused}
                willArrive={arrivePlan}
                onBeat={onBeat}
                onResealed={onResealed}
                onReady={onSceneReady}
                onTexturesReady={onTexturesReady}
                onFailed={onSceneFailed}
              />
            </SceneBoundary>
          )}
        </div>
      )}

      {inCard && Postcard && <Postcard inline={{ rig, ...drawSheet }} />}

      {/* A day on the printed calendar: the scene keeps this anchored to its cell. */}
      {showScene && (
        <div
          ref={tooltip}
          className="pack-tooltip"
          data-shown={calendarDay ? "1" : "0"}
          data-place="above"
          role="tooltip"
          id="calendar-day"
          aria-hidden={!calendar}
        >
          {calendarDay && (
            <div className="pack-tooltip-card">
              <span className="pack-tooltip-date">{longDate(calendarDay)}</span>
              <span className="pack-tooltip-count">{calendarCount}</span>
            </div>
          )}
        </div>
      )}

      {/* The page a card becomes. */}
      {/* While unfolded it shows the state's page, so a page swapped in from
          another (Write to me, from /work) draws at once; leaving, the last one. */}
      {presence !== "gone" && (
        <UnfoldedPage
          card={screen.phase === "unfolded" ? cards[screen.index] : shownCard.current}
          route={unfoldedRoute ?? shownRoute.current}
          presence={presence}
          direct={directPage.current}
          openingPress={screen.via === "keyboard" ? null : cardPress.current}
          sheet={sheet ? sheetMs(screen.phase === "unfolded" ? "up" : "down") : null}
          backTo={
            !sheet || ["hand", "joined", "inspecting"].includes(state.phase) ? "cards" : "pack"
          }
          onReturn={onPageReturn}
          onSwap={onPageSwap}
          whenIn={whenPageIn}
          soundToggle={soundToggle}
        />
      )}

      {/* At phone heights the stock is too small for the printed text alone. */}
      {landscape && !inCard && !hudHidden && state.phase === "inspecting" && current && (
        <div
          key={current.id + state.side}
          className="pack-reading pack-fade-in-place"
          data-raised={raised.current === current.id + state.side ? "" : undefined}
        >
          <div>
            <h2>{state.side === "front" ? current.title : current.reverseHeading}</h2>
            {state.side === "front" ? (
              <p>{current.frontSummary.replace("\n", " ")}</p>
            ) : (
              <>
                {current.reverseBody.map((line) => (
                  <p key={line}>{tiedLines(line)}</p>
                ))}
                {current.id === "github" && github && (
                  <p>{`${github.total} contributions in\u00A0the\u00A0last\u00A0year.`}</p>
                )}
                {current.reverseRows?.map((row) => (
                  <p key={row.title}>
                    <strong>
                      <RowName row={row} />
                    </strong>
                    <br />
                    {/* Its breaks are the card's: the column here is another. */}
                    {row.text && whole(row.text.replace(/\u00A0/g, " "))}
                  </p>
                ))}
                {action?.kind === "unfold" && (
                  <button
                    className="pack-text-action"
                    type="button"
                    onClick={() => dispatch({ type: "UNFOLD", route: action.route, via: keyed() })}
                  >
                    {action.label} →
                  </button>
                )}
                {action?.kind === "external" && (
                  <a
                    className="plain pack-text-action"
                    href={action.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {action.label} ↗
                  </a>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Bottom: one quiet line and the controls, outside the card. */}
      <div
        className="pack-hud pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center"
        hidden={hudHidden}
      >
        {/* One hint for every phase, so it changes in place. On the GitHub
            card's reverse it fades out before the calendar's range comes up
            in its place (the range waits for it, see the CSS). */}
        {!canDraw && hintM.text && (
          <p data-row="hint" className="pack-hint pack-fade-in" aria-hidden="true">
            <span
              className={`morphable${hintM.morphing ? " morphing" : ""}${hintM.leaving ? " leaving" : ""}`}
            >
              {hintM.text}
            </span>
          </p>
        )}

        {(invitedNow || coming || state.phase === "opening") && (
          <div
            data-row="sealed"
            // Out at once while the pack closes, or is pressed before it came:
            // it stood here unseen, not to fade.
            className={`${sealing || pressedFirst ? "" : "transition-[opacity,visibility] duration-200"} ${state.phase === "opening" ? "invisible opacity-[0.001]" : sealing || pressedFirst ? "opacity-0" : invitedNow ? "pointer-events-auto" : ""}`}
          >
            <button
              type="button"
              ref={openButton}
              // The words on the screen are in it, for whoever says them aloud.
              aria-label={`Open the pack. Drag the seal or ${coarse ? "tap" : "click"} to open.`}
              className={`pack-invitation press${!invitedNow || tabbed ? "" : " pack-fade-in"}`}
              data-waits={invitedNow ? undefined : ""}
              onFocus={() => {
                if (coming && lastInput.current === "keyboard") setTabbed(true);
              }}
              onClick={(event) => {
                if (onSwapSpot(event)) return;
                openedByButton.current = true;
                if (event.detail > 0) restMouse();
                if (state.phase === "loading") {
                  // Kept, like a press on the pack's picture (STILL_READY_JS).
                  document.documentElement.dataset.packEager ||= "1";
                } else if (state.phase === "arriving") {
                  openQueued.current = true;
                  dispatch({ type: "ARRIVED" });
                } else dispatch({ type: "OPEN" });
              }}
            >
              Drag the seal or{" "}
              <span className="pack-text-action pack-text-action-quiet">
                {coarse ? "tap" : "click"} to open
              </span>
              .
            </button>
          </div>
        )}

        {state.phase === "hand" && (
          <ul className="sr-only" aria-label="Cards">
            {cards.map((card, i) => (
              <li key={card.id}>
                <button
                  type="button"
                  ref={(el) => {
                    cardButtons.current[i] = el;
                  }}
                  aria-label={`Pick up ${card.title}, ${rarityLabel[card.rarity]}`}
                  onClick={() =>
                    dispatch({ type: "PICK", index: i, side: pickSide(narrow), via: keyed() })
                  }
                  onFocus={() => {
                    dispatch({ type: "FOCUS", index: i, via: "keyboard" });
                    setKeyFocused(lastInput.current === "keyboard");
                  }}
                  onBlur={() => setKeyFocused(false)}
                >
                  {card.title}
                </button>
              </li>
            ))}
          </ul>
        )}
        {/* On a phone the row is as wide as the pills under it. */}
        {state.phase === "hand" && (
          <div
            data-row="hand"
            className="pack-hand-actions pointer-events-auto flex items-center gap-4"
          >
            <button
              type="button"
              ref={listButton}
              className="press pack-text-action pack-text-action-quiet pack-fade-in"
              onClick={openList}
            >
              View as a list
            </button>
            <button
              type="button"
              ref={joinButton}
              className="press pack-text-action pack-text-action-quiet pack-fade-in"
              onClick={(e) => {
                if (onSwapSpot(e)) return;
                stampSwap(e);
                dispatch({ type: "JOIN" });
              }}
            >
              Join the cards
            </button>
            <button
              type="button"
              className="press pack-text-action pack-text-action-quiet pack-fade-in"
              onClick={(e) => {
                if (onSwapSpot(e)) return;
                stampSwap(e);
                // (Reduced motion has no put-away to wait for.)
                setSealing(!reducedMotion);
                dispatch({ type: "REPLAY" });
              }}
            >
              Put the pack away
            </button>
          </div>
        )}
        {state.phase === "joined" && !state.parting && (
          <div
            data-row="joined"
            className="pack-hand-actions pack-hand-joined pointer-events-auto flex items-center"
          >
            <button
              type="button"
              ref={partButton}
              className="press pack-text-action pack-text-action-quiet pack-fade-in"
              onClick={(e) => {
                if (onSwapSpot(e)) return;
                stampSwap(e);
                dispatch({ type: "PART" });
              }}
            >
              Back to the cards
            </button>
          </div>
        )}
        {/* On a phone the pills sit at the bottom, where an open card's
            controls stand: their arrows land exactly on these. */}
        {state.phase === "hand" && narrow && (
          <div
            data-row="pills"
            className="pack-hand-controls pointer-events-auto flex items-center gap-2"
          >
            <button
              type="button"
              className={`pack-pill${arrowFade}`}
              data-carry=""
              aria-label="Previous card"
              aria-disabled={state.focus === 0 || undefined}
              onClick={() => {
                if (state.focus !== 0) dispatch({ type: "STEP", delta: -1, via: keyed() });
              }}
            >
              <ArrowLeft size={17} aria-hidden="true" />
            </button>
            {/* The label stays put while the hand moves under it; the name
                carries the card. */}
            <button
              type="button"
              className="pack-pill pack-pill-primary pack-fade-in-place"
              aria-label={`Pick up ${cards[state.focus].title}`}
              onClick={(e) => {
                if (onSwapSpot(e)) return;
                stampSwap(e);
                dispatch({
                  type: "PICK",
                  index: state.focus,
                  side: pickSide(narrow),
                  via: keyed(),
                });
              }}
            >
              Pick up
            </button>
            <button
              type="button"
              className={`pack-pill${arrowFade}`}
              data-carry=""
              aria-label="Next card"
              aria-disabled={state.focus === cards.length - 1 || undefined}
              onClick={() => {
                if (state.focus !== cards.length - 1)
                  dispatch({ type: "STEP", delta: 1, via: keyed() });
              }}
            >
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        )}

        {state.phase === "inspecting" && current && !(inCard && Postcard) && (
          <div data-row="inspect" className="pack-inspect-controls pointer-events-auto">
            <button
              type="button"
              className={`pack-pill${arrowFade}`}
              data-carry=""
              aria-label="Previous card"
              aria-disabled={state.index === 0 || undefined}
              onClick={() => {
                if (state.index !== 0) dispatch({ type: "STEP", delta: -1, via: keyed() });
              }}
            >
              <ArrowLeft size={17} aria-hidden="true" />
            </button>
            {/* Both labels share the pill and cross-fade; the name changes at once. */}
            <button
              type="button"
              ref={flipButton}
              className="pack-pill pack-pill-primary pack-fade-in-place"
              aria-label={state.side === "front" ? "Turn card" : "Turn back"}
              onClick={(e) => {
                if (onSwapSpot(e)) return;
                dispatch({ type: "FLIP", via: keyed() });
              }}
            >
              <span className="pack-swap" aria-hidden="true">
                <span data-shown={state.side === "front" ? "1" : "0"}>Turn card</span>
                <span data-shown={state.side === "back" ? "1" : "0"}>Turn back</span>
              </span>
            </button>
            <div className="pack-inspect-context">
              {/* The card's action is printed on its reverse, and the print is a
                  link (see the scene). This copy is for keyboards and screen
                  readers, and stays unseen: the scene draws the focus ring
                  round the print itself. */}
              {!landscape && action?.kind === "unfold" && (
                <button
                  type="button"
                  className="pack-inspect-action sr-only"
                  {...printed("action")}
                  onClick={() => dispatch({ type: "UNFOLD", route: action.route, via: keyed() })}
                >
                  {action.label}
                  <span aria-hidden="true">{"\u00a0→"}</span>
                </button>
              )}
              {!landscape && action?.kind === "external" && (
                <a
                  className="pack-inspect-action plain sr-only"
                  {...printed("action")}
                  href={action.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {action.label}
                  <span aria-hidden="true">{"\u00a0↗"}</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
              {/* The rows that are links, for keyboards and screen readers. */}
              {!landscape &&
                rowActions.map((row) => (
                  <a
                    key={row.href}
                    className="pack-inspect-action plain sr-only"
                    {...printed(row.href!)}
                    href={row.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {row.title}
                    <span aria-hidden="true">{"\u00a0↗"}</span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ))}
              {!reducedMotion && state.side === "back" && current.id !== "interests" && (
                <DetailButton key={current.id} id={current.id} onPress={onDetailPress} />
              )}
              {canDraw && !fromList && (
                <div
                  data-row="draw"
                  className="pointer-events-auto pack-fade-in-place pack-draw-hint"
                >
                  {invitation}
                </div>
              )}
              {/* The calendar's range: half a year at a time; the dates are
                  printed on the card. One word pages to the other half and
                  changes its label in place, as Turn card does. */}
              {calendarShown && github && (
                <div
                  data-row="range"
                  className="pack-calendar-range pack-fade-in-place pointer-events-auto flex items-center gap-2"
                >
                  <button
                    type="button"
                    className="press pack-text-action pack-text-action-quiet"
                    aria-label={calendarRange === 0 ? "Earlier weeks" : "Later weeks"}
                    aria-disabled={(calendarRange === 0 && !canGoEarlier) || undefined}
                    onClick={() => {
                      if (calendarRange === 0 && !canGoEarlier) return;
                      showRange(calendarRange === 0 ? 1 : 0);
                    }}
                  >
                    <span className="pack-swap" aria-hidden="true">
                      <span data-shown={calendarRange === 0 ? "1" : "0"}>
                        <ArrowLeft size={14} />
                        Earlier
                      </span>
                      <span data-shown={calendarRange === 1 ? "1" : "0"}>
                        Later
                        <ArrowRight size={14} />
                      </span>
                    </span>
                  </button>
                </div>
              )}
            </div>
            <button type="button" className="pack-pill pack-fade-in-place" onClick={putBack}>
              Put back
            </button>
            <button
              type="button"
              className={`pack-pill${arrowFade}`}
              data-carry=""
              aria-label="Next card"
              aria-disabled={state.index === cards.length - 1 || undefined}
              onClick={() => {
                if (state.index !== cards.length - 1)
                  dispatch({ type: "STEP", delta: 1, via: keyed() });
              }}
            >
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* The contribution calendar for keyboards and screen readers: one tab
            stop, arrow keys move between days, Escape leaves. The chosen day is
            marked on the card and described in the tooltip. */}
        {calendarShown && github && (
          <div
            ref={calendarGrid}
            role="grid"
            aria-label={`GitHub contribution calendar, ${rangeLabel(github, calendarRange)}, ${github.total} contributions in the last year. Arrow keys move between days; Page Up and Page Down change the half year.`}
            aria-describedby={calendar ? "calendar-day" : undefined}
            className="sr-only pointer-events-auto"
            onKeyDown={onGridKey}
            // The day goes with the focus, unless the window alone lost it.
            onBlur={(e) => {
              if (document.hasFocus() && !e.currentTarget.contains(e.relatedTarget))
                setCalendar(null);
            }}
          >
            {Array.from({ length: 7 }, (_, day) => (
              <div role="row" key={day}>
                {Array.from({ length: cols }, (_, w) => {
                  const active = activeCell.week === w && activeCell.day === day;
                  return (
                    <button
                      type="button"
                      role="gridcell"
                      key={w}
                      data-week={w}
                      data-day={day}
                      tabIndex={active ? 0 : -1}
                      aria-label={dayLabels?.[day]?.[w]}
                      onFocus={() => setCalendar({ week: w, day, source: "keyboard" })}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Where a row that just left fades out (see "Rows that leave fade out
          where they stood"). React never renders into it. Over the controls,
          under the list and the unfolded pages (z-20), so a fading copy never
          draws over either. */}
      <div
        ref={ghostLayer}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 text-center"
      />
      {/* The picture on its way from a card to its page's header, and back,
          over both of them (see page-picture). */}
      <div
        ref={pictureLayer}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 overflow-clip"
      />

      {/* On phones the rising card passes through the header during opening.
          Keep the stage controls first in tab order. */}
      {!hold && (!hudHidden || listShown || underPage) && (
        <div
          id={servedRoute ? undefined : "page-bar"}
          data-row="status"
          onMouseDown={(event) => {
            // A second click where Back just disappeared should keep focus on the list trigger.
            if (listLeaving && event.target === event.currentTarget) event.preventDefault();
          }}
          className={`pack-status pack-fade-in pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-end transition-[opacity,visibility] duration-150${state.phase === "opening" || state.phase === "tearing" || sealing ? " max-[600px]:invisible max-[600px]:opacity-[0.001]" : ""}`}
        >
          <div className="pack-tools pointer-events-auto">
            {listOpen && state.phase !== "fallback" && (
              <button
                type="button"
                className="press pack-tool pack-fade-in-place"
                onClick={(e) => {
                  if (e.detail > 0) restMouse();
                  leaveList();
                }}
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>
                  Back<span className="max-sm:sr-only"> to the cards</span>
                </span>
              </button>
            )}
            {!listShown &&
              !reducedMotion &&
              (state.phase === "hand" ||
                state.phase === "joined" ||
                state.phase === "inspecting" ||
                state.phase === "unfolded") && (
                <button
                  type="button"
                  className="press pack-pause pack-fade-in-place"
                  aria-label={artPaused ? "Resume artwork" : "Pause artwork"}
                  title={artPaused ? "Resume artwork" : "Pause artwork"}
                  onClick={() => {
                    keepArtPaused(!artPaused);
                    setArtPaused(!artPaused);
                  }}
                >
                  {artPaused ? (
                    <Play size={14} fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  ) : (
                    <Pause size={14} fill="currentColor" strokeWidth={0} aria-hidden="true" />
                  )}
                </button>
              )}
            <nav aria-label="Pages" className="pack-links">
              {PAGE_LINKS.map(([route, label]) => (
                <a
                  key={route}
                  href={route}
                  data-visit={route}
                  className="plain press pack-tool"
                  onClick={(e) => visit(e, route)}
                >
                  {label}
                </a>
              ))}
            </nav>
            {soundToggle}
          </div>
        </div>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {state.phase === "hand" &&
          (narrow && stepped
            ? `${cards[state.focus].title}, ${rarityLabel[cards[state.focus].rarity]}.`
            : "Five cards ready. Pick a card up, turn it over, read it.")}
        {state.phase === "joined" &&
          !state.parting &&
          "The five cards side by side make one picture: a sunset over the sea, with a kite."}
        {state.phase === "inspecting" &&
          current &&
          `${current.title}, ${rarityLabel[current.rarity]}. ${state.side === "front" ? `${current.frontSummary.replace(/\n/g, " ")} Turn it over to read the rest.` : `${current.reverseHeading === `${current.title}.` ? "" : `${current.reverseHeading} `}${reverseText(current).join(" ")}`}`}
        {state.phase === "opening" && "Pack opened."}
        {state.phase === "sealed" && resealed && "Pack sealed."}
        {screen.phase === "unfolded" &&
          current &&
          (current.detailRoute === "/contact" ? "Contact page." : "Work page.")}
      </p>

      {/* Text-first collection: the no-WebGL fallback and "View as a list". Real HTML either way.
          While it fades out after Back to the cards it is still drawn, but
          already out of the accessibility tree and the tab order. */}
      <section
        ref={listSection}
        data-pack-list=""
        data-deal={dealing && listDrawn ? "" : undefined}
        aria-label="The five cards"
        aria-hidden={!listAccessible}
        onClickCapture={(e) => {
          const pressed = (e.target as Element).closest<HTMLElement>("a[href],button");
          if (!pressed) return;
          // A second tap on the list trigger must not activate a link
          // underneath it before the words have appeared.
          if (
            listOpen &&
            e.detail > 0 &&
            rig.listFlight &&
            rig.listFlight.progress() < COPY_START
          ) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          const link = pressed instanceof HTMLAnchorElement ? pressed : null;
          if (link && isDetailRoute(link.pathname)) leaveUnder(e);
          // A link here opens another page: Back from it finds the list where
          // it was left (see the mount effect).
          if (link && listOpen) noteList(link.target ? undefined : link.getAttribute("href"));
        }}
        className={
          listDrawn
            ? `pack-list relative z-20 min-h-[100svh] text-[#272a29]${listShown ? "" : " pack-list-leaving"}`
            : "sr-only"
        }
      >
        <div className="mx-auto max-w-[48rem] px-(--column-side) pb-20">
          <header className="paper-head">
            {/* The page's heading when the list is what is on screen (or the
                server's page at /); a section heading under a page's own h1. */}
            <ListHeading ref={listHeading} tabIndex={-1} className="paper-title outline-none">
              Five cards, as a list.
            </ListHeading>
            {state.phase === "fallback" && (
              <p className="mt-2 text-[0.9375rem] leading-[1.6] text-[#6a6e69]">{FALLBACK_INTRO}</p>
            )}
          </header>
          <ol className="mt-8">
            {cards.map((card, i) => (
              <li key={card.id} className="collection-entry">
                {listDrawn &&
                  (rig.objects.printCard[i] && state.phase !== "fallback" ? (
                    <button
                      type="button"
                      className="collection-pick"
                      ref={(el) => {
                        miniatures.current[i] = el;
                      }}
                      aria-label={`Pick up ${card.title}`}
                      tabIndex={listTabIndex}
                      onClick={() => pickPrint(i)}
                    >
                      <ListPrint draw={rig.objects.printCard[i]} />
                    </button>
                  ) : (
                    <StillPrint card={card} />
                  ))}
                <h2 className="text-[1.375rem] font-medium leading-tight tracking-[-0.03em]">
                  {card.title}
                </h2>
                <div className="collection-copy">
                  {card.reverseBody.map((paragraph) => (
                    <p key={paragraph}>{tiedLines(paragraph)}</p>
                  ))}
                  {card.id === "github" && github && (
                    <p>{`${github.total} contributions in\u00A0the\u00A0last\u00A0year.`}</p>
                  )}
                  {card.reverseRows?.map((row) => (
                    <div key={row.title}>
                      <p className="entry-name font-medium text-[#272a29]">
                        <RowName row={row} tabIndex={listTabIndex} />
                      </p>
                      {/* Its breaks are the card's: the column here is another. */}
                      {row.text && <p>{whole(row.text.replace(/\u00A0/g, " "))}</p>}
                    </div>
                  ))}
                  {(listAccessible || listLeaving) &&
                    card.id === "interests" &&
                    (keepDrawing && Postcard ? (
                      <Postcard inline={{ row: kiteRow.current, ...drawSheet }} />
                    ) : webgl === "unknown" ? (
                      <a className="plain postcard-link" href="/postcard">
                        <KiteMark /> <span>Draw with the kite</span>
                      </a>
                    ) : (
                      invitation
                    ))}
                  {card.primaryAction && (
                    <p>
                      <a
                        href={
                          card.primaryAction.kind === "external"
                            ? card.primaryAction.href
                            : card.primaryAction.route
                        }
                        tabIndex={listTabIndex}
                        {...(card.primaryAction.kind === "external" && {
                          target: "_blank",
                          rel: "noopener noreferrer",
                        })}
                        className="collection-link font-medium text-[#272a29]"
                      >
                        {card.primaryAction.label}
                        <span aria-hidden="true">
                          {card.primaryAction.kind === "external" ? " ↗" : " →"}
                        </span>
                        {card.primaryAction.kind === "external" && (
                          <span className="sr-only"> (opens in a new tab)</span>
                        )}
                      </a>
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
      {process.env.NODE_ENV !== "production" &&
        entryParams.current?.get("debug") === "entrance" && <EntranceScrubber />}
      {process.env.NODE_ENV !== "production" && entryParams.current?.get("soundlab") && (
        <SoundLab />
      )}
    </main>
  );
}

function KiteMark() {
  return (
    <svg
      viewBox="0 0 32 24"
      width="29"
      height="22"
      fill="none"
      stroke="#5f1262"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.35"
      aria-hidden="true"
    >
      <path d="M1 20C6 21 13 13 9 11S5 22 16 17Q22 14 22 11" />
      <g transform="rotate(23 24 8)">
        <path fill="#f9d855" d="M24 1l6 5-6 10-6-10Z" />
        <path fill="#5f1262" d="M24 1l6 5H18l6 10Z" stroke="none" />
      </g>
    </svg>
  );
}
