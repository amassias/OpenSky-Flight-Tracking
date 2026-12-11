import { useSyncExternalStore } from "react";

/** RainViewer's public radar index: https://www.rainviewer.com/api.html (attribution required). */
export const RADAR_INDEX_URL = "https://api.rainviewer.com/public/weather-maps.json";
/** Tiles above this zoom are placeholders; MapLibre stretches the last real level. */
export const RADAR_MAX_ZOOM = 7;
export const RADAR_REFRESH_MS = 5 * 60 * 1000;
/** A frame older than this is not shown as current. */
export const RADAR_MAX_AGE_SECONDS = 60 * 60;

export interface RadarFrame {
  /** Observation time, Unix seconds. */
  time: number;
  tiles: string;
}

/** Latest observed frame of an index response, or null when the response is unusable or stale. */
export function latestRadarFrame(index: unknown, nowSeconds: number): RadarFrame | null {
  const payload = index as { host?: unknown; radar?: { past?: Array<{ time?: unknown; path?: unknown }> } } | null;
  if (!payload || typeof payload.host !== "string" || !payload.host.startsWith("https://")) return null;
  const frames = (payload.radar?.past ?? [])
    .filter((frame): frame is { time: number; path: string } => typeof frame.time === "number" && typeof frame.path === "string" && frame.path.startsWith("/"))
    .sort((a, b) => b.time - a.time);
  const latest = frames[0];
  if (!latest || nowSeconds - latest.time > RADAR_MAX_AGE_SECONDS) return null;
  return { time: latest.time, tiles: `${payload.host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png` };
}

// Preference and current frame, shared by the Display menu and the map layer.
const STORAGE_KEY = "skytrace-radar";
const listeners = new Set<() => void>();
let enabled = (() => { try { return window.localStorage.getItem(STORAGE_KEY) === "on"; } catch { return false; } })();
let frameTime = null as number | null;
let snapshot: { enabled: boolean; frameTime: number | null } = { enabled, frameTime };

function publish() {
  snapshot = { enabled, frameTime };
  listeners.forEach((listener) => listener());
}

export function setRadarEnabled(next: boolean) {
  if (next === enabled) return;
  enabled = next;
  try { window.localStorage.setItem(STORAGE_KEY, next ? "on" : "off"); } catch { /* resets on the next visit */ }
  publish();
}

export function setRadarFrameTime(next: number | null) {
  if (next === frameTime) return;
  frameTime = next;
  publish();
}

export function useRadar() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => snapshot, () => snapshot);
}
