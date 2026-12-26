import { expect, it } from "vitest";
import { wanted } from "./context";
import { placeAsked } from "./places";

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
