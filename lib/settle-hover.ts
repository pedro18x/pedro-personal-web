/** The mouse has come to rest this long, in ms. */
const RESTS = 70;

/**
 * Chrome on a Mac stops for 20 to 40 ms, once, the first time a page changes
 * under a mouse that rests on it: with the press that opens the pack, that is
 * the first frames of its opening. A change nobody sees, as the mouse first
 * comes to rest, has it done by then.
 */
export function settleHover(done: () => void) {
  let timer = 0;
  const change = () => {
    stop();
    done();
    const speck = document.createElement("div");
    speck.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px";
    document.body.append(speck);
    setTimeout(() => speck.remove(), 60);
  };
  const moved = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    clearTimeout(timer);
    timer = window.setTimeout(change, RESTS);
  };
  function stop() {
    clearTimeout(timer);
    removeEventListener("pointermove", moved);
  }
  addEventListener("pointermove", moved, { passive: true });
  return stop;
}
