import { expect, it } from "vitest";
import { flightCard } from "./flightCard";
import type { Airport } from "../../shared/types";

const airport = (icao: string, iata: string, latitude: number, longitude: number) =>
  [icao, { icao, iata, latitude, longitude } as Airport] as const;
const airports = new Map([airport("LEPA", "PMI", 39.55, 2.74), airport("EDLW", "DTM", 51.52, 7.61)]);
const now = 1_800_000_000;
const flight = {
  icao24: "3c0000", callsign: "EWG2MV", latitude: 49, longitude: 6.5, velocity: 232, baro_altitude: 11582,
  vertical_rate: 0, departure_airport: "LEPA", arrival_airport: "EDLW", route_source: "flightaware" as const,
  time_position: now,
};

it("sums up route, phase and time left", () => {
  const card = flightCard(flight, airports, now);
  expect(card).toMatchObject({ from: "PMI", to: "DTM", phase: "level", altitudeM: 11582, late: false, unconfirmed: false, emergency: null });
  expect(card.etaSeconds).toBeGreaterThan(600);
  expect(card.etaSeconds).toBeLessThan(1800);
});

it("gives no time left for a usual route, a late position or a grounded aircraft", () => {
  expect(flightCard({ ...flight, route_source: "callsign" }, airports, now)).toMatchObject({ unconfirmed: true, etaSeconds: null });
  expect(flightCard({ ...flight, time_position: now - 600 }, airports, now)).toMatchObject({ late: true, etaSeconds: null });
  expect(flightCard({ ...flight, on_ground: true }, airports, now)).toMatchObject({ phase: "ground", etaSeconds: null, altitudeM: null });
});

it("surfaces a declared emergency and an unknown route", () => {
  const card = flightCard({ icao24: "x", callsign: "X", squawk: "7700" }, airports, now);
  expect(card.emergency?.code).toBe("7700");
  expect(card).toMatchObject({ from: null, to: null, phase: null, etaSeconds: null });
});
