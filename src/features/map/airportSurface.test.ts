import { describe, expect, it, vi } from "vitest";
import { fetchRunways, fetchSurface, surfaceQuery, surfaceToGeoJson, SURFACE_TILES_URL, surfaceTileLayers } from "./airportSurface";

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

describe("fetchRunways", () => {
  it("draws the bundled runways of one airport, from the file of its area", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ LFPG: [["09L/27R", 2.51, 49.02, 2.57, 49.03]] }) });
    const result = await fetchRunways("LFPG", 49.01, 2.55, fetcher as unknown as typeof fetch);
    expect(fetcher.mock.calls[0][0]).toBe("/data/runways/4_0.json");
    expect(result?.features).toEqual([{ type: "Feature", properties: { kind: "runway", ref: "09L/27R" }, geometry: { type: "LineString", coordinates: [[2.51, 49.02], [2.57, 49.03]] } }]);
  });

  it("returns null for an airport with no recorded runway", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    expect(await fetchRunways("ZZZZ", 0, 0, fetcher as unknown as typeof fetch)).toBeNull();
  });
});

describe("surfaceTileLayers", () => {
  it("draws taxiways and aprons from the aeroway layer of the vector tiles, from zoom 12", () => {
    const layers = surfaceTileLayers("tiles");
    expect(SURFACE_TILES_URL).toMatch(/^https:\/\/tiles\.openfreemap\.org\//);
    expect(layers.map((layer) => [layer.type, (layer as { "source-layer"?: string })["source-layer"], (layer as { minzoom?: number }).minzoom])).toEqual([["fill", "aeroway", 12], ["line", "aeroway", 12]]);
    expect(JSON.stringify((layers[1] as { filter?: unknown }).filter)).toContain("taxiway");
    expect(JSON.stringify((layers[0] as { filter?: unknown }).filter)).toContain("apron");
  });
});
