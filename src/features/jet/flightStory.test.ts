import { describe, expect, it } from "vitest";
import type { TrackPoint } from "../../shared/types";
import { flightStory, readTrack } from "./flightStory";

const start = 1_800_000_000;
/** A point a minute: altitude in metres, heading in degrees. */
const track = (points: [altitude: number | null, heading: number, ground?: boolean][]): TrackPoint[] =>
  points.map(([altitude, heading, ground], minute) => [start + minute * 60, 48 + minute / 50, 2, altitude, heading, ground ?? false]);
const at = (path: TrackPoint[]) => path[path.length - 1][0];

describe("the story of a flight", () => {
  it("tells a climb, a level stretch and a descent apart", () => {
    const path = track([[0, 90, true], [600, 90], [3000, 90], [6000, 90], [9000, 90], [9000, 90], [9010, 90], [9000, 90], [9000, 90], [9000, 90], [9000, 90], [6500, 90], [4000, 90]]);
    expect(readTrack(path, at(path)).phases.map(({ kind }) => kind)).toEqual(["climb", "level", "descent"]);
  });
  it("recognises a holding pattern, and says which way it turned", () => {
    const path = track(Array.from({ length: 13 }, (_, i) => [3000, (i * 60) % 360]));
    expect(readTrack(path, at(path)).loops).toEqual({ turns: 2, side: "right", minutes: 12 });
    expect(flightStory(path, at(path), false)).toContain("2 full turns to the right");
    expect(flightStory(path, at(path), true)).toContain("2 tours complets par la droite");
  });
  it("does not take a zigzag or an ordinary approach for a hold", () => {
    const zigzag = track(Array.from({ length: 12 }, (_, i) => [3000, i % 2 ? 0 : 90]));
    expect(readTrack(zigzag, at(zigzag)).loops).toBeNull();
    const approach = track([[3000, 0], [2500, 60], [2000, 120], [1500, 180], [1000, 180]]);
    expect(readTrack(approach, at(approach)).loops).toBeNull();
  });
  it("reads only the last part of a long track, and never across a loss of signal", () => {
    const old = track(Array.from({ length: 13 }, (_, i) => [3000, (i * 60) % 360]));
    const recent = track([[9000, 90], [9000, 90], [9000, 90]]).map((point) => [point[0] + 7200, ...point.slice(1)] as TrackPoint);
    const { phases, loops } = readTrack([...old, ...recent], at(recent));
    expect(loops).toBeNull();
    expect(phases).toHaveLength(1);
  });
  it("says nothing without enough of the track", () => {
    expect(flightStory([], start, true)).toBeNull();
    expect(flightStory(track([[3000, 90]]), start, true)).toBeNull();
    expect(flightStory(track([[null, 90], [null, 90], [null, 90]]), start + 120, true)).toBeNull();
  });
});

it("times the turn alone, not the straight flight around it", () => {
  for (const headings of [[0, 90, 180, 270, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 90, 180, 270, 0]])
    expect(readTrack(headings.map((heading, i) => [i * 60, 48, 2, 3000, heading, false] as never), 660).loops).toMatchObject({ turns: 1, minutes: 4 });
});
it("starts a climb from the height of the airport", () => {
  const path = [[0, 0, 0, 1600, 90, true], [60, 0, 0, 1600, 90, true], [120, 0, 0, 1900, 90, false], [180, 0, 0, 2500, 90, false]] as never[];
  expect(readTrack(path, 200).phases[0]).toMatchObject({ kind: "climb", from: 1600 });
});
