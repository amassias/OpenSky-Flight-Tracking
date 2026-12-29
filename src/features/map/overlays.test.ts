import { describe, expect, it } from "vitest";
import { latestMeteosatTime } from "./overlays";
import { SATELLITE_SOURCE, ORTHO_SOURCE, SATELLITE_FADE_END } from "./satellite";

const NOW = Date.parse("2026-12-11T22:00:00Z") / 1000;

describe("satellite basemap", () => {
  it("uses the attributed open mosaic and stops overscaling it at street zoom", () => {
    expect(SATELLITE_SOURCE.tiles[0]).toContain("s2cloudless_3857/default/g/{z}/{y}/{x}");
    expect(SATELLITE_SOURCE.attribution).toContain("2016 &amp; 2017");
    expect(SATELLITE_SOURCE.maxzoom).toBe(14);
    expect(SATELLITE_FADE_END).toBeLessThanOrEqual(16);
  });

  it("limits the French orthophotos to close views within their footprint", () => {
    expect(ORTHO_SOURCE.tiles[0]).toContain("data.geopf.fr/wmts");
    expect(ORTHO_SOURCE.minzoom).toBeGreaterThanOrEqual(12);
    expect(ORTHO_SOURCE.bounds).toEqual([-5.3, 41.3, 9.7, 51.2]);
  });
});

describe("latestMeteosatTime", () => {
  const capabilities = (extent: string) => `<Layer><Dimension name="time" default="current" units="ISO8601">${extent}</Dimension></Layer>`;

  it("reads the end of a time range", () => {
    expect(latestMeteosatTime(capabilities("2020-09-01T00:00:00.000Z/2026-12-11T21:30:00.000Z/PT15M"), NOW)).toBe("2026-12-11T21:30:00.000Z");
  });

  it("reads the last instant of a list", () => {
    expect(latestMeteosatTime(capabilities("2026-12-11T21:00:00.000Z, 2026-12-11T21:15:00.000Z"), NOW)).toBe("2026-12-11T21:15:00.000Z");
  });

  it("refuses an image that is too old, a missing dimension or garbage", () => {
    expect(latestMeteosatTime(capabilities("2020-09-01T00:00:00.000Z/2026-12-11T18:00:00.000Z/PT15M"), NOW)).toBeNull();
    expect(latestMeteosatTime("<Layer/>", NOW)).toBeNull();
    expect(latestMeteosatTime(capabilities("soon"), NOW)).toBeNull();
  });
});
