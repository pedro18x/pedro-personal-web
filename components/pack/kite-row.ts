import { UNSEEN } from "@/lib/pack/tunables";
import type { KiteLink } from "./kite-link";
import { flySail } from "./sky";

/** Milliseconds: the row opening, the kite's flight onto the paper, and both of them back. */
const OPEN = 440;
const FLIGHT = 620;
const CLOSE = 340;

/** Off at once, and a long settle. */
const settle = (t: number) => 1 - (1 - Math.min(1, t)) ** 3.4;
/** The paper stays clear of the bar over the list, and of the window's foot. */
const TOP = 72;

/**
 * "Draw with the kite" in the list. The row opens under its words: the rows
 * below go down with its edge and the paper comes out from behind them, while
 * the kite printed in the link flies out to its place in the drawing. It
 * closes the same way, from wherever it is. The page is laid out open from
 * the first frame and only moved over, so nothing is measured on the way.
 */
export function openKiteRow(table: HTMLElement, link: KiteLink, empty: () => boolean) {
  const row = table.closest<HTMLElement>(".collection-entry")!;
  const column = row.parentElement!.parentElement!;
  const svg = table.querySelector("svg")!;
  const below: HTMLElement[] = [];
  for (let next = row.nextElementSibling; next; next = next.nextElementSibling)
    below.push(next as HTMLElement);

  const came = window.scrollY;
  // What the row gains by it, which is a little more than the paper's own height
  // over the link's: the line the link stands in goes too.
  const extra = row.offsetHeight - link.row;
  const box = table.getBoundingClientRect();
  const sheet = svg.getBoundingClientRect();
  const need = Math.min(Math.max(0, box.bottom - innerHeight), sheet.top - TOP);
  window.scrollTo({ top: came + need, behavior: "instant" });
  const went = window.scrollY;
  let lead = went - came;

  const { words } = link;
  Object.assign(words.style, {
    position: "absolute",
    left: `${link.left - box.left}px`,
    top: "0",
    margin: "0",
    pointerEvents: "none",
  });
  table.append(words);
  const mark = words.querySelector("svg")!;
  const sail = mark.querySelector("g")!.getBoundingClientRect();
  const kite = svg.querySelector<SVGGElement>("[data-sail]")!;
  const now = svg.getBoundingClientRect();
  const unit = 1008 / now.width;
  // The sail in the link, on the paper's own measure.
  const from = {
    x: (sail.left + sail.width / 2 - now.left) * unit,
    y: 1100 - (now.bottom - sail.top - sail.height / 2) * unit,
    size: sail.height * unit,
  };
  // A drawing left on the paper stays there: only the row opens and closes.
  let fly = empty() ? flySail(svg, from) : null;

  let id = 0;
  let open = 0;
  let flown = 0;
  const moved = [column, ...below];
  const clear = () => {
    for (const el of moved) el.style.transform = el.style.willChange = "";
    table.style.clipPath = "";
  };
  const look = () => {
    const left = 1 - open;
    column.style.transform = `translateY(${lead * left}px)`;
    for (const el of below) el.style.transform = `translateY(${-extra * left}px)`;
    // Room for the sheet's shadow at the sides, and for the kite over its top.
    table.style.clipPath = `inset(-80px -80px ${extra * left - (left ? 0 : 80)}px)`;
    const sheet = Math.min(1, open / 0.4);
    table.style.setProperty("--sheet", `${sheet}`);
    kite.style.opacity = `${sheet}`;
    words.style.opacity = `${Math.max(UNSEEN, 1 - open / 0.2)}`;
    if (!fly) return;
    fly(flown);
    // The small print turns into the kite as it leaves the link, and back.
    const loose = Math.min(1, flown / 0.14);
    mark.style.opacity = `${1 - loose}`;
    kite.style.opacity = `${loose}`;
  };
  const run = (ms: number, frame: (t: number) => boolean, end: () => void) => {
    cancelAnimationFrame(id);
    for (const el of moved) el.style.willChange = "transform";
    const start = performance.now();
    const tick = (time: number) => {
      const t = Math.max(0, time - start);
      const more = frame(t / ms);
      look();
      if (more) id = requestAnimationFrame(tick);
      else end();
    };
    tick(start);
  };
  const rest = () => {
    clear();
    words.style.visibility = "hidden";
    svg.removeAttribute("data-lifting");
  };

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    open = flown = 1;
    look();
    rest();
    table.animate([{ opacity: UNSEEN }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
  } else {
    svg.setAttribute("data-lifting", "");
    run(
      OPEN,
      (t) => {
        open = settle(t);
        flown = settle((t * OPEN) / FLIGHT);
        return t * OPEN < FLIGHT;
      },
      rest,
    );
  }
  let back: number | null = null;
  // A pen that comes down while the kite is still flying finds the paper ready.
  const ready = () => {
    if (back !== null || (open === 1 && flown === 1)) return;
    cancelAnimationFrame(id);
    open = flown = 1;
    look();
    rest();
  };
  svg.addEventListener("pointerdown", ready, true);
  svg.addEventListener("keydown", ready, true);
  svg.addEventListener("settle", ready);

  return {
    close(done: () => void) {
      if (back !== null) return;
      const at = window.scrollY;
      const most = document.documentElement.scrollHeight - extra - innerHeight;
      // Back to where the page was, unless the visitor has scrolled since.
      back = Math.max(0, Math.min(most, Math.abs(at - went) < 2 ? came : at));
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
      lead = at - back;
      const was = { open, flown };
      if (!empty()) fly = null;
      else fly ??= flySail(svg, from);
      if (!fly) mark.style.opacity = "";
      words.style.visibility = "";
      svg.setAttribute("data-lifting", "");
      run(
        CLOSE,
        (t) => {
          const gone = settle(t);
          open = was.open * (1 - gone);
          flown = was.flown * (1 - gone);
          return t < 1;
        },
        done,
      );
    },
    /** The drawing is leaving the page: the rows are where they were without it. */
    leave() {
      cancelAnimationFrame(id);
      clear();
      const to = back ?? (Math.abs(window.scrollY - went) < 2 ? came : null);
      if (to !== null) window.scrollTo({ top: to, behavior: "instant" });
    },
  };
}
