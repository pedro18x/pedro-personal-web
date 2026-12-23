import { wipePicture, type Wipe } from "./picture-wipe";

/**
 * Work and Write to me trade places on one sheet. The bar, the header's rule
 * and the paper stay, and the one picture is drawn over the other where it
 * stands. The words change from the top down, a little to either side in the
 * order the bar lists them: what comes to a line waits until what stood there
 * has gone. Two pages never lie over each other, and the page is never empty.
 *
 * What leaves is a copy, laid over the page where it was: the page itself is
 * already the next one, so its heading takes focus and Back works at once.
 */
export interface PageLeave {
  /** Where the old header's picture and rule stood, if they were on screen. */
  head: { bottom: number; left: number; width: number; tall: number } | null;
  frame: HTMLElement;
  view: HTMLElement | null;
  /** The words that go, by where they stood. */
  gone: { top: number; bottom: number; going: Animation; clear: number }[];
  /** 1 toward a page further right in the bar, -1 toward one further left. */
  dir: 1 | -1;
  pace: "press" | "key" | "still";
}

/** `down`: how much later the foot of the window starts than its head. `wipe`: one picture over the other. */
const PACE = {
  press: { out: 100, in: 320, down: 90, picture: 340, wipe: 460, shift: 16 },
  // A key's answer is over within TIMING.keyboard.
  key: { out: 60, in: 130, down: 30, picture: 200, wipe: 220, shift: 8 },
  still: { out: 110, in: 170, down: 0, picture: 200, wipe: 220, shift: 0 },
};
const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
/** By this much of its time what goes is too pale to read. */
const CLEAR = 0.92;
/** The picture that comes is waited for this long before the old one lets go. */
const PICTURE_WAIT_MS = 600;
/** The picture being drawn over: called back meanwhile, the next one starts from what it shows. */
let wipe: Wipe | null = null;

const parts = (words: HTMLElement) => {
  const header = words.querySelector<HTMLElement>(".paper-intro");
  const view = header?.querySelector<HTMLElement>(".paper-view") ?? null;
  const text = [
    ...(header ? [...header.children].filter((el) => el !== view) : []),
    ...[...words.children].filter((el) => el !== header),
  ] as HTMLElement[];
  return { header, view, text };
};

/** The words' parts: a column goes entry by entry, and a section's rule with its title. */
const pieces = (text: HTMLElement[]): HTMLElement[] =>
  text.flatMap((el) => {
    const column = el.tagName === "SECTION" || getComputedStyle(el).flexDirection === "column";
    return column ? [el, ...pieces([...el.children] as HTMLElement[])] : [el];
  });
/** Of a column only the rule over it is its own: the rest is its parts'. */
const isColumn = (el: HTMLElement, all: HTMLElement[]) => all.some((o) => o.parentElement === el);
/** How far down the window something stands, 0 at its head and 1 at its foot. */
const down = (top: number) => Math.min(1, Math.max(0, top / window.innerHeight));

/** The window is about to jump away from the palm's shade: a copy that sways on fades where it stood. */
function leavePalm(page: HTMLElement, duration: number) {
  const palm = page.querySelector<HTMLElement>(":scope > .palm");
  const at = palm?.getBoundingClientRect();
  if (!palm || !at || at.bottom <= 0) return;
  const copy = palm.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, { position: "fixed", top: `${at.top}px` });
  page.append(copy);
  const sway = palm.getAnimations({ subtree: true });
  copy.getAnimations({ subtree: true }).forEach((a, i) => {
    if (sway[i]) a.currentTime = sway[i].currentTime;
  });
  const { opacity } = getComputedStyle(palm);
  const fade = copy.animate([{ opacity }, { opacity: 0 }], {
    duration,
    easing: "ease-out",
    fill: "forwards",
  });
  fade.onfinish = fade.oncancel = () => copy.remove();
}

/**
 * Lays a copy of the page's words over the page, just before the next page's
 * are drawn. `top`: the next page is shown from its start, so its header
 * takes the old one's place.
 */
export function leavePage(words: HTMLElement, dir: 1 | -1, pace: PageLeave["pace"], top: boolean) {
  const page = words.closest<HTMLElement>(".page-body");
  if (!page) return null;
  const drawn = wipe?.canvas;
  wipe?.stop();
  wipe = null;
  page.querySelector(".page-ghost")?.remove();
  const copy = words.cloneNode(true) as HTMLElement;
  const from = [words, ...words.querySelectorAll<HTMLElement>("*")];
  const to = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
  to.forEach((el, i) => {
    if (!(el instanceof SVGElement)) el.removeAttribute("id");
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
      el.value = (from[i] as HTMLInputElement | HTMLTextAreaElement).value;
    if (el instanceof HTMLImageElement) el.decoding = "sync";
  });
  // Whatever was moving holds the moment it was copied at.
  for (const a of words.getAnimations({ subtree: true })) {
    const effect = a.effect as KeyframeEffect | null;
    const at = effect?.pseudoElement ? -1 : from.indexOf(effect?.target as HTMLElement);
    if (at < 0) continue;
    const now = getComputedStyle(from[at]);
    for (const frame of effect!.getKeyframes())
      for (const name of Object.keys(frame))
        if (!["offset", "computedOffset", "easing", "composite"].includes(name))
          to[at].style[name as "opacity"] = now[name as "opacity"];
  }
  to.forEach((el) => {
    el.style.animation = "none";
    el.style.transition = "none";
  });
  copy.dataset.swap = "out";

  const { header, view } = parts(words);
  const line = header?.getBoundingClientRect();
  const box = words.getBoundingClientRect();
  const frame = document.createElement("div");
  frame.className = "page-ghost";
  frame.inert = true;
  frame.setAttribute("aria-hidden", "true");
  // As tall as the window, however long the page is.
  const sheet = document.createElement("div");
  sheet.append(copy);
  frame.append(sheet);
  page.append(frame);
  // The sheet may still be on its way up: the frame moves with it.
  const base = frame.getBoundingClientRect();
  Object.assign(copy.style, {
    position: "absolute",
    top: `${box.top - base.top}px`,
    left: `${box.left - base.left}px`,
    width: `${box.width}px`,
  });
  const ghost = parts(copy);
  if (drawn) ghost.view?.querySelector("img")?.replaceWith(drawn);
  // Out of the column its first margin counts as its own: line it up by its header.
  if (line && ghost.header) {
    const off = line.top - ghost.header.getBoundingClientRect().top;
    copy.style.top = `${box.top - base.top + off}px`;
  }
  if (ghost.header) ghost.header.style.borderColor = "transparent";
  const seen = top && line && view && line.bottom > 80;
  const bar = page.closest(".pack-page")?.querySelector<HTMLElement>(".page-bar");
  if (!seen && bar) {
    // The window is about to jump to the top. Safari has the bar and a long
    // page's words a frame late after that: a bar of the copy's own holds the
    // place, and the words go as one sheet the size of the window.
    const at = bar.getBoundingClientRect();
    const spare = bar.cloneNode(true) as HTMLElement;
    Object.assign(spare.style, {
      position: "absolute",
      top: `${at.top - base.top}px`,
      left: `${at.left - base.left}px`,
      width: `${at.width}px`,
    });
    frame.append(spare);
  }
  const { out, shift, picture, down: later } = PACE[pace];
  if (!seen) leavePalm(page, picture);
  const all = seen ? pieces(ghost.text) : [sheet];
  const gone = all.flatMap((el) => {
    const { top: head, bottom } = el.getBoundingClientRect();
    if (head > window.innerHeight || bottom < 0) return [];
    const delay = seen ? down(head) * later : 0;
    const column = isColumn(el, all);
    const going = el.animate(
      [
        {},
        column
          ? { borderColor: "transparent" }
          : { opacity: 0, transform: `translateX(${-dir * shift}px)` },
      ],
      { duration: out, delay, easing: "ease-out", fill: "forwards" },
    );
    return [{ top: head, bottom: column ? head : bottom, going, clear: delay + out * CLEAR }];
  });
  return {
    head: seen
      ? { bottom: line.bottom, left: line.left, width: line.width, tall: view.offsetHeight }
      : null,
    frame,
    view: ghost.view,
    gone,
    dir,
    pace,
  } satisfies PageLeave;
}

/** The next page's words, drawn under the copy and scrolled to their start, come in. */
export function enterPage(words: HTMLElement, leave: PageLeave) {
  const { frame, head, gone, dir, pace } = leave;
  const { in: duration, picture, shift } = PACE[pace];
  const { header, view, text } = parts(words);
  const crosses = header && view && leave.view && head;
  // A header that was out of sight comes in whole, with its rule and its picture.
  const all = pieces(
    crosses
      ? text
      : ([header, ...text].filter((el) => el?.parentElement !== header) as HTMLElement[]),
  );
  for (const el of all) {
    const { top, bottom } = el.getBoundingClientRect();
    if (top > window.innerHeight) continue;
    const column = isColumn(el, all);
    // Its place is clear once everything that stood there is.
    const wait = gone.reduce(
      (until, old) =>
        old.top < (column ? top : bottom) && old.bottom > top
          ? Math.max(until, old.clear - Number(old.going.currentTime ?? 0))
          : until,
      0,
    );
    el.animate(
      [
        column
          ? { borderColor: "transparent" }
          : { opacity: 0, transform: `translateX(${dir * shift}px)` },
        {},
      ],
      { duration, delay: wait, easing: EASE, fill: "backwards" },
    );
  }
  const done = () => frame.remove();
  if (!crosses) {
    const palm = words.closest(".page-body")?.querySelector(":scope > .palm");
    palm?.animate([{ opacity: 0 }, {}], { duration: picture, easing: "ease-out" });
    setTimeout(done, duration);
    return;
  }
  // On a phone one header is shorter than the other, and so is its picture:
  // the rule and both pictures go from the one size to the other as one.
  const lower = header.getBoundingClientRect().bottom - head.bottom;
  const larger = view.offsetHeight / head.tall;
  const resized = Math.abs(lower) > 0.5 || Math.abs(larger - 1) > 0.005;
  if (pace !== "still" && resized) {
    const slide = { duration: picture, easing: EASE, fill: "both" as const };
    const rule = document.createElement("div");
    const base = frame.getBoundingClientRect();
    Object.assign(rule.style, {
      position: "absolute",
      top: `${head.bottom - 1 - base.top}px`,
      left: `${head.left - base.left}px`,
      width: `${head.width}px`,
      height: "1px",
      background: getComputedStyle(header).borderBottomColor,
    });
    frame.append(rule);
    header.style.borderBottomColor = "transparent";
    const move = rule.animate([{}, { transform: `translateY(${lower}px)` }], slide);
    move.onfinish = move.oncancel = () => header.style.removeProperty("border-bottom-color");
    // Both hang from the rule's right end.
    leave.view!.style.transformOrigin = "100% 100%";
    leave.view!.animate([{}, { transform: `translateY(${lower}px) scale(${larger})` }], slide);
    view.animate(
      [
        {
          transformOrigin: "100% 100%",
          transform: `translateY(${-lower}px) scale(${1 / larger})`,
        },
        { transformOrigin: "100% 100%", transform: "none" },
      ],
      { duration: picture, easing: EASE },
    );
  }
  // The old picture stays until the new one is there to be drawn over it.
  const img = view.querySelector("img");
  const ready = Promise.race([
    img ? img.decode().catch(() => {}) : Promise.resolve(),
    new Promise((over) => setTimeout(over, PICTURE_WAIT_MS)),
  ]);
  void ready.then(() => {
    if (!frame.isConnected) return;
    const old = leave.view!.querySelector<HTMLImageElement | HTMLCanvasElement>("img, canvas");
    const inPlace = pace !== "still" || !resized;
    wipe =
      old && img && inPlace
        ? wipePicture(old, img, {
            dir: pace === "still" ? 0 : dir,
            ms: PACE[pace].wipe,
            done: () => {
              wipe = null;
              done();
            },
          })
        : null;
    if (wipe) return;
    // Both can be seen through, so the one goes as the other comes.
    view.animate([{ opacity: 0 }, {}], { duration: picture, easing: "ease-in-out" });
    const fade = leave.view!.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: picture,
      easing: "ease-in-out",
      fill: "forwards",
    });
    fade.onfinish = done;
    fade.oncancel = done;
  });
}
