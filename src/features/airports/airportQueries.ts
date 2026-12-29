import { queryOptions } from "@tanstack/react-query";
import { api } from "../../shared/api";

export function airportConditionsQuery(icao: string) {
  return queryOptions({
    queryKey: ["airport-conditions", icao],
    queryFn: ({ signal }) => api.airportConditions(icao, signal),
    staleTime: 4 * 60_000,
    refetchInterval: 5 * 60_000,
    retry: 1,
  });
}

export function airportBoardQuery(icao: string) {
  return queryOptions({
    queryKey: ["airport-board", icao],
    queryFn: ({ signal }) => api.airportBoard(icao, signal),
    staleTime: 20_000,
    refetchInterval: (query) => query.state.data?.routes_pending ? 8_000 : 30_000,
    retry: 1,
  });
}

export function airportScheduleQuery(icao: string, mode: import("../../shared/types").FlightMode) {
  return queryOptions({
    queryKey: ["airport-schedule", icao, mode],
    queryFn: ({ signal }) => api.airportSchedule(icao, mode, signal),
    gcTime: 20 * 60_000,
    staleTime: 9 * 60_000,
    refetchInterval: 10 * 60_000,
    retry: false,
  });
}
