import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport, Flight, LiveAircraft } from "../../shared/types";
import { fromProposal, named } from "./criteria";
import { askWorld, endOf, tripOf, type WorldRead } from "./worldRoutes";

const airport = (icao: string, iata: string, city: string, country: string, latitude: number, longitude: number) =>
  ({ icao, iata, city, country, name: city, latitude, longitude, airport_type: "large_airport", match: "name" }) as Airport;
const catalogue = new Map([
  airport("LFPG", "CDG", "Paris", "FR", 49.01, 2.55), airport("KJFK", "JFK", "New York", "US", 40.64, -73.78), airport("OMDB", "DXB", "Dubai", "AE", 25.25, 55.36),
  airport("YSSY", "SYD", "Sydney", "AU", -33.95, 151.18), airport("LFPO", "ORY", "Orly", "FR", 48.72, 2.38),
].map((item) => [item.icao, item]));
const plane = (icao24: string, callsign: string, latitude: number, longitude: number, true_track: number, more = {}) =>
  ({ icao24, callsign, latitude, longitude, true_track, on_ground: false, baro_altitude: 11000, time_position: Date.now() / 1000, ...more }) as Flight;
const signal = new AbortController().signal;
const read = (flights: Flight[], routes: Record<string, string>, lost: WorldRead["routes"]["lost"] = []): WorldRead =>
  ({ flights, catalogue, snapshotTime: Date.now() / 1000, routes: { time: Date.now() / 1000, airborne: 10, routes, lost_fields: [], lost } as unknown as WorldRead["routes"] });
const ask = async (criteria: object, world: WorldRead) => {
  const answer = await askWorld({ mode: "find", ...criteria }, world, false, signal);
  if (!("found" in answer)) throw new Error("a doubt");
  return answer.found;
};
beforeEach(() => {
  vi.spyOn(api, "callsignLookup").mockResolvedValue({ success: true, found: false, aircraft: null });
  vi.spyOn(api, "searchAirports").mockImplementation(async (q) => (q === "sydney" ? [catalogue.get("YSSY")!] : []));
});
afterEach(() => { vi.restoreAllMocks(); });

const west = plane("a1", "AFR6", 52, -20, 280);
it("finds the leg an aircraft is on, and refuses a route it is nowhere near", () => {
  expect(tripOf(west, "LFPG-KJFK", catalogue)).toMatchObject({ leg: 0, sure: true });
  expect(tripOf(plane("a2", "UAE1", 10, 80, 120), "LFPG-OMDB-YSSY", catalogue)).toMatchObject({ leg: 1, sure: true });
  expect(tripOf(plane("a3", "AFR6", -30, 20, 280), "LFPG-KJFK", catalogue)).toBeUndefined();
  // Same line, other way: another flight under this callsign.
  expect(tripOf(plane("a4", "AFR6", 52, -20, 90), "LFPG-KJFK", catalogue)).toBeUndefined();
});
it("keeps the direction, and covers a pair through a stop", async () => {
  const world = read([west, plane("b1", "UAE1", 40, 30, 120)], { AFR6: "LFPG-KJFK", UAE1: "LFPG-OMDB-YSSY" });
  expect((await ask({ from: "paris", to: "new york" }, world)).count).toBe(1);
  expect((await ask({ from: "new york", to: "paris" }, world)).count).toBeUndefined();
  expect((await ask({ from: "new york", to: "paris", either: true }, world)).count).toBe(1);
  expect((await ask({ from: "paris", to: "sydney" }, world)).count).toBe(1);
});
it("never says there is none without what was lost and what to ask next", async () => {
  const found = await ask({ from: "new york", to: "paris" }, read([west], { AFR6: "LFPG-KJFK" }, [["c1", "AFR7", "KJFK-LFPG", Date.now() / 1000 - 3600, 47, -52]]));
  expect(found.answer).toMatch(/not receiving any matching aircraft right now\. One flight .* AFR7 \(JFK → CDG\), last received at/);
  expect(found.choices?.map(({ ask: next }) => next)).toEqual(["flights from Paris to New York", "flights to Paris", "next departures from JFK"]);
});
it("ranks and measures", async () => {
  const world = read([west, plane("d1", "UAE1", 10, 80, 120)], { AFR6: "LFPG-KJFK", UAE1: "OMDB-YSSY" });
  expect((await ask({ sort: "longest" }, world)).answer).toMatch(/longest route: UAE1 \(DXB → SYD\), 12,0\d\d km/);
  expect((await ask({ top: "destinations" }, world)).answer).toMatch(/New York JFK \(1\), Sydney SYD \(1\)/);
});
it("counts only the private jets, whose types were asked for", async () => {
  const world = read([west, plane("e1", "N1GS", 40, 5, 90, { aircraft_type: "GLF6" })], {});
  expect((await ask({ privateJet: true }, world)).count).toBe(1);
});
it("ranks the airports of a country, whoever flies there", async () => {
  const world = read([west, plane("d1", "UAE73", 40, 30, 300)], { AFR6: "LFPG-KJFK", UAE73: "OMDB-LFPG" });
  expect((await ask({ top: "airports", country: "FR" }, world)).answer).toMatch(/: Paris CDG \(2\)\. /);
});
it("does not count a position heard hours ago", async () => {
  const world = read([west, plane("f1", "AFR8", 52, -21, 280, { time_position: Date.now() / 1000 - 7200 })], { AFR6: "LFPG-KJFK", AFR8: "LFPG-KJFK" });
  expect((await ask({ from: "paris", to: "new york" }, world)).count).toBe(1);
});
it("is not sure of the leg of an aircraft flying away from its destination", () => {
  expect(tripOf(plane("g1", "AFR6", 49, 3.5, 90), "LFPG-KJFK", catalogue)).toMatchObject({ leg: 0, sure: false });
});
it("accepts a place the visitor wrote in another language or mistyped, not one they never wrote", () => {
  expect(named("Beijing", "de beijin vers londre")).toBe(true);
  expect(named("London", "de beijin vers londre")).toBe(true);
  expect(named("New York", "de nyew york qui vole encore")).toBe(true);
  expect(named("Germany", "avions pour l'allemagne")).toBe(true);
  expect(named("Rome", "un vol vers madrid")).toBe(false);
  expect(fromProposal({ do: "search", from: "London", to: "York", mode: "find" }, "Show me flights from London to New York")).toBeUndefined();
  expect(fromProposal({ do: "search", top: "airports", mode: "find" }, "Will it rain at Heathrow tonight?")).toBeUndefined();
});

it("stops when both the metro catalogue and the airport search are empty", async () => {
  const search = vi.mocked(api.searchAirports).mockResolvedValueOnce([]).mockRejectedValue(new Error("repeated query"));
  await expect(endOf("chicago", new Map(), signal, false)).resolves.toMatchObject({ place: "chicago" });
  expect(search).toHaveBeenCalledTimes(1);
});

it("rejects a whole batch of old or undated fixes", async () => {
  const world = read([{ ...west, time_position: Date.now() / 1000 - 7200 }, { ...west, icao24: "b2", time_position: null }], { AFR6: "LFPG-KJFK" });
  expect((await ask({ from: "paris", to: "new york" }, world)).count).toBeUndefined();
});

it("dates the answer by the position snapshot and drops unconfirmed cards", async () => {
  const snapshotTime = Date.now() / 1000 - 600;
  const world = read([{ ...west, time_position: snapshotTime }], { AFR6: "LFPG-KJFK" });
  const result = await ask({ from: "paris", to: "new york" }, { ...world, snapshotTime });
  expect(result.answer).toContain("10 min ago");
  expect(result.count).toBe(1);
  expect(result.result).toBeUndefined();
  expect(result.answer).not.toContain("landed");
});

it("keeps the snapshot count but drops a live fix that contradicts the route", async () => {
  const world = read([{ ...west, time_position: Date.now() / 1000 - 120 }], { AFR6: "LFPG-KJFK" });
  vi.mocked(api.callsignLookup).mockResolvedValue({ success: true, found: true, aircraft: plane("a1", "AFR6", 52, -20, 90) as LiveAircraft });
  const result = await ask({ from: "paris", to: "new york" }, world);
  expect(result.count).toBe(1);
  expect(result.result).toBeUndefined();
});

it("checks at most four flights and shows confirmed positions", async () => {
  const flights = Array.from({ length: 6 }, (_, i) => plane("a" + i, "AFR" + i, 52, -20, 280, { time_position: Date.now() / 1000 - 120 }));
  const world = read(flights, Object.fromEntries(flights.map(({ callsign }) => [callsign, "LFPG-KJFK"])));
  vi.mocked(api.callsignLookup).mockImplementation(async (callsign) => ({
    success: true, found: true, aircraft: plane("a" + callsign.slice(-1), callsign, 52, -21, 280) as LiveAircraft,
  }));
  const result = await ask({ from: "paris", to: "new york" }, world);
  expect(api.callsignLookup).toHaveBeenCalledTimes(4);
  expect(result.count).toBe(6);
  expect(result.result).toBeDefined();
  expect(result.others).toHaveLength(3);
});
