import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import { countryCode, findPlace } from "./airportSearch";
import { parse } from "./criteria";
import { dayAt, parseLookup } from "./lookups";
import { mapCommand } from "./mapSettings";

const signal = new AbortController().signal;
const airport = (icao: string, city: string, match: string) => ({ icao, iata: icao.slice(1), city, match, name: city, latitude: 37, longitude: 126 });

describe("sentences visitors typed", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["tu peux m'ouvrir un vol en provenance de l'aéroport d'Incheon ICN", "incheon icn"],
    ["tu peux m'ouvrir un vol en provenance de l'aéroport de gimpo", "gimpo"],
    ["tu peux m'ouvrir un vol en provenance de corée du sud", "coree du sud"],
  ])("%s", (question, place) => {
    const criteria = parse(question, []);
    expect(criteria && criteria.from?.replace(/^.*aeroport d[' ]?e? ?/, "")).toContain(place);
    expect(criteria?.open).toBe(true);
  });

  it("resolves a name with its code, and a country", async () => {
    const search = vi.spyOn(api, "searchAirports").mockImplementation(async (q) =>
      q === "icn" ? [airport("RICN", "Seoul", "code")] as never : [] as never);
    expect((await findPlace("incheon icn", signal)).airports.map((a) => a.icao)).toEqual(["RICN"]);
    search.mockImplementation(async (q) => [airport(q, "Seoul", "code")] as never);
    expect((await findPlace("corée du sud", signal)).airports.map((a) => a.icao)).toEqual(["RKSI", "RKSS", "RKPC"]);
    expect([countryCode("South Korea"), countryCode("maroc"), countryCode("orly")]).toEqual(["KR", "MA", undefined]);
  });

  it("says the history is down rather than that nothing flew", async () => {
    vi.spyOn(api, "searchAirports").mockResolvedValue([airport("GMMX", "Marrakech", "name")] as never);
    vi.spyOn(api, "flights").mockResolvedValue({ source: "unavailable", flights: [], count: 0 } as never);
    const found = await dayAt({ kind: "day", place: "marrakech", mode: "departure", ago: 1 }, true, signal);
    expect(found?.answer).toContain("pas disponible");
  });

  it("changes the map as asked", () => {
    expect(mapCommand("tu peux changer la météo et mettre la vue satellite")).toEqual({ settings: { satellite: true }, rest: ["tu peux changer la meteo"] });
    expect(mapCommand("tu peux mettre la vue satellite")?.settings).toEqual({ satellite: true });
    expect(mapCommand("enlève le relief et passe en 3D")?.settings).toEqual({ relief: false, tilt: true });
    expect(mapCommand("mode sombre")?.settings).toEqual({ dark: true });
    expect(mapCommand("montre les A380")).toBeUndefined();
    expect(mapCommand("c'est quoi la vue satellite ?")).toBeUndefined();
  });

  it("reads the rest of the site", () => {
    expect(parseLookup("y a-t-il des orages en ce moment ?")).toEqual({ kind: "hazards", volcanoes: false });
    expect(parseLookup("quels volcans sont actifs ?")).toEqual({ kind: "hazards", volcanoes: true });
    expect(parseLookup("derniers vols de CN-ROE")).toEqual({ kind: "history", ident: "CN-ROE" });
    expect(parseLookup("combien de vols ont décollé de Marrakech hier ?")).toEqual({ kind: "day", place: "marrakech", mode: "departure", ago: 1 });
  });
});
