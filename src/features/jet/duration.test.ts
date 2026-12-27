import { mergePositions, withinRadius } from "./positionSearch";
import { expect, it } from "vitest";
import { parse, fromProposal } from "./criteria";
import { measure, matchesDuration, utcArrival } from "./duration";
import { timedSearch } from "./timedSearch";
import type { Flight, FlightInfoResponse } from "../../shared/types";
import { grounded, parseLookup } from "./lookups";

it.each([
  ["tu peux me trouver un vol qui dure plus de 7h la", "total", 420, ">"],
  ["tu peux me trouver un vol qui dure plus de 7h la sur tout la carte", "total", 420, ">"],
  ["Find an aircraft airborne for at least 3 hours", "elapsed", 180, ">="],
  ["Un avion auquel il reste moins de 5 h de vol ?", "remaining", 300, "<"],
  ["Un Airbus en vol depuis plus de 7 heures", "elapsed", 420, ">"],
  ["Find a flight lasting exactly 2h30", "total", 150, "="],
])("preserves time in %s", (q, kind, minutes, op) => {
  expect(parse(String(q), [])).toMatchObject({ mode: "find", duration: { kind, minutes, op } });
});
it("never introduces an airport or drops a duration", () => {
  expect(fromProposal({ do: "search", from: "Paris" }, "Un vol long courrier")).toBeUndefined();
  expect(fromProposal({ do: "search", from: "Paris" }, "Un vol de Paris de plus de 7h")).toBeUndefined();
  const previous = parse("Trouve un vol qui dure plus de 7h", []);
  expect(parse("Et un Airbus ?", [], previous)?.duration?.minutes).toBe(420);
  expect(parse("Sur toute la carte", [], { ...previous, mode: "find", from: "paris" })).toMatchObject({
    world: true,
    duration: { minutes: 420 },
  });
  expect(parse("Sur toute la carte", [], { ...previous, mode: "find", from: "paris" })?.from).toBeUndefined();
});
it("checks planned airborne time across midnight with strict boundaries", () => {
  const row = {
    provider: "FlightAware",
    matches_current_flight: true,
    scheduled_off: "2026-01-01T22:00:00+01:00",
    scheduled_on: "2026-01-02T04:00:00Z",
    actual_off: "2026-01-01T21:15:00Z",
  };
  const now = Date.parse("2026-01-01T23:15:00Z");
  expect(measure(row, "total", now)).toBe(420);
  expect(measure(row, "elapsed", now)).toBe(120);
  expect(measure({ ...row, actual_on: "2026-01-01T23:00:00Z" }, "total", now)).toBeUndefined();
  expect(measure({ ...row, matches_current_flight: false }, "total", now)).toBeUndefined();
  expect([419, 420, 421].map((n) => matchesDuration(n, { kind: "total", op: ">", minutes: 420 }))).toEqual([false, false, true]);
});
it("reads direct routes without applying a map filter", () => {
  expect(parse("Trouve un vol direct de CDG à NRT", [])).toMatchObject({ from: "cdg", to: "nrt", mode: "find" });
});

it("rechecks identity and keeps stale positions off the map", async () => {
  const now = Date.now();
  const flight = { callsign: "TST42", icao24: "abc123", latitude: 40, longitude: 10, on_ground: false, time_position: now / 1000 } as Flight;
  const info = {
    success: true,
    callsign: flight.callsign,
    icao24: flight.icao24,
    flightaware: {
      provider: "FlightAware",
      matches_current_flight: true,
      actual_off: new Date(now - 3600000).toISOString(),
      scheduled_off: new Date(now - 3600000).toISOString(),
      scheduled_on: new Date(now + 7 * 3600000).toISOString(),
    },
  } as FlightInfoResponse;
  const run = (item: Flight, data: FlightInfoResponse) =>
    timedSearch({
      criteria: parse("Trouve un vol qui dure plus de 7h", [])!,
      traffic: [item],
      fr: true,
      signal: new AbortController().signal,
      read: async () => data,
      progress: () => {},
    });
  expect((await run(flight, info)).found.result?.callsign).toBe("TST42");
  expect((await run(flight, { ...info, callsign: "TST43" })).found.result).toBeUndefined();
  expect((await run({ ...flight, time_position: now / 1000 - 180 }, info)).found.result).toBeUndefined();
});

it("validates model locations against the current request", () => {
  expect(grounded({ do: "trip", from: "Narita", to: "Marrakech" }, "Et dans le sens inverse ?")).toBe(false);
  expect(grounded({ do: "day", airport: "BOD", ago: 1 }, "Plutôt demain matin", "BOD")).toBe(false);
  expect(grounded({ do: "trip", from: "Paris", to: "Séoul" }, "Distance Paris–Séoul ?")).toBe(true);
  expect(grounded({ do: "airport", place: "Tokyo" }, "Quelle météo à Tokyo ?")).toBe(false);
  expect(grounded({ do: "search", open: true }, "Find one")).toBe(false);
});
it("keeps requested nautical miles", () => {
  expect(parseLookup("Distance en milles nautiques entre NRT et CDG ?")).toMatchObject({ unit: "NM" });
});
it("handles an explicit return leg and never reopens automatically", () => {
  expect(parse("Et dans le sens inverse ?", [], { mode: "find", from: "cdg", to: "nrt", open: true })).toEqual({
    mode: "find",
    from: "nrt",
    to: "cdg",
  });
  expect(parse("Is there an airborne nonstop from CDG to NRT?", [])).toMatchObject({ from: "cdg", to: "nrt" });
});

it("retains the cutoff when changing the time basis", () => {
  const prior = parse("Find a flight lasting exactly 3 hours", []);
  expect(parse("Non, je parle du temps restant", [], prior)?.duration).toEqual({ kind: "remaining", minutes: 180, op: "=" });
});
it("distinguishes duration ranges from a clock time", () => {
  expect(parse("Un vol entre 7 h et 7 h 30 de durée totale", [])?.duration).toMatchObject({ op: "range", minutes: 420, upper: 450 });
  expect(parse("Which flight lasts longer than 3 hours but less than 16h?", [])?.duration).toMatchObject({
    op: "inside",
    minutes: 180,
    upper: 960,
  });
  expect(parse("Un vol de Paris à 7h", [])?.duration).toBeUndefined();
});
it("prefers likely long-haul candidates without treating type as evidence", async () => {
  const rows = ["A320", "A359"].map(
    (aircraft_type, i) => ({ aircraft_type, callsign: "TST" + i, icao24: "abc12" + i, on_ground: false, velocity: 250 }) as Flight,
  );
  const seen: string[] = [];
  await timedSearch({
    criteria: parse("Trouve un vol qui dure plus de 7h", [])!,
    traffic: rows,
    signal: new AbortController().signal,
    fr: true,
    progress: () => {},
    read: async (f) => {
      seen.push(f.callsign);
      return undefined;
    },
  });
  expect(seen).toEqual(["TST1", "TST0"]);
});

it.each([
  "une durée inférieure à 5h, sans changer la carte",
  "trouve un vol d'au moins 7h30",
  "un vol qui dure plus de 420 minutes",
  "a flight lasting over 7 hours",
])("reads %s", (q) => {
  expect(parse(q, [])?.duration).toBeDefined();
});
it("handles an aircraft refinement without adding a route", () => {
  const prior = parse("Un vol qui dure plus de 7 heures", []);
  expect(parse("Un autre avec un Airbus", [], prior)).toMatchObject({ duration: { minutes: 420 }, type: "AIRBUS" });
  expect(parse("Et au départ de Tokyo ?", [], prior)).toMatchObject({ duration: { minutes: 420 }, from: "tokyo" });
});
it("rejects extra constraints and omitted exclusions", () => {
  expect(grounded({ do: "search", country: "FR", type: "A350" }, "Find an A350")).toBe(false);
  expect(grounded({ do: "search", type: "B737" }, "Show any Boeing except the 737")).toBe(false);
  expect(grounded({ do: "search", minFt: 40000 }, "Find a flight above 30000 feet")).toBe(false);
});

it("computes time on the UTC clock, including rollover", () => {
  expect(utcArrival("If I depart at 23:45 UTC and fly 3 hours when is arrival UTC?", false)).toContain("02:45 UTC");
  expect(utcArrival("Départ 22:30 UTC, durée 9h45, arrivée ?", true)).toContain("08:15 UTC");
  expect(utcArrival("Départ à 22:30 heure locale, durée 9h45", true)).toBeUndefined();
});
it("never overrides a local scope, negation, or airport constraint", () => {
  expect(grounded({ do: "search", world: true }, "Find one here")).toBe(false);
  expect(grounded({ do: "search", type: "B737" }, "Show a 737 from Tokyo")).toBe(false);
  expect(grounded({ do: "reset" }, "What happens when I reset filters?")).toBe(false);
  expect(grounded({ do: "airport", place: "Paris" }, "Ne déplace pas la carte vers Paris")).toBe(false);
});
it("preserves both altitude bounds and removes only those on request", () => {
  const bounded = parse("Un avion sous 8000 pieds mais au-dessus de 5000 pieds", []);
  expect(bounded).toMatchObject({ minFt: 5000, maxFt: 8000 });
  expect(parse("Sans limite d’altitude", [], { ...bounded, mode: "find", type: "A35" })).toEqual({ mode: "find", type: "A35" });
  expect(parse("Highest Airbus below 8000 ft worldwide", [])).toMatchObject({ type: "AIRBUS", sort: "highest", maxFt: 8000, world: true });
});

it("keeps a proximity constraint separate from origin and destination", () => {
  expect(parse("Find a flight near Sydney heading east", [])).toMatchObject({ near: "sydney", heading: 90 });
  expect(parse("Find a plane near Rome without opening it", [])).toMatchObject({ near: "rome" });
  expect(parse("Find a plane near Rome without opening it", [])?.open).toBeFalsy();
  expect(parse("Trouve un vol près de Lyon", [])).toMatchObject({ near: "lyon" });
});

it("reconciles fixes before checking geographic distance", () => {
  const a = {
    icao24: "alpha",
    callsign: "ONE1",
    latitude: 40,
    longitude: 10,
    time_position: 50,
    on_ground: false,
    aircraft_type: "A320",
  } as Flight;
  const updated = { ...a, time_position: 100, longitude: 12, aircraft_type: undefined };
  const merged = mergePositions([a], [updated]);
  expect(merged).toMatchObject([{ aircraft_type: "A320", longitude: 12 }]);
  expect(withinRadius(merged, [40, 10])).toHaveLength(0);
  expect(withinRadius(merged, [40, 12])).toHaveLength(1);
});

it("refreshes a matching stale aircraft by exact identity before returning a card", async () => {
  const now = Date.now();
  const candidate = {
    icao24: "abc234",
    callsign: "TST8",
    time_position: now / 1000 - 180,
    on_ground: false,
    latitude: 42,
    longitude: 10,
  } as Flight;
  const info = {
    success: true,
    icao24: candidate.icao24,
    callsign: candidate.callsign,
    flightaware: {
      provider: "FlightAware",
      matches_current_flight: true,
      actual_off: new Date(now - 3600000).toISOString(),
      scheduled_off: new Date(now - 3600000).toISOString(),
      scheduled_on: new Date(now + 8 * 3600000).toISOString(),
    },
  } as FlightInfoResponse;
  const run = (callsign: string) =>
    timedSearch({
      fr: true,
      criteria: parse("Find a flight lasting over 7 hours", [])!,
      traffic: [candidate],
      signal: new AbortController().signal,
      read: async () => info,
      progress: () => {},
      refresh: async () => ({ ...candidate, callsign, time_position: now / 1000 }),
    });
  expect((await run("TST8")).found.result?.callsign).toBe("TST8");
  expect((await run("TST9")).found.result).toBeUndefined();
});

it("reports a possible duration from an unverified route only after verified choices fail", async () => {
  const candidate = {
    icao24: "abc234",
    callsign: "TST8",
    time_position: Date.now() / 1000,
    on_ground: false,
    latitude: 42,
    longitude: 10,
    aircraft_type: "A359",
  } as Flight;
  const info = {
    success: true,
    icao24: candidate.icao24,
    callsign: candidate.callsign,
    route_source: "callsign",
    departure_airport: "LFPG",
    arrival_airport: "RJTT",
    departure_latitude: 49,
    departure_longitude: 2.5,
    arrival_latitude: 35.5,
    arrival_longitude: 139.8,
  } as FlightInfoResponse;
  const run = (q: string) =>
    timedSearch({
      fr: true,
      criteria: parse(q, [])!,
      traffic: [candidate],
      signal: new AbortController().signal,
      read: async () => info,
      progress: () => {},
    });
  const { found } = await run("Un vol qui dure plus de 7 heures");
  expect(found.answer).toContain("Estimation");
  expect(found.answer).toContain("LFPG");
  expect(found.result).toBeUndefined();
  expect((await run("Un avion en vol depuis plus de 7 heures")).found.answer).not.toContain("Estimation");
  expect((await run("Un vol qui dure plus de 11 heures")).found.answer).not.toContain("Estimation");
});

it.each([
  ["Un vol de plus de huit heures, tu as ça ?", 480, "total"],
  ["Find me something aloft for over 95 minutes", 95, "elapsed"],
  ["Find a plane with less than 40 minutes remaining", 40, "remaining"],
  ["Cherche un avion qui a décollé il y a au moins 6 h", 360, "elapsed"],
  ["Find a flight exceeding 300 minutes", 300, "total"],
  ["Un vol d’une durée supérieure à deux heures", 120, "total"],
])("interprets duration wording in %s", (q, minutes, kind) => {
  expect(parse(String(q), [])?.duration).toMatchObject({ kind, minutes });
});
it("does not swallow a search verb as part of the airport", () => {
  expect(parse("Depuis Lisbonne trouve un vol vers Madrid", [])).toMatchObject({ from: "lisbonne", to: "madrid" });
});
it("preserves an inherited operator for an altitude follow-up", () => {
  expect(parse("Above flight level 200", [], { country: "FR", mode: "find" })).toMatchObject({ country: "FR", minFt: 20000 });
});
