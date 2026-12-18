/**
 * Runways, taxiways and aprons of one airport from OpenStreetMap (ODbL), fetched through the
 * public Overpass API when the user asks for it. The service is shared and can refuse or time
 * out, so several endpoints are tried and a failure is reported instead of hidden.
 */
import type { LayerSpecification } from "maplibre-gl";
import { LAYERS } from "./mapLayers";
export const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
/** Main source: OpenStreetMap vector tiles (OpenFreeMap, free, no key). Overpass is the fallback. */
export const SURFACE_TILES_URL = "https://tiles.openfreemap.org/planet";
export const SURFACE_TILES_SOURCE = "surface-tiles";
export const SURFACE_MIN_ZOOM = 12;
/** Bundled runways cost nothing to draw, so they show from further out (map zoom). */
export const RUNWAY_MIN_ZOOM = 9;
export const SURFACE_RADIUS_DEG = 0.035;
export const SURFACE_ATTRIBUTION = '<a href="https://www.openstreetmap.org/copyright">Airport layout © OpenStreetMap contributors</a>';

export function surfaceQuery(latitude: number, longitude: number): string {
  const box = [latitude - SURFACE_RADIUS_DEG, longitude - SURFACE_RADIUS_DEG * 1.5, latitude + SURFACE_RADIUS_DEG, longitude + SURFACE_RADIUS_DEG * 1.5].map((value) => value.toFixed(5)).join(",");
  return `[out:json][timeout:20];way["aeroway"~"^(runway|taxiway|apron|helipad)$"](${box});out geom tags;`;
}

interface OverpassWay {
  type?: string;
  tags?: Record<string, string>;
  geometry?: Array<{ lat: number; lon: number }>;
}

export type SurfaceKind = "runway" | "taxiway" | "apron" | "helipad";

/** Overpass `out geom` ways as GeoJSON: closed aprons become polygons, everything else lines. */
export function surfaceToGeoJson(response: unknown): GeoJSON.FeatureCollection {
  const elements = (response as { elements?: OverpassWay[] } | null)?.elements;
  const features: GeoJSON.Feature[] = [];
  for (const way of Array.isArray(elements) ? elements : []) {
    const kind = way.tags?.aeroway as SurfaceKind | undefined;
    const geometry = way.geometry;
    if (way.type !== "way" || !kind || !["runway", "taxiway", "apron", "helipad"].includes(kind) || !Array.isArray(geometry) || geometry.length < 2) continue;
    const coordinates = geometry.filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lon)).map((point) => [point.lon, point.lat]);
    if (coordinates.length < 2) continue;
    const first = coordinates[0], last = coordinates[coordinates.length - 1];
    const closed = coordinates.length >= 4 && first[0] === last[0] && first[1] === last[1];
    const properties = { kind, ref: way.tags?.ref ?? way.tags?.name ?? null };
    features.push({ type: "Feature", properties, geometry: closed && (kind === "apron" || kind === "helipad") ? { type: "Polygon", coordinates: [coordinates] } : { type: "LineString", coordinates } });
  }
  return { type: "FeatureCollection", features };
}

/** Runways bundled with the site (OurAirports, public domain): available when OpenStreetMap is not. */
export async function fetchRunways(icao: string, latitude: number, longitude: number, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<GeoJSON.FeatureCollection | null> {
  try {
    const response = await fetcher(`/data/runways/${Math.floor(latitude / 10)}_${Math.floor(longitude / 10)}.json`, { signal });
    if (!response.ok) return null;
    const runways = ((await response.json()) as Record<string, Array<[string, number, number, number, number]>>)[icao];
    if (!runways?.length) return null;
    return { type: "FeatureCollection", features: runways.map(([ref, lon1, lat1, lon2, lat2]) => ({ type: "Feature", properties: { kind: "runway", ref }, geometry: { type: "LineString", coordinates: [[lon1, lat1], [lon2, lat2]] } })) };
  } catch {
    return null;
  }
}

/** First endpoint that answers with usable JSON, or null when every one fails. */
export async function fetchSurface(latitude: number, longitude: number, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<GeoJSON.FeatureCollection | null> {
  const body = new URLSearchParams({ data: surfaceQuery(latitude, longitude) });
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetcher(endpoint, { method: "POST", body, signal });
      if (!response.ok) continue;
      const json = await response.json();
      // A busy server answers 200 with no element and a remark: that is a failure too.
      if (json && Array.isArray(json.elements) && (json.elements.length > 0 || !json.remark)) return surfaceToGeoJson(json);
    } catch (error) {
      if (signal?.aborted) return null;
      // Try the next endpoint.
      void error;
    }
  }
  return null;
}

/** Aprons and taxiways of every airport in view, drawn by the map itself from the tiles. */
export function surfaceTileLayers(source: string): LayerSpecification[] {
  return [
    { id: LAYERS.surfaceApronTiles, type: "fill", source, "source-layer": "aeroway", minzoom: SURFACE_MIN_ZOOM, filter: ["==", ["get", "class"], "apron"], paint: { "fill-color": "#8a93a0", "fill-opacity": 0.22 } },
    { id: LAYERS.surfaceTaxiwayTiles, type: "line", source, "source-layer": "aeroway", minzoom: SURFACE_MIN_ZOOM, filter: ["==", ["get", "class"], "taxiway"], paint: { "line-color": "#e0a030", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 3] }, layout: { "line-cap": "round" } },
  ];
}
