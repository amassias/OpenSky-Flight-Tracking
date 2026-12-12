import { describe, expect, it } from "vitest";
import type { FlightsResponse, LiveAircraft } from "../shared/types";
import { deriveAirportBoard, liveSnapshotSummary, type BoardRequest } from "./liveBoard";

const request: BoardRequest = { airport: { icao: "LFPG", iata: "CDG", name: "Paris Charles de Gaulle", latitude: 49.0, longitude: 2.5 }, mode: "departure", date: "2026-12-12" };
const near = { icao24: "aaa111", callsign: "AFR1", latitude: 49.1, longitude: 2.6, on_ground: false } as unknown as LiveAircraft;
const far = { icao24: "bbb222", callsign: "BAW2", latitude: 52.0, longitude: 0.0, on_ground: false } as unknown as LiveAircraft;
const recorded = (extra: Partial<FlightsResponse>) => ({ source: "opensky", flights: [{ icao24: "ccc333", callsign: "DLH3" }], summary: { total: 1 }, ...extra }) as unknown as FlightsResponse;

describe("deriveAirportBoard", () => {
  it("shows recorded movements when history loaded", () => {
    const board = deriveAirportBoard({ request, history: recorded({}), historyFetching: false, snapshotAirportIcao: "LFPG", liveStates: [near] });
    expect(board.flights.map((flight) => flight.icao24)).toEqual(["ccc333"]);
    expect(board.showingLiveFallback).toBe(false);
    expect(board.heading).toEqual({ title: "Departures from CDG", subtitle: "2026-12-12 · Paris Charles de Gaulle" });
  });

  it("previews live traffic around the airport while history loads, and says so", () => {
    const board = deriveAirportBoard({ request, history: undefined, historyFetching: true, snapshotAirportIcao: "LFPG", liveStates: [near, far] });
    expect(board.flights.map((flight) => flight.icao24)).toEqual(["aaa111"]);
    expect(board.flights[0].data_source).toBe("live-nearby");
    expect(board.notice).toContain("Loading departures");
    expect(board.heading?.title).toBe("Live traffic around CDG");
  });

  it("falls back to live traffic when history is unavailable, and never calls the unknown history zero", () => {
    const withSnapshot = deriveAirportBoard({ request, history: recorded({ source: "unavailable", flights: [] }), historyFetching: false, snapshotAirportIcao: "LFPG", liveStates: [near] });
    expect(withSnapshot.notice).toContain("History is unavailable for 2026-12-12");
    expect(withSnapshot.summaryUnknown).toBe(false);
    const withoutSnapshot = deriveAirportBoard({ request, history: recorded({ source: "unavailable", flights: [] }), historyFetching: false, snapshotAirportIcao: null, liveStates: [] });
    expect(withoutSnapshot.summaryUnknown).toBe(true);
    expect(withoutSnapshot.flights).toEqual([]);
  });

  it("ignores a live snapshot taken around another airport", () => {
    const board = deriveAirportBoard({ request, history: undefined, historyFetching: true, snapshotAirportIcao: "EGLL", liveStates: [near] });
    expect(board.useLiveSnapshot).toBe(false);
    expect(board.flights).toEqual([]);
  });
});

describe("liveSnapshotSummary", () => {
  it("counts airborne, grounded and distinct airlines", () => {
    const summary = liveSnapshotSummary([{ status: "airborne", airline_code: "AFR" }, { on_ground: true, airline_code: "AFR" }, { on_ground: false, airline_code: "BAW" }] as never);
    expect(summary).toEqual({ total: 3, live_airborne: 2, live_on_ground: 1, unique_airlines: 2 });
  });
});
