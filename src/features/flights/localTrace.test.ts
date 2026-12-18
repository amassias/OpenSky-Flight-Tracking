import { expect, it } from "vitest";
import type { LiveAircraft } from "../../shared/types";
import { addFix, localTrace } from "./localTrace";

const fix = (time: number, lat: number, alt = 1000) => ({ icao24: "abc123", callsign: "AF1", latitude: lat, longitude: 2, baro_altitude: alt, true_track: 90, on_ground: false, time_position: time }) as LiveAircraft;

it("keeps one point per position time and ignores fixes without a position", () => {
  let points = addFix([], fix(100, 48));
  points = addFix(points, fix(100, 48));
  points = addFix(points, fix(105, 48.01));
  points = addFix(points, { ...fix(110, 0), latitude: null } as unknown as LiveAircraft);
  expect(points.map((point) => point[0])).toEqual([100, 105]);
  expect(points[0]).toEqual([100, 48, 2, 1000, 90, false]);
});

it("needs two points to draw a trace", () => {
  expect(localTrace("abc123", "AF1", addFix([], fix(100, 48)))).toBeUndefined();
  const trace = localTrace("abc123", "AF1", addFix(addFix([], fix(100, 48)), fix(105, 48.01)));
  expect(trace?.track).toMatchObject({ icao24: "abc123", source: "this-browser", startTime: 100, endTime: 105 });
  expect(trace?.path_count).toBe(2);
});
