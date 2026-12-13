import { describe, expect, it } from "vitest";
import { flightSun, sunPosition, sunVerdict, zonedTimeToUtc } from "./sunSide";

const at = (iso: string) => Date.parse(iso);
const paris = { latitude: 48.99, longitude: 2.55 };
const vienna = { latitude: 48.11, longitude: 16.57 };
const london = { latitude: 51.47, longitude: -0.45 };
const algiers = { latitude: 36.69, longitude: 3.22 };
const athens = { latitude: 37.94, longitude: 23.94 };
const tokyo = { latitude: 35.55, longitude: 139.78 };
const honolulu = { latitude: 21.32, longitude: -157.92 };

describe("sunPosition", () => {
  it("puts the winter noon sun low in the south over Paris", () => {
    const sun = sunPosition(48.85, 2.35, at("2026-12-13T11:45:00Z"));
    expect(sun.azimuth).toBeGreaterThan(175);
    expect(sun.azimuth).toBeLessThan(185);
    expect(sun.elevation).toBeGreaterThan(16);
    expect(sun.elevation).toBeLessThan(20);
  });
});

describe("flightSun", () => {
  it("has the midday sun on the right going east and on the left going west", () => {
    const east = flightSun(paris, vienna, at("2026-12-13T10:30:00Z"));
    expect(east.right).toBeGreaterThan(0.9);
    expect(sunVerdict(east)).toEqual({ kind: "side", side: "right", percent: 100 });
    const west = flightSun(vienna, paris, at("2026-12-13T10:30:00Z"));
    expect(west.left).toBeGreaterThan(0.9);
  });

  it("reports a night flight", () => {
    const night = flightSun(paris, athens, at("2026-12-13T21:00:00Z"));
    expect(night.daylight).toBe(0);
    expect(sunVerdict(night)).toEqual({ kind: "night" });
    expect(night.events).toEqual([]);
  });

  it("says which side the sunset is on", () => {
    const south = flightSun(london, algiers, at("2026-12-13T15:00:00Z"));
    expect(south.events).toEqual([expect.objectContaining({ type: "sunset", side: "right" })]);
  });

  it("follows the short way across the date line", () => {
    const pacific = flightSun(tokyo, honolulu, at("2026-12-13T01:00:00Z"));
    expect(pacific.durationMs / 3_600_000).toBeGreaterThan(7);
    expect(pacific.durationMs / 3_600_000).toBeLessThan(9);
    expect(pacific.right).toBeGreaterThan(0.5);
    expect(pacific.left).toBeLessThan(0.05);
  });
});

describe("zonedTimeToUtc", () => {
  it("reads a local departure time in the airport's zone, summer and winter", () => {
    expect(zonedTimeToUtc("2026-12-20T08:30", "Europe/Paris")).toBe(at("2026-12-20T07:30:00Z"));
    expect(zonedTimeToUtc("2026-07-20T08:30", "Europe/Paris")).toBe(at("2026-07-20T06:30:00Z"));
    expect(zonedTimeToUtc("2026-12-20T08:30", "Asia/Tokyo")).toBe(at("2026-12-19T23:30:00Z"));
  });

  it("falls back to UTC and rejects an unreadable time", () => {
    expect(zonedTimeToUtc("2026-12-20T08:30")).toBe(at("2026-12-20T08:30:00Z"));
    expect(zonedTimeToUtc("")).toBeNull();
  });
});
