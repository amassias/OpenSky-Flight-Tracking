import { useSyncExternalStore } from "react";

/**
 * Optional map layers beyond the radar: a dated satellite backdrop, relief shading and
 * infrared cloud imagery. Every source is labelled with the time it shows, because none of
 * them is "live" in the sense the aircraft are.
 */

// GIBS serves a tile for every date up to the layer's last image and a 404 after it.
export const SATELLITE_TILES = (date: string) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;
export const SATELLITE_MAX_ZOOM = 9;
export const SATELLITE_MAX_LOOKBACK_DAYS = 10;
/** A day with no real image still answers 200 with a ~1.6 kB blank tile; real ones are 10 kB and up. */
export const SATELLITE_MIN_TILE_BYTES = 4000;
/** One tile over Europe at zoom 3, used only to ask whether a day has imagery. */
export const satelliteProbeUrl = (date: string) => SATELLITE_TILES(date).replace("{z}/{y}/{x}", "3/2/4");

export const RELIEF_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

const WMS = "service=WMS&version=1.1.1&request=GetMap&styles=&format=image/png&transparent=true&srs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}";
/** DWD composite of every geostationary satellite, published every three hours. */
export const WORLD_CLOUD_TILES = `https://maps.dwd.de/geoserver/dwd/wms?${WMS}&layers=dwd:Satellite_worldmosaic_3km_world_ir108_3h`;
export const WORLD_CLOUD_MAX_AGE = "3 h";
export const METEOSAT_CAPABILITIES_URL = "https://view.eumetsat.int/geoserver/msg_fes/wms?service=WMS&version=1.3.0&request=GetCapabilities";
/** Meteosat 0° infrared, every 15 minutes, over Europe, Africa and the Atlantic. */
export const meteosatTiles = (isoTime: string) => `https://view.eumetsat.int/geoserver/wms?${WMS}&layers=msg_fes:ir108&time=${isoTime}`;
export const CLOUD_REFRESH_MS = 10 * 60 * 1000;
/** A Meteosat image older than this is not offered as current. */
export const METEOSAT_MAX_AGE_SECONDS = 2 * 60 * 60;

/** `YYYY-MM-DD` in UTC. */
export function utcDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/**
 * The newest day GIBS has a satellite image for, looking back from yesterday. `hasTile` asks
 * the service about one date; null means none of the recent days answered.
 */
export async function findSatelliteDate(nowSeconds: number, hasTile: (date: string) => Promise<boolean>): Promise<string | null> {
  for (let back = 1; back <= SATELLITE_MAX_LOOKBACK_DAYS; back += 1) {
    const date = utcDate(nowSeconds - back * 86_400);
    try { if (await hasTile(date)) return date; } catch { /* try the previous day */ }
  }
  return null;
}

/** Newest Meteosat image time (ISO) of a WMS capabilities document, or null when it is missing, malformed or too old. */
export function latestMeteosatTime(capabilities: string, nowSeconds: number): string | null {
  const dimension = /<Dimension[^>]*name="time"[^>]*>([^<]+)<\/Dimension>/.exec(capabilities)?.[1]?.trim();
  if (!dimension) return null;
  // "start/end/PT15M" or a comma list of instants: the last instant is the newest.
  const newest = dimension.split(",").pop()!.trim();
  const last = newest.includes("/") ? newest.split("/")[1] : newest;
  const parsed = Date.parse(last);
  if (!Number.isFinite(parsed) || !/^\d{4}-\d{2}-\d{2}T/.test(last)) return null;
  if (nowSeconds - parsed / 1000 > METEOSAT_MAX_AGE_SECONDS) return null;
  return new Date(parsed).toISOString();
}

// Preferences persist; what the layers currently show does not.
type Listener = () => void;

function preference<T extends string>(key: string, fallback: T, allowed: readonly T[]) {
  const listeners = new Set<Listener>();
  const read = (): T => { try { const stored = window.localStorage.getItem(key); return allowed.includes(stored as T) ? (stored as T) : fallback; } catch { return fallback; } };
  let value = read();
  return {
    get: () => value,
    set(next: T) {
      if (next === value) return;
      value = next;
      try { window.localStorage.setItem(key, next); } catch { /* resets on the next visit */ }
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: Listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

const basemapPreference = preference<"street" | "satellite">("skytrace-basemap", "street", ["street", "satellite"]);
const reliefPreference = preference<"on" | "off">("skytrace-relief", "off", ["on", "off"]);
const densityPreference = preference<"on" | "off">("skytrace-density", "off", ["on", "off"]);
const airspacePreference = preference<"on" | "off">("skytrace-airspace", "off", ["on", "off"]);
const surfacePreference = preference<"on" | "off">("skytrace-surface", "off", ["on", "off"]);
const tiltPreference = preference<"on" | "off">("skytrace-3d", "off", ["on", "off"]);
const cloudsPreference = preference<"on" | "off">("skytrace-clouds", "off", ["on", "off"]);

export const setBasemap = basemapPreference.set;
export const setReliefEnabled = (next: boolean) => reliefPreference.set(next ? "on" : "off");
export const setDensityEnabled = (next: boolean) => densityPreference.set(next ? "on" : "off");
export const useDensityEnabled = () => useSyncExternalStore(densityPreference.subscribe, densityPreference.get, densityPreference.get) === "on";
export const setAirspaceEnabled = (next: boolean) => airspacePreference.set(next ? "on" : "off");
export const useAirspaceEnabled = () => useSyncExternalStore(airspacePreference.subscribe, airspacePreference.get, airspacePreference.get) === "on";
export const setSurfaceEnabled = (next: boolean) => surfacePreference.set(next ? "on" : "off");
export const useSurfaceEnabled = () => useSyncExternalStore(surfacePreference.subscribe, surfacePreference.get, surfacePreference.get) === "on";
export const setTiltEnabled = (next: boolean) => tiltPreference.set(next ? "on" : "off");
export const useTiltEnabled = () => useSyncExternalStore(tiltPreference.subscribe, tiltPreference.get, tiltPreference.get) === "on";
export const TILT_PITCH = 60;
export const TILT_EXAGGERATION = 1.3;
export const setCloudsEnabled = (next: boolean) => cloudsPreference.set(next ? "on" : "off");

export const useBasemap = () => useSyncExternalStore(basemapPreference.subscribe, basemapPreference.get, basemapPreference.get);
export const useReliefEnabled = () => useSyncExternalStore(reliefPreference.subscribe, reliefPreference.get, reliefPreference.get) === "on";
export const useCloudsEnabled = () => useSyncExternalStore(cloudsPreference.subscribe, cloudsPreference.get, cloudsPreference.get) === "on";

export interface OverlayInfo {
  /** Date of the satellite backdrop; undefined while it is being looked up, null when none is available. */
  satelliteDate?: string | null;
  /** Meteosat image time (ISO); null when only the world mosaic can be shown. */
  meteosatTime?: string | null;
  /** What the airspace layer is doing: drawing, waiting for zoom, outside coverage, or failing. */
  airspace?: "ok" | "zoom" | "outside" | "error" | "loading";
  /** Same for the airport surface layer; "no-airport" when none is open. */
  surface?: "ok" | "zoom" | "no-airport" | "error" | "loading" | "empty";
}

const infoListeners = new Set<Listener>();
let info: OverlayInfo = {};
export function setOverlayInfo(patch: OverlayInfo) {
  info = { ...info, ...patch };
  infoListeners.forEach((listener) => listener());
}
export const useOverlayInfo = () => useSyncExternalStore((listener) => { infoListeners.add(listener); return () => { infoListeners.delete(listener); }; }, () => info, () => info);
