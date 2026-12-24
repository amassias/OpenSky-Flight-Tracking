import { describe, expect, it } from "vitest";
import {
  areaFeatures, barbParts, barbsInView, colorAt, HEAVY_RAIN_STOPS, latestWmsTime, NORTH_AMERICA_RADAR, paintGrid, RAIN_STOPS, readGrid, readStations, sampleGrid, selectAreas, windAt, wmsTiles,
  type GridResponse, type WeatherAdvisory,
} from "./weatherData";

const NOW = Date.parse("2026-12-24T19:00:00Z") / 1000;
const advisory = (id: string, changes: Partial<WeatherAdvisory> = {}): WeatherAdvisory => ({
  id, kind: "sigmet", region: null, hazard: "thunderstorm", qualifier: null, base_ft: null, top_ft: null, base_label: null, valid_from: NOW - 60, valid_to: NOW + 60, raw: id,
  polygons: [[[0, 0], [1, 0], [1, 1], [0, 0]]], ...changes,
});
const encode = (values: number[]) => btoa(String.fromCharCode(...values.map((value) => value & 255)));
/** 4 columns of 90°, 3 rows of 90°. */
const response = (planes: Record<string, string>, scale = 2): GridResponse => ({ grid: { nx: 4, ny: 3, step: 90 }, planes, scale, run_at: NOW - 3600, valid_at: NOW });
const wind = (u: number, v: number) => readGrid(response({ u: encode(Array(12).fill(u)), v: encode(Array(12).fill(v)) }));

describe("selectAreas", () => {
  const ice = advisory("ice", { hazard: "icing" });
  const high = advisory("high", { top_ft: 39_000 });
  const usHigh = advisory("airmet", { kind: "airmet", hazard: "turbulence", top_ft: 39_000 });

  it("draws an area once, by its most specific layer, and still counts it for the others", () => {
    const { drawn, count } = selectAreas([ice, high, usHigh], ["sigmet", "icing", "highLevel"], NOW);
    expect(drawn.icing).toEqual([ice]);
    expect(drawn.highLevel).toEqual([high]);
    expect(drawn.sigmet).toEqual([usHigh]);
    expect(count).toEqual({ icing: 1, highLevel: 1, sigmet: 3 });
  });

  it("leaves out areas outside their validity", () => {
    const { count } = selectAreas([advisory("old", { valid_to: NOW }), advisory("next", { valid_from: NOW + 1 })], ["sigmet"], NOW);
    expect(count.sigmet).toBe(0);
  });

  it("keeps every part of an area", () => {
    const [feature] = areaFeatures([advisory("a", { polygons: [[[0, 0]], [[5, 5]]] })]).features;
    expect(feature.geometry).toEqual({ type: "MultiPolygon", coordinates: [[[[0, 0]]], [[[5, 5]]]] });
  });
});

describe("latestWmsTime", () => {
  const document = (extent: string) => `<Layer><Dimension name="time" default="x" units="ISO8601">${extent}</Dimension></Layer>`;
  it("reads the end of a range and the last of a list", () => {
    expect(latestWmsTime(document("2026-12-24T15:54:00Z/2026-12-24T18:54:00Z/PT6M"), NOW, 1800)).toBe(NOW - 360);
    expect(latestWmsTime(document("2026-12-24T18:30:00.000Z,2026-12-24T18:45:00.000Z"), NOW, 1800)).toBe(NOW - 900);
  });
  it("refuses an old, future, malformed or missing time", () => {
    expect(latestWmsTime(document("2026-12-24T18:00:00Z"), NOW, 1800)).toBeNull();
    expect(latestWmsTime(document("2026-12-24T21:00:00Z"), NOW, 1800)).toBeNull();
    expect(latestWmsTime(document("current"), NOW, 1800)).toBeNull();
    expect(latestWmsTime("<html>", NOW, 1800)).toBeNull();
  });
  it("asks for tiles of exactly that time", () => {
    expect(wmsTiles(NORTH_AMERICA_RADAR, NOW - 360)).toContain("&time=2026-12-24T18:54:00Z");
  });
});

describe("forecast grid", () => {
  it("reads signed components and gives the direction the wind comes from", () => {
    const westerly = windAt(wind(30, 0), 12, 40);
    expect(westerly.speed).toBeCloseTo(60);
    expect(westerly.from).toBeCloseTo(270);
    expect(windAt(wind(0, -25), 12, 40).from).toBeCloseTo(0);
    expect(windAt(wind(0, 25), 12, 40).from).toBeCloseTo(180);
  });
  it("interpolates across the date line and the Greenwich column", () => {
    const grid = readGrid(response({ rate: encode([0, 0, 0, 0, 10, 20, 30, 40, 0, 0, 0, 0]) }, 0.1));
    expect(sampleGrid(grid, "rate", -45, 0)).toBeCloseTo(2.5);
    expect(sampleGrid(grid, "rate", 180, 0)).toBeCloseTo(3);
    expect(sampleGrid(grid, "rate", -180, 0)).toBeCloseTo(3);
  });
  it("refuses a grid of the wrong size", () => {
    expect(() => readGrid(response({ rate: encode([1, 2]) }))).toThrow();
  });
  it("paints heavy rain only where it is heavy", () => {
    const light = readGrid(response({ rate: encode(Array(12).fill(20)) }, 0.1));
    const heavy = readGrid(response({ rate: encode(Array(12).fill(40)) }, 0.1));
    expect(paintGrid(light, "rate", HEAVY_RAIN_STOPS, 4)[3]).toBe(0);
    expect(paintGrid(light, "rate", RAIN_STOPS, 4)[3]).toBeGreaterThan(0);
    expect(paintGrid(heavy, "rate", HEAVY_RAIN_STOPS, 4)[3]).toBeGreaterThan(0);
    expect(colorAt(RAIN_STOPS, 99)).toEqual([255, 69, 58, 235]);
  });
});

describe("wind barbs", () => {
  it("stay in place when the map moves", () => {
    const grid = wind(20, 0);
    const first = barbsInView(grid, { west: 0, east: 20, south: 40, north: 50 }, 5);
    const moved = barbsInView(grid, { west: 5, east: 25, south: 40, north: 50 }, 5.4);
    expect(first.length).toBeGreaterThan(3);
    const known = new Set(first.map((barb) => `${barb.longitude}`));
    expect(moved.some((barb) => known.has(`${barb.longitude}`))).toBe(true);
    expect(barbsInView(grid, { west: -180, east: 180, south: -85, north: 85 }, 9).length).toBe(1500);
  });
  it("splits a speed into pennants, barbs and half barbs", () => {
    expect(barbParts(2)).toEqual({ knots: 0, pennants: 0, full: 0, half: 0 });
    expect(barbParts(66)).toEqual({ knots: 65, pennants: 1, full: 1, half: 1 });
    expect(barbParts(128)).toEqual({ knots: 130, pennants: 2, full: 3, half: 0 });
  });
});

describe("readStations", () => {
  it("names the columns and drops reports that have aged past two hours", () => {
    const table = { fields: ["icao", "observed_at"], stations: [["LFPG", NOW - 600], ["OLDD", NOW - 7300]], newest_at: NOW - 600 };
    expect(readStations(table, NOW)).toEqual([{ icao: "LFPG", observed_at: NOW - 600 }]);
  });
});
