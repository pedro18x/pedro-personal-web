import { useCallback, useEffect, useRef } from "react";
import { isDetailRoute } from "@/lib/pack/routes";

/**
 * What lies over the hand. Each is a step of its own for the browser: its
 * Back (a phone's back gesture too) puts the card down, deals the joined
 * cards again or closes the drawing, instead of leaving the site.
 */
export type Step = "card" | "joined" | "drawing";

/**
 * The marks on a history entry: the steps it shows, and the list's. View as a
 * list adds an entry on the same URL; packListY is the scroll the list was
 * left at when a card or a link in it opened, packListTo that link's address.
 */
interface StageEntry {
  packList?: boolean;
  packPick?: boolean;
  packListY?: number;
  packListTo?: string;
  packSteps?: Step[];
}
export const stageEntry = (): StageEntry => (window.history.state as StageEntry | null) ?? {};

/** The marks to keep when the entry's URL is rewritten (Next adds its own keys back). */
const keptMarks = (): StageEntry => {
  const { packList, packListY, packListTo, packPick, packSteps } = stageEntry();
  return {
    ...(packPick ? { packPick, packListY } : packList && { packList, packListY, packListTo }),
    ...(packSteps && { packSteps }),
  };
};

/** Next's own note on an entry: the tree of the route the document was loaded at. */
const TREE = "__PRIVATE_NEXTJS_INTERNALS_TREE";
const ownRoute = (): unknown => window.history.state?.[TREE]?.[1]?.children?.[0];

/**
 * A page loaded again (/work, /contact) draws the stage from its own route,
 * and the entry under it was drawn from the front page's. Next would build the
 * stage a second time for that, pack and all. Every one of these entries is the
 * same stage: it gets this document's route before anybody hears of the move.
 * Returns the effect's clean-up.
 */
export function oneStage(): () => void {
  const at = (route: unknown) => typeof route === "string" && route.split("?")[0];
  const own = ownRoute();
  const tree = window.history.state?.[TREE];
  const onPop = (e: PopStateEvent) => {
    const { pathname } = window.location;
    if (!at(own) || !at(ownRoute()) || at(ownRoute()) === at(own)) return;
    if (pathname !== "/" && !isDetailRoute(pathname)) return;
    e.stopImmediatePropagation();
    const state = { ...window.history.state, [TREE]: tree };
    window.history.replaceState(state, "");
    const init = { state, hasUAVisualTransition: e.hasUAVisualTransition };
    window.dispatchEvent(new PopStateEvent("popstate", init));
  };
  window.addEventListener("popstate", onPop, true);
  return () => window.removeEventListener("popstate", onPop, true);
}

/**
 * Loads the page of the entry the browser is on. As a reload it would come in
 * one cut: browsers keep their page move (PAGE_TURN in the layout) from those.
 * So the address is opened again in its own place, and the entry's marks,
 * which that would drop, are put back by PAGE_TURN before anything reads them.
 */
export function loadEntry() {
  const { href } = window.location;
  try {
    sessionStorage.setItem("page-state", JSON.stringify([href, window.history.state]));
  } catch {
    return window.location.reload();
  }
  window.location.replace(href);
}

/** The card the address names. */
export const addressedCard = () => new URLSearchParams(window.location.search).get("card");

/**
 * Keeps the address and the browser's history with the stage. `steps` is what
 * lies over the hand now, `card` the open card's id: in the address, so the
 * link is shareable. `up` says the stage itself is on screen, not a page over
 * it nor its loading.
 *
 * A step taken adds an entry. The site's own way out of one (Put back, Escape)
 * moves at once and gives the entry back behind it. The browser's Back takes
 * the entry first, and the stage follows (the caller's popstate).
 */
export function useStageHistory(
  { steps, card, up }: { steps: readonly Step[]; card: string | null; up: boolean },
  pathname: string,
) {
  const told = useRef<readonly Step[]>([]);
  // What a page or the loading uncovers was there already: no new step.
  const uncovered = useRef(true);
  /** An entry being given back: nothing is added before the browser is on the one under it. */
  const givingBack = useRef<ReturnType<typeof setTimeout>>();

  const giveBack = useCallback((entries: number) => {
    clearTimeout(givingBack.current);
    // (Should the browser never answer, the next step may still be told.)
    givingBack.current = setTimeout(() => (givingBack.current = undefined), 1000);
    window.history.go(-entries);
  }, []);

  const tell = () => {
    if (givingBack.current) return;
    if (!up) {
      uncovered.current = true;
      return;
    }
    // A page's address is its own (State → URL); this catches up behind it.
    if (isDetailRoute(window.location.pathname)) return;
    const { packSteps: have = [] } = stageEntry();
    const before = told.current;
    const opened = uncovered.current ? [] : steps.filter((step) => !before.includes(step));
    told.current = steps;
    uncovered.current = false;
    const closed = before.filter((step) => !steps.includes(step) && have.includes(step)).length;
    if (closed) return giveBack(closed);
    const url = new URL(window.location.href);
    const same = url.searchParams.get("card") === card;
    // The kite's page lands here with ?return=kite, which has said its word.
    const returning = url.searchParams.get("return") === "kite";
    url.searchParams.delete("return");
    if (card) url.searchParams.set("card", card);
    else url.searchParams.delete("card");
    const address = url.pathname + url.search;
    // (The browser's Forward is on the step's entry already.)
    const added = opened.filter((step) => !have.includes(step) && !(step === "card" && same));
    // (A drawing scrolls the list to itself, and puts it back in its own time.)
    if (added.length) window.history.scrollRestoration = "manual";
    added.forEach((_, i) => {
      const packSteps = [...have, ...added.slice(0, i + 1)];
      window.history.pushState({ ...keptMarks(), packSteps }, "", address);
    });
    if (!added.length && (!same || returning))
      window.history.replaceState(keptMarks(), "", address);
  };
  const latest = useRef(tell);
  latest.current = tell;
  useEffect(() => latest.current(), [steps, card, up, pathname]);

  /** The popstate of an entry given back: the stage has moved already. */
  const wasOurs = useCallback(() => {
    if (!givingBack.current) return false;
    clearTimeout(givingBack.current);
    givingBack.current = undefined;
    window.history.scrollRestoration = "auto";
    latest.current();
    return true;
  }, []);
  return { giveBack, wasOurs };
}
