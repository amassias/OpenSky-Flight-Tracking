import { describe, expect, it } from "vitest";
import catalogue from "../../../data/aircraft-silhouettes/shapes.json";
import { AIRCRAFT_BOX, aircraftSilhouette, type AircraftLook } from "./aircraftSilhouette";

const idOf = (look: AircraftLook) => aircraftSilhouette(look).id;

describe("aircraftSilhouette", () => {
  it("draws a known type as itself, whatever the case and spaces of the feed", () => {
    expect(aircraftSilhouette({ aircraft_type: " a388 " })).toMatchObject({ id: "a388", match: "type" });
    expect(aircraftSilhouette({ aircraft_type: "B738" })).toMatchObject({ id: "b738", match: "type" });
    expect(aircraftSilhouette({ aircraft_type: "C172" })).toMatchObject({ id: "c172", match: "type" });
  });

  it("borrows the drawing of a close relative and says so", () => {
    expect(aircraftSilhouette({ aircraft_type: "AT76" })).toMatchObject({ id: "at75", match: "family" });
    expect(aircraftSilhouette({ aircraft_type: "E190" })).toMatchObject({ id: "e195", match: "family" });
    expect(aircraftSilhouette({ aircraft_type: "MD82" })).toMatchObject({ id: "b712", match: "family" });
  });

  it("trusts a known type before the description, the emitter and the military flag", () => {
    expect(idOf({ aircraft_type: "A320", aircraft_description: "Twin-engine helicopter", aircraft_category: "A7", category: 8, military: true })).toBe("a320");
  });

  it.each<[AircraftLook, string]>([
    [{ aircraft_description: "Twin-engine piston aircraft", aircraft_category: "B1" }, "da42"],
    [{ aircraft_description: "Single-engine turboprop" }, "pc12"],
    [{ aircraft_description: "Turboprop, twin-engine" }, "at75"],
    [{ aircraft_description: "Twin-tail single-engine piston" }, "c172"],
    [{ aircraft_description: "Business jet" }, "cj3"],
    [{ aircraft_description: "Transport aircraft", military: true }, "c130"],
    [{ aircraft_description: "fighter jet", military: true }, "f16"],
    [{ aircraft_description: "unmanned helicopter" }, "quadcopter"],
    [{ aircraft_type: "ZZZZ", aircraft_category: " b1 " }, "as21"],
    [{ aircraft_category: "B2" }, "ball"],
    [{ aircraft_category: "A7" }, "ec35"],
    [{ aircraft_category: "C1" }, "vehicle"],
    [{ aircraft_type: "GRND" }, "vehicle"],
    [{ category: 8 }, "ec35"],
    [{ category: 9 }, "as21"],
    [{ category: 14 }, "quadcopter"],
    [{ aircraft_description: "autogyro" }, "gyro"],
    // A Falcon 2000 has two engines, a Falcon 900 three.
    [{ aircraft_type: "F2TH" }, "c750"], [{ aircraft_type: "F900" }, "fa7x"],
    [{ aircraft_type: "DRON" }, "quadcopter"], [{ aircraft_type: "MQ9" }, "q4"], [{ aircraft_type: "GRND" }, "vehicle"],
    // Types without a drawing, by their official description.
    [{ aircraft_type: "TAYD" }, "c172"], [{ aircraft_type: "S55P" }, "r44"], [{ aircraft_type: "MD90" }, "b712"],
    [{ category: 17 }, "vehicle"],
    // OpenSky numbers and local letters are two lists: 7 is a high-performance aircraft, A7 a helicopter.
    [{ category: 7 }, "plane"],
    [{ category: 9, aircraft_category: "A0" }, "as21"],
    [{ category: 10, aircraft_category: "B1" }, "as21"],
    [{ category: 9, aircraft_category: "A5" }, "plane"],
    [{ aircraft_description: "Cessna" }, "plane"],
    [{ aircraft_description: "Unknown", military: true }, "plane"],
    [{ aircraft_type: "constructor", aircraft_category: "constructor" }, "plane"],
    [{ aircraft_type: null, aircraft_description: null, category: null, aircraft_category: null, military: null }, "plane"],
    [{}, "plane"],
  ])("draws %j as %s", (look, id) => {
    expect(idOf(look)).toBe(id);
  });

  it("does not let a weight category pretend to be a type: it only sizes the neutral aircraft", () => {
    const [light, large, heavy] = ["A1", "A3", "A5"].map(aircraft_category => aircraftSilhouette({ aircraft_category }));
    expect([light, large, heavy].map(({ id, match }) => [id, match])).toEqual(Array(3).fill(["plane", "none"]));
    expect(light.size).toBeLessThan(large.size);
    expect(large.size).toBeLessThan(heavy.size);
    expect(aircraftSilhouette({ category: 6 }).size).toBe(heavy.size);
  });

  it("orders sizes like the real aircraft and keeps the smallest legible", () => {
    const sizes = ["C172", "PC12", "AT76", "A320", "B763", "A359", "A388"].map(aircraft_type => aircraftSilhouette({ aircraft_type }).size);
    expect(sizes.every((size, index) => index === 0 || size > sizes[index - 1]), sizes.join()).toBe(true);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(40);
  });

  it("never turns a balloon, which is seen from the side", () => {
    expect(aircraftSilhouette({ aircraft_type: "BALL" }).upright).toBe(true);
    expect(aircraftSilhouette({ aircraft_type: "A320" }).upright).toBeUndefined();
  });
});

describe("the generated catalogue", () => {
  const shapes = Object.entries(catalogue.shapes as Record<string, { metres: number; body: string; detail?: string; rotor?: { x: number; y: number; path: string } }>);

  it("points every type code at a drawing", () => {
    const ids = new Set(shapes.map(([id]) => id));
    for (const [code, target] of Object.entries(catalogue.types)) {
      expect(code).toMatch(/^[A-Z0-9]{2,4}$/);
      expect(ids.has(target.replace("~", "")), code).toBe(true);
    }
  });

  it("holds distinct drawings of plausible size that stay inside the box", () => {
    expect(new Set(shapes.map(([, shape]) => shape.body)).size).toBe(shapes.length);
    for (const [id, shape] of shapes) {
      expect(shape.metres, id).toBeGreaterThan(5);
      expect(shape.metres, id).toBeLessThan(90);
      for (const path of [shape.body, shape.detail, shape.rotor?.path]) {
        if (!path) continue;
        let x = 0, y = 0;
        for (const [, command, x1, y1] of path.matchAll(/([Ml ]|(?=-))(-?\d+)[ ]?(-?\d+)/g)) {
          [x, y] = command === "M" ? [Number(x1), Number(y1)] : [x + Number(x1), y + Number(y1)];
          expect(Math.min(x, y), id).toBeGreaterThanOrEqual(-2);
          expect(Math.max(x, y), id).toBeLessThanOrEqual(AIRCRAFT_BOX + 2);
        }
      }
    }
  });

  it("gives helicopters a rotor that turns around a hub on the fuselage", () => {
    for (const id of ["ec35", "r44", "h60", "nh90"] as const) {
      const { rotor } = aircraftSilhouette({ aircraft_type: id.toUpperCase() });
      expect(rotor, id).toBeDefined();
      expect(Math.abs(rotor!.y - AIRCRAFT_BOX / 2), id).toBeLessThan(25);
    }
    expect(aircraftSilhouette({ aircraft_type: "A320" }).rotor).toBeUndefined();
  });
});
