import { useEffect } from "react";
import type { MapHandle } from "./mapHandle";
import { sharedTooltip } from "./mapTooltip";

/** A tooltip owned by the map, shown above a DOM marker while it is hovered or focused. */
export function useMarkerTooltip(html: string | null, elementRef: { current: HTMLElement | null }, handle: MapHandle) {
  useEffect(() => {
    const element = elementRef.current;
    if (!element || !html) return;
    const tooltip = sharedTooltip(handle.map.getContainer());
    const show = () => tooltip.showAbove(html, element);
    const hide = () => tooltip.hide();
    element.addEventListener("mouseenter", show);
    element.addEventListener("focus", show);
    element.addEventListener("mouseleave", hide);
    element.addEventListener("blur", hide);
    return () => {
      element.removeEventListener("mouseenter", show);
      element.removeEventListener("focus", show);
      element.removeEventListener("mouseleave", hide);
      element.removeEventListener("blur", hide);
      tooltip.hide();
    };
  }, [html, elementRef, handle]);
}
