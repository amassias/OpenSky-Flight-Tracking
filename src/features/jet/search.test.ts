import { describe, expect, it } from "vitest";
import type { Flight } from "../../shared/types";
import { filterAircraft, NO_FILTERS } from "../map/mapFilters";
import { fromProposal, isAgain, opensLast, parse, type Criteria } from "./criteria";
import { recall } from "./history";
import { isFrench } from "./language";
import { countryFilter, search } from "./search";

const plane = (callsign: string, extra: Partial<Flight> = {}) =>
  ({ callsign, icao24: callsign.toLowerCase(), on_ground: false, latitude: 48, longitude: 2, ...extra }) as Flight;
const traffic = [
  plane("AFR123", { airline_name: "Air France", aircraft_type: "A320", aircraft_description: "AIRBUS A-320", baro_altitude: 9000, velocity: 230 }),
  plane("AFR9", { airline_name: "Air France", aircraft_type: "B77W", aircraft_description: "BOEING 777-300ER", baro_altitude: 3000, velocity: 180, vertical_rate: -8 }),
  plane("DLH120", { airline_name: "Lufthansa", aircraft_type: "A388", aircraft_description: "AIRBUS A-380-800", baro_altitude: 11000, velocity: 250 }),
  plane("KLM71", { airline_name: "KLM", aircraft_type: "E190", baro_altitude: 5000, velocity: 200 }),
  plane("ZZZ001"),
];
const find = (slots: object) => ({ ...slots, mode: "find" });
const filter = (slots: object) => ({ ...slots, mode: "filter" });
const callsigns = (criteria: Criteria, filters = NO_FILTERS) => search(criteria, traffic, filters).visible.map((f) => f.callsign);

describe("understanding a search", () => {
  it.each<[string, object]>([
    ["Tu peux trouver un vol d'une comapgnie française ici", find({ country: "FR" })],
    ["Trouve-moi un vol franssais", find({ country: "FR" })],
    ["Je veux voir des avions français", filter({ country: "FR" })],
    ["Y a-t-il un vol norvégien ici ?", find({ country: "NO" })],
    ["y a t il des avions francais dans le coin ?", find({ country: "FR" })],
    ["Montre un vol polonais", find({ country: "PL" })],
    ["Montre-moi les vols grecs", filter({ country: "GR" })],
    ["Montre-moi les vols français et allemands", filter({ country: "FR,DE" })],
    ["Affiche les compagnies néerlandaises", filter({ country: "NL" })],
    ["Trouve-moi un Airbus d'Air France", find({ airline: "Air France", type: "AIRBUS" })],
    ["Montre-moi les vols Air France", filter({ airline: "Air France" })],
    ["Trouve un vol français en A320", find({ country: "FR", type: "A320, A20N" })],
    ["Trouve-moi un vol français vers Nice", find({ country: "FR", to: "nice" })],
    ["Quels avions vont à Paris ?", find({ to: "paris" })],
    ["which planes are going to New York?", find({ to: "new york" })],
    ["Quel est le plus gros avion actuellement sur ma carte ?", find({ sort: "largest" })],
    ["what is the biggest plane here", find({ sort: "largest" })],
    ["Montre-moi les avions militaires", filter({ military: true })],
    ["Trouve un Boeing au-dessus de 30 000 pieds", find({ type: "BOEING", minFt: 30000 })],
    ["Show me a German flight", find({ country: "DE" })],
    ["Find a British Airways flight", find({ airline: "British Airways" })],
    ["combien de vols allemands ici ?", find({ country: "DE" })],
    ["garde seulement ce qui vole au dessus de 10000 mètres", filter({ minFt: 32808 })],
    ["Quels avions descendent ici ?", find({ moving: "descending" })],
  ])("%s", (question, expected) => expect(parse(question, traffic)).toEqual(expected));

  it.each([
    "Pourquoi tu montres les avions français ?",
    "Et la météo suisse ?",
    "Combien de places dans un A380 ?",
    "Combien d'A380 a Emirates ?",
    "Quel est le plus gros avion du monde ?",
    "Quel est le plus gros avion ?",
    "Quel est le plus grand aéroport français ?",
    "Comment fonctionne le replay sur SkyTrace ?",
    "Trouve un vol immatriculé en France",
    "Trouve-moi un vol confortable",
    "Ouvre Nice",
    "Montre la pluie",
    "Bonjour",
  ])("leaves the rest to someone else: %s", (question) => expect(parse(question, traffic)).toBeUndefined());

  it("carries the previous search on", () => {
    const previous: Criteria = { country: "FR", type: "A320, A20N", mode: "find" };
    expect(parse("Et les allemandes ?", traffic, previous)).toEqual({ country: "DE", type: "A320, A20N", mode: "find" });
    expect(parse("Et les compagnies allemandes ?", traffic, { country: "FR", mode: "filter" })).toEqual(filter({ country: "DE" }));
    expect(parse("Et chez les Allemands ça donne quoi ?", traffic, { country: "FR", mode: "find" })).toEqual(find({ country: "DE" }));
    expect(parse("et en A380 ?", traffic, { country: "FR", mode: "find" })).toEqual(find({ country: "FR", type: "A388" }));
    expect(parse("And Lufthansa?", traffic, { country: "FR", mode: "find" })).toEqual(find({ airline: "Lufthansa" }));
    expect(parse("Et la météo suisse ?", traffic, previous)).toBeUndefined();
    for (const again of ["Un autre", "Un autre ?", "encore", "Et un autre ?", "Montre-m'en un autre", "le suivant stp", "another one"]) {
      expect(isAgain(again)).toBe(true);
      expect(parse(again, traffic, previous)).toEqual(previous);
    }
    for (const open of ["Ouvre ce vol", "Ouvre ce vol stp", "ouvre-le", "Sélectionne-le", "open it", "select this flight"]) expect(opensLast(open)).toBe(true);
    for (const other of ["Ouvre Nice", "Ouvre un A380"]) expect(opensLast(other)).toBe(false);
  });
});

describe("searching what is on the map", () => {
  it("combines criteria and never confuses the operator with the airport", () => {
    expect(callsigns({ country: "FR", mode: "find" })).toEqual(["AFR123", "AFR9"]);
    expect(callsigns({ airline: "Air France", type: "AIRBUS", mode: "find" })).toEqual(["AFR123"]);
    expect(callsigns({ country: "NL", mode: "find" })).toEqual(["KLM71"]);
    expect(search({ country: "FR", mode: "find" }, [plane("DLH1", { departure_airport: "LFPG" })], NO_FILTERS).visible).toEqual([]);
  });
  it("knows the maker from the type when the feed does not name it", () => {
    expect(callsigns({ type: "EMBRAER", mode: "find" })).toEqual(["KLM71"]);
  });
  it("ranks by size, height and speed", () => {
    expect(callsigns({ sort: "largest", mode: "find" })[0]).toBe("DLH120");
    expect(callsigns({ sort: "lowest", mode: "find" })[0]).toBe("AFR9");
    expect(callsigns({ moving: "descending", mode: "find" })).toEqual(["AFR9"]);
  });
  it("tells hidden, unknown and absent apart", () => {
    const french: Criteria = { country: "FR", mode: "find" };
    expect(search(french, traffic, { ...NO_FILTERS, query: "DLH" }).hidden).toBe(2);
    expect(search(french, [traffic[4]], NO_FILTERS).unknown).toBe(true);
    expect(search(french, [traffic[2]], NO_FILTERS)).toMatchObject({ visible: [], hidden: 0, unknown: false });
  });
  it("does not return an emergency that was not asked for, nor a military or private aircraft as an airline", () => {
    expect(search({ country: "FR", mode: "find" }, [plane("DLH5", { squawk: "7700" })], NO_FILTERS).visible).toEqual([]);
    expect(search({ country: "FR", mode: "find" }, [plane("AFR5", { military: true }), plane("AFR123", { registration: "AFR123" })], NO_FILTERS).visible).toEqual([]);
  });
  it("keeps only aircraft confirmed by the airport board for a destination", () => {
    expect(search({ to: "nice", mode: "find" }, traffic, NO_FILTERS, null, new Set(["klm71"])).visible.map((f) => f.callsign)).toEqual(["KLM71"]);
  });
  it("filters the map on several countries", () => {
    const filters = { ...NO_FILTERS, ...countryFilter("FR,NL") };
    expect(filterAircraft(traffic, filters).map((f) => f.callsign)).toEqual(["AFR123", "AFR9", "KLM71"]);
  });
});

it("tells the model about a search without a figure to copy", () => {
  const turn = { question: "", answer: "J’en vois 167.", date: 0, fr: true };
  expect(recall({ ...turn, criteria: { country: "US", mode: "find" } })).toBe('ACTION {"do":"search","country":"US","mode":"find"}');
  expect(recall(turn)).toBe(turn.answer);
});

describe("a search proposed by the model", () => {
  it("accepts known fields only", () => {
    expect(fromProposal({ do: "search", country: "no", mode: "find" }, "Y a-t-il un vol norvégien ?")).toEqual(find({ country: "NO" }));
    expect(fromProposal({ do: "search", airline: "Delta", type: "a350", sort: "largest", mode: "find" }, "the biggest Delta A350")).toEqual(find({ airline: "Delta", type: "A35", sort: "largest", world: true }));
    for (const bad of [
      { do: "search", mode: "find" },
      { do: "search", country: "ZZ", mode: "find" },
      { do: "search", country: "FR", url: "https://invalid.test", mode: "find" },
      { do: "search", sort: "prettiest", mode: "find" },
      { do: "search", airline: "<img>", mode: "find" },
      { do: "filter", country: "FR" },
    ])
      expect(fromProposal(bad, "montre")).toBeUndefined();
  });
  it("drops a type nobody asked for", () => {
    const proposal = { do: "search", mode: "filter", airline: "Ryanair", type: "B738" };
    expect(fromProposal(proposal, "montre que les coucous de Ryanair")).toEqual(filter({ airline: "Ryanair" }));
    expect(fromProposal(proposal, "et chez Ryanair ?", find({ type: "B738" }) as Criteria)?.type).toBe("B738");
    expect(fromProposal({ ...proposal, type: "747" }, "any jumbos around?")?.type).toBe("B74");
  });
  it("never takes metres for feet", () => {
    const min = (question: string, slots: object) => fromProposal({ do: "search", mode: "filter", ...slots }, question)?.minFt;
    expect(min("laisse que ceux au-dessus de 10 000 mètres", { minFt: 10000 })).toBe(32808);
    expect(min("laisse que ceux au-dessus de 10 000 m", { minM: 10000 })).toBe(32808);
    expect(min("laisse que ceux au-dessus de 10 000 ft", { minFt: 10000 })).toBe(10000);
  });
  it("does not filter the map when nobody asked for it", () => {
    expect(fromProposal({ do: "search", country: "FR", mode: "filter" }, "Y en a des français ?")?.mode).toBe("find");
    expect(fromProposal({ do: "search", country: "FR", mode: "filter" }, "Montre les français")?.mode).toBe("filter");
  });
});

it("answers in the language of the question", () => {
  expect(isFrench("Et les allemandes ?", false)).toBe(true);
  expect(isFrench("What's the weather in Le Mans?", true)).toBe(false);
  expect(isFrench("Show me a French flight", true)).toBe(false);
  expect(isFrench("A380", true)).toBe(true);
});

it("keeps the operator country in a shared filter link", async () => {
  const { readSharedFilters, buildUrlQuery } = await import("../../app/urlState");
  const filters = { ...NO_FILTERS, country: "FR,DE", query: "AF123" };
  const url = buildUrlQuery({ request: null, airportView: "live", selectedFlight: null, openingSharedFlight: false, sharedIcao24: null, view: null, filters });
  expect(readSharedFilters(new URLSearchParams(url))).toMatchObject(filters);
});
