import { describe, expect, it } from "vitest";
import { NO_FILTERS, activeFilterCount, filterAircraft, matchesFilters } from "./mapFilters";
import type { Flight } from "../../shared/types";

const flights = [
  { icao24: "a", callsign: "AFR1", airline_name: "Air France", aircraft_type: "A320", baro_altitude: 11_000, on_ground: false },
  { icao24: "b", callsign: "EZY2", airline_name: "easyJet", aircraft_type: "A319", baro_altitude: 1_500, on_ground: false },
  { icao24: "c", callsign: "RYR3", airline_name: "Ryanair", aircraft_type: "B738", baro_altitude: 0, on_ground: true },
  { icao24: "d", callsign: "NOALT", on_ground: false },
] as Flight[];

describe("map filters", () => {
  it("returns the same array when nothing is filtered", () => {
    expect(filterAircraft(flights, NO_FILTERS)).toBe(flights);
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
  });

  it("hides aircraft on the ground", () => {
    expect(filterAircraft(flights, { ...NO_FILTERS, hideGround: true }).map((f) => f.icao24)).toEqual(["a", "b", "d"]);
  });

  it("keeps an altitude window in feet and drops aircraft that report no altitude", () => {
    const high = filterAircraft(flights, { ...NO_FILTERS, minAltitudeFt: 30_000 });
    expect(high.map((f) => f.icao24)).toEqual(["a"]);
    const low = filterAircraft(flights, { ...NO_FILTERS, maxAltitudeFt: 10_000 });
    expect(low.map((f) => f.icao24)).toEqual(["b", "c"]);
  });

  it("matches every word against callsign, airline, registration and type", () => {
    expect(matchesFilters(flights[0], { ...NO_FILTERS, query: "air france a320" })).toBe(true);
    expect(matchesFilters(flights[0], { ...NO_FILTERS, query: "air france a319" })).toBe(false);
    expect(matchesFilters(flights[1], { ...NO_FILTERS, query: "easy" })).toBe(true);
  });

  it("combines airline and aircraft type without matching either against the callsign", () => {
    const filters = { ...NO_FILTERS, airline: "air france", aircraftType: "a32" };
    expect(filterAircraft(flights, filters).map(flight => flight.icao24)).toEqual(["a"]);
    expect(filterAircraft(flights, { ...filters, airline: "AFR1" })).toEqual([]);
    expect(filterAircraft(flights, { ...filters, aircraftType: "AFR1" })).toEqual([]);
  });

  it("never hides an aircraft that has declared an emergency", () => {
    const sos = { icao24: "e", callsign: "SOS1", squawk: "7700", on_ground: true } as Flight;
    expect(matchesFilters(sos, { ...NO_FILTERS, hideGround: true, minAltitudeFt: 30_000, query: "nothing" })).toBe(true);
  });

  it("counts each active control once", () => {
    expect(activeFilterCount({ hideGround: true, minAltitudeFt: 5_000, maxAltitudeFt: 20_000, query: " x " })).toBe(3);
  });
});

describe("flight numbers in the filter", () => {
  it("keeps the aircraft flying a ticket flight number", () => {
    const flights = [{ icao24: "a", callsign: "AFR1234" }, { icao24: "b", callsign: "BAW9" }] as Flight[];
    expect(filterAircraft(flights, { ...NO_FILTERS, query: "AF1234" }).map((flight) => flight.callsign)).toEqual(["AFR1234"]);
  });
});

describe("military filter", () => {
  const mixed = [
    { icao24: "a", callsign: "RCH1", military: true },
    { icao24: "b", callsign: "AFR1" },
    { icao24: "c", callsign: "SQK", squawk: "7700" },
  ] as Flight[];

  it("keeps flagged aircraft and never hides a declared emergency", () => {
    expect(filterAircraft(mixed, { ...NO_FILTERS, militaryOnly: true }).map((flight) => flight.icao24)).toEqual(["a", "c"]);
  });

  it("counts as an active filter", () => {
    expect(activeFilterCount({ ...NO_FILTERS, militaryOnly: true })).toBe(1);
  });
});

it("matches an operator group across local and world feed formats", () => {
  const group = { kind: "airline", key: "AFR", name: "Air France" } as const;
  expect(matchesFilters({ icao24: "abc123", callsign: "AFR23" }, { ...NO_FILTERS, group })).toBe(true);
  expect(matchesFilters({ icao24: "abc123", callsign: "AFR23", registration: "AF-R23" }, { ...NO_FILTERS, group })).toBe(false);
});

it("accepts several aircraft types separated by commas, and never a hex code", () => {
  const plane = (icao24: string, aircraft_type: string) => ({ icao24, callsign: "X", aircraft_type });
  const traffic = [plane("a", "A320"), plane("b", "A20N"), plane("a33f10", "B738")];
  const types = (aircraftType: string) => filterAircraft(traffic, { ...NO_FILTERS, aircraftType }).map((item) => item.aircraft_type);
  expect(types("A320, A20N")).toEqual(["A320", "A20N"]);
  expect(types("A33")).toEqual([]);
  expect(types(" , ")).toHaveLength(3);
});
