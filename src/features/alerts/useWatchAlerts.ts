import { useEffect, useRef } from "react";
import type { LiveAircraft } from "../../shared/types";
import { detectWatchEvents, emptyWatchMemory, type WatchEvent, type WatchMemory } from "./watchEvents";
import type { WatchEntry } from "./watchlist";

/**
 * Watches the live snapshot for events on saved aircraft and reports each one. It only
 * sees aircraft inside the current map view, and only while this page is open. `live` is null
 * until the first snapshot: an empty sky would make the first real one look like news.
 */
export function useWatchAlerts(watchlist: readonly WatchEntry[], live: readonly LiveAircraft[] | null, onEvent: (event: WatchEvent) => void) {
  const memory = useRef<WatchMemory>(emptyWatchMemory());
  const primed = useRef(false);
  const handler = useRef(onEvent);
  handler.current = onEvent;

  // A newly saved aircraft would announce itself at once: record the next snapshot silently instead.
  const signature = watchlist.map((entry) => entry.icao24).join(",");
  useEffect(() => { primed.current = false; }, [signature]);

  useEffect(() => {
    if (!live) return;
    if (!watchlist.length) { memory.current = emptyWatchMemory(); primed.current = false; return; }
    const result = detectWatchEvents(memory.current, primed.current, watchlist, live, Date.now() / 1000);
    memory.current = result.memory;
    primed.current = true;
    for (const event of result.events) handler.current(event);
  }, [live, watchlist]);
}
