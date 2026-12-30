import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import type { LiveAircraft } from "../../shared/types";
import type { WatchEvent } from "./watchEvents";
import { useWatchAlerts } from "./useWatchAlerts";

it("announces what changes, not what was already true when the page opened", () => {
  const events: WatchEvent[] = [];
  const saved = [{ icao24: "39abcd", label: "F-ABCD", addedAt: 0 }];
  const seen = (squawk: string) => [{ icao24: "39abcd", callsign: "AFR1", squawk, on_ground: false } as LiveAircraft];
  const { rerender } = renderHook(({ live }: { live: LiveAircraft[] | null }) => useWatchAlerts(saved, live, (event) => events.push(event)), { initialProps: { live: null as LiveAircraft[] | null } });
  rerender({ live: seen("7700") });
  expect(events).toEqual([]);
  rerender({ live: seen("1000") });
  rerender({ live: seen("7600") });
  expect(events.map(({ kind, detail }) => [kind, detail])).toEqual([["emergency", "7600"]]);
});
