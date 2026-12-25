/**
 * Moves the focus. After a press it still moves (screen readers follow it), but
 * its ring waits for the first key: a click or a tap never draws one. Left to
 * the browser, Safari on a phone draws it after a tap. Before this file is here,
 * the page says which it was (EARLY in the root layout).
 */
let keyed = typeof document !== "undefined" && "keyed" in document.documentElement.dataset;

/** The visitor is known to be on the keyboard before the first key here. */
export const onKeyboard = () => {
  keyed = true;
};

if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", () => (keyed = false), true);
  document.addEventListener(
    "keydown",
    (e) => {
      // A shortcut held with Control, Alt or Meta is not keyboard use: the
      // browser draws no ring for it either.
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      keyed = true;
      document
        .querySelectorAll("[data-quiet-focus]")
        .forEach((el) => el.removeAttribute("data-quiet-focus"));
    },
    true,
  );
}

export function giveFocus(el: HTMLElement | SVGElement | null | undefined) {
  if (!el) return;
  if (!keyed) el.dataset.quietFocus = "1";
  el.focus({ preventScroll: true });
}
