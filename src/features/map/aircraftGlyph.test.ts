import { describe, expect, it } from "vitest";
import { aircraftGlyph, glyphImageUrl } from "./aircraftGlyph";
import { aircraftSilhouette } from "./aircraftSilhouette";

const parse = (svg: string) => new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;

describe("aircraftGlyph", () => {
  it("names the model only when the drawing is of its type or family", () => {
    expect(aircraftGlyph({ aircraft_type: "A320" }).model).toMatchObject({ id: "a320", match: "type" });
    expect(aircraftGlyph({ aircraft_type: "E190" }).model).toMatchObject({ id: "e195", match: "family" });
    expect(aircraftGlyph({ aircraft_category: "A7" })).toMatchObject({ model: null, silhouette: { id: "ec35" } });
    expect(aircraftGlyph({})).toMatchObject({ model: null, silhouette: { id: "plane" } });
  });

  it("takes the colour of the marker and turns only the rotor of a helicopter", () => {
    const plane = parse(aircraftGlyph({ aircraft_type: "B738" }).glyph.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
    expect(plane.querySelector("path")!.hasAttribute("fill")).toBe(false);
    expect(plane.querySelector(".aircraft-model-rotor")).toBeNull();
    expect(aircraftGlyph({ aircraft_type: "R44" }).glyph).toMatch(/class="aircraft-model-rotor" style="transform-origin:\d+px \d+px"/);
  });
});

describe("glyphImageUrl", () => {
  it("is a self-contained image with the edge under the coloured shape", () => {
    const url = glyphImageUrl(aircraftSilhouette({ aircraft_type: "EC35" }), "#ffd21f", "#2b2300", 50);
    const svg = parse(decodeURIComponent(url.slice(url.indexOf(",") + 1)));
    expect(svg.getAttribute("width")).toBe("50");
    const [edge, shape] = svg.querySelectorAll("path");
    expect(edge.getAttribute("stroke")).toBe("#2b2300");
    expect(shape.getAttribute("fill")).toBe("#ffd21f");
    // The rotor is part of the same path, so it shows no seam over the body.
    expect(shape.getAttribute("d")).toBe(edge.getAttribute("d"));
    expect(svg.querySelector("use, filter")).toBeNull();
  });
});
