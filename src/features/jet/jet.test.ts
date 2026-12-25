import { expect, it, vi } from "vitest";
import type { Airport, Flight, TrackPoint } from "../../shared/types";
import { askModel, brief } from "./askModel";
import { local as read } from "./jet";
import { pickAirport, placeAsked } from "./places";

const catalogue = new Map([
  ["LEPA", { icao: "LEPA", iata: "PMI", name: "Palma De Mallorca Airport", city: "Palma, Mallorca" } as Airport],
  ["EDLW", { icao: "EDLW", iata: "DTM", name: "Dortmund Airport", city: "Dortmund" } as Airport],
]);
const local = (input: string, flight: Flight | null, traffic: readonly Flight[], fr: boolean, path?: readonly TrackPoint[], etaSeconds?: number | null) =>
  read(input, { flight, traffic, fr, path, etaSeconds, airports: catalogue });

it("recognizes requests without running commands for explanations", () => {
  expect(local("Montre-moi les A380 près de Paris", null, [], true)).toMatchObject({
    type: "A388",
    place: "paris",
  });
  expect(local("Pourquoi cet A380 tourne ?", null, [], true)?.query).toBeUndefined();
  expect(local("Show A320", null, [], false)?.type).toBe("A320, A20N");
  expect(local("Masque les avions au sol", null, [], true)?.ground).toBe(true);
});
it("uses SI measurements and distinguishes unknown routes", () => {
  const flight = { callsign: "RAM800F", icao24: "123abc", velocity: 200 };
  expect(local("Vitesse ?", flight, [], true)?.text).toContain("720");
  expect(local("Il va où ?", flight, [], true)?.text).toContain("inconnue");
});
it("stays local after daily exhaustion and recovers at UTC midnight", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ reason: "quota" }, { status: 429 }))
    .mockResolvedValue(Response.json({ answer: "ok" }));
  vi.stubGlobal("fetch", fetcher);
  vi.useFakeTimers();
  try {
    const ask = () => askModel("Q", {}, [], new AbortController().signal);
    await ask();
    await ask();
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(86400000);
    expect(await ask()).toEqual({ answer: "ok" });
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
it("recognizes a graph question without leaking positions", async () => {
  const { profile } = await import("./jet");
  const observations = profile([
    [100, 12.567, 72, 3100, 90, false],
    [140, 12.6, 72, 3200, 90, false],
  ]);
  expect(observations).toEqual([
    [100, 3100],
    [140, 3200],
  ]);
});
it("keeps informational questions out of search and respects type codes", () => {
  expect(local("What is an A380?", null, [], false)).toBeNull();
  expect(local("A380", null, [], false)?.type).toBe("A388");
  expect(local("ouvre l’aéroport de Paris", null, [], true)?.place).toBe("paris");
  expect(local("Montre-moi les vols Air France", null, [], true)?.query).toBe("air france");
});

it("does not mistake proximity for an arrival or select an unrelated aircraft", () => {
  const unknown = { callsign: "BAW777", icao24: "c34567", aircraft_type: "A388" };
  const ask = (flights: (typeof unknown)[]) =>
    local("Trouve-moi un A380 qui arrive à Londres", null, flights, true);
  expect(ask([unknown])?.text).toContain("confirmer");
  const inbound = { ...unknown, arrival_airport: "EGLL", route_source: "flightaware" };
  expect(ask([inbound])?.flight).toBe(inbound);
});
it("handles common French thousands separators", () => {
  expect(local("35 000 pieds", null, [], true)?.text).toContain("10 668");
});

const cruising = { icao24: "3c0000", callsign: "EWG2MV", velocity: 232, baro_altitude: 11582, vertical_rate: 0, departure_airport: "LEPA", arrival_airport: "EDLW" };

it.each([
  "Hide the ground speed",
  "affiche les avions au sol seulement",
  "What causes wake turbulence on the highest aircraft?",
  "Is the A350 the fastest airliner?",
  "Why do planes fly at 35000 ft?",
  "Explain IFR flight plans for AF1234",
  "Where does fuel come from",
  "how fast is a 747",
  "Speed of sound?",
  "How high can a 747 fly?",
  "Altitude sickness?",
  "Show me how lift works",
  "open the door",
  "zoom out",
])("leaves %s to the model", (question) => {
  expect(local(question, cruising, [cruising], false)).toBeNull();
});

it.each([
  ["quelle est sa vitesse ?", "km/h"],
  ["il est à quelle altitude ?", "ft"],
  ["où va-t-il ?", "Dortmund (DTM)"],
  ["d’où vient cet avion", "Palma De Mallorca (PMI)"],
  ["what's its speed", "km/h"],
  ["where is it going?", "Dortmund (DTM)"],
])("answers %s from the card", (question, expected) => {
  expect(local(question, cruising, [], true)?.text).toContain(expected);
});

it("filters aircraft families by their ICAO type prefix", () => {
  expect(local("Show A350", null, [], false)?.type).toBe("A35");
  expect(local("Montre les B787", null, [], true)?.type).toBe("B78");
  expect(local("Show A330", null, [], false)?.type).toBe("A33");
});

it("searches an airport by name when asked to open a place", () => {
  expect(local("Ouvre Lyon", null, [], true)).toEqual({ place: "lyon" });
  expect(local("Open Nice airport", null, [], false)).toEqual({ place: "nice" });
  expect(local("ouvre l’aéroport de Marseille", null, [], true)).toEqual({ place: "marseille" });
});

it("keeps the airline when a place is named too", () => {
  expect(local("cherche Air France à Paris", null, [], true)).toMatchObject({ query: "air france", place: "paris" });
});

it("never presents an unconfirmed route or a late position as current", () => {
  const unsure = { ...cruising, route_source: "mixed" as const };
  expect(local("Il va où ?", unsure, [], true)?.text).toContain("non confirmé");
  expect(local("D'où vient-il ?", unsure, [], true)?.text).toContain("non confirmé");
  const late = { ...cruising, latitude: 49, longitude: 3, time_position: Date.now() / 1000 - 600 };
  expect(local("vitesse", late, [], true)?.text).toContain("Dernière position connue");
});

it("says when the flight should land, only when it can be estimated", () => {
  expect(local("Il atterrit quand ?", cruising, [], true, undefined, 1740)?.text).toContain("29 min");
  expect(local("When does it land?", cruising, [], false)?.text).toContain("can’t estimate");
});

it("keeps a model answer short unless detail was asked", () => {
  const long = "Il est en croisière. C'est là que l'air est le moins dense et que les réacteurs consomment le moins de carburant possible sur ce trajet. Le reste dépend du contrôle aérien. Et de la météo.";
  expect(brief(long, "Pourquoi si haut ?")).toBe("Il est en croisière. C'est là que l'air est le moins dense et que les réacteurs consomment le moins de carburant possible sur ce trajet.");
  expect(brief(long, "Explique en détail")).toBe(long);
  expect(brief("Environ 11.5 km. Rien d'anormal.", "Hauteur ?")).toBe("Environ 11.5 km. Rien d'anormal.");
});

it("never cuts an answer on an abbreviation, a list or a one-word verdict", () => {
  const speed = "It lands at approx. 140 kt at St. Louis, depending on its weight. The rest varies.";
  expect(brief(speed, "How fast?")).toBe(speed);
  const steps = "1. Tap Weather. 2. Choose Radar. 3. Close the panel.";
  expect(brief(steps, "Radar ?")).toBe(steps);
  const no = "Non. " + "Un avion de ligne garde toujours une réserve de carburant qui lui permet de rejoindre un autre terrain et d'attendre encore une demi-heure en vol avant de se poser, même si le temps se dégrade à l'arrivée et que la piste ferme.";
  expect(brief(no, "Il peut tomber en panne ?")).toBe(no);
  expect(brief(steps + " " + no, "Développe ta réponse")).toBe(steps + " " + no);
});

it("takes the first real match and refuses a partial one", () => {
  const hit = (iata: string, match: "code" | "name" | "partial") => ({ icao: "X" + iata, iata, match }) as Airport;
  expect(pickAirport([hit("ORY", "code"), hit("CBR", "partial")])?.iata).toBe("ORY");
  expect(pickAirport([hit("CBR", "partial")])).toBeUndefined();
  expect(pickAirport([])).toBeUndefined();
});

it.each([
  ["Quel temps fait-il à Nice ?", ["nice"]],
  ["météo Lyon", ["lyon"]],
  ["What's the weather in New York today?", ["new york"]],
  ["prochains départs de l'aéroport de Genève", ["geneve"]],
  ["prochains vols de Lyon pour Rome", ["rome", "lyon"]],
  ["Quel temps fait-il ici ?", []],
  ["Il y a des retards ?", []],
  ["Y a-t-il du brouillard à La Rochelle ?", ["la rochelle"]],
  ["Y a-t-il du vent à cet aéroport en ce moment ?", []],
])("finds the place named in %s", (question, places) => {
  expect(placeAsked(question)).toEqual(places);
});

it.each([
  "Quelle est la différence entre un A320 et un A321 ?",
  "What's the difference between IFR and VFR?",
  "Combien d'avions Airbus a livrés ?",
  "How many planes can land at Heathrow per hour?",
  "How many planes does Air France have?",
  "Quel avion a volé le plus haut ?",
  "Quel est l'avion le plus rapide du monde ?",
  "est-ce que la pluie gêne les avions",
  "trouve combien de places a un A320",
  "cherche des infos sur le A380",
  "explique-moi le profil du pilote",
])("does not give a canned answer to %s", (question) => {
  expect(local(question, null, [cruising], true)).toBeNull();
});

it.each([
  ["affiche tous les avions", { reset: true }],
  ["show all planes", { reset: true }],
  ["retire les filtres", { reset: true }],
  ["tu peux ouvrir Nice stp", { place: "nice" }],
  ["va à Nice", { place: "nice" }],
  ["take me to New York", { place: "new york" }],
  ["ouvre Orly", { place: "orly" }],
  ["open JFK", { place: "jfk" }],
  ["Lyon", { place: "lyon", soft: true }],
  ["show flights over Paris", { place: "paris" }],
  ["trouve-moi un vol pour Rome", { place: "rome" }],
  ["montre les vols d'Air France", { query: "air france" }],
  ["show me ryanair flights", { query: "ryanair" }],
  ["affiche les avions militaires", { military: true }],
  ["show 747s", { type: "B74" }],
  ["montre les 737", { type: "B73, B37M, B38M, B39M" }],
  ["ouvre les paramètres", { menu: "Settings" }],
])("understands %s", (question, expected) => {
  expect(local(question, null, [cruising], true)).toEqual(expected);
});

it("leaves screen words out of the text filter", () => {
  expect(local("show me a joke", null, [cruising], true)).toBeNull();
  for (const question of ["affiche la trajectoire", "montre sa trajectoire", "show its path"])
    expect(local(question, null, [cruising], true)?.text).toContain("trajectoire");
  for (const question of ["affiche les alertes", "show alerts"]) expect(local(question, null, [cruising], true)?.text).toContain("Alertes");
});

it("keeps the airline with the type, and counts one airline", () => {
  const jets = [{ ...cruising, airline_name: "Air France" }, { ...cruising, icao24: "b", airline_name: "Iberia" }];
  expect(local("Montre les A330 Air France", null, jets, true)).toEqual({ type: "A33", query: "air france" });
  expect(local("combien d'avions Air France ici ?", null, jets, true)?.text).toContain("1");
  expect(local("Il y a combien d'avions ?", null, jets, true)?.text).toContain("2");
});

it.each(["il arrive quand ?", "à quelle heure il atterrit ?", "dans combien de temps il arrive ?", "what time does it land?"])(
  "answers %s from the card",
  (question) => {
    expect(local(question, cruising, [], true, undefined, 1740)?.text).toContain("29 min");
  },
);

it("greets, thanks and says what it can do without the model", () => {
  for (const question of ["Bonjour", "merci !", "aide", "tu sais faire quoi ?", "what can you do?"])
    expect(local(question, null, [], true)?.text).toBeTruthy();
});

it("does not pause online answers after one refused question", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ reason: "blocked" }, { status: 403 }))
    .mockResolvedValue(Response.json({ answer: "ok" }));
  vi.stubGlobal("fetch", fetcher);
  // Past the pause the quota test left behind.
  vi.useFakeTimers({ now: Date.now() + 2 * 86400000 });
  try {
    const ask = () => askModel("Q", {}, [], new AbortController().signal);
    await expect(ask()).rejects.toThrow();
    expect(await ask()).toEqual({ answer: "ok" });
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("keeps oversized UTF-8 histories inside both Worker limits",async()=>{
 const {encodeRequest}=await import("./askModel");
 const body=encodeRequest("é".repeat(600),{notes:"é".repeat(2700)},Array(4).fill("é".repeat(320)));
 expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(8192);
 expect(body.length).toBeLessThanOrEqual(6000);
 expect(JSON.parse(body).history.length%2).toBe(0);
});
