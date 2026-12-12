import type { Flight, FlightMode } from "../shared/types";

export interface UrlStateInput {
  request: { airport: { icao: string }; mode: FlightMode; date: string } | null;
  airportView: "live" | "history";
  selectedFlight: Pick<Flight, "icao24" | "callsign" | "registration" | "data_source" | "primary_time" | "first_seen"> | null;
  /** Shared flight still being opened from the link (not yet selected). */
  openingSharedFlight: boolean;
  sharedIcao24: string | null;
  view: { latitude: number; longitude: number; zoom: number } | null;
}

/**
 * The address-bar query for the current screen, or "" when nothing needs recording. The map
 * position is only written when no airport or flight is open, which is what lets a shared link
 * reopen the same place.
 */
export function buildUrlQuery({ request, airportView, selectedFlight, openingSharedFlight, sharedIcao24, view }: UrlStateInput): string {
  const params = new URLSearchParams();
  if (request) {
    params.set("airport", request.airport.icao);
    params.set("mode", request.mode);
    if (airportView === "history") {
      params.set("view", "history");
      params.set("date", request.date);
    }
  }
  if (!request && !selectedFlight && view && !openingSharedFlight) {
    params.set("at", `${view.latitude.toFixed(3)},${view.longitude.toFixed(3)},${view.zoom}`);
  }
  if (openingSharedFlight && sharedIcao24) params.set("icao24", sharedIcao24);
  if (selectedFlight) {
    params.set("icao24", selectedFlight.icao24);
    if (selectedFlight.data_source === "scheduled") {
      params.set("scheduled", "1");
      params.set("callsign", selectedFlight.callsign);
      if (selectedFlight.registration) params.set("registration", selectedFlight.registration);
    }
    const time = selectedFlight.primary_time ?? selectedFlight.first_seen;
    if (time) params.set("time", String(time));
  }
  // Commas are legal in a query string; keep ?at=51.470,-0.454,10 readable.
  return params.toString().replace(/%2C/g, ",");
}
