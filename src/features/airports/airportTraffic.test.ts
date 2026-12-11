import { describe, expect, it } from "vitest";
import type { Flight, LiveAircraft, Runway } from "../../shared/types";
import { headingDifference, hourlyCounts, observedRunways } from "./airportTraffic";

const at = (iso: string) => ({ primary_time: Date.parse(iso) / 1000 }) as Flight;

describe("hourlyCounts", () => {
  it("buckets flights by hour in the airport's time zone", () => {
    const flights = [at("2026-12-11T10:05:00Z"), at("2026-12-11T10:55:00Z"), at("2026-12-11T23:30:00Z"), { primary_time: null } as Flight];
    const utc = hourlyCounts(flights);
    expect(utc[10]).toBe(2);
    expect(utc[23]).toBe(1);
    const paris = hourlyCounts(flights, "Europe/Paris");
    expect(paris[11]).toBe(2);
    expect(paris[0]).toBe(1);
    expect(paris.reduce((sum, value) => sum + value, 0)).toBe(3);
  });

  it("falls back to UTC for an unknown zone", () => {
    expect(hourlyCounts([at("2026-12-11T10:05:00Z")], "Not/AZone")[10]).toBe(1);
  });
});

describe("headingDifference", () => {
  it("wraps around north", () => {
    expect(headingDifference(355, 5)).toBe(10);
    expect(headingDifference(90, 270)).toBe(180);
  });
});

describe("observedRunways", () => {
  const runways = [{ ends: [{ ident: "27L", heading: 270 }, { ident: "09R", heading: 90 }], length_ft: 10000, width_ft: 150, surface: "ASP", lighted: true }] as Runway[];
  const airport = { latitude: 49, longitude: 2 };
  const plane = (patch: Partial<LiveAircraft>) => ({ latitude: 49.02, longitude: 2.1, true_track: 268, baro_altitude: 300, on_ground: false, velocity: 70, ...patch }) as LiveAircraft;

  it("counts low aircraft lined up with a runway end", () => {
    expect(observedRunways(runways, [plane({}), plane({ true_track: 272 }), plane({ true_track: 92 })], airport)).toEqual([{ ident: "27L", aircraft: 2 }, { ident: "09R", aircraft: 1 }]);
  });

  it("ignores high, distant, crossing and slow-taxiing aircraft", () => {
    const others = [plane({ baro_altitude: 9000 }), plane({ longitude: 3 }), plane({ true_track: 180 }), plane({ on_ground: true, velocity: 5 })];
    expect(observedRunways(runways, others, airport)).toEqual([]);
  });

  it("counts a fast ground roll and needs airport coordinates", () => {
    expect(observedRunways(runways, [plane({ on_ground: true, baro_altitude: 0, velocity: 60, longitude: 2.01 })], airport)).toEqual([{ ident: "27L", aircraft: 1 }]);
    expect(observedRunways(runways, [plane({})], { latitude: null, longitude: null })).toEqual([]);
  });
});
