import { describe, expect, it } from "vitest";
import type { TrackPoint } from "../../shared/types";
import { compareBounds, compareSeries } from "./compare";

const point = (time: number, altitude: number | null) => [time, 0, 0, altitude, 0, false] as unknown as TrackPoint;

describe("compareSeries", () => {
  it("measures time from the first altitude fix and skips points without altitude", () => {
    const series = compareSeries("a", "AFR1", [point(1000, null), point(1060, 100), point(1180, 3000)]);
    expect(series?.points).toEqual([[0, 100], [2, 3000]]);
  });

  it("needs two altitude fixes", () => {
    expect(compareSeries("a", "AFR1", [point(1000, 100)])).toBeNull();
  });

  it("thins very long traces but keeps the last point", () => {
    const path = Array.from({ length: 2000 }, (_, i) => point(i * 10, i));
    const series = compareSeries("a", "X", path)!;
    expect(series.points.length).toBeLessThanOrEqual(401);
    expect(series.points.at(-1)![1]).toBe(1999);
  });
});

describe("compareBounds", () => {
  it("spans both flights", () => {
    const a = { icao24: "a", label: "A", points: [[0, 100], [30, 9000]] as Array<[number, number]> };
    const b = { icao24: "b", label: "B", points: [[0, 100], [90, 3000]] as Array<[number, number]> };
    expect(compareBounds(a, b)).toEqual({ minutes: 90, altitude: 9450 });
  });
});
