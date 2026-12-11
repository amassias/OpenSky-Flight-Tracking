import { describe, expect, it } from "vitest";
import type { LiveAircraft } from "../../shared/types";
import { IN_VIEW_COOLDOWN_SECONDS, detectWatchEvents, emptyWatchMemory } from "./watchEvents";

const watched = [{ icao24: "abc123", label: "AFR1" }];
const plane = (patch: Partial<LiveAircraft>) => ({ icao24: "ABC123", on_ground: false, squawk: "1000", ...patch }) as LiveAircraft;

describe("detectWatchEvents", () => {
  it("announces nothing on the first snapshot, only records it", () => {
    const first = detectWatchEvents(emptyWatchMemory(), false, watched, [plane({ squawk: "7700" })], 0);
    expect(first.events).toEqual([]);
    expect(first.memory.seen.get("abc123")).toEqual({ onGround: false, squawk: "7700" });
  });

  it("reports take-off, landing and a new emergency squawk, once each", () => {
    let result = detectWatchEvents(emptyWatchMemory(), false, watched, [plane({ on_ground: true })], 0);
    result = detectWatchEvents(result.memory, true, watched, [plane({ on_ground: false })], 10);
    expect(result.events.map((event) => event.kind)).toEqual(["takeoff"]);
    result = detectWatchEvents(result.memory, true, watched, [plane({ on_ground: false })], 20);
    expect(result.events).toEqual([]);
    result = detectWatchEvents(result.memory, true, watched, [plane({ squawk: "7600" })], 30);
    expect(result.events).toEqual([{ icao24: "abc123", label: "AFR1", kind: "emergency", detail: "7600" }]);
    result = detectWatchEvents(result.memory, true, watched, [plane({ on_ground: true, squawk: "7600" })], 40);
    expect(result.events.map((event) => event.kind)).toEqual(["landing"]);
  });

  it("does not infer a landing from an unknown ground state or from leaving the view", () => {
    let result = detectWatchEvents(emptyWatchMemory(), false, watched, [plane({})], 0);
    result = detectWatchEvents(result.memory, true, watched, [], 10);
    expect(result.events).toEqual([]);
    result = detectWatchEvents(result.memory, true, watched, [plane({ on_ground: undefined })], 20);
    expect(result.events.map((event) => event.kind)).toEqual(["in-view"]);
  });

  it("repeats an in-view message only after the cooldown", () => {
    let result = detectWatchEvents(emptyWatchMemory(), false, watched, [plane({})], 0);
    result = detectWatchEvents(result.memory, true, watched, [], 10);
    result = detectWatchEvents(result.memory, true, watched, [plane({})], 20);
    expect(result.events.map((event) => event.kind)).toEqual(["in-view"]);
    result = detectWatchEvents(result.memory, true, watched, [], 30);
    result = detectWatchEvents(result.memory, true, watched, [plane({})], 40);
    expect(result.events).toEqual([]);
    result = detectWatchEvents(result.memory, true, watched, [], 50);
    result = detectWatchEvents(result.memory, true, watched, [plane({})], 20 + IN_VIEW_COOLDOWN_SECONDS);
    expect(result.events.map((event) => event.kind)).toEqual(["in-view"]);
  });
});
