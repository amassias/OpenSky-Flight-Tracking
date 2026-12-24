import { api } from "../../shared/api";
import type { WindLevel } from "./weatherState";

/** Requests and pure readings of the weather sources. Nothing here touches the map. */

export type Hazard =
  | "thunderstorm" | "turbulence" | "icing" | "mountain_wave" | "volcanic_ash" | "tropical_cyclone" | "dust" | "low_visibility"
  | "mountain_obscuration" | "surface_wind" | "wind_shear" | "other";

/** A SIGMET, or a US G-AIRMET, in force now. */
export interface WeatherAdvisory {
  id: string;
  kind: "sigmet" | "airmet";
  region: string | null;
  hazard: Hazard;
  qualifier: string | null;
  base_ft: number | null;
  top_ft: number | null;
  /** Set when the base is a word such as FZL (freezing level). */
  base_label: string | null;
  /** Unix seconds. */
  valid_from: number;
  valid_to: number;
  /** Bulletin as issued. A G-AIRMET has none, only its stated cause. */
  raw: string | null;
  polygons: [number, number][][];
}
export interface AdvisoryResponse { advisories: WeatherAdvisory[]; checked_at: number; unavailable: string[] }

export interface WeatherVolcano { name: string; country: string; activity: "new" | "continuing"; latitude: number; longitude: number; url: string }
export interface VolcanoResponse { volcanoes: WeatherVolcano[]; period: string; published_at: number }

export interface WeatherStation {
  icao: string; latitude: number; longitude: number; category: "VFR" | "MVFR" | "IFR" | "LIFR" | null; observed_at: number;
  wind_dir: number | null; wind_kt: number | null; gust_kt: number | null; visibility_sm: string | null;
  temperature_c: number | null; dewpoint_c: number | null; qnh_hpa: number | null; weather: string | null; ceiling_ft: number | null;
  /** Thickest cloud layer, as coded in the report. */
  cover: string | null;
}
export interface StationResponse { fields: string[]; stations: unknown[][]; newest_at: number }

export interface GridResponse {
  grid: { nx: number; ny: number; step: number };
  planes: Record<string, string>;
  scale: number;
  run_at: number;
  valid_at: number;
}

async function get(path: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

export const fetchAdvisories = (signal: AbortSignal) => api.weather<AdvisoryResponse>("advisories", undefined, signal);
export const fetchVolcanoes = (signal: AbortSignal) => api.weather<VolcanoResponse>("volcanoes", undefined, signal);
export const fetchStations = (signal: AbortSignal) => api.weather<StationResponse>("stations", undefined, signal);
export const fetchWind = async (level: WindLevel, signal: AbortSignal) => readGrid(await api.weather<GridResponse>("grid", { field: "wind", level }, signal));
export const fetchPrecipitation = async (signal: AbortSignal) => readGrid(await api.weather<GridResponse>("grid", { field: "precipitation" }, signal));

// Areas ----------------------------------------------------------------------

export type AreaLayerId = "volcanic" | "icing" | "turbulence" | "highLevel" | "sigmet";
/** From the most specific to the widest: an area is drawn once, by the first of these that is on. */
export const AREA_LAYERS: readonly AreaLayerId[] = ["volcanic", "icing", "turbulence", "highLevel", "sigmet"];
/** High-level significant weather charts start at FL250. */
export const HIGH_LEVEL_FT = 25_000;

export function belongsTo(layer: AreaLayerId, advisory: WeatherAdvisory): boolean {
  switch (layer) {
    case "volcanic": return advisory.hazard === "volcanic_ash";
    case "icing": return advisory.hazard === "icing";
    case "turbulence": return advisory.hazard === "turbulence" || advisory.hazard === "mountain_wave";
    case "highLevel": return advisory.kind === "sigmet" && (advisory.top_ft ?? 0) >= HIGH_LEVEL_FT;
    case "sigmet": return true;
  }
}

export interface AreaSelection {
  /** Areas each layer draws. */
  drawn: Partial<Record<AreaLayerId, WeatherAdvisory[]>>;
  /** Areas that concern each layer, drawn by it or by a more specific one. */
  count: Partial<Record<AreaLayerId, number>>;
}
export function selectAreas(advisories: readonly WeatherAdvisory[], active: readonly AreaLayerId[], nowSeconds: number): AreaSelection {
  const layers = AREA_LAYERS.filter((layer) => active.includes(layer));
  const selection: AreaSelection = { drawn: {}, count: {} };
  for (const layer of layers) { selection.drawn[layer] = []; selection.count[layer] = 0; }
  for (const advisory of advisories) {
    if (advisory.valid_from > nowSeconds || advisory.valid_to <= nowSeconds) continue;
    const matching = layers.filter((layer) => belongsTo(layer, advisory));
    for (const layer of matching) selection.count[layer]! += 1;
    if (matching[0]) selection.drawn[matching[0]]!.push(advisory);
  }
  return selection;
}

export const HAZARD_COLORS: Record<Hazard, string> = {
  thunderstorm: "#ff453a", tropical_cyclone: "#ff375f", turbulence: "#ff9f0a", mountain_wave: "#ff9f0a", wind_shear: "#ff9f0a", surface_wind: "#ac8e68",
  icing: "#64d2ff", volcanic_ash: "#bf5af2", dust: "#ac8e68", low_visibility: "#8e8e93", mountain_obscuration: "#8e8e93", other: "#8e8e93",
};

export const areaFeatures = (advisories: readonly WeatherAdvisory[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: advisories.map((advisory) => ({
    type: "Feature", properties: { id: advisory.id, color: HAZARD_COLORS[advisory.hazard] ?? HAZARD_COLORS.other },
    geometry: { type: "MultiPolygon", coordinates: advisory.polygons.map((ring) => [ring]) },
  })),
});

// Stations -------------------------------------------------------------------

export const STATION_MAX_AGE_SECONDS = 2 * 3600;

export function readStations({ fields, stations }: StationResponse, nowSeconds: number): WeatherStation[] {
  return stations
    .map((row) => Object.fromEntries(fields.map((field, index) => [field, row[index]])) as unknown as WeatherStation)
    .filter((station) => nowSeconds - station.observed_at <= STATION_MAX_AGE_SECONDS);
}

// Dated map services ---------------------------------------------------------

/** Newest time of a WMS layer, or null when it is missing, malformed, in the future or older than `maxAgeSeconds`. */
export function latestWmsTime(capabilities: string, nowSeconds: number, maxAgeSeconds: number): number | null {
  const dimension = /<Dimension[^>]*name="time"[^>]*>([^<]+)<\/Dimension>/.exec(capabilities)?.[1]?.trim();
  if (!dimension) return null;
  // "start/end/period" or a list of instants, oldest first.
  const newest = dimension.split(",").pop()!.trim();
  const last = newest.includes("/") ? newest.split("/")[1] : newest;
  const time = /^\d{4}-\d{2}-\d{2}T/.test(last) ? Date.parse(last) / 1000 : NaN;
  return Number.isFinite(time) && time <= nowSeconds + 300 && nowSeconds - time <= maxAgeSeconds ? time : null;
}

const WMS = "service=WMS&version=1.1.1&request=GetMap&styles=&format=image/png&transparent=true&srs=EPSG:3857&width=512&height=512&bbox={bbox-epsg-3857}";
export interface WmsLayer { url: string; layer: string; capabilities: string; maxAgeSeconds: number; maxzoom: number; attribution: string; bounds?: [number, number, number, number] }
export const wmsTiles = (source: WmsLayer, time: number) => `${source.url}?${WMS}&layers=${source.layer}&time=${new Date(time * 1000).toISOString().replace(".000Z", "Z")}`;

const capabilities = "service=WMS&version=1.3.0&request=GetCapabilities";
/** Rain rate from the Canadian and US radars, every six minutes. */
export const NORTH_AMERICA_RADAR: WmsLayer = {
  url: "https://geo.weather.gc.ca/geomet", layer: "RADAR_1KM_RRAI", capabilities: `https://geo.weather.gc.ca/geomet?${capabilities}&layer=RADAR_1KM_RRAI`,
  maxAgeSeconds: 30 * 60, maxzoom: 7,
  attribution: '<a href="https://eccc-msc.github.io/open-data/licence/readme_en">Contains information licenced under the Data Server End-use Licence of Environment and Climate Change Canada</a>',
};
/** Strikes per area over 15 minutes, from ground networks. Covers 110°E eastward to 0°, 25°S to 80°N. */
export const AMERICAS_LIGHTNING: WmsLayer = {
  url: "https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows", layer: "ldn_lightning_strike_density",
  capabilities: `https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows?${capabilities}`,
  maxAgeSeconds: 45 * 60, maxzoom: 6, attribution: '<a href="https://nowcoast.noaa.gov/">Lightning density: NOAA/NWS Ocean Prediction Center</a>',
};
/** Flashes seen by the Meteosat Third Generation imager, every five minutes, over Europe, Africa and the Atlantic. */
export const ATLANTIC_LIGHTNING: WmsLayer = {
  url: "https://view.eumetsat.int/geoserver/wms", layer: "mtg_fd:li_afa", capabilities: `https://view.eumetsat.int/geoserver/mtg_fd/li_afa/wms?${capabilities}`,
  maxAgeSeconds: 45 * 60, maxzoom: 6, attribution: '<a href="https://view.eumetsat.int/">Contains modified EUMETSAT Meteosat data</a>',
};
export async function fetchWmsTime(source: WmsLayer, signal: AbortSignal): Promise<number | null> {
  return latestWmsTime(await (await get(source.capabilities, signal)).text(), Date.now() / 1000, source.maxAgeSeconds);
}

/** RainViewer covers the world; this box keeps its tiles around Australia. */
export const AUSTRALIA_BOUNDS: [number, number, number, number] = [110, -45, 156, -9];

// Forecast grids -------------------------------------------------------------

/** World grid: rows from 90°N to 90°S, columns eastward from 0°. */
export interface WeatherGrid { nx: number; ny: number; step: number; planes: Record<string, Int8Array | Uint8Array>; scale: number; runAt: number; validAt: number }
/** A forecast further than this from now is not shown. */
export const FORECAST_MAX_DRIFT_SECONDS = 3 * 3600;

export function readGrid(response: GridResponse): WeatherGrid {
  const { nx, ny, step } = response.grid;
  const planes = Object.fromEntries(Object.entries(response.planes).map(([name, text]) => {
    const bytes = Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
    if (bytes.length !== nx * ny) throw new Error("Unexpected grid size");
    return [name, name === "rate" ? bytes : new Int8Array(bytes.buffer)];
  }));
  return { nx, ny, step, planes, scale: response.scale, runAt: response.run_at, validAt: response.valid_at };
}

/** Value between the four nearest grid points. */
export function sampleGrid(grid: WeatherGrid, plane: string, longitude: number, latitude: number): number {
  const values = grid.planes[plane];
  const x = ((longitude % 360 + 360) % 360) / grid.step;
  const y = Math.min(grid.ny - 1, Math.max(0, (90 - latitude) / grid.step));
  const x0 = Math.floor(x) % grid.nx, x1 = (x0 + 1) % grid.nx, y0 = Math.floor(y), y1 = Math.min(grid.ny - 1, y0 + 1);
  const fx = x - Math.floor(x), fy = y - y0;
  const top = values[y0 * grid.nx + x0] * (1 - fx) + values[y0 * grid.nx + x1] * fx;
  const bottom = values[y1 * grid.nx + x0] * (1 - fx) + values[y1 * grid.nx + x1] * fx;
  return (top * (1 - fy) + bottom * fy) * grid.scale;
}

/** Speed in knots and the direction the wind blows from, in degrees. */
export function windAt(grid: WeatherGrid, longitude: number, latitude: number): { speed: number; from: number } {
  const u = sampleGrid(grid, "u", longitude, latitude), v = sampleGrid(grid, "v", longitude, latitude);
  return { speed: Math.hypot(u, v), from: (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360 };
}

type Stop = readonly [value: number, red: number, green: number, blue: number, alpha: number];
/** Knots. Light wind stays clear so the map reads through. */
export const WIND_STOPS: readonly Stop[] = [[15, 100, 210, 255, 0], [40, 100, 210, 255, 110], [70, 10, 132, 255, 150], [100, 94, 92, 230, 180], [140, 191, 90, 242, 205], [180, 255, 55, 95, 225]];
/** Millimetres per hour. */
export const RAIN_STOPS: readonly Stop[] = [[0.1, 100, 210, 255, 0], [0.5, 100, 210, 255, 130], [2.5, 10, 132, 255, 190], [7.5, 255, 214, 10, 220], [15, 255, 69, 58, 235]];
export const HEAVY_RAIN_MM_H = 2.5;
export const HEAVY_RAIN_STOPS: readonly Stop[] = [[HEAVY_RAIN_MM_H - 0.01, 255, 214, 10, 0], [HEAVY_RAIN_MM_H, 255, 214, 10, 200], [7.5, 255, 159, 10, 225], [15, 255, 69, 58, 240]];

export function colorAt(stops: readonly Stop[], value: number): [number, number, number, number] {
  if (value <= stops[0][0]) return [stops[0][1], stops[0][2], stops[0][3], stops[0][4]];
  for (let index = 1; index < stops.length; index += 1) {
    const low = stops[index - 1], high = stops[index];
    if (value <= high[0]) {
      const share = (value - low[0]) / (high[0] - low[0]);
      return [1, 2, 3, 4].map((channel) => Math.round(low[channel] + (high[channel] - low[channel]) * share)) as [number, number, number, number];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3], last[4]];
}

export const MERCATOR_LIMIT = 85.051129;
export const mercatorLatitude = (share: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * share))) * 180 / Math.PI;

/** RGBA pixels of a square Web Mercator image of the world, coloured from a grid. */
export function paintGrid(grid: WeatherGrid, kind: "wind" | "rate", stops: readonly Stop[], size: number): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(size * size * 4);
  // One colour per tenth of a unit, looked up instead of blended a million times.
  const palette = Array.from({ length: 2560 }, (_, index) => colorAt(stops, index / 10));
  for (let y = 0; y < size; y += 1) {
    const latitude = mercatorLatitude((y + 0.5) / size);
    for (let x = 0; x < size; x += 1) {
      const longitude = (x + 0.5) / size * 360 - 180;
      const value = kind === "rate" ? sampleGrid(grid, "rate", longitude, latitude) : Math.hypot(sampleGrid(grid, "u", longitude, latitude), sampleGrid(grid, "v", longitude, latitude));
      const color = palette[Math.min(palette.length - 1, Math.floor(value * 10 + 1e-6))];
      if (color[3]) pixels.set(color, (y * size + x) * 4);
    }
  }
  return pixels;
}

// Wind barbs -----------------------------------------------------------------

export interface Barb { longitude: number; latitude: number; speed: number; from: number }
const MAX_BARBS = 1500;

/** Barbs on a lattice fixed to the world, 85 to 170 pixels apart, so they stay in place while the map moves. */
export function barbsInView(grid: WeatherGrid, bounds: { west: number; east: number; south: number; north: number }, zoom: number): Barb[] {
  const cells = 6 * 2 ** Math.max(0, Math.floor(zoom)); // MapLibre worlds are 512 px wide at zoom 0
  const row = (latitude: number) => (1 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, latitude)) * Math.PI / 180)) / Math.PI) / 2 * cells;
  const barbs: Barb[] = [];
  for (let y = Math.floor(row(bounds.north)); y < Math.min(cells, row(bounds.south)); y += 1) {
    const latitude = mercatorLatitude((y + 0.5) / cells);
    for (let x = Math.floor((bounds.west + 180) / 360 * cells); x < (bounds.east + 180) / 360 * cells; x += 1) {
      const longitude = (x + 0.5) / cells * 360 - 180;
      barbs.push({ longitude, latitude, ...windAt(grid, longitude, latitude) });
      if (barbs.length === MAX_BARBS) return barbs;
    }
  }
  return barbs;
}

/** Pennants (50 kt), full barbs (10 kt) and half barbs (5 kt) of a speed rounded to 5 kt. */
export function barbParts(speed: number): { knots: number; pennants: number; full: number; half: number } {
  const knots = Math.round(speed / 5) * 5;
  return { knots, pennants: Math.floor(knots / 50), full: Math.floor(knots % 50 / 10), half: knots % 10 / 5 };
}
