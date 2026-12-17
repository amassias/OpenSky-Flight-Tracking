import { expect, it } from "vitest";
import type { Flight, LiveAircraft } from "../../shared/types";
import { withNewerFix } from "./flightTelemetry";

const row = { icao24: "abc123", callsign: "AFR1", baro_altitude: 1700, velocity: 140, time_position: 100 } as LiveAircraft;
const flight = { icao24: "abc123", callsign: "AFR1", data_source: "live-nearby", primary_time: 0, baro_altitude: 1600, time_position: 180 } as Flight;

it("shows one altitude on the map, the list and the panel: the newest one", () => {
  expect(withNewerFix(row, flight)).toMatchObject({ baro_altitude: 1600, velocity: 140, time_position: 180 });
});

it("leaves other aircraft and older fixes alone", () => {
  expect(withNewerFix(row, { ...flight, icao24: "def456" })).toBe(row);
  expect(withNewerFix(row, { ...flight, time_position: 50 })).toBe(row);
});
