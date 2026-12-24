/**
 * To the top of the page, at once. Safari on a phone with a notch takes no
 * such request while the page stands less than the notch's height down: it
 * would stay there, its title under the bar. One point down it does take.
 */
export const toTop = () => {
  const safari = "GestureEvent" in window && navigator.maxTouchPoints > 1;
  window.scrollTo({ top: safari ? 1 : 0, behavior: "instant" });
};
