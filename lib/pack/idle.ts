/**
 * Yield to the browser between heavy canvas draws: at most one a frame, and
 * only once that frame is on screen. Where there is no requestIdleCallback
 * (Safari, so every iPhone) the draws used to run back to back on a zero
 * timeout, the whole stage in one burst as the pack landed. The timeout
 * keeps a tab that stopped drawing frames from waiting for ever.
 */
export const idle = () =>
  new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(() => {
      if ("requestIdleCallback" in window)
        (window as Window).requestIdleCallback(finish, { timeout: 120 });
      else setTimeout(finish, 0);
    });
    setTimeout(finish, 400);
  });

/** Pixels read or laid at a time: a tenth of a card's back. */
const STRIP = 150_000;
/** How many rows of a picture that is. */
export const stripRows = (width: number, height: number) =>
  Math.min(height, Math.max(16, Math.floor(STRIP / width)));

/** A picture read out of its file ahead, where the browser can: drawing it then costs next to nothing. */
export const unpacked = async (img: HTMLImageElement): Promise<HTMLImageElement | ImageBitmap> =>
  "createImageBitmap" in window ? createImageBitmap(img).catch(() => img) : img;

/**
 * The same from the file itself, which is in the cache by now: given the
 * image, Chrome reads a large one again on the page's own thread. Only for a
 * picture nothing on the page shows: the file takes the image's place in
 * Chrome's memory, and the next `<img>` of it would come a frame late.
 */
export async function unpackedFile(img: HTMLImageElement): Promise<HTMLImageElement | ImageBitmap> {
  if (!("createImageBitmap" in window)) return img;
  try {
    const file = await fetch(img.currentSrc || img.src, { cache: "force-cache" });
    if (!file.ok) throw new Error(file.statusText);
    return await createImageBitmap(await file.blob());
  } catch {
    return unpacked(img);
  }
}

/** What a run of draws may take of one frame while somebody waits for all of them. */
const RUN_MS = 12;

/**
 * The rest between two draws. In a `hurry` (the visitor is waiting for the
 * last of them, and nothing on the page is moving that they could hold up)
 * there is none until a frame's worth is done, instead of a frame for each.
 */
export function rests(hurry: boolean): () => Promise<void> {
  if (!hurry) return idle;
  let since = performance.now();
  return async () => {
    if (performance.now() - since < RUN_MS) return;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 0));
      setTimeout(resolve, 100);
    });
    since = performance.now();
  };
}
