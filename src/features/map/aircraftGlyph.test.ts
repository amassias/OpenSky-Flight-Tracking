import { describe, expect, it } from "vitest";
import { aircraftGlyph } from "./aircraftGlyph";

describe("aircraftGlyph", () => {
  it("draws the exact model when the catalogue has it", () => {
    const glyph = aircraftGlyph({ aircraft_type: "A320" });
    expect(glyph.model?.id).toBe("a320");
    expect(glyph.shape).toBe("a320");
  });

  it("falls back to the class of an unmapped type, not to an airliner", () => {
    expect(aircraftGlyph({ aircraft_type: "F16" })).toMatchObject({ model: null, shape: "military-fighter" });
  });

  it("keeps an aircraft without metadata neutral", () => {
    expect(aircraftGlyph({})).toMatchObject({ model: null, kind: "unknown", shape: "unknown" });
  });

  it("draws an A380 larger than an A320, and an A320 larger than a light aircraft", () => {
    const size = (aircraft_type: string) => aircraftGlyph({ aircraft_type }).size;
    expect(size("A388")).toBeGreaterThan(size("A320"));
    expect(size("A320")).toBeGreaterThan(size("C172"));
  });
});
