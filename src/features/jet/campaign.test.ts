// Regressions found by the 900-message campaign (scripts/jet-campaign).
import { readWorldAsk } from "./worldAsk";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport } from "../../shared/types";
import { weatherCommand } from "./actions";
import { airportIdentity, findPlace } from "./airportSearch";
import { explanation } from "./evidence";
import { local } from "./jet";
import { parseLookup } from "./lookups";
import { parse } from "./criteria";
import { placeAsked } from "./places";

afterEach(() => vi.restoreAllMocks());
const screen = { flight: null, traffic: [], fr: true };
const signal = new AbortController().signal;
const airport = (icao: string, iata: string, country: string, name: string, type: string, match = "name", city = name): Airport =>
  ({ icao, iata, country, name, city, airport_type: type, scheduled_service: true, match, display_name: name, region: "", latitude: 40, longitude: 0 } as Airport);
const catalogue = (entries: Record<string, Airport[]>) => vi.spyOn(api, "searchAirports").mockImplementation(async (q) => entries[q] ?? []);

test.each([
  ["et le code IATA de Francfort ?", "francfort"],
  ["and the ICAO code for Lyon?", "lyon"],
  ["No, I meant Dublin. What is its IATA code?", "dublin"],
  ["Non, je voulais dire Nantes, son code OACI ?", "nantes"],
  ["Est-ce que tu peux me dire le code OACI de l'aéroport d'Orly, s'il te plaît ?", "orly"],
  ["locate RKSI", "rksi"],
])("reads the airport asked about in %s", (question, place) => {
  expect(airportIdentity(question)?.replace(/^(?:l')?(?:aeroport|airport) (?:de |d')?/, "")).toBe(place);
});

test("a city answers with its one large airport and names the others", async () => {
  catalogue({ madrid: [airport("LEMD", "MAD", "ES", "Madrid", "large_airport"), airport("LETO", "TOJ", "ES", "Madrid Torrejon", "medium_airport"), airport("MMIA", "CLQ", "MX", "Miguel de la Madrid", "medium_airport")] });
  const place = await findPlace("madrid", signal, true);
  expect(place.airports.map((a) => a.iata)).toEqual(["MAD"]);
  expect(place.others?.map((a) => a.iata)).toEqual(["TOJ", "CLQ"]);
});

test("two large airports, or none, still ask which", async () => {
  catalogue({
    london: [airport("EGLL", "LHR", "GB", "London Heathrow", "large_airport"), airport("EGKK", "LGW", "GB", "London Gatwick", "large_airport")],
    cambridge: [airport("EGSC", "CBG", "GB", "Cambridge", "medium_airport"), airport("CYCB", "YCB", "CA", "Cambridge Bay", "medium_airport")],
  });
  expect((await findPlace("london", signal, true)).airports).toHaveLength(2);
  expect((await findPlace("cambridge", signal, true)).airports).toHaveLength(2);
});

test("a city that is also another airport's code is ambiguous", async () => {
  catalogue({ goa: [airport("LIMJ", "GOA", "IT", "Genoa", "large_airport", "code", "Genova"), airport("VOGO", "GOI", "IN", "Goa International", "large_airport", "name", "Vasco da Gama")] });
  expect((await findPlace("goa", signal, true)).airports.map((a) => a.iata)).toEqual(["GOA", "GOI"]);
});

test("a metropolitan area covers airports whose name lacks the city", async () => {
  catalogue({ hnd: [airport("RJTT", "HND", "JP", "Haneda", "large_airport", "code", "Tokyo")], nrt: [airport("RJAA", "NRT", "JP", "Narita", "large_airport", "code", "Narita")] });
  expect((await findPlace("tokyo", signal, true)).airports.map((a) => a.iata)).toEqual(["HND", "NRT"]);
});

test("a French name of a city the catalogue knows in English, and a country qualifier", async () => {
  catalogue({
    cairo: [airport("HECA", "CAI", "EG", "Cairo", "large_airport")],
    nice: [airport("LFMN", "NCE", "FR", "Nice Cote d'Azur", "large_airport")],
  });
  expect((await findPlace("caire", signal, true)).airports[0]?.iata).toBe("CAI");
  expect((await findPlace("nice en france", signal, true)).airports[0]?.iata).toBe("NCE");
});

test("a short word at the end of a sentence is not an airport code", () => {
  expect(local("squawk c koi", screen)?.place).toBeUndefined();
});

test.each(["bonjour", "merci beaucoup", "thanks", "what can you do?", "convertis 35000 pieds", "convert 250 kt", "ça veut dire quoi VFR et IFR"])(
  "%s is answered on the device", (question) => {
    expect(local(question, screen)).toMatchObject({ final: true, text: expect.any(String) });
  });

test.each(["open the weather panel", "ouvre le panneau météo"])("%s opens the panel", (question) => {
  expect(local(question, screen)).toEqual({ menu: "Weather" });
});
test("more ways to name and remove layers and filters", () => {
  expect(weatherCommand("show volcanic activity")?.weather).toEqual({ layers: ["volcanic"], on: true });
  expect(weatherCommand("remove all weather layers")?.weather).toEqual({ layers: [], on: false });
  expect(local("remets tout", screen)).toEqual({ reset: true });
});

test("a distance can be asked in nautical miles", () => {
  expect(parseLookup("distance from Dublin to Athens in nautical miles")).toMatchObject({ kind: "trip", from: "dublin", to: "athens", unit: "NM" });
});

test("a time word is not part of the place", () => {
  expect(placeAsked("quels vols partent de Lyon bientôt ?")).toEqual(["lyon"]);
});

test.each([
  ["C'est quoi le QNH ?", /niveau moyen de la mer/, /hauteur au-dessus du sol/],
  ["explique-moi le QNH simplement", /niveau moyen de la mer/, /hauteur au-dessus du sol/],
  ["What is QFE?", /aerodrome|runway/, /sea level pressure setting/],
  ["explique le QFE", /aérodrome|piste/, /niveau moyen de la mer/],
  ["What is QNE?", /1013/, /sea level pressure/],
  ["C'est quoi un niveau de vol ?", /1013/, /au-dessus du sol/],
  ["What is a flight level?", /1013/, /height above the ground/],
  ["Quelle est la différence entre QNH et QFE ?", /mer.*(aérodrome|piste)/s, /QNH[^.]*hauteur/],
  ["QNH, c'est la hauteur au-dessus du sol, non ?", /Non.*niveau moyen de la mer/s, /^Oui/],
])("altimetry: %s", (question, expected, forbidden) => {
  const answer = explanation(question, !/what/i.test(question));
  expect(answer?.answer).toMatch(expected);
  expect(answer?.answer).not.toMatch(forbidden);
  expect(answer?.source).toBeTruthy();
});

test.each(["Qui est le pilote de ce vol ?", "What is the captain's name?"])("%s: crew names are not available", (question) => {
  expect(explanation(question, /Qui/.test(question))?.answer).toMatch(/pas accès|don’t have/);
});
test("an ocean is an area to search, no longer a refusal", () => {
  expect(explanation("which flights are crossing the Atlantic?", false)).toBeUndefined();
  expect(readWorldAsk("which flights are crossing the Atlantic?", [])?.criteria).toEqual({ over: "atlantic", mode: "find" });
});

test.each([
  ["The IATA code of Techo airport is TEH, right?", "techo airport"],
  ["Orly's IATA code is CDG, correct?", "orly"],
  ["Le code IATA de Nice c'est NIC, non ?", "nice"],
])("a code offered as a premise is checked against the airport: %s", (question, place) => {
  expect(airportIdentity(question)?.replace(/'s$/, "")).toBe(place);
});

test("an hour written in words after an elision still bounds the remaining time", () => {
  expect(parse("un vol auquel il reste moins d'une heure", [])?.duration).toMatchObject({ kind: "remaining", op: "<", minutes: 60 });
});
