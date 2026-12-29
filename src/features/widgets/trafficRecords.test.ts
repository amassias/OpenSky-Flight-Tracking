import { describe, expect, it } from "vitest";
import type { LiveAircraft } from "../../shared/types";
import { trafficRecords } from "./trafficRecords";

const aircraft = (icao24: string, patch: Partial<LiveAircraft>) => ({ icao24, callsign: icao24, primary_time: 0, on_ground: false, ...patch }) as LiveAircraft;

describe("trafficRecords", () => {
  it("counts the traffic and finds the highest and fastest aircraft", () => {
    const result = trafficRecords([
      aircraft("a", { baro_altitude: 9000, velocity: 250 }),
      aircraft("b", { baro_altitude: null, geo_altitude: 12000, velocity: 200 }),
      aircraft("c", { on_ground: true, velocity: 400, baro_altitude: 20000 }),
    ]);
    expect(result).toMatchObject({ airborne: 2, ground: 1, highest: { icao24: "b" }, fastest: { icao24: "a" } });
  });
  it("ignores an altitude no aircraft in this feed can reach", () => {
    expect(trafficRecords([aircraft("a", { baro_altitude: 20421 }), aircraft("b", { baro_altitude: 12000 })]).highest).toMatchObject({ icao24: "b" });
  });
  it("ignores a speed no airliner can reach", () => {
    expect(trafficRecords([aircraft("a", { velocity: 700 }), aircraft("b", { velocity: 250 })]).fastest).toMatchObject({ icao24: "b" });
  });
  it("names no record without a reported value", () => {
    expect(trafficRecords([aircraft("a", {})])).toEqual({ airborne: 1, ground: 0, highest: null, fastest: null });
  });
});
