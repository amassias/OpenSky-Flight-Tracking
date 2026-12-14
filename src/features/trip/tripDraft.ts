import type { Flight } from "../../shared/types";

export function tripDraft(flight: Pick<Flight, "departure_airport" | "arrival_airport" | "airline_code" | "airline_name" | "aircraft_type" | "route_source">): URLSearchParams {
  const draft = new URLSearchParams();
  if (flight.departure_airport) draft.set("from", flight.departure_airport);
  if (flight.arrival_airport) draft.set("to", flight.arrival_airport);
  const airline = flight.airline_code || flight.airline_name;
  if (airline) draft.set("airline", airline);
  if (flight.aircraft_type) draft.set("type", flight.aircraft_type);
  if (flight.route_source === "callsign") draft.set("usual", "1");
  return draft;
}
