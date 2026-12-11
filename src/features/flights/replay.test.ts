import { describe, expect, it } from "vitest";
import type { TrackPoint } from "../../shared/types";
import { REPLAY_GAP_SECONDS, replayBounds, replayPoints, sampleReplay } from "./replay";

const p = (time: number, lat: number, lon: number, alt: number | null = null, heading: number | null = null, ground: boolean | null = false): TrackPoint => [time, lat, lon, alt, heading, ground];

describe("replay", () => {
  const points = replayPoints([p(200, 11, 21, 2000, 90), p(100, 10, 20, 1000, 80), [Number.NaN, 0, 0, null, null, null]]);

  it("orders points, drops unusable ones and reports the recorded span", () => {
    expect(points.map((point) => point[0])).toEqual([100, 200]);
    expect(replayBounds(points)).toEqual({ start: 100, end: 200 });
    expect(replayBounds(points.slice(0, 1))).toBeNull();
  });

  it("interpolates position, altitude and heading between recorded points", () => {
    const sample = sampleReplay(points, 150)!;
    expect(sample.position[0]).toBeCloseTo(10.5);
    expect(sample.position[1]).toBeCloseTo(20.5);
    expect(sample.altitude).toBeCloseTo(1500);
    expect(sample.heading).toBeCloseTo(85);
    expect(sample.inGap).toBe(false);
  });

  it("clamps outside the recording and returns the exact point on a boundary", () => {
    expect(sampleReplay(points, 0)!.position).toEqual([10, 20]);
    expect(sampleReplay(points, 999)!.position).toEqual([11, 21]);
    expect(sampleReplay(points, 200)!.altitude).toBe(2000);
  });

  it("holds the earlier point across a recording gap instead of inventing a path", () => {
    const gappy = [p(0, 0, 0), p(REPLAY_GAP_SECONDS + 1, 5, 5)];
    const sample = sampleReplay(gappy, 100)!;
    expect(sample.inGap).toBe(true);
    expect(sample.position).toEqual([0, 0]);
  });

  it("crosses the date line the short way and turns headings through north", () => {
    const wrap = [p(0, 0, 179, null, 350), p(100, 0, -179, null, 10)];
    const sample = sampleReplay(wrap, 50)!;
    expect(Math.abs(sample.position[1])).toBeCloseTo(180);
    expect(sample.heading).toBeCloseTo(0);
  });

  it("returns null without points", () => {
    expect(sampleReplay([], 1)).toBeNull();
  });
});
