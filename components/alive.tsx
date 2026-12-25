"use client";

import { useEffect } from "react";
import { dropSecondPress } from "@/lib/second-press";

/** Says that the page's scripts run (see EARLY in the root layout). */
export function Alive() {
  useEffect(() => {
    document.documentElement.dataset.alive = "1";
    document.getElementById("plain-list")?.remove();
    return dropSecondPress();
  }, []);
  return null;
}
