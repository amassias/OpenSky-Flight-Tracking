import { expect, it } from "vitest";
import type { EmergencyFeedResponse, LiveAircraft, LiveFlightsResponse } from "../../shared/types";
import { currentEmergencies, withSnapshotEmergencies } from "./emergencySources";

const row = (icao24: string, squawk: string | null) => ({ icao24, squawk, callsign: icao24.toUpperCase(), latitude: 1, longitude: 2 }) as LiveAircraft;
const feed = (states: LiveAircraft[], time = 1000) => ({ success: true, time, count: states.length, states, provider: "adsb.lol", status: "fresh" }) as unknown as EmergencyFeedResponse;
const world = (states: LiveAircraft[], time = 990) => ({ success: true, time, time_iso: null, count: states.length, states }) as LiveFlightsResponse;

it("adds emergencies the live feed missed, from the worldwide snapshot", () => {
  const merged = withSnapshotEmergencies(feed([row("aaa111", "7700")]), world([row("bbb222", "7600"), row("ccc333", "1200")]), 1000);
  expect(merged?.states.map((state) => state.icao24)).toEqual(["aaa111", "bbb222"]);
});

it("keeps the live feed's row when both report the same aircraft", () => {
  const merged = withSnapshotEmergencies(feed([row("aaa111", "7700")]), world([row("aaa111", "7700")]), 1000);
  expect(merged?.states).toHaveLength(1);
});

it("ignores a snapshot older than fifteen minutes", () => {
  const merged = withSnapshotEmergencies(feed([]), world([row("bbb222", "7600")], 99), 1000);
  expect(merged?.states).toEqual([]);
});

it("still answers from the snapshot alone when the live feed failed", () => {
  const merged = withSnapshotEmergencies(undefined, world([row("bbb222", "7500")]), 1000);
  expect(merged?.states.map((state) => state.icao24)).toEqual(["bbb222"]);
  expect(merged?.time).toBe(990);
});

it("returns nothing when neither source has data", () => {
  expect(withSnapshotEmergencies(undefined, undefined, 1000)).toBeUndefined();
});

it("still lists the emergencies of a snapshot a few minutes old", () => {
  expect(withSnapshotEmergencies(feed([]), world([row("bbb222", "7600")], 600), 1000)?.states).toHaveLength(1);
});

it("lets the latest reading of an aircraft decide", () => {
  const at = (squawk: string | null, time_position: number) => ({ ...row("aaa111", squawk), time_position });
  expect(currentEmergencies([], [at("7700", 100), row("ccc333", "1200")])).toEqual([at("7700", 100)]);
  expect(currentEmergencies([at("7700", 100)], [at("1200", 200)])).toEqual([]);
  expect(currentEmergencies([at("7700", 200)], [at("1200", 100)])).toHaveLength(1);
  expect(currentEmergencies([at("7700", 100)], [at(null, 200)])).toHaveLength(1);
});

it("updates or clears a live alert only when the snapshot has a newer code", () => {
  const live = feed([{ ...row("aaa111", "7700"), time_position: 950 }]);
  const merged = (code: string | null, time_position = 980) =>
    withSnapshotEmergencies(live, world([{ ...row("aaa111", code), time_position }]), 1000);
  expect(merged("1200")).toMatchObject({ states: [], count: 0 });
  expect(merged("7600")?.states[0].squawk).toBe("7600");
  expect(merged(null)?.states).toEqual(live.states);
  expect(merged("1200", 940)?.states).toEqual(live.states);
});
