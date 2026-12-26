import { describe, expect, it } from "vitest";
import type { Airport, Flight } from "../../shared/types";
import { NO_FILTERS } from "../map/mapFilters";
import { filterMap, findOne } from "./answer";
import type { Criteria } from "./criteria";
import { describeCriteria } from "./describe";
import { airportsOf } from "./destinations";
import type { Turn } from "./history";

const plane = (callsign: string, extra: Partial<Flight> = {}) =>
  ({ callsign, icao24: callsign.toLowerCase(), on_ground: false, time_position: Date.now() / 1000, latitude: 48, longitude: 2, aircraft_type: "A320", ...extra }) as Flight;
const traffic = [plane("AFR1", { latitude: 48.9 }), plane("AFR2", { baro_altitude: 9000 }), plane("DLH3", { aircraft_type: "A388" })];
const world = { fr: true, traffic, filters: NO_FILTERS, view: { latitude: 48, longitude: 2 } };
const french: Criteria = { country: "FR", mode: "find" };

describe("finding one aircraft", () => {
  it("says how many match and how the one shown was chosen", () => {
    const found = findOne(french, world);
    expect(found).toMatchObject({ count: 2, result: { callsign: "AFR2", label: "Air France" } });
    expect(found.answer).toBe("J’en vois 2. Voici le plus proche du centre de la carte.");
    expect(findOne({ sort: "largest", mode: "find" }, world)).toMatchObject({ answer: "Sur 3 avions en vue, voici le plus gros, d’après son type.", result: { callsign: "DLH3" } });
  });
  it("moves on to another one, then says there is no more", () => {
    const seen: Turn[] = [];
    for (const expected of ["AFR2", "AFR1", undefined]) {
      const next = findOne(french, { ...world, seen });
      expect(next.result?.callsign).toBe(expected);
      seen.push({ ...next, question: "", date: 0, fr: true, criteria: { ...french, mode: "filter" } });
    }
  });
  it("blames the filters, the missing data or the view, never the wrong one", () => {
    expect(findOne(french, { ...world, filters: { ...NO_FILTERS, query: "DLH" } })).toMatchObject({ hidden: 2, notice: true });
    expect(findOne({ type: "A320", mode: "find" }, { ...world, filters: { ...NO_FILTERS, query: "AFR1" } }).answer).toContain("Tes filtres en masquent 1 de plus");
    expect(findOne({ country: "PL", mode: "find" }, world).answer).toContain("aucun dans cette vue");
    expect(findOne({ country: "PL", mode: "find" }, { ...world, traffic: [plane("ZZZ9")] }).answer).toContain("aucun de sûr");
    expect(findOne({ to: "nice", mode: "find" }, { ...world, route: { label: "Nice", aircraft: new Map() } }).answer).toContain("aucun vol correspondant à destination de Nice");
  });
});

describe("filtering the map", () => {
  it("names the filter, replaces the previous search and never empties the map", () => {
    const { filters, answer } = filterMap({ country: "FR", mode: "filter" }, { ...world, filters: { ...NO_FILTERS, query: "A388" } });
    expect(filters).toMatchObject({ country: "FR", query: "", label: "Compagnies françaises" });
    expect(answer).toBe("La carte montre 2 avions : compagnies françaises.");
    expect(filterMap({ airline: "Qantas", mode: "filter" }, world).filters).toBeUndefined();
  });
  it("only narrows the current filters for an altitude", () => {
    expect(filterMap({ minFt: 20000, mode: "filter" }, { ...world, filters: { ...NO_FILTERS, query: "AFR" } }).filters).toMatchObject({ query: "AFR", minAltitudeFt: 20000 });
  });
  it("describes a search in both languages", () => {
    expect(describeCriteria({ country: "FR,DE", type: "A320, A20N", mode: "filter" }, false)).toBe("French and German airlines, A320");
    expect(describeCriteria({ country: "EE", mode: "filter" }, true)).toBe("Compagnies : Estonie");
    expect(describeCriteria({ type: "BOEING", minFt: 30000, mode: "filter" }, false)).toBe("Boeing, above 30,000 ft");
  });
});

it("reads several airports for a city, but not its namesakes", () => {
  const airport = (icao: string, city: string, latitude: number, longitude: number, match: Airport["match"] = "name") => ({ icao, city, latitude, longitude, match }) as Airport;
  const hits = [airport("LFPG", "Paris (Roissy)", 49, 2.55), airport("LFPO", "Paris (Orly)", 48.7, 2.36), airport("KPRX", "Paris", 33.6, -95.4), airport("LFAT", "Le Touquet", 50.5, 1.6, "partial")];
  expect(airportsOf("paris", hits).map(({ icao }) => icao)).toEqual(["LFPG", "LFPO"]);
  expect(airportsOf("cdg", [{ ...hits[0], match: "code" }, hits[1]])).toHaveLength(1);
  expect(airportsOf("zz", [hits[3]])).toEqual([]);
});
