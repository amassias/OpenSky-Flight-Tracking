import { expect, it } from "vitest";
import { local, askModel } from "./jet";
import { vi } from "vitest";
it("recognizes requests without running commands for explanations", () => {
  expect(local("Montre-moi les A380 près de Paris", null, [], true)).toMatchObject({
    query: "A388",
    airport: "CDG",
  });
  expect(local("Pourquoi cet A380 tourne ?", null, [], true)?.query).toBeUndefined();
  expect(local("Show A320", null, [], false)?.query).toBe("A320");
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
    expect(await ask()).toBe("ok");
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
  expect(local("A380", null, [], false)?.query).toBe("A388");
  expect(local("ouvre l’aéroport de Paris", null, [], true)?.airport).toBe("CDG");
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
  ["où va-t-il ?", "EDLW"],
  ["d’où vient cet avion", "LEPA"],
  ["what's its speed", "km/h"],
  ["where is it going?", "EDLW"],
])("answers %s from the card", (question, expected) => {
  expect(local(question, cruising, [], true)?.text).toContain(expected);
});

it("filters aircraft families by their ICAO type prefix", () => {
  expect(local("Show A350", null, [], false)?.query).toBe("A35");
  expect(local("Montre les B787", null, [], true)?.query).toBe("B78");
  expect(local("Show A330", null, [], false)?.query).toBe("A33");
});

it("searches an airport by name when asked to open a place", () => {
  expect(local("Ouvre Lyon", null, [], true)).toEqual({ airportName: "lyon" });
  expect(local("Open Nice airport", null, [], false)).toEqual({ airportName: "nice" });
  expect(local("ouvre l’aéroport de Marseille", null, [], true)).toEqual({ airportName: "marseille" });
});

it("keeps the airline when a place is named too", () => {
  expect(local("cherche Air France à Paris", null, [], true)).toMatchObject({ query: "air france", airport: "CDG" });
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

it("keeps a model answer short unless detail was asked", async () => {
  const { brief } = await import("./jet");
  const long = "Il est en croisière. C'est là que l'air est le moins dense et que les réacteurs consomment le moins de carburant possible sur ce trajet. Le reste dépend du contrôle aérien. Et de la météo.";
  expect(brief(long, "Pourquoi si haut ?")).toBe("Il est en croisière. C'est là que l'air est le moins dense et que les réacteurs consomment le moins de carburant possible sur ce trajet.");
  expect(brief(long, "Explique en détail")).toBe(long);
  expect(brief("Environ 11.5 km. Rien d'anormal.", "Hauteur ?")).toBe("Environ 11.5 km. Rien d'anormal.");
});

it("picks the main airport of a city, or the exact code", async () => {
  const { pickAirport } = await import("./jet");
  const make = (icao: string, iata: string, city: string, airport_type: string) =>
    ({ icao, iata, city, name: city + " field", display_name: city, airport_type }) as never;
  const bron = make("LFLY", "LYN", "Lyon", "medium_airport");
  const main = make("LFLL", "LYS", "Lyon", "large_airport");
  expect(pickAirport([bron, main], "lyon")).toBe(main);
  expect(pickAirport([bron, main], "lfly")).toBe(bron);
  expect(pickAirport([main], "door")).toBeUndefined();
});
