import { describe, expect, it } from "vitest";
import { AircraftGlide, turnBetween } from "./aircraftGlide";
import { projectPosition } from "./aircraftMotion";

const plane = (over: Record<string, unknown> = {}) => ({
  icao24: "aa0001", latitude: 49, longitude: 2, velocity: 250, true_track: 90 as number | null, on_ground: false as boolean | null,
  time_position: 1_000 as number | null, last_contact: 1_000, ...over,
});
const eastMetres = (lon: number) => (lon - 2) * 111_320 * Math.cos((49 * Math.PI) / 180);

describe("turnBetween", () => {
  it("takes the short way across north", () => {
    expect(turnBetween(359, 1)).toBe(2);
    expect(turnBetween(1, 359)).toBe(-2);
  });
});

describe("AircraftGlide", () => {
  it("shows the plain projection until a new fix arrives", () => {
    const glide = new AircraftGlide();
    expect(glide.sample(plane(), 1_004)!.position).toEqual(projectPosition(plane(), 1_004));
  });

  it("does not slide backwards once the estimate reaches its age limit", () => {
    const glide = new AircraftGlide(() => false);
    glide.sample(plane(), 1_000);
    glide.sample(plane(), 1_140);
    // Behind the displayed position, and only 10 seconds of estimate left.
    const late = plane({ longitude: plane().longitude - 0.05 });
    let previous = -Infinity;
    for (let now = 1_140.5; now < 1_200; now += 0.5) {
      const east = eastMetres(glide.sample(late, now)!.position[1]);
      expect(east).toBeGreaterThanOrEqual(previous - 0.01);
      previous = east;
    }
  });

  it("applies a new fix at once when motion is reduced", () => {
    const glide = new AircraftGlide(() => true);
    glide.sample(plane(), 1_000);
    glide.sample(plane(), 1_008);
    const next = plane({ latitude: 49.005, true_track: 60, time_position: 1_008 });
    const shown = glide.sample(next, 1_008)!;
    expect(shown.position).toEqual(projectPosition(next, 1_008));
    expect(shown.heading).toBe(60);
  });

  it("neither stops nor reverses when a new fix lies behind the estimate", () => {
    const glide = new AircraftGlide();
    glide.sample(plane(), 1_000);
    let previous = eastMetres(glide.sample(plane(), 1_008)!.position[1]);
    // The aircraft slowed: the fix is 400 m behind where it was being shown.
    const late = plane({ longitude: 2 + 1_600 / (111_320 * Math.cos((49 * Math.PI) / 180)), time_position: 1_008 });
    for (let now = 1_008.1; now < 1_030; now += 0.1) {
      const next = eastMetres(glide.sample(late, now)!.position[1]);
      expect(next - previous).toBeGreaterThan(250 * 0.1 * 0.4);
      expect(next - previous).toBeLessThan(250 * 0.1 * 1.6);
      previous = next;
    }
    expect(glide.sample(late, 1_030)!.position).toEqual(projectPosition(late, 1_030));
  });

  it("turns the nose gradually and by the short way", () => {
    const glide = new AircraftGlide();
    glide.sample(plane({ true_track: 350 }), 1_000);
    const turned = plane({ true_track: 20, time_position: 1_005 });
    glide.sample(turned, 1_005);
    let previous = 350;
    for (let now = 1_005.1; now < 1_007; now += 0.1) {
      const step = turnBetween(previous, glide.sample(turned, now)!.heading);
      expect(step).toBeGreaterThanOrEqual(-1e-9);
      expect(step).toBeLessThan(3);
      previous = glide.sample(turned, now)!.heading;
    }
    expect(glide.sample(turned, 1_007)!.heading).toBeCloseTo(20, 5);
    expect(glide.sample(turned, 1_030)!.heading).toBeCloseTo(20, 5);
  });

  it("keeps the nose aligned with the direction of movement through a 90 degree turn", () => {
    const glide = new AircraftGlide(() => false);
    glide.sample(plane(), 1_000);
    const turned = plane({ true_track: 0 });
    let previous = glide.sample(turned, 1_000)!.position;
    for (let now = 1_000.1; now < 1_009; now += 0.1) {
      const shown = glide.sample(turned, now)!;
      const north = (shown.position[0] - previous[0]) * 111_320;
      const east = eastMetres(shown.position[1]) - eastMetres(previous[1]);
      const bearing = (Math.atan2(east, north) * 180) / Math.PI;
      expect(Math.abs(turnBetween(bearing, shown.heading))).toBeLessThan(3);
      previous = shown.position;
    }
  });

  it("points an aircraft without a reported track along the way it moved", () => {
    const glide = new AircraftGlide();
    glide.sample(plane({ true_track: null }), 1_000);
    const moved = plane({ true_track: null, latitude: 48.9, time_position: 1_010 });
    glide.sample(moved, 1_010);
    expect(glide.sample(moved, 1_030)!.heading).toBeCloseTo(180, 0);
  });

  it("keeps the last known track when a later fix omits it", () => {
    const glide = new AircraftGlide();
    glide.sample(plane({ true_track: 135 }), 1_000);
    expect(glide.sample(plane({ true_track: null, time_position: 1_001 }), 1_010)!.heading).toBeCloseTo(135, 5);
  });

  it("places an aircraft directly when it was not on screen or the correction is implausible", () => {
    const glide = new AircraftGlide();
    glide.sample(plane(), 1_000);
    const far = plane({ latitude: 55, time_position: 1_002 });
    expect(glide.sample(far, 1_002)!.position).toEqual([55, 2]);
    const late = plane({ latitude: 49.05, time_position: 1_100 });
    const other = new AircraftGlide();
    other.sample(plane(), 1_000);
    expect(other.sample(late, 1_100)!.position).toEqual([49.05, 2]);
  });

  it("eases a taxiing aircraft to its new position", () => {
    const glide = new AircraftGlide();
    glide.sample(plane({ on_ground: true, velocity: 5 }), 1_000);
    const next = plane({ on_ground: true, velocity: 5, longitude: 2.001, time_position: 1_001 });
    expect(glide.sample(next, 1_001)!.position[1]).toBeCloseTo(2, 6);
    expect(glide.sample(next, 1_020)!.position[1]).toBeCloseTo(2.001, 6);
  });
});
