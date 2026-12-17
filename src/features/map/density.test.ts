import { describe, expect, it } from "vitest";
import { densityCellDegrees, densityZones } from "./density";

const at = (latitude: number, longitude: number, on_ground = false) => ({ latitude, longitude, on_ground });

describe("densityZones", () => {
  it("colours one zone per busy sector, weighted against the busiest one", () => {
    const hub = Array.from({ length: 10 }, () => at(49.2, 2.2));
    const zones = densityZones([...hub, at(45.1, 5.1), at(45.2, 5.2), at(45.3, 5.3)], 1).features;
    expect(zones.map(zone => zone.properties?.count)).toEqual([10, 3]);
    expect(zones.map(zone => zone.properties?.share)).toEqual([1, 0.3]);
    expect(zones[0].geometry.type).toBe("Polygon");
  });
  it("leaves isolated and parked aircraft out", () => {
    expect(densityZones([at(10, 10), at(10.1, 10.1), at(20, 20, true), at(20, 20, true), at(20, 20, true)], 1).features).toEqual([]);
  });
  it("uses finer sectors as the map zooms in", () => {
    expect(densityCellDegrees(2)).toBeGreaterThan(densityCellDegrees(6));
    expect(densityCellDegrees(20)).toBeGreaterThan(0);
  });
});
