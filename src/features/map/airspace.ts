/**
 * US controlled airspace from the FAA's public "Class Airspace" feature service (US government
 * data). Nothing outside the United States is covered: there is no free worldwide source whose
 * licence permits this use, so the layer says so instead of drawing an empty map elsewhere.
 */
export const AIRSPACE_URL = "https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Class_Airspace/FeatureServer/0/query";
export const AIRSPACE_MIN_ZOOM = 6;
export const AIRSPACE_ATTRIBUTION = '<a href="https://adds-faa.opendata.arcgis.com/">Airspace © FAA</a>';
/** Rough box of the United States including Alaska and Hawaii, to avoid pointless requests elsewhere. */
const US_BOXES: Array<[number, number, number, number]> = [[-125, 24, -66, 50], [-170, 51, -129, 72], [-161, 18, -154, 23], [-68, 17, -64, 19]];

export interface Bounds { west: number; south: number; east: number; north: number }

export function overlapsUnitedStates(bounds: Bounds): boolean {
  return US_BOXES.some(([west, south, east, north]) => bounds.west <= east && bounds.east >= west && bounds.south <= north && bounds.north >= south);
}

/** The view widened to a 1° grid so small pans reuse the same request. */
export function snapBounds(bounds: Bounds): Bounds {
  return { west: Math.floor(bounds.west), south: Math.floor(bounds.south), east: Math.ceil(bounds.east), north: Math.ceil(bounds.north) };
}

export function airspaceRequestUrl(bounds: Bounds, zoom: number): string {
  const tolerance = Math.max(0.0005, 0.02 / 2 ** (zoom - 5));
  const params = new URLSearchParams({
    where: "1=1",
    geometry: `${bounds.west},${bounds.south},${bounds.east},${bounds.north}`,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "NAME,CLASS,LOCAL_TYPE,LOWER_VAL,LOWER_UOM,UPPER_VAL,UPPER_UOM",
    outSR: "4326",
    f: "geojson",
    resultRecordCount: "400",
    maxAllowableOffset: String(tolerance),
  });
  return `${AIRSPACE_URL}?${params}`;
}

export type AirspaceClass = "B" | "C" | "D" | "E" | "MODE_C" | "OTHER";

export function airspaceClass(properties: { CLASS?: unknown; LOCAL_TYPE?: unknown; NAME?: unknown }): AirspaceClass {
  const cls = String(properties.CLASS ?? "").trim().toUpperCase();
  if (cls === "B" || cls === "C" || cls === "D" || cls === "E") return cls;
  const text = `${properties.LOCAL_TYPE ?? ""} ${properties.NAME ?? ""}`.toUpperCase();
  if (text.includes("MODE C")) return "MODE_C";
  return "OTHER";
}

function limit(value: unknown, unit: unknown): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const text = String(unit ?? "").trim().toUpperCase();
  if (number === 0) return "surface";
  return `${number.toLocaleString("en-US")} ${text === "FT" ? "ft" : text.toLowerCase()}`.trim();
}

/** "Class B · 0 – 10,000 ft" style summary of one airspace. */
export function describeAirspace(properties: Record<string, unknown>): { title: string; detail: string } {
  const cls = airspaceClass(properties);
  const label = cls === "MODE_C" ? "Mode C veil" : cls === "OTHER" ? String(properties.LOCAL_TYPE ?? "Airspace") : `Class ${cls}`;
  const name = String(properties.NAME ?? "").trim();
  return { title: name || label, detail: `${label} · ${limit(properties.LOWER_VAL, properties.LOWER_UOM)} to ${limit(properties.UPPER_VAL, properties.UPPER_UOM)}` };
}

/** Keeps only polygons and adds the computed class used for styling. */
export function normalizeAirspace(input: unknown): GeoJSON.FeatureCollection {
  const features = (input as { features?: GeoJSON.Feature[] } | null)?.features;
  if (!Array.isArray(features)) return { type: "FeatureCollection", features: [] };
  return {
    type: "FeatureCollection",
    features: features.filter((feature) => feature?.geometry && (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon")).map((feature) => ({
      ...feature,
      properties: { ...feature.properties, cls: airspaceClass(feature.properties ?? {}) },
    })),
  };
}
