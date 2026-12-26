"use client";

import { useEffect, useLayoutEffect } from "react";
import { dropSecondPress } from "@/lib/second-press";

/** On the server neither runs, and React asks for the plain one there. */
const useAtOnce = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** 1: the stage is awake, and a page the server drew on it is not yet. 2: all of it is. */
export function wake(how: "1" | "2") {
  const { dataset } = document.documentElement;
  if (dataset.alive === "2") return;
  dataset.alive = how;
  dispatchEvent(new Event("page-alive"));
}

/**
 * Says that the page's scripts run (see EARLY in the root layout), in the very
 * step that makes its buttons listen: a press is either theirs or kept there.
 */
export function Alive() {
  useAtOnce(() => {
    wake(document.querySelector(".pack-page") ? "1" : "2");
    document.getElementById("plain-list")?.remove();
    // The finger went on to scroll: links stop looking pressed (globals.css).
    const { dataset } = document.documentElement;
    const scrolls = () => (dataset.scrolled = "");
    const presses = () => delete dataset.scrolled;
    addEventListener("pointercancel", scrolls, { capture: true });
    addEventListener("pointerdown", presses, { capture: true });
    const drop = dropSecondPress();
    return () => {
      removeEventListener("pointercancel", scrolls, { capture: true });
      removeEventListener("pointerdown", presses, { capture: true });
      drop();
    };
  }, []);
  return null;
}
