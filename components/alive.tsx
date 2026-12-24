"use client";

import { useEffect } from "react";

/** Says that the page's scripts run (see EARLY in the root layout). */
export function Alive() {
  useEffect(() => {
    document.documentElement.dataset.alive = "1";
    document.getElementById("plain-list")?.remove();
  }, []);
  return null;
}
