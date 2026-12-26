import { expect, test } from "vitest";
import { mapCommand } from "./mapSettings";
import { bare } from "./airportSearch";
import { explanation, recentPosition } from "./evidence";
import type { Flight } from "../../shared/types";
import { parse } from "./criteria";
import { airportTopic, wanted } from "./context";
import { parseLookup } from "./lookups";
import { weatherCommand } from "./actions";

test("a question about contrails leaves map settings alone", () => {
  expect(mapCommand("Selon toi, pourquoi les avions laissent-ils des traînées blanches ? Cite une source.")).toBeUndefined();
});
test("an airport name may include the city and a country qualifier", () => {
  expect(bare("Phnom Penh airport techo")).toBe("phnom penh techo");
  expect(bare("Aéroport international Techo")).toBe("techo");
});


test("positions must be recent and usable", () => {
  const fix = { latitude: 0, longitude: 0, time_position: Date.now() / 1000 } as Flight;
  expect(recentPosition(fix)).toBe(true);
  expect(recentPosition({ ...fix, time_position: fix.time_position! - 120 })).toBe(false);
  expect(recentPosition({ ...fix, latitude: null })).toBe(false);
});

test("questions about onboard counts, weather reports and contrails", () => {
  expect(explanation("Combien de passagers sont à bord des A380 que tu vois ?", true)?.answer).toContain("pas accès");
  expect(explanation("What is the difference between a METAR and a TAF?", false)?.source).toBe("awc");
  expect(explanation("Pourquoi ces traînées blanches ?", true)?.source).toBe("faa");
});


const places = ["Paris", "Seoul", "Bangkok", "Lyon", "Tokyo", "Nice", "Boston", "Madrid", "London", "Berlin", "Oslo", "Rome"];

test.each(places)("local routing and follow-ups for %s", (city) => {
  const name = city.toLowerCase();
  expect(parse("Find a flight from " + city, [])?.from).toBe(name);
  expect(parse("Trouve un vol vers " + city, [])?.to).toBe(name);
  expect(wanted("METAR " + city).conditions).toBe(true);
  expect(wanted("Prochains départs de " + city).board).toEqual(["departure"]);
  expect(wanted("Next arrivals at " + city).board).toEqual(["arrival"]);
  expect(parseLookup("Flights from " + city + " yesterday")).toMatchObject({ kind: "day", ago: 1, place: name });
  expect(bare("Aéroport international de " + city)).toBe(name);
  expect(bare(city + " International Airport")).toBe(name);
  expect(mapCommand("Pourquoi des traînées à " + city + " ?")).toBeUndefined();
  expect(mapCommand("How do I enable satellite view in " + city + "?")).toBeUndefined();
  expect(airportTopic("Et à " + city + " ?", "Météo à Orly")).toContain(name);
  expect(airportTopic("And in " + city + "?", "METAR JFK")).toContain("metar");
});

test("asks for actual origin on a paraphrased opening request", () => {
  expect(parse("Pick an aircraft that took off in South Korea and open it", [])).toMatchObject({ from: "south korea", open: true });
});

test.each(["radar", "clouds", "wind", "lightning", "turbulence", "icing"])("explicit weather change for %s", (layer) => {
  expect(weatherCommand("show " + layer)?.weather).toEqual({ layers: [layer], on: true });
  expect(weatherCommand("hide " + layer)?.weather).toEqual({ layers: [layer], on: false });
});

test.each(["Quelle est la vitesse en km/h ?", "Does this aircraft use satellite navigation?", "Can you explain terrain labels?", "Ne passe pas en vue satellite"])("keeps settings intact for %s", (question) => {
  expect(mapCommand(question)).toBeUndefined();
});
