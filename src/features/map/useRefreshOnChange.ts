import { useEffect, useRef } from "react";

/** A new tab or filter asks for fresh positions; typing in a filter asks once. */
export function useRefreshOnChange(view: string, refresh: () => void) {
  const last = useRef(view);
  useEffect(() => {
    if (last.current === view) return;
    const timer = window.setTimeout(() => { last.current = view; refresh(); }, 400);
    return () => window.clearTimeout(timer);
  }, [view, refresh]);
}
