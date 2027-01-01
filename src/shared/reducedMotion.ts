/** True when this browser can play an element animation and the visitor has not asked for less motion. */
export function canAnimate(): boolean {
  return typeof Element !== "undefined" && "animate" in Element.prototype
    && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
