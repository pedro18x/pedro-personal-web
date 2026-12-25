/** A press this soon after the one before it (ms), and this near it (px), is its second half. */
const SOON = 650;
const NEAR = 30;
const KEY = "bar-press";

interface Press {
  at: number;
  x: number;
  y: number;
  name: string;
}

/**
 * A double press on a word in the bar: the first one changes the page, and the
 * second lands on whatever has come up in that place. Pause artwork takes the
 * place of a phone's Back, so the cards came back standing still. The second
 * press was not meant for it and does nothing. The same control pressed twice
 * is two presses. Kept for the visit's next page too: some links load one.
 */
export function dropSecondPress(): () => void {
  let pressed: Element | null = null;
  const last = (): Press | null => {
    try {
      return JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    } catch {
      return null;
    }
  };
  const click = (e: MouseEvent) => {
    const control = (e.target as Element).closest?.("a, button");
    if (!e.detail || !control?.closest(".page-bar, .pack-status")) return;
    const name = control.getAttribute("aria-label") ?? control.textContent ?? "";
    const before = last();
    const second =
      before !== null &&
      Date.now() - before.at < SOON &&
      Math.hypot(e.clientX - before.x, e.clientY - before.y) < NEAR &&
      control !== pressed &&
      name !== before.name;
    if (second) {
      e.preventDefault();
      e.stopImmediatePropagation();
    } else pressed = control;
    try {
      const press = { at: Date.now(), x: e.clientX, y: e.clientY, name };
      sessionStorage.setItem(KEY, JSON.stringify(second ? { ...press, name: before.name } : press));
    } catch {
      // Storage is blocked: a double press is then two presses.
    }
  };
  window.addEventListener("click", click, true);
  return () => window.removeEventListener("click", click, true);
}
