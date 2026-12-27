import { expect, test } from "vitest";
import { mapCommand } from "./mapSettings";
import { airportIdentity, bare } from "./airportSearch";
import { explanation, recentPosition } from "./evidence";
import type { Flight } from "../../shared/types";
import { fromProposal, parse } from "./criteria";
import { airportTopic, wanted } from "./context";
import { parseLookup, requestedHazard } from "./lookups";
import { weatherCommand } from "./actions";
import { stationAnswer } from "./stationAnswer";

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

test.each([
  ["KTI, c’est où ?", "kti"],
  ["Where’s Techo Intl Airport?", "techo intl airport"],
  ["Tell me the airport code for Paris Orly", "paris orly"],
  ["techo aeroport", "techo aeroport"],
])("resolves common airport identity phrasing %s", (question, place) => {
  expect(airportIdentity(question)).toBe(place);
});

test("keeps both ends of a French route", () => {
  expect(parse("Trouve un vol de Nice à Tokyo", [])).toMatchObject({ from: "nice", to: "tokyo", mode: "find" });
});

test("does not mistake an overflight for a destination", () => {
  expect(fromProposal({ do: "search", mode: "find", country: "KR", to: "paris" }, "A Korean airline over Paris")).toBeUndefined();
});

test("gives a dimension and a source when discussing aircraft size records", () => {
  expect(explanation("Quel est le plus gros avion dans le monde ?", true)).toMatchObject({ source: "roc" });
  expect(explanation("Quel est le plus gros avion en vol ici ?", true)).toBeUndefined();
});

test("acknowledges negation locally before the model can propose a map action", () => {
  expect(explanation("Ne passe pas en vue satellite", true)?.answer).toContain("garde");
  expect(explanation("Don't switch to satellite", false)?.answer).toContain("keep");
});

test("distinguishes distance from timetable duration and recent history from aircraft lookup", () => {
  expect(parseLookup("What is the distance from Tokyo to Seoul?")).toEqual({ kind: "trip", from: "tokyo", to: "seoul", distanceOnly: true });
  expect(parseLookup("Quel est l’historique récent de CN-ROE ?")).toEqual({ kind: "history", ident: "CN-ROE" });
});

test("uses ash advisories for volcanic ash questions", () => {
  expect(requestedHazard("any volcanic ash advisory right now?")).toBe("volcanic_ash");
  expect(requestedHazard("any icing advisories in japan?")).toBe("icing");
});

test("uses the explicit airport in a mixed-language code request", () => {
  expect(airportIdentity("Techo au Cambodge, IATA code please")).toBe("techo au cambodge");
});

test.each([
  ["Which city does HND serve?", "hnd"],
  ["Quel est le code OACI de KTI exactement ?", "kti"],
  ["What is the time zone of LHR?", "lhr"],
  ["Donne le fuseau horaire de SFO", "sfo"],
  ["Can you identify ZRH and cite a source?", "zrh"],
])("resolves explicit airport properties without changing the map: %s", (q,code)=>{
  expect(airportIdentity(q)).toBe(code);
});
test.each(["Ne déplace pas la carte vers Dakar","Do not open an airport in Paris","Ne filtre pas les avions"])("keeps a negative command read-only: %s", q=>{
  expect(explanation(q,true)?.answer).toContain("affichage");
});

test.each(["ILS","VOR","DME","GPS","TCAS","ACARS","RNAV","ADS-B"])("defines %s with an official reference",term=>{
  expect(explanation("What does "+term+" stand for in aviation?",false)?.source).toBeTruthy();
  expect(explanation("Explique "+term+" à un débutant et cite une source",true)?.answer).toContain(term);
});
test("keeps live and geographic requests out of a dictionary and off the map",()=>{
  expect(explanation("What is the ILS frequency at CDG?",false)).toBeUndefined();
  expect(explanation("Montre un avion en descente au-dessus de Bretagne",true)?.answer).toMatch(/survol/);
  expect(explanation("Un avion au-dessus de 30000 pieds",true)).toBeUndefined();
});

test("provides measured values offline and distinguishes unavailable gusts",()=>{
  const weather={station:"TEST",source:"NOAA",windKt:11,windDeg:270,observedUnix:1700000000,visibilityAtLeast:true,visibilityM:10000};
  expect(stationAnswer("Quel vent ?",true,{weather})).toContain("270°");
  expect(stationAnswer("What wind gusts are reported?",false,{weather})).toContain("not reported");
  expect(stationAnswer("Visibilité ?",true,{weather})).toContain("≥ 10000 m");
  expect(stationAnswer("Runway length?",false,{runwayDetails:[{lengthFt:8800,ends:["18","36"]}]})).toContain("8800 ft");
  expect(stationAnswer("What is the TAF?",false,{weather})).toBeUndefined();
});

test("uses the operator catalogue only for unambiguous airline identities",()=>{
  expect(explanation("What is the ICAO designator of Korean Air?",false)?.answer).toContain("KAL");
  expect(explanation("Origine de la compagnie Air France ?",true)?.answer).toContain("AFR");
  expect(explanation("C’est quelle compagnie SIA ?",true)?.answer).toContain("Singapore Airlines");
  expect(explanation("What is the callsign of Korean Air?",false)).toBeUndefined();
});
test("keeps station context and requested pressure units",()=>{
  expect(airportTopic("Plutôt à LFBO","Quel est le vent à LFPG ?")).toBe("weather a lfbo");
  expect(wanted("How old is that observation?").conditions).toBe(true);
  expect(stationAnswer("Pression en pouces de mercure ?",true,{weather:{qnhHpa:1013.25}})).toContain("29.92 inHg");
  expect(stationAnswer("How old is that observation?",false,{weather:{minutesAgo:33}})).toContain("33 min");
});
test("does not apply a partial filter with an exclusion",()=>{
  expect(explanation("Montre un départ de CDG sauf vers NRT",true)?.answer).toContain("exclusion");
});

test("does not treat general questions about codes or multiple airports as a place",()=>{
  expect(airportIdentity("Does every airport have an IATA code?")).toBeUndefined();
  expect(airportIdentity("KIX et ITM sont-ils le même aéroport ?")).toBeUndefined();
});
test("an altitude expressed as a flight level is not a region",()=>{
  expect(explanation("Above flight level 200",false)).toBeUndefined();
});
