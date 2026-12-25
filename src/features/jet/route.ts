import { api } from "../../shared/api";
import type { Flight } from "../../shared/types";

/** The usual route behind a flight number: the same request, and the same cache, as the flight panel. */
export const routeQuery = (callsign?: string) => ({
  queryKey: ["flight-route", callsign],
  queryFn: ({ signal }: { signal: AbortSignal }) => api.flightRoute(callsign!, signal),
  enabled: !!callsign && /^[A-Z]{3}[A-Z0-9]{1,5}$/i.test(callsign),
  staleTime: 15 * 60_000,
  gcTime: 30 * 60_000,
  retry: false,
});

/** Missing live values must not erase what the route lookup knows. */
export const withoutBlanks = (flight: Flight) => Object.fromEntries(Object.entries(flight).filter(([, value]) => value != null)) as unknown as Flight;
