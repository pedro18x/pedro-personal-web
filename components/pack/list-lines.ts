/**
 * On a phone the list's words run beside each card's print, then under it. A
 * paragraph with only its first line beside the print would break there early
 * and go on wide below: it starts under the print instead. A longer one keeps
 * to its place beside it to the end, its lines all of like length.
 */
export function settleLines(list: HTMLElement | null) {
  list?.querySelectorAll<HTMLElement>(".collection-entry").forEach((entry) => {
    const print = entry.querySelector<HTMLElement>(".collection-pick, .collection-still");
    const lines = [...entry.querySelectorAll<HTMLElement>(".collection-copy p")];
    lines.forEach((p) => {
      p.style.removeProperty("clear");
      p.style.removeProperty("display");
    });
    if (!print || getComputedStyle(print).float === "none") return;
    const { marginBottom } = getComputedStyle(print);
    // Its own box, not the tilted print's.
    const foot = print.getBoundingClientRect().bottom + (parseFloat(marginBottom) || 0);
    for (const p of lines) {
      const { top, bottom } = p.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(p).lineHeight) || 24;
      if (top >= foot || bottom <= foot + 2 || bottom - top < line * 1.5) continue;
      if (foot - top <= line) p.style.clear = "right";
      else if (!p.classList.contains("entry-name")) {
        p.style.display = "flow-root";
        if (p.scrollWidth > p.clientWidth) p.style.removeProperty("display");
      }
    }
  });
}

/** A sentence tied into one line (no-break spaces) at every second place, and what is around it. */
export const tied = (text: string) =>
  text.split(/((?:[^ \u00A0]+\u00A0)+[^ \u00A0]+)/).map((part) => part.replace(/\u00A0/g, " "));

/** "open-source" and a repository's name do not part at their hyphens. */
export const whole = (text: string) => text.replace(/(\w)-(?=\w)/g, "$1-\u2060");
