import { useSyncExternalStore } from "react";

export const RELIEF_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

const WMS = "service=WMS&version=1.1.1&request=GetMap&styles=&format=image/png&transparent=true&srs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}";
/** EUMETSAT composite of every geostationary satellite, published every three hours. */
export const WORLD_CLOUD_TILES = `https://view.eumetsat.int/geoserver/wms?${WMS}&layers=mumi:worldcloudmap_ir108`;
export const METEOSAT_CAPABILITIES_URL = "https://view.eumetsat.int/geoserver/msg_fes/wms?service=WMS&version=1.3.0&request=GetCapabilities";
/** Meteosat 0° infrared, every 15 minutes, over Europe, Africa and the Atlantic. */
export const meteosatTiles = (isoTime: string) => `https://view.eumetsat.int/geoserver/wms?${WMS}&layers=msg_fes:ir108&time=${isoTime}`;
export const CLOUD_REFRESH_MS = 10 * 60 * 1000;
/** A Meteosat image older than this is not offered as current. */
export const METEOSAT_MAX_AGE_SECONDS = 2 * 60 * 60;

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
const surfacePreference = preference<"on" | "off">("skytrace-surface", "off", ["on", "off"]);
const tiltPreference = preference<"on" | "off">("skytrace-3d", "off", ["on", "off"]);
const cloudsPreference = preference<"on" | "off">("skytrace-clouds", "off", ["on", "off"]);

export const setBasemap = basemapPreference.set;
export const setReliefEnabled = (next: boolean) => reliefPreference.set(next ? "on" : "off");
export const setDensityEnabled = (next: boolean) => densityPreference.set(next ? "on" : "off");
export const useDensityEnabled = () => useSyncExternalStore(densityPreference.subscribe, densityPreference.get, densityPreference.get) === "on";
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
  /** Vintage of the global satellite mosaic when selected. */
  satelliteDate?: string | null;
  /** Meteosat image time (ISO); null when only the world mosaic can be shown. */
  meteosatTime?: string | null;
  /** Same for the airport surface layer; "no-airport" when none is open. */
  surface?: "ok" | "zoom" | "no-airport" | "error" | "loading" | "empty" | "runways";
}

const infoListeners = new Set<Listener>();
let info: OverlayInfo = {};
export function setOverlayInfo(patch: OverlayInfo) {
  info = { ...info, ...patch };
  infoListeners.forEach((listener) => listener());
}
export const useOverlayInfo = () => useSyncExternalStore((listener) => { infoListeners.add(listener); return () => { infoListeners.delete(listener); }; }, () => info, () => info);
