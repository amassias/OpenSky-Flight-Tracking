import { expect, it } from "vitest";
import { wanted } from "./context";
import { comparisonPlaces, placeAsked } from "./places";

it.each([
  ["explique moi le METAR de l'aéroport de bordeaux", "bordeaux"],
  ["METAR LFBD", "lfbd"],
  ["Decode the METAR for BOD", "bod"],
  ["Bordeaux METAR", "bordeaux"],
  ["météo à l’aéroport de Bordeaux", "bordeaux"],
  ["TAF LFBD", "lfbd"],
])("%s", (question, place) => {
  expect(wanted(question).conditions).toBe(true);
  expect(placeAsked(question)).toEqual([place]);
});

it("carries a weather topic through a change of city without carrying the old city", async () => {
  const { airportTopic } = await import("./context");
  const topic = airportTopic("Et à Lyon ?", "Explique le METAR de Bordeaux");
  expect(wanted(topic).conditions).toBe(true);
  expect(placeAsked(topic)).toEqual(["lyon"]);
  expect(airportTopic("Et les départs ?", "METAR LFBD")).toBe("Et les départs ?");
});

it.each([
  ["Compare les METAR de Bordeaux et Toulouse", ["bordeaux", "toulouse"]],
  ["Compare weather in New York and London", ["new york", "london"]],
  ["Compare le TAF entre LFBD et LFLL", ["lfbd", "lfll"]],
])("resolves both airports for %s", async (question, expected) => {
  const { comparisonPlaces } = await import("./places");
  expect(comparisonPlaces(question)).toEqual(expected);
});

// Multilingual regression corpus. These test retrieval routing, not generated prose.
const stations = ["LFBD", "LFBO", "LFLL", "LFPG", "EGLL", "KJFK", "EDDF", "EHAM", "LEMD", "LIRF",
  "Bordeaux", "Toulouse", "Lyon", "Paris", "London", "Berlin", "Madrid", "Rome", "Amsterdam", "Nice"];
const prompts = [
  (p: string) => `METAR ${p}`,
  (p: string) => `TAF ${p}`,
  (p: string) => `Explique le METAR de l'aéroport de ${p}`,
  (p: string) => `Decode the METAR for ${p}`,
  (p: string) => `${p} METAR`,
  (p: string) => `Météo à l'aéroport de ${p}`,
  (p: string) => `Weather in ${p}`,
  (p: string) => `QNH ${p}`,
];
it.each(stations.flatMap(place => prompts.map(prompt => [prompt(place), place.toLowerCase()])))("retrieves %s", (question, place) => {
  expect(wanted(question).conditions).toBe(true);
  expect(placeAsked(question)).toEqual([place]);
});
it.each(stations.flatMap((place, i) => {
  const other = stations[(i + 1) % stations.length];
  return [`Compare les METAR de ${place} et ${other}`, `Compare weather in ${place} and ${other}`].map(question =>
    [question, [place.toLowerCase(), other.toLowerCase()]] as const);
}))("compares %s", (question, expected) => {
  expect(wanted(question).conditions).toBe(true);
  expect(comparisonPlaces(question)).toEqual(expected);
});
