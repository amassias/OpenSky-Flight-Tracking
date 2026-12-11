import type { LiveAircraft } from "../../shared/types";
import type { WatchEntry } from "./watchlist";

export type WatchEventKind = "in-view" | "takeoff" | "landing" | "emergency";

export interface WatchEvent {
  icao24: string;
  label: string;
  kind: WatchEventKind;
  /** Squawk code for an emergency. */
  detail?: string;
}

interface Seen { onGround: boolean | null; squawk: string | null }

/** What the last snapshot said about each watched aircraft, plus when it last announced itself. */
export interface WatchMemory {
  seen: Map<string, Seen>;
  announcedInView: Map<string, number>;
}

export const EMERGENCY_SQUAWKS = new Set(["7500", "7600", "7700"]);
/** Panning in and out of view must not repeat the same "in view" message. */
export const IN_VIEW_COOLDOWN_SECONDS = 10 * 60;

export const emptyWatchMemory = (): WatchMemory => ({ seen: new Map(), announcedInView: new Map() });

/**
 * Compares a live snapshot with the previous one for the watched aircraft only. The first
 * snapshot after loading (`primed` false) only records state: nothing is announced for what
 * was already true. Aircraft outside the current view are unknown, never assumed on the ground.
 */
export function detectWatchEvents(
  memory: WatchMemory,
  primed: boolean,
  watched: readonly WatchEntry[],
  live: readonly LiveAircraft[],
  nowSeconds: number,
): { events: WatchEvent[]; memory: WatchMemory } {
  const byHex = new Map(live.map((aircraft) => [aircraft.icao24.toLowerCase(), aircraft]));
  const next: WatchMemory = { seen: new Map(), announcedInView: new Map(memory.announcedInView) };
  const events: WatchEvent[] = [];

  for (const entry of watched) {
    const aircraft = byHex.get(entry.icao24);
    if (!aircraft) continue;
    const squawk = aircraft.squawk ?? null;
    const onGround = aircraft.on_ground ?? null;
    next.seen.set(entry.icao24, { onGround, squawk });
    if (!primed) continue;

    const before = memory.seen.get(entry.icao24);
    const emergent = squawk != null && EMERGENCY_SQUAWKS.has(squawk);
    if (!before) {
      if (emergent) events.push({ icao24: entry.icao24, label: entry.label, kind: "emergency", detail: squawk });
      else {
        const last = memory.announcedInView.get(entry.icao24);
        if (last == null || nowSeconds - last >= IN_VIEW_COOLDOWN_SECONDS) {
          events.push({ icao24: entry.icao24, label: entry.label, kind: "in-view" });
          next.announcedInView.set(entry.icao24, nowSeconds);
        }
      }
      continue;
    }
    if (emergent && before.squawk !== squawk) events.push({ icao24: entry.icao24, label: entry.label, kind: "emergency", detail: squawk });
    else if (before.onGround === true && onGround === false) events.push({ icao24: entry.icao24, label: entry.label, kind: "takeoff" });
    else if (before.onGround === false && onGround === true) events.push({ icao24: entry.icao24, label: entry.label, kind: "landing" });
  }
  return { events, memory: next };
}
