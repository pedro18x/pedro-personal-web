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
  /** The five cards side by side again, in the picture they make. `parting`: on their way back to the hand. */
  | { phase: "joined"; parting?: true }
  | { phase: "inspecting"; index: number; side: Side }
  /**
   * A page. `failed`: the scene is gone (no WebGL, its module failed, its
   * context was lost): the page stays readable and folds back to the list.
   * `over`: opened from the top bar instead of a card. The page lies over the
   * stage, which goes on underneath in this state and is there again once the
   * page is closed.
   */
  | { phase: "unfolded"; index: number; route: DetailRoute; failed?: true; over?: PackState }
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
  | { type: "OPENING_COMPLETE" }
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
  | { type: "JOIN" }
  | { type: "PART" }
  /** The cards are back in the hand. */
  | { type: "PARTED" }
  /** `over`: laid over the stage, not unfolded from the open card. */
  | { type: "UNFOLD"; route: DetailRoute; via?: EventVia; over?: true }
  /** Page folds back into the card, landing on its reverse, or uncovers the stage it lies over. */
  | { type: "REFOLD"; via?: EventVia }
  /** Fresh sealed pack. */
  | { type: "REPLAY" };

const clampIndex = (i: number): number => Math.max(0, Math.min(SET_SIZE - 1, i));

export const initialPackState: PackState = { phase: "loading" };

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
    event.type !== "UNFOLD" &&
    event.type !== "REFOLD" &&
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
        return state.failed ? state : { ...state, failed: true, over: undefined };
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
      return state.phase === "opening" ? { phase: "hand", focus: 2 } : state;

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
      return state.phase === "hand" ? { phase: "joined" } : state;

    case "PART":
      return state.phase === "joined" && !state.parting
        ? { phase: "joined", parting: true }
        : state;

    case "PARTED":
      return state.phase === "joined" && state.parting ? { phase: "hand", focus: 2 } : state;

    case "UNFOLD": {
      if (state.phase === "fallback") return state;
      // Only the card a page belongs to unfolds into it. From anywhere else the
      // page is laid over what is there.
      const fromCard =
        state.phase === "inspecting" &&
        !event.over &&
        cards[state.index].detailRoute === event.route;
      const index = fromCard ? state.index : indexForRoute(event.route);
      // A page swapped for another (Write to me, from /work) stays without the scene too.
      if (state.phase === "unfolded" && state.failed)
        return { phase: "unfolded", index, route: event.route, failed: true, via: event.via };
      // A page swapped for another stays over the same.
      const under =
        state.phase === "unfolded"
          ? state.over
          : fromCard || state.phase === "loading"
            ? undefined
            : state;
      return {
        phase: "unfolded",
        index,
        route: event.route,
        via: event.via,
        ...(under && { over: under }),
      };
    }

    case "REFOLD":
      if (state.phase !== "unfolded") return state;
      // With no scene to fold back into, the page returns to the list.
      if (state.failed) return { phase: "fallback" };
      if (state.over) return state.over;
      return { phase: "inspecting", index: state.index, side: "back", via: event.via };

    case "REPLAY":
      return state.phase === "hand" || state.phase === "inspecting" ? { phase: "sealed" } : state;
  }
}

/** True while cards are still hidden inside the pack (nothing selectable). */
export const cardsHidden = (s: PackState): boolean =>
  s.phase === "loading" ||
  s.phase === "arriving" ||
  s.phase === "sealed" ||
  s.phase === "tearing" ||
  s.phase === "opening";
