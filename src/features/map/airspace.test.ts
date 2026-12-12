import { describe, expect, it } from "vitest";
import { airspaceClass, airspaceRequestUrl, describeAirspace, normalizeAirspace, overlapsUnitedStates, snapBounds } from "./airspace";

describe("airspace", () => {
  it("only asks for the United States", () => {
    expect(overlapsUnitedStates({ west: -74, south: 40, east: -73, north: 41 })).toBe(true);
    expect(overlapsUnitedStates({ west: 2, south: 48, east: 3, north: 49 })).toBe(false);
    expect(overlapsUnitedStates({ west: -158, south: 20, east: -157, north: 21 })).toBe(true);
  });

  it("snaps the view to a one degree grid", () => {
    expect(snapBounds({ west: -73.4, south: 40.2, east: -72.1, north: 40.9 })).toEqual({ west: -74, south: 40, east: -72, north: 41 });
  });

  it("builds an envelope query with a zoom-dependent simplification", () => {
    const url = new URL(airspaceRequestUrl({ west: -74, south: 40, east: -73, north: 41 }, 7));
    expect(url.searchParams.get("geometry")).toBe("-74,40,-73,41");
    expect(url.searchParams.get("f")).toBe("geojson");
    expect(Number(airspaceRequestUrl({ west: 0, south: 0, east: 1, north: 1 }, 6).match(/maxAllowableOffset=([\d.]+)/)?.[1])).toBeGreaterThan(Number(url.searchParams.get("maxAllowableOffset")));
  });

  it("classifies by class first, then by the Mode C label", () => {
    expect(airspaceClass({ CLASS: "b" })).toBe("B");
    expect(airspaceClass({ CLASS: null, NAME: "JOHN F KENNEDY INTERNATIONAL MODE C" })).toBe("MODE_C");
    expect(airspaceClass({})).toBe("OTHER");
  });

  it("describes name, class and limits", () => {
    expect(describeAirspace({ NAME: "NEWARK CLASS B", CLASS: "B", LOWER_VAL: 0, LOWER_UOM: "FT", UPPER_VAL: 10000, UPPER_UOM: "FT" }))
      .toEqual({ title: "NEWARK CLASS B", detail: "Class B · surface to 10,000 ft" });
  });

  it("keeps polygons only and tolerates garbage", () => {
    const polygon = { type: "Feature", properties: { CLASS: "C" }, geometry: { type: "Polygon", coordinates: [] } };
    const point = { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } };
    expect(normalizeAirspace({ features: [polygon, point] }).features).toHaveLength(1);
    expect(normalizeAirspace({ features: [polygon] }).features[0].properties?.cls).toBe("C");
    expect(normalizeAirspace(null).features).toEqual([]);
  });
});
