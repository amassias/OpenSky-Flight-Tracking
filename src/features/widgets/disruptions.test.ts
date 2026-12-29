import { expect, it } from "vitest";
import type { AirportScheduleResponse } from "../../shared/types";
import { scheduleRate } from "./disruptionData";

const now = Date.UTC(2026, 11, 29, 11);
const board: AirportScheduleResponse = {
  airport: "LFPG", direction: "departure", available: true, success: true,
  provider: "FlightAware AeroAPI", fetched_at: now / 1000,
  flights: Array.from({ length: 10 }, (_, i) => ({
    provider: "FlightAware", fa_flight_id: String(i), departure_delay: i * 100,
    cancelled: i === 1, scheduled_out: new Date(now + 600000).toISOString(),
  })),
};
it("measures unique upcoming flights affected by delays of 15+ min or cancellation", () => {
  expect(scheduleRate({ ...board, flights: [...board.flights, board.flights[1]] }, now)).toEqual({ affected: 2, count: 10, rate: 20 });
});
it("excludes stale, unknown and small samples", () => {
  expect(scheduleRate(board, now + 16 * 60000)).toBeNull();
  expect(scheduleRate({ ...board, stale: true }, now)).toBeNull();
  expect(scheduleRate({ ...board, flights: board.flights.slice(1) }, now)).toBeNull();
  expect(scheduleRate({ ...board, flights: board.flights.map(row => ({ ...row, departure_delay: null })) }, now)).toBeNull();
});
