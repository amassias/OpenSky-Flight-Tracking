import { describe, expect, it } from "vitest";
import catalogue from "../../../data/aircraft-silhouettes/catalogue.json";
import { aircraftTypology, type AircraftTypologyInput } from "./aircraftTypology";

const examples = [
  ["A388", "four-engine-heavy"],
  ["B744", "four-engine-heavy"],
  ["A346", "four-engine-heavy"],
  ["B77W", "twin-wide-body"],
  ["A359", "twin-wide-body"],
  ["A320", "narrow-body"],
  ["B38M", "narrow-body"],
  ["CRJ9", "regional-jet"],
  ["E145", "regional-jet"],
  ["E190", "regional-jet-underwing"],
  ["B462", "regional-jet-four-engine"],
  ["AT76", "twin-turboprop"],
  ["DH8D", "twin-turboprop"],
  ["PC12", "single-turboprop"],
  ["TBM9", "single-turboprop"],
  ["GL7T", "business-jet"],
  ["C172", "light-piston-single"],
  ["DA62", "light-piston-twin"],
  ["AS21", "glider"],
  ["H145", "helicopter"],
  ["SHIP", "balloon-airship"],
  ["F16", "military-fighter"],
  ["C130", "military-transport"],
  ["MQ9", "drone"],
  ["GRND", "ground-vehicle"],
  ["ULAC", "ultralight"],
  ["ZZZZ", "unknown"],
] as const;

describe("aircraftTypology", () => {
  it.each(examples)("maps ICAO code %s to %s", (aircraft_type, id) => {
    expect(aircraftTypology({ aircraft_type }).id).toBe(id);
  });

  it("assigns a typology and scale to every type in the current model catalogue", () => {
    for (const aircraft_type of Object.keys(catalogue.types)) {
      expect(aircraftTypology({ aircraft_type }).id, aircraft_type).not.toBe("unknown");
    }
  });

  it("uses a known code before conflicting profile, emitter and military signals", () => {
    expect(aircraftTypology({
      aircraft_type: " a320 ",
      aircraft_description: "Twin-engine helicopter",
      aircraft_category: "A7",
      category: 8,
      military: true,
    }).id).toBe("narrow-body");
    expect(aircraftTypology({ aircraft_type: "C130", military: false }).id).toBe("military-transport");
  });

  it.each<[AircraftTypologyInput, string]>([
    [{ aircraft_description: "Twin-engine piston aircraft", aircraft_category: "B1" }, "light-piston-twin"],
    [{ aircraft_description: "Single-engine turboprop" }, "single-turboprop"],
    [{ aircraft_description: "Turboprop, twin-engine" }, "twin-turboprop"],
    [{ aircraft_description: "Twin-tail single-engine piston" }, "light-piston-single"],
    [{ aircraft_description: "Business jet" }, "business-jet"],
    [{ aircraft_description: "Transport aircraft", military: true }, "military-transport"],
    [{ aircraft_description: "fighter jet", military: true }, "military-fighter"],
    [{ aircraft_description: "unmanned helicopter" }, "drone"],
    [{ aircraft_type: "ZZZZ", aircraft_category: " b1 " }, "glider"],
    [{ aircraft_category: "B2" }, "balloon-airship"],
    [{ aircraft_category: "B4" }, "ultralight"],
    [{ aircraft_category: "B6" }, "drone"],
    [{ aircraft_category: "A7" }, "helicopter"],
    [{ aircraft_category: "C1" }, "ground-vehicle"],
    [{ aircraft_category: "C2" }, "ground-vehicle"],
    [{ category: 7 }, "unknown"],
    [{ category: 8 }, "helicopter"],
    [{ category: 9 }, "glider"],
    [{ category: 10 }, "balloon-airship"],
    [{ category: 12 }, "ultralight"],
    [{ category: 14 }, "drone"],
    [{ category: 16 }, "ground-vehicle"],
    [{ category: 17 }, "ground-vehicle"],
    [{ category: 18 }, "unknown"],
    [{ category: 9, aircraft_category: "A0" }, "glider"],
    [{ category: 10, aircraft_category: "B1" }, "glider"],
    [{ category: 9, aircraft_category: "A5" }, "unknown"],
    [{ aircraft_category: "A5" }, "unknown"],
    [{ aircraft_category: "A1" }, "unknown"],
    [{ aircraft_category: "A6", military: true }, "unknown"],
    [{ aircraft_description: "Cessna" }, "unknown"],
    [{ aircraft_description: "Unknown", military: true }, "unknown"],
    [{ aircraft_type: "UNKNOWN", category: Number.NaN }, "unknown"],
    [{ aircraft_type: "constructor", aircraft_category: "constructor" }, "unknown"],
    [{ aircraft_type: null, aircraft_description: null, category: null, aircraft_category: null, military: null }, "unknown"],
  ])("classifies %j as %s", (input, id) => {
    expect(aircraftTypology(input).id).toBe(id);
  });

  it("ignores operator, registration and callsign fields on a richer feed object", () => {
    const input = {
      aircraft_type: null,
      operator: "Airbus",
      airline: "Embraer",
      registration: "N747",
      callsign: "A388",
    };
    expect(aircraftTypology(input)).toEqual(aircraftTypology({}));
  });

  it("orders CSS sizes by span, including different sizes in the same class", () => {
    const sizes = ["ULAC", "C172", "CRJ9", "A320", "B763", "A359", "A388"]
      .map(aircraft_type => aircraftTypology({ aircraft_type }).sizePx);
    expect(sizes[0]).toBe(16);
    expect(sizes.at(-1)).toBe(36);
    expect(sizes.every((size, index) => index === 0 || size > sizes[index - 1])).toBe(true);
    expect(aircraftTypology({ aircraft_type: "B744" }).sizePx)
      .toBeLessThan(aircraftTypology({ aircraft_type: "A388" }).sizePx);
  });

  it("renders distinct, centered, symmetric solid paths with finite coordinates", () => {
    const glyphs = new Map(examples.map(([aircraft_type, id]) => [id, aircraftTypology({ aircraft_type }).symbolSvg]));
    expect(new Set(glyphs.values()).size).toBe(glyphs.size);

    for (const [id, svg] of glyphs) {
      const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
      expect(root.localName, id).toBe("svg");
      expect(root.getAttribute("viewBox"), id).toBe("0 0 64 64");
      expect(root.getAttribute("fill"), id).toBe("currentColor");
      expect(svg, id).not.toMatch(/NaN|Infinity|<use|stroke=/);

      const [top, bottom, rotor] = Array.from(root.children);
      expect(root.children.length, id).toBe(id === "helicopter" ? 3 : 2);
      // Only a helicopter turns a part of itself: its rotor sits over the mirrored body.
      expect(rotor?.getAttribute("class"), id).toBe(id === "helicopter" ? "aircraft-model-rotor" : undefined);
      expect(top.localName, id).toBe("g");
      expect(bottom.localName, id).toBe("g");
      expect(top.hasAttribute("transform"), id).toBe(false);
      expect(bottom.getAttribute("transform"), id).toBe("translate(0 64) scale(1 -1)");
      expect(bottom.innerHTML, id).toBe(top.innerHTML);

      const points: number[][] = [];
      const commandArity = { M: 2, L: 2, Q: 4, C: 6, Z: 0 };
      for (const path of top.children) {
        expect(path.localName, id).toBe("path");
        const d = path.getAttribute("d") ?? "";
        expect(d, id).toMatch(/^(?:[MLQC] (?:\d+(?:\.\d+)? +)+|Z ?)+$/);
        for (const [command, argumentsText] of Array.from(d.matchAll(/([MLQCZ])([^MLQCZ]*)/g), match => match.slice(1))) {
          const argumentsCount = argumentsText.trim().split(/\s+/).filter(Boolean).length;
          expect(argumentsCount, `${id} ${command}`).toBe(commandArity[command as keyof typeof commandArity]);
        }
        const coordinates = d.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
        for (let i = 0; i < coordinates.length; i += 2) {
          points.push([coordinates[i], coordinates[i + 1]]);
        }
      }
      const xs = points.map(([x]) => x);
      expect(Math.min(...xs) + Math.max(...xs), id).toBe(64);
      expect(points.every(([x, y]) => x >= 0 && x <= 64 && y >= 0 && y <= 34), id).toBe(true);
    }
  });
});
