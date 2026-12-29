import { describe, expect, it } from "vitest";
import { AIRPORT_PIN_METRICS, airportGlyph, type AirportPinSize } from "./airportGlyph";

const sizes = ["small", "medium", "major"] as const satisfies readonly AirportPinSize[];

function svg(size: AirportPinSize, active: boolean) {
  return new DOMParser().parseFromString(airportGlyph({ size, active }), "image/svg+xml").documentElement;
}

describe("airportGlyph", () => {
  it.each(sizes)("aligns the %s teardrop and its exported tip offset", size => {
    const root = svg(size, false);
    const { sizePx: [width, height] } = AIRPORT_PIN_METRICS[size];
    expect(root.localName).toBe("svg");
    expect(root.getAttribute("viewBox")).toBe("0 0 32 40");
    expect(Number(root.getAttribute("width"))).toBe(width);
    expect(Number(root.getAttribute("height"))).toBe(height);
    expect(width / height).toBe(32 / 40);
    expect(root.firstElementChild?.getAttribute("d")).toMatch(/^M 16 40 /);
    expect(root.outerHTML).not.toMatch(/NaN|Infinity/);
  });

  it.each(sizes)("themes the %s pin with a visible ink and a separate active colour", size => {
    const idle = svg(size, false);
    const active = svg(size, true);
    expect(idle.firstElementChild?.getAttribute("fill")).toMatch(/^var\(--airport-pin, #[\da-f]{6}\)$/i);
    expect(active.firstElementChild?.getAttribute("fill")).toMatch(/^var\(--airport-pin-active, #[\da-f]{6}\)$/i);
    expect(active.firstElementChild?.getAttribute("d")).toBe(idle.firstElementChild?.getAttribute("d"));
    expect(active.lastElementChild?.getAttribute("fill")).toBe("var(--airport-pin-ink, #ffffff)");
  });

  it("orders pins by size and uses a simpler symbol on the smallest one", () => {
    const heights = sizes.map(size => AIRPORT_PIN_METRICS[size].sizePx[1]);
    expect(heights[2]).toBeLessThanOrEqual(23);
    expect(heights[0]).toBeLessThan(heights[1]);
    expect(heights[1]).toBeLessThan(heights[2]);
    expect(svg("small", false).lastElementChild?.localName).toBe("circle");
    expect(svg("medium", false).lastElementChild?.localName).toBe("path");
    expect(svg("major", false).lastElementChild?.localName).toBe("path");
  });
});
