import { describe, expect, it } from "vitest";
import type { Flight } from "../../shared/types";
import { fromModel } from "./actions";
import { local } from "./jet";

const plane = (callsign: string, extra: Partial<Flight> = {}) =>
  ({ icao24: callsign, callsign, on_ground: false, velocity: 200, baro_altitude: 9000, ...extra }) as Flight;
const traffic = [
  plane("AFR12", { airline_name: "Air France", aircraft_type: "A320" }),
  plane("UAE7", { airline_name: "Emirates", aircraft_type: "A388", velocity: 260 }),
];
const ask = (text: string) => local(text, { flight: null, traffic, fr: true });

describe("weather commands", () => {
  it.each([
    ["Montre la pluie", ["radar"], true],
    ["active le radar météo", ["radar"], true],
    ["affiche les nuages", ["clouds"], true],
    ["mets le vent sur la carte", ["wind"], true],
    ["affiche la foudre et les turbulences", ["lightning", "turbulence"], true],
    ["où pleut-il ?", ["radar"], true],
    ["show the rain radar", ["radar"], true],
    ["turn off the clouds", ["clouds"], false],
    ["enlève les nuages", ["clouds"], false],
    ["enlève la météo", [], false],
    ["vire toute la météo de la carte", [], false],
    ["tu peux couper le radar stp", ["radar"], false],
  ])("%s", (text, layers, on) => expect(ask(text)?.weather).toEqual({ layers, on }));

  it("opens the panel when no layer is named, and leaves weather questions to the model", () => {
    expect(ask("montre la météo")).toEqual({ menu: "Weather" });
    expect(ask("change la météo")).toEqual({ menu: "Weather" });
    expect(ask("montre la météo à Nice")).toBeNull();
    expect(ask("comment activer le radar ?")?.weather).toBeUndefined();
  });
});

describe("filter commands", () => {
  it("sets an altitude window", () => {
    expect(ask("montre les avions au-dessus de 30000 pieds")).toEqual({ minFt: 30000 });
    expect(ask("filtre en dessous de 3000 m")).toEqual({ maxFt: 9843 });
    expect(ask("show planes above 35 000 ft")).toEqual({ minFt: 35000 });
  });
  it("understands a request to add or remove a filter", () => {
    expect(ask("mets un filtre Air France")).toEqual({ query: "air france" });
    expect(ask("ajoute un filtre sur les militaires")).toEqual({ military: true });
    expect(ask("mets un filtre")).toEqual({ menu: "Filters" });
    expect(ask("enlève le filtre")).toEqual({ reset: true });
  });
});

describe("opening a flight", () => {
  it("opens one of those in view", () => {
    expect(ask("ouvre un avion")?.flight?.callsign).toBe("AFR12");
    expect(ask("ouvre un A380")?.flight?.callsign).toBe("UAE7");
    expect(ask("montre les A380")).toEqual({ type: "A388" });
  });
  it("looks up a flight number that is not in view", () => {
    expect(ask("ouvre le vol AF1234")).toEqual({ callsign: "af1234" });
    expect(ask("suis le vol EZY45TU")).toEqual({ callsign: "ezy45tu" });
    expect(ask("BAW117")).toEqual({ callsign: "baw117" });
  });
});

describe("what the model may ask for", () => {
  const run = (action: unknown) => fromModel(action, traffic);
  it("accepts the listed actions", () => {
    expect(run({ do: "weather", layers: ["radar", "nope"], on: true })).toEqual({ weather: { layers: ["radar"], on: true } });
    expect(run({ do: "filter", airline: "Air France", types: "a380", military: false, minFt: 20000 }))
      .toEqual({ query: "air france", type: "A388", minFt: 20000 });
    expect(run({ do: "reset" })).toEqual({ reset: true });
    expect(run({ do: "flight", pick: "fastest" })?.flight?.callsign).toBe("UAE7");
    expect(run({ do: "flight", pick: "any", airline: "air france" })?.flight?.callsign).toBe("AFR12");
    expect(run({ do: "flight", callsign: "AF 1234" })).toEqual({ callsign: "af1234" });
    expect(run({ do: "airport", place: "Nice" })).toEqual({ place: "nice" });
  });
  it.each([
    null, "reset", {}, { do: "delete" }, { do: "weather", layers: ["nope"], on: true },
    { do: "weather", layers: "radar", on: true }, { do: "filter" }, { do: "filter", minFt: -5 },
    { do: "filter", types: "<script>" }, { do: "flight", callsign: "http://x" }, { do: "airport", place: "" },
  ])("refuses %j", (action) => expect(run(action)).toBeNull());
});
