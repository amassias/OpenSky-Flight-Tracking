import { describe, expect, it, vi } from "vitest";
import { findSatelliteDate, latestMeteosatTime, utcDate } from "./overlays";

const NOW = Date.parse("2026-12-11T22:00:00Z") / 1000;

describe("findSatelliteDate", () => {
  it("returns the newest day the service has an image for, starting from yesterday", async () => {
    const asked: string[] = [];
    const date = await findSatelliteDate(NOW, async (day) => { asked.push(day); return day <= "2026-12-08"; });
    expect(date).toBe("2026-12-08");
    expect(asked).toEqual(["2026-12-10", "2026-12-09", "2026-12-08"]);
  });

  it("skips days whose request fails and gives up after the look-back window", async () => {
    const hasTile = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue(false);
    expect(await findSatelliteDate(NOW, hasTile)).toBeNull();
    expect(hasTile).toHaveBeenCalledTimes(10);
  });

  it("formats UTC dates", () => {
    expect(utcDate(NOW)).toBe("2026-12-11");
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
