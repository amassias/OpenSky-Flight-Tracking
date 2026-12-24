import { useEffect, useRef, useState } from "react";

export interface CurrentData<T> {
  /** Last answer that is still current; null before the first one and once it is too old. */
  data: T | null;
  /** loading: nothing yet. ok: answered. error: the last request failed. */
  state: "loading" | "ok" | "error";
}

/**
 * Fetches while `load` is given, then again every `refreshMs` and when the page comes back into view.
 * A failed refresh keeps the last answer, but only for as long as `isCurrent` accepts it.
 * `load` and `isCurrent` must be stable; a new `load` starts over.
 */
export function useCurrentData<T>(load: ((signal: AbortSignal) => Promise<T>) | null, refreshMs: number, isCurrent: (data: T, nowSeconds: number) => boolean): CurrentData<T> {
  const [result, setResult] = useState<CurrentData<T>>({ data: null, state: "loading" });
  const current = useRef(isCurrent);
  current.current = isCurrent;

  useEffect(() => {
    setResult({ data: null, state: "loading" });
    if (!load) return;
    let controller: AbortController | null = null;
    let last = 0;
    const valid = (data: T | null) => data !== null && current.current(data, Date.now() / 1000);

    const refresh = async () => {
      if (controller) return;
      const request = controller = new AbortController();
      last = Date.now();
      try {
        const data = await load(request.signal);
        if (request.signal.aborted) return;
        setResult(valid(data) ? { data, state: "ok" } : { data: null, state: "error" });
      } catch {
        if (request.signal.aborted) return;
        setResult((previous) => ({ data: valid(previous.data) ? previous.data : null, state: "error" }));
      } finally {
        if (controller === request) controller = null;
      }
    };
    const tick = () => {
      // Between two refreshes, and while the page was hidden, the answer keeps ageing.
      setResult((previous) => previous.data !== null && !valid(previous.data) ? { data: null, state: previous.state === "ok" ? "loading" : "error" } : previous);
      if (!document.hidden && Date.now() - last >= refreshMs) void refresh();
    };
    void refresh();
    const timer = window.setInterval(tick, Math.min(refreshMs, 30_000));
    document.addEventListener("visibilitychange", tick);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load, refreshMs]);

  return result;
}
