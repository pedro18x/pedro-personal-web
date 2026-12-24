/** The link the drawing opens from in the list, as it stood when pressed: where on the page, how tall its row was, and a copy to leave there. */
export interface KiteLink {
  left: number;
  top: number;
  row: number;
  words: HTMLElement;
}

export function readKiteLink(link: HTMLElement): KiteLink {
  const box = link.getBoundingClientRect();
  const words = link.cloneNode(true) as HTMLElement;
  words.removeAttribute("aria-busy");
  words.setAttribute("aria-hidden", "true");
  words.tabIndex = -1;
  const row = link.closest<HTMLElement>(".collection-entry")!.offsetHeight;
  return { left: box.left, top: box.top + window.scrollY, row, words };
}

/** The list's row while the drawing is open in it. The drawing sets its own way to close. */
export interface KiteRow {
  link: KiteLink;
  close: ((done: () => void) => void) | null;
}
