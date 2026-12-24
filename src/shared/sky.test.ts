import { describe, expect, it } from "vitest";
import { isNight, skyKind } from "./sky";

describe("sky of a report", () => {
  it("puts weather before clouds, and the worst of it first", () => {
    expect(skyKind("+TSRA", "BKN")).toBe("storm");
    expect(skyKind("-RASN", "OVC")).toBe("snow");
    expect(skyKind("-RA BR", "OVC")).toBe("rain");
    expect(skyKind("BCFG", "FEW")).toBe("fog");
    expect(skyKind(null, "OVC")).toBe("cloudy");
    expect(skyKind(null, "SCT")).toBe("partly");
  });
  it("shows a clear sky as a moon at night, and says nothing without a report", () => {
    expect(skyKind(null, "CAVOK")).toBe("clear");
    expect(skyKind(null, "CAVOK", true)).toBe("night");
    expect(skyKind(null, null)).toBeNull();
  });
  it("knows night from day, polar winter included", () => {
    expect(isNight(48.7, 2.4, Date.UTC(2026, 9, 8, 12))).toBe(false);
    expect(isNight(48.7, 2.4, Date.UTC(2026, 9, 8, 0))).toBe(true);
    expect(isNight(-33.9, 151.2, Date.UTC(2026, 9, 8, 0))).toBe(false);
    expect(isNight(78, 15, Date.UTC(2026, 11, 24, 12))).toBe(true);
  });
});
