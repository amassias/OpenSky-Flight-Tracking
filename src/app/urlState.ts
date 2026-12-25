import { ALTITUDE_FILTER_MAX_FT, type AircraftGroup, type MapFilters } from "../features/map/mapFilters";
import type { Flight, FlightMode } from "../shared/types";

export interface UrlStateInput {
  request: { airport: { icao: string }; mode: FlightMode; date: string } | null;
  airportView: "live" | "history";
  selectedFlight: Pick<Flight, "icao24" | "callsign" | "registration" | "data_source" | "primary_time" | "first_seen"> | null;
  /** Shared flight still being opened from the link (not yet selected). */
  openingSharedFlight: boolean;
  sharedIcao24: string | null;
  filters?: MapFilters;
  replayTime?: number;
  view: { latitude: number; longitude: number; zoom: number } | null;
}

/**
 * The address-bar query for the current screen, or "" when nothing needs recording. The map
 * position is only written when no airport or flight is open, which is what lets a shared link
 * reopen the same place.
 */
export function buildUrlQuery({ request, airportView, selectedFlight, openingSharedFlight, sharedIcao24, view, filters, replayTime }: UrlStateInput): string {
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
    if (time && replayTime != null) {
      params.set("replay", String(Math.round(replayTime)));
      if (selectedFlight.callsign) params.set("callsign", selectedFlight.callsign);
    }
  }
  if (filters) {
    params.set("filters", "1");
    if (filters.hideGround) params.set("ground", "0");
    if (filters.militaryOnly) params.set("military", "1");
    if (filters.minAltitudeFt != null) params.set("minFt", String(filters.minAltitudeFt));
    if (filters.maxAltitudeFt != null) params.set("maxFt", String(filters.maxAltitudeFt));
    if (filters.query) params.set("q", filters.query.slice(0, 120));
    if (filters.country) params.set("country", filters.country);
    if (filters.airline) params.set("airline", filters.airline.slice(0, 120));
    if (filters.aircraftType) params.set("type", filters.aircraftType.slice(0, 120));
    if (filters.group) {
      params.set("group", filters.group.kind);
      params.set("groupKey", filters.group.key);
      params.set("groupName", filters.group.name);
    }
  }
  // Commas are legal in a query string; keep ?at=51.470,-0.454,10 readable.
  return params.toString().replace(/%2C/g, ",");
}

function readAltitude(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const feet = Number(value);
  return feet <= ALTITUDE_FILTER_MAX_FT ? feet : null;
}

export function readSharedFilters(params: URLSearchParams): MapFilters | null {
  if (params.get("filters") !== "1") return null;
  const minAltitudeFt = readAltitude(params.get("minFt"));
  const maxAltitudeFt = readAltitude(params.get("maxFt"));
  const reversed = minAltitudeFt != null && maxAltitudeFt != null && minAltitudeFt > maxAltitudeFt;
  const kind = params.get("group");
  const key = (params.get("groupKey") ?? "").trim().slice(0, 120).toUpperCase();
  const group: AircraftGroup | null = key && (kind === "airline" || kind === "type") ? {
    kind, key, name: (params.get("groupName") ?? "").trim().slice(0, 120) || key,
  } : null;
  const country = params.get("country");
  const airline = params.get("airline")?.slice(0, 120);
  const aircraftType = params.get("type")?.slice(0, 120);
  return {
    ...(country && /^[A-Z]{2}(,[A-Z]{2}){0,3}$/.test(country) ? { country } : {}),
    ...(airline ? { airline } : {}),
    ...(aircraftType ? { aircraftType } : {}),
    ...(group ? { group } : {}),
    hideGround: params.get("ground") === "0",
    militaryOnly: params.get("military") === "1",
    minAltitudeFt: reversed ? null : minAltitudeFt,
    maxAltitudeFt: reversed ? null : maxAltitudeFt,
    query: (params.get("q") ?? "").slice(0, 120),
  };
}

export function readSharedReplay(params: URLSearchParams) {
  const icao24 = params.get("icao24")?.toLowerCase();
  const flightTime = Number(params.get("time"));
  const replayTime = Number(params.get("replay"));
  if (!icao24 || !/^[0-9a-f]{6}$/.test(icao24) || params.get("scheduled") === "1") return null;
  if (!Number.isSafeInteger(flightTime) || !Number.isSafeInteger(replayTime) || flightTime <= 0 || replayTime <= 0) return null;
  return { icao24, callsign: (params.get("callsign") ?? "").slice(0, 12), flightTime, replayTime };
}
