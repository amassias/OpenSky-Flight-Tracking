import { describe, expect, it } from "vitest";
import { nearestAirports, visibleAirports } from "./airportMap";
import type { Airport } from "../../shared/types";

const airport = (icao: string, latitude: number | null, longitude: number | null): Airport => ({ icao, iata: icao, name: icao, display_name: icao, country: "", region: "", latitude, longitude });
describe("airport exploration", () => {
  const typed = (icao: string, airport_type: string, longitude = 0) => ({ ...airport(icao, 0, longitude), airport_type, scheduled_service: true });
  const at = (airports: Airport[], zoom: number, pinned: string[] = []) =>
    visibleAirports(airports, zoom, (item) => ({ x: item.longitude! * 100, y: 0 }), new Set(pinned)).map((item) => item.icao);

  it("drops small, then medium, then large airports as the view widens", () => {
    const airports = [typed("S", "small_airport", 0), typed("M", "medium_airport", 2), typed("L", "large_airport", 4)];
    expect(at(airports, 11)).toEqual(["L", "M", "S"]);
    expect(at(airports, 8)).toEqual(["L", "M"]);
    expect(at(airports, 6.5)).toEqual(["L"]);
    expect(at(airports, 5)).toEqual([]);
  });
  it("keeps the larger of two airports that would overlap", () => {
    expect(at([typed("M", "medium_airport", 0), typed("L", "large_airport", 0.1)], 11)).toEqual(["L"]);
  });
  it("always shows the open airport", () => {
    expect(at([typed("S", "small_airport", 0), typed("L", "large_airport", 0.1)], 4, ["S"])).toEqual(["S"]);
  });
  it("sorts nearest airports by great-circle distance across the date line", () => {
    const airports = [airport("FAR", 0, 170), airport("NEAR", 0, -179.9), airport("MISSING", null, null)];
    const closest = nearestAirports(airports, [0, 179.9], 1);
    expect(closest[0].airport.icao).toBe("NEAR");
    expect(closest[0].distance).toBeCloseTo(22.24, 1);
  });
});
