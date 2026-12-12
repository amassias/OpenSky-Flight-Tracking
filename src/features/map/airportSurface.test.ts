import { describe, expect, it, vi } from "vitest";
import { fetchSurface, surfaceQuery, surfaceToGeoJson } from "./airportSurface";

const runway = { type: "way", tags: { aeroway: "runway", ref: "09L/27R" }, geometry: [{ lat: 49, lon: 2.5 }, { lat: 49.001, lon: 2.55 }] };
const apron = { type: "way", tags: { aeroway: "apron" }, geometry: [{ lat: 1, lon: 1 }, { lat: 1, lon: 2 }, { lat: 2, lon: 2 }, { lat: 1, lon: 1 }] };
const building = { type: "way", tags: { building: "yes" }, geometry: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }] };

describe("surfaceToGeoJson", () => {
  it("turns runways into lines and closed aprons into polygons, and drops everything else", () => {
    const { features } = surfaceToGeoJson({ elements: [runway, apron, building, { type: "node" }, { type: "way", tags: { aeroway: "taxiway" }, geometry: [{ lat: 1, lon: 1 }] }] });
    expect(features.map((feature) => [feature.properties?.kind, feature.geometry.type])).toEqual([["runway", "LineString"], ["apron", "Polygon"]]);
    expect(features[0].properties?.ref).toBe("09L/27R");
    expect((features[0].geometry as GeoJSON.LineString).coordinates[0]).toEqual([2.5, 49]);
  });

  it("tolerates a malformed response", () => {
    expect(surfaceToGeoJson(null).features).toEqual([]);
    expect(surfaceToGeoJson({ elements: "x" }).features).toEqual([]);
  });
});

describe("surfaceQuery", () => {
  it("asks for aeroway ways in a box around the airport", () => {
    expect(surfaceQuery(49, 2.5)).toMatch(/aeroway.*\(48\.96500,2\.44750,49\.03500,2\.55250\)/);
  });
});

describe("fetchSurface", () => {
  it("falls back to the next endpoint when one refuses", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: false })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ elements: [runway] }) });
    const result = await fetchSurface(49, 2.5, fetcher as unknown as typeof fetch);
    expect(result?.features).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("returns null when every endpoint fails, and rejects an error page", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ error: "banned" }) });
    expect(await fetchSurface(49, 2.5, fetcher as unknown as typeof fetch)).toBeNull();
  });
});
