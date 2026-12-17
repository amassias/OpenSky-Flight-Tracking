import { describe, expect, it } from "vitest";
import type { Flight } from "../../shared/types";
import { viewStats } from "./viewStats";

const f = (patch: Partial<Flight>) => ({ icao24: "x", ...patch }) as Flight;

describe("viewStats", () => {
  it("counts states, averages airborne altitude and ranks known operators and types", () => {
    const stats = viewStats([
      f({ on_ground: false, baro_altitude: 10000, airline_name: "Air France", aircraft_type: "A320" }),
      f({ on_ground: false, baro_altitude: 12000, airline_name: "Air France", aircraft_type: "A320" }),
      f({ on_ground: false, geo_altitude: 5000, airline_name: "easyJet", aircraft_type: "A319" }),
      f({ on_ground: true, baro_altitude: 0 }),
      f({ on_ground: null }),
    ]);
    expect(stats).toMatchObject({ total: 5, airborne: 3, onGround: 1 });
    expect(stats.meanAltitude).toBeCloseTo(9000);
    expect(stats.airlines[0]).toEqual({ name: "Air France", key: "AIR FRANCE", count: 2 });
    expect(stats.types.map((type) => type.name)).toEqual(["A320", "A319"]);
  });

  it("returns an empty summary without inventing an altitude", () => {
    expect(viewStats([])).toEqual({ total: 0, airborne: 0, onGround: 0, meanAltitude: null, airlines: [], types: [] });
  });
});

it("groups operator variants by their ICAO code when available", () => {
  const flights = [
    { icao24: "one", airline_code: "AFR", airline_name: "Air France" },
    { icao24: "two", airline_code: "afr", airline_name: "AIR FRANCE" },
  ] as Flight[];
  expect(viewStats(flights).airlines).toEqual([{ name: "Air France", key: "AFR", count: 2 }]);
});

it("joins catalogued global callsigns to the operator from the local feed", () => {
  const flights = [
    f({ callsign: "AFR12" }),
    f({ callsign: "AFR34", airline_code: "AFR", airline_name: "Air France" }),
    f({ callsign: "AFR56", registration: "AF-R56" }),
    f({ callsign: "ZZZ12" }),
    f({ callsign: "AFR78", military: true }),
  ];
  expect(viewStats(flights).airlines).toEqual([{ name: "Air France", key: "AFR", count: 2 }]);
});
