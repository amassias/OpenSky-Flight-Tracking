import { useLayoutEffect, useRef, type RefObject } from "react";
import { canAnimate } from "../reducedMotion";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Only the rows a visitor can see are worth moving. */
const MAX_ROWS = 16;
const MAX_TRAVEL = 140;

export type RowMove = { kind: "slide"; from: number } | { kind: "appear"; delay: number } | null;

/** How each row of a list reaches its place, from where the rows were before. */
export function rowMoves(before: ReadonlyMap<string, number>, rows: ReadonlyArray<{ id: string; top: number }>): RowMove[] {
  const kept = rows.filter(row => before.has(row.id)).length;
  // Another list altogether (first fill, another place, another tab): it arrives as a cascade.
  if (kept * 2 < rows.length) return rows.map((_, index) => ({ kind: "appear", delay: index * 22 }));
  return rows.map(({ id, top }) => {
    const previous = before.get(id);
    if (previous === undefined) return { kind: "appear", delay: 0 };
    const travel = previous - top;
    return Math.abs(travel) < 1 ? null : { kind: "slide", from: Math.max(-MAX_TRAVEL, Math.min(MAX_TRAVEL, travel)) };
  });
}

/**
 * Slides the visible rows of a list to their new place when its order changes.
 * `ids` names the rows in the order `selector` finds them.
 */
export function useListMotion(container: RefObject<HTMLElement | null>, selector: string, ids: readonly string[]) {
  const places = useRef<Map<string, number>>(new Map());
  const order = ids.join("|");
  useLayoutEffect(() => {
    const root = container.current;
    if (!root || !canAnimate()) return;
    const box = root.getBoundingClientRect();
    const bottom = Math.min(box.bottom, window.innerHeight);
    const all = [...root.querySelectorAll<HTMLElement>(selector)];
    const visible: Array<{ id: string; top: number; element: HTMLElement }> = [];
    const next = new Map<string, number>();
    for (const [index, element] of all.entries()) {
      if (ids[index] === undefined) break;
      const row = element.getBoundingClientRect();
      // Measured in the list, so a scroll between two refreshes is not a move.
      const top = row.top - box.top + root.scrollTop;
      next.set(ids[index], top);
      if (row.top > bottom) break;
      if (row.bottom > box.top && visible.length < MAX_ROWS) visible.push({ id: ids[index], top, element });
    }
    const moves = rowMoves(places.current, visible);
    places.current = next;
    moves.forEach((move, index) => {
      if (!move) return;
      const keyframes = move.kind === "slide"
        ? [{ transform: `translateY(${move.from}px)` }, { transform: "none" }]
        : [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }];
      visible[index].element.animate(keyframes, { duration: move.kind === "slide" ? 340 : 260, delay: move.kind === "appear" ? move.delay : 0, easing: EASE, fill: "backwards" });
    });
    // `order` stands for `ids`, whose identity changes at every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [container, order, selector]);
}
