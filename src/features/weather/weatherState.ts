import { useSyncExternalStore } from "react";
import { setCloudsEnabled, useCloudsEnabled } from "../map/overlays";
import { setRadarEnabled, useRadar } from "../map/radar";
import { WEATHER_SECTIONS, type WeatherLayerId } from "./weatherCatalogue";

/** What a layer is drawing. A time is present whenever something is on screen and its source gives one. */
export interface WeatherStatus {
  state: "loading" | "ok" | "empty" | "error";
  /** Unix seconds. `timeKind` says what it means; the two always come together. */
  time?: number;
  /** observed: seen at; forecast: valid at; checked: list of areas in force, read at; published: report issued at. */
  timeKind?: "observed" | "forecast" | "checked" | "published";
  /** Model run behind a forecast, Unix seconds. */
  runAt?: number;
  /** Some of the sources behind the layer did not answer. */
  partial?: boolean;
  timeUnknown?: boolean;
}

export const WIND_LEVELS = ["FL050", "FL100", "FL180", "FL240", "FL300", "FL340", "FL390", "FL450"] as const;
export type WindLevel = (typeof WIND_LEVELS)[number];
export const WIND_STYLES = ["barbs", "gradient", "both"] as const;
export type WindStyle = (typeof WIND_STYLES)[number];

export interface WeatherPreferences {
  /** Layers switched on. The radar and clouds keep their own preference, see useWeatherEnabled. */
  on: Partial<Record<WeatherLayerId, boolean>>;
  windLevel: WindLevel;
  windStyle: WindStyle;
}

const STORAGE_KEY = "skytrace-weather";
const DEFAULTS: WeatherPreferences = { on: {}, windLevel: "FL340", windStyle: "both" };

/** Stored preferences, with anything unknown or malformed replaced by its default. */
export function readPreferences(stored: string | null): WeatherPreferences {
  let raw: Partial<Record<keyof WeatherPreferences, unknown>>;
  try { raw = JSON.parse(stored ?? "{}") ?? {}; } catch { raw = {}; }
  const on = (raw.on ?? {}) as Record<string, unknown>;
  const preferences: WeatherPreferences = {
    on: {},
    windLevel: WIND_LEVELS.find((level) => level === raw.windLevel) ?? DEFAULTS.windLevel,
    windStyle: WIND_STYLES.find((style) => style === raw.windStyle) ?? DEFAULTS.windStyle,
  };
  for (const { id } of WEATHER_SECTIONS) if (on[id] === true) preferences.on[id] = true;
  return preferences;
}

type Listener = () => void;
function store<T>(initial: T) {
  const listeners = new Set<Listener>();
  let value = initial;
  return {
    get: () => value,
    set(next: T) { value = next; listeners.forEach((listener) => listener()); },
    subscribe(listener: Listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

const preferences = store(readPreferences((() => { try { return window.localStorage.getItem(STORAGE_KEY); } catch { return null; } })()));
const statuses = store<Partial<Record<WeatherLayerId, WeatherStatus>>>({});

function update(patch: Partial<WeatherPreferences>) {
  preferences.set({ ...preferences.get(), ...patch });
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences.get())); } catch { /* resets on the next visit */ }
}

export function setWeatherEnabled(id: WeatherLayerId, enabled: boolean) {
  if (id === "radar") setRadarEnabled(enabled);
  else if (id === "clouds") setCloudsEnabled(enabled);
  else update({ on: { ...preferences.get().on, [id]: enabled } });
}
export const setWindLevel = (windLevel: WindLevel) => update({ windLevel });
export const setWindStyle = (windStyle: WindStyle) => update({ windStyle });

export const useWeatherPreferences = () => useSyncExternalStore(preferences.subscribe, preferences.get, preferences.get);

/** Which layers are on, the radar and clouds included. */
export function useWeatherEnabled(): (id: WeatherLayerId) => boolean {
  const { on } = useWeatherPreferences();
  const radar = useRadar().enabled;
  const clouds = useCloudsEnabled();
  return (id) => id === "radar" ? radar : id === "clouds" ? clouds : on[id] === true;
}

/** How many layers are on. */
export function useWeatherCount(): number {
  const enabled = useWeatherEnabled();
  return WEATHER_SECTIONS.filter(({ id }) => enabled(id)).length;
}

/** Written by the map layers only. Undefined clears the status of a layer that is off. */
export function setWeatherStatus(id: WeatherLayerId, status: WeatherStatus | undefined) {
  if (JSON.stringify(statuses.get()[id]) === JSON.stringify(status)) return;
  statuses.set({ ...statuses.get(), [id]: status });
}
/** Status of every layer that is on. */
export const useWeatherStatuses = () => useSyncExternalStore(statuses.subscribe, statuses.get, statuses.get);

/** Every layer off, wind choices back to their defaults. */
export function resetWeather() {
  setRadarEnabled(false);
  setCloudsEnabled(false);
  update(DEFAULTS);
}

/** Test seam. */
export function resetWeatherState() {
  preferences.set(DEFAULTS);
  statuses.set({});
}
