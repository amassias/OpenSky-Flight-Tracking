import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { en } from "../../shared/i18n";
import { WEATHER_GROUPS, WEATHER_SECTIONS } from "./weatherCatalogue";
import {
  readPreferences, resetWeatherState, setWeatherEnabled, setWeatherStatus, setWindLevel, useWeatherEnabled, useWeatherPreferences, useWeatherStatuses,
} from "./weatherState";

beforeEach(resetWeatherState);
afterEach(() => act(() => { setWeatherEnabled("radar", false); setWeatherEnabled("clouds", false); }));

describe("weather catalogue", () => {
  it("lists each section once, in a known group, with its texts", () => {
    expect(new Set(WEATHER_SECTIONS.map((item) => item.id)).size).toBe(WEATHER_SECTIONS.length);
    for (const item of WEATHER_SECTIONS) {
      expect(WEATHER_GROUPS).toContain(item.group);
      expect(en[item.titleKey]).toBeTruthy();
      expect(en[item.descriptionKey]).toBeTruthy();
    }
  });
});

describe("weather preferences", () => {
  it("replaces unknown and malformed values by defaults", () => {
    expect(readPreferences("not json")).toEqual({ on: {}, windLevel: "FL340", windStyle: "both" });
    expect(readPreferences(JSON.stringify({ on: { wind: true, icing: "yes", unknown: true }, opacity: { wind: 7 }, windLevel: "FL999", windStyle: "barbs" })))
      .toEqual({ on: { wind: true }, windLevel: "FL340", windStyle: "barbs" });
    expect(readPreferences("null").windStyle).toBe("both");
  });

  it("persists choices and shares the existing radar and clouds preferences", () => {
    const { result } = renderHook(() => ({ on: useWeatherEnabled(), preferences: useWeatherPreferences() }));
    act(() => { setWeatherEnabled("wind", true); setWindLevel("FL180"); setWeatherEnabled("radar", true); setWeatherEnabled("clouds", true); });
    expect(result.current.on("wind") && result.current.on("radar") && result.current.on("clouds")).toBe(true);
    expect(result.current.on("icing")).toBe(false);
    expect(window.localStorage.getItem("skytrace-radar")).toBe("on");
    expect(window.localStorage.getItem("skytrace-clouds")).toBe("on");
    const stored = readPreferences(window.localStorage.getItem("skytrace-weather"));
    expect(stored).toEqual({ on: { wind: true }, windLevel: "FL180", windStyle: "both" });
  });

  it("publishes and clears the status of a layer", () => {
    const { result } = renderHook(() => useWeatherStatuses());
    act(() => setWeatherStatus("wind", { state: "ok", time: 10, timeKind: "forecast" }));
    expect(result.current.wind).toEqual({ state: "ok", time: 10, timeKind: "forecast" });
    act(() => setWeatherStatus("wind", undefined));
    expect(result.current.wind).toBeUndefined();
  });
});

it("puts regional radars together after the global layers", () => {
  const order = WEATHER_GROUPS.flatMap(group => WEATHER_SECTIONS.filter(s => s.group === group).map(s => s.id));
  expect(order.slice(-2)).toEqual(["radarNorthAmerica", "radarAustralia"]);
});
