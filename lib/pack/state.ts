/**
 * Discrete interaction state for the pack experience. This reducer is the
 * single source of truth for WHICH state we are in; it never holds per-frame
 * values (tear progress, tilt, pointer position live in refs on the scene).
 * Animation completion is reported back as events, so a chain of timers is
 * never the thing that decides the next state.
 */
import { cards, SET_SIZE } from "../cards";
import type { DetailRoute } from "./routes";

export type { DetailRoute } from "./routes";

export type Side = "front" | "back";
/**
 * How a move was started, when it matters for pace: keys never wait on
 * pointer-paced motion, and one the browser has already shown (a swipe back on
 * a phone moves the whole page) is not played again.
 */
export type EventVia = "keyboard" | "gesture" | "browser";

/** The card whose reverse unfolds into a given route. */
export const indexForRoute = (route: DetailRoute): number =>
  Math.max(
    0,
    cards.findIndex((c) => c.detailRoute === route),
  );

export type PackState = (
  | { phase: "loading" }
  /** The skinned pack is entering the stage; opening waits for it to settle. */
  | { phase: "arriving" }
  | { phase: "sealed" }
  | { phase: "tearing" }
  | { phase: "opening" }
  | { phase: "hand"; focus: number }
  /**
   * The five cards side by side again, in the picture they make. `front`: the
   * card the hand had up. `parting`: on their way back to it.
   */
  | { phase: "joined"; front: number; parting?: true }
  | { phase: "inspecting"; index: number; side: Side }
  /**
   * A page. `failed`: the scene is gone (no WebGL, its module failed, its
   * context was lost): the page stays readable and folds back to the list.
   * `over`: opened from the top bar instead of the card's reverse. While the
   * cards are still in their pack the page lies over the stage, which goes on
   * underneath in this state and is there again once the page is closed.
   * `through`: the cards are out, so the page's own card leaves them for it;
   * they are put back as `over` has them. `covered`: they came out under the
   * page meanwhile, or were set out there, so nobody sees them leave.
   */
  | {
      phase: "unfolded";
      index: number;
      route: DetailRoute;
      failed?: true;
      over?: PackState;
      through?: true;
      covered?: true;
    }
  | { phase: "fallback" }
) & {
  /** Set on the state a key or a swipe produced; absent otherwise. */
  via?: EventVia;
};

export type PackEvent =
  /** The scene has rendered its first correct frame. `arrive` plays the entrance. */
  | { type: "SCENE_READY"; arrive: boolean }
  /** The entrance finished, or was settled early by the visitor. */
  | { type: "ARRIVED" }
  /** WebGL unavailable, context lost for good, or the module failed to load. */
  | { type: "SCENE_FAILED" }
  /** Pointer started dragging the tear strip. */
  | { type: "TEAR_START" }
  /** Pointer released below the commitment threshold (or cancelled). */
  | { type: "TEAR_CANCEL" }
  /** Tear committed: by drag past threshold, or native open button/keyboard. */
  | { type: "OPEN" }
  /** The opening timeline finished; the fan is in place. */
  | { type: "OPENING_COMPLETE"; focus?: number }
  /** Skip the ceremony ("View collection", session already opened, direct link). */
  | { type: "SHOW_HAND"; focus?: number }
  /** Focus within the hand (a card's button took focus). */
  | { type: "FOCUS"; index: number; via?: EventVia }
  /** Lift a card into inspection. `side` lets a direct link open the reverse. */
  | { type: "PICK"; index: number; side?: Side; via?: EventVia }
  | { type: "FLIP"; via?: EventVia }
  /** Previous/next while inspecting keeps the side; in the hand it moves focus. */
  | { type: "STEP"; delta: 1 | -1; via?: EventVia }
  | { type: "PUT_BACK"; via?: EventVia }
  /** From the hand into the picture the five cards make, and out of it. */
  | { type: "JOIN"; via?: EventVia }
  | { type: "PART" }
  /** The cards are back in the hand, with this one up. */
  | { type: "PARTED"; focus: number; via?: EventVia }
  /** `over`: laid over the stage, wherever the cards are. */
  | { type: "UNFOLD"; route: DetailRoute; via?: EventVia; over?: true }
  /**
   * Page folds back into the card, landing on its reverse, or uncovers the stage it lies over.
   * `asLeft`: the hand keeps the card it had in front.
   */
  | { type: "REFOLD"; via?: EventVia; asLeft?: true }
  /** A page loaded again, and what the stage was under it (stageUnder): it is so still. */
  | { type: "UNDER"; over: PackState }
  /** Fresh sealed pack. */
  | { type: "REPLAY" };

const clampIndex = (i: number): number => Math.max(0, Math.min(SET_SIZE - 1, i));

export const initialPackState: PackState = { phase: "loading" };

/**
 * The stage under a page, for the page's own history entry: a refresh forgets
 * it. The joined picture is put together again from the hand by its own entry.
 */
export function stageUnder(page: PackState): PackState | undefined {
  if (page.phase !== "unfolded" || !page.over) return undefined;
  const { over } = page;
  if (over.phase === "hand") return { phase: "hand", focus: over.focus };
  if (over.phase === "joined") return { phase: "hand", focus: over.front };
  if (over.phase === "inspecting")
    return { phase: "inspecting", index: over.index, side: over.side };
  return initialPackState;
}

/**
 * The face a card picked up from the hand shows. Where the hand holds one card
 * at a time its picture is already read there, so it turns to its words as it
 * comes up; in the wide hand the picture comes close first.
 */
export const pickSide = (oneCard: boolean): Side => (oneCard ? "back" : "front");

/**
 * Pure transition function. Unknown (state, event) pairs return the same
 * state object so callers can detect "nothing happened" by identity.
 */
export function packReducer(state: PackState, event: PackEvent): PackState {
  // Under a page laid over it, the stage goes on: its entrance still lands,
  // an opening still finishes.
  if (
    state.phase === "unfolded" &&
    state.over &&
    !state.through &&
    event.type !== "UNFOLD" &&
    event.type !== "REFOLD" &&
    event.type !== "UNDER" &&
    event.type !== "SCENE_FAILED"
  ) {
    const over = packReducer(state.over, event);
    return over === state.over ? state : { ...state, over };
  }
  switch (event.type) {
    case "SCENE_FAILED":
      if (state.phase === "fallback") return state;
      // A page is an ordinary page: it stays where it is without the scene
      // (a contact form keeps its typed message), and only its return leads
      // to the list.
      if (state.phase === "unfolded")
        return state.failed
          ? state
          : { phase: "unfolded", index: state.index, route: state.route, failed: true };
      return { phase: "fallback" };

    case "SCENE_READY":
      return state.phase === "loading"
        ? event.arrive
          ? { phase: "arriving" }
          : { phase: "sealed" }
        : state;

    case "ARRIVED":
      return state.phase === "arriving" ? { phase: "sealed" } : state;

    case "TEAR_START":
      return state.phase === "sealed" ? { phase: "tearing" } : state;

    case "TEAR_CANCEL":
      return state.phase === "tearing" ? { phase: "sealed" } : state;

    case "OPEN":
      return state.phase === "sealed" || state.phase === "tearing" ? { phase: "opening" } : state;

    case "OPENING_COMPLETE":
      return state.phase === "opening"
        ? { phase: "hand", focus: clampIndex(event.focus ?? 2) }
        : state;

    case "SHOW_HAND":
      if (state.phase === "fallback") return state;
      return { phase: "hand", focus: clampIndex(event.focus ?? 2) };

    case "FOCUS": {
      // Focus that merely confirms the current card is not a change: a new
      // state here would restart the hand's choreography mid-flight.
      if (state.phase !== "hand") return state;
      const focus = clampIndex(event.index);
      return focus === state.focus ? state : { phase: "hand", focus, via: event.via };
    }

    case "PICK": {
      if (state.phase === "hand" || state.phase === "inspecting") {
        return {
          phase: "inspecting",
          index: clampIndex(event.index),
          side: event.side ?? "front",
          via: event.via,
        };
      }
      // Direct links and "already opened" sessions may pick straight from sealed.
      if (state.phase === "sealed" || state.phase === "loading" || state.phase === "arriving") {
        return {
          phase: "inspecting",
          index: clampIndex(event.index),
          side: event.side ?? "back",
          via: event.via,
        };
      }
      return state;
    }

    case "FLIP":
      return state.phase === "inspecting"
        ? { ...state, side: state.side === "front" ? "back" : "front", via: event.via }
        : state;

    case "STEP": {
      if (state.phase === "inspecting") {
        const index = clampIndex(state.index + event.delta);
        return index === state.index ? state : { ...state, index, via: event.via };
      }
      if (state.phase === "hand") {
        const focus = clampIndex(state.focus + event.delta);
        return focus === state.focus ? state : { phase: "hand", focus, via: event.via };
      }
      return state;
    }

    case "PUT_BACK":
      return state.phase === "inspecting"
        ? { phase: "hand", focus: state.index, via: event.via }
        : state;

    case "JOIN":
      return state.phase === "hand"
        ? { phase: "joined", front: state.focus, via: event.via }
        : state;

    case "PART":
      return state.phase === "joined" && !state.parting
        ? { phase: "joined", front: state.front, parting: true }
        : state;

    case "PARTED":
      return state.phase === "joined" && state.parting
        ? { phase: "hand", focus: event.focus, via: event.via }
        : state;

    case "UNFOLD": {
      if (state.phase === "fallback") return state;
      const index = indexForRoute(event.route);
      const page = { phase: "unfolded", index, route: event.route, via: event.via } as const;
      if (state.phase === "unfolded") {
        // A page swapped for another (Write to me, from /work) stays without
        // the scene too, and stays over the same.
        const { failed, over, through } = state;
        return {
          ...page,
          ...(failed && { failed }),
          ...(over && { over }),
          ...(through && { through }),
        };
      }
      if (state.phase === "loading") return page;
      if (!event.over) {
        // The reverse a page is printed on unfolds into it.
        if (state.phase === "inspecting" && state.index === index && state.side === "back")
          return page;
        if (state.phase === "hand" || state.phase === "inspecting")
          return { ...page, over: state, through: true };
      }
      return { ...page, over: state };
    }

    case "REFOLD":
      if (state.phase !== "unfolded") return state;
      // With no scene to fold back into, the page returns to the list.
      if (state.failed) return { phase: "fallback" };
      if (state.over && !state.through) return state.over;
      // The card comes back to the others: in front of them, where they show one at a time.
      if (state.over?.phase === "hand")
        return {
          ...state.over,
          focus: event.asLeft ? state.over.focus : state.index,
          via: event.via,
        };
      if (state.over) return { ...state.over, via: event.via };
      return { phase: "inspecting", index: state.index, side: "back", via: event.via };

    case "UNDER": {
      if (state.phase !== "unfolded" || state.through || state.failed) return state;
      const { over } = event;
      const through = over.phase === "hand" || over.phase === "inspecting";
      return { ...state, over, ...(through && { through, covered: through }) };
    }

    case "REPLAY":
      return state.phase === "hand" || state.phase === "inspecting" ? { phase: "sealed" } : state;
  }
}
