import { keepArt } from "@/lib/pack/art-home";
import { boxToQuad, PAGE_PICTURE } from "@/lib/pack/page-picture";
import type { DetailRoute } from "@/lib/pack/routes";

/**
 * The page's own picture, while any of it is in the window: scrolled away, there
 * is nothing for the eye to follow. `home`: on its way back to its card it comes
 * all the same (headerBox).
 */
export function headerPicture(home = false): HTMLImageElement | null {
  const header = document.querySelector<HTMLImageElement>(".pack-page .paper-view img");
  if (!header?.complete || !header.naturalWidth) return null;
  const { width, bottom } = header.getBoundingClientRect();
  return width && (home || bottom > 0) ? header : null;
}

/** Where it is. Read past, it waits right above the window, and comes back in from there. */
export function headerBox(header: HTMLImageElement): DOMRect {
  const box = header.getBoundingClientRect();
  return box.bottom > 0 ? box : new DOMRect(box.x, -box.height, box.width, box.height);
}

/**
 * The way back is a page load: the next page takes the picture home from where
 * it is now (lib/pack/art-home.ts). It is left out of the browser's picture of
 * this page, which goes without it.
 */
export function giveArt(route: DetailRoute) {
  const header = headerPicture(true);
  if (!header || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const { left, top, width } = headerBox(header);
  keepArt({ route, src: header.currentSrc || header.src, left, top, width });
  header.style.setProperty("view-transition-name", "page-art");
  const back = () => header.style.removeProperty("view-transition-name");
  window.addEventListener("pageshow", back, { once: true });
}

/** CSS px per picture px it is drawn at on its way: about the size it has on the card, so it is never enlarged from a small layer. */
export const pictureUnit = (width: number, route: DetailRoute) =>
  Math.min(3, Math.max(1, (width / PAGE_PICTURE[route].width) * 2));

/** The header's picture as ink on the page, in the header's own place (.page-stain). */
function printStain(layer: HTMLElement, header: HTMLImageElement, route: DetailRoute) {
  const { left, top, right, bottom, width } = headerBox(header);
  const picture = PAGE_PICTURE[route];
  const unit = pictureUnit(width, route);
  const w = picture.width * unit;
  const h = picture.height * unit;
  const stain = document.createElement("div");
  stain.className = "page-picture page-stain";
  const image = new Image();
  image.alt = "";
  image.decoding = "sync";
  image.src = header.currentSrc || header.src;
  for (const box of [stain, image])
    Object.assign(box.style, { left: "0px", top: "0px", width: `${w}px`, height: `${h}px` });
  stain.style.transform = boxToQuad(w, h, [left, top, right, top, right, bottom, left, bottom]);
  stain.append(image);
  layer.before(stain);
  return stain;
}

/** A trip sets off within a few frames of the page letting go, or not at all (ms). */
const HOLD_FOR = 120;

let held: {
  stain: HTMLDivElement;
  header: HTMLImageElement;
  late: ReturnType<typeof setTimeout>;
  drop: () => void;
} | null = null;

/**
 * A page that is left fades from the press on, and its picture is on its way
 * a frame or two later. In between it is held outside the paper in the same
 * place: left in there it went pale with the page, and then came back.
 */
export function holdPicture(layer: HTMLElement | null, route: DetailRoute) {
  const header = layer && headerPicture();
  if (!header) return;
  held?.drop();
  const stain = printStain(layer, header, route);
  stain.style.opacity = "1";
  header.style.visibility = "hidden";
  // The other page's picture is still being drawn over: what stands there goes
  // along, and fades off the one under it on the way.
  const drawn = document.querySelector<HTMLElement>(".page-ghost .paper-view :is(img, canvas)");
  if (drawn) {
    Object.assign(drawn.style, { inset: "0", width: "100%", height: "100%" });
    stain.append(drawn);
    drawn.animate({ opacity: 0 }, { duration: 160, fill: "forwards" }).onfinish = () =>
      drawn.remove();
  }
  const drop = () => {
    clearTimeout(late);
    held = null;
    stain.remove();
    header.style.visibility = "";
  };
  // Nothing came for it: it goes as the page went.
  const late = setTimeout(() => {
    held = null;
    stain.animate({ opacity: 0 }, { duration: 110, fill: "forwards" }).onfinish = drop;
  }, HOLD_FOR);
  held = { stain, header, late, drop };
}

/** The picture's ink for its trip: the one the page let go of, or a new one, not shown yet. */
export function takeStain(layer: HTMLElement, header: HTMLImageElement, route: DetailRoute) {
  if (held?.header === header && held.stain.isConnected) {
    const { stain, late } = held;
    clearTimeout(late);
    held = null;
    return stain;
  }
  held?.drop();
  return printStain(layer, header, route);
}
