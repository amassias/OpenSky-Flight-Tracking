import { aircraftModel, brandingOperator, operatorCode } from "../../shared/aircraftIdentity";
import type { Flight } from "../../shared/types";
import { callsignsForFlightNumber, emergencyInfo } from "../../shared/utils";

export interface AircraftGroup {
  kind: "airline" | "type";
  key: string;
  name: string;
}

export function aircraftGroupKey(flight: Flight, kind: AircraftGroup["kind"]): string {
  if (kind === "type") return flight.aircraft_type?.trim().toUpperCase() ?? "";
  if (flight.military || (flight.callsign && flight.registration && !operatorCode(flight))) return "";
  return brandingOperator(flight) ?? ((flight.airline_code || flight.airline_name)?.trim().toUpperCase() ?? "");
}

export interface MapFilters {
  /** Hide aircraft reported on the ground. */
  hideGround: boolean;
  /** Keep only aircraft the database flags as military (emergencies stay visible). */
  militaryOnly?: boolean;
  /** Altitude window in feet; null bounds are open. */
  minAltitudeFt: number | null;
  maxAltitudeFt: number | null;
  /** Free text matched against callsign, airline, registration and type. */
  query: string;
  /** Countries of the operator, comma-separated ISO codes, and the airline codes they stand for. */
  country?: string;
  operators?: string[];
  /** What to call these filters, when Jet set them. */
  label?: string;
  airline?: string;
  /** One or several types, separated by commas. */
  aircraftType?: string;
  group?: AircraftGroup;
}

export const NO_FILTERS: MapFilters = { hideGround: false, militaryOnly: false, minAltitudeFt: null, maxAltitudeFt: null, query: "" };

export const ALTITUDE_FILTER_MAX_FT = 45_000;

export function activeFilterCount(filters: MapFilters): number {
  return Number(filters.hideGround)
    + Number(Boolean(filters.militaryOnly)) + Number(Boolean(filters.country))
    + Number(filters.minAltitudeFt != null || filters.maxAltitudeFt != null)
    + Number(filters.query.trim() !== "")
    + Number(Boolean(filters.airline?.trim()))
    + Number(Boolean(filters.aircraftType?.trim()))
    + Number(Boolean(filters.group));
}

interface CompiledQuery {
  terms: string[];
  /** Callsign forms of each term when it is a ticket flight number. */
  flightNumbers: string[][];
  airline: string;
  aircraftTypes: string[];
}

function compileQuery(filters: MapFilters): CompiledQuery {
  const terms = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return {
    terms,
    flightNumbers: terms.map(callsignsForFlightNumber),
    airline: filters.airline?.trim().toLowerCase() ?? "",
    aircraftTypes: (filters.aircraftType ?? "").toLowerCase().split(",").map((type) => type.trim()).filter(Boolean),
  };
}

export function matchesFilters(aircraft: Flight, filters: MapFilters, query: CompiledQuery = compileQuery(filters), keepEmergencies = true): boolean {
  // A declared emergency is never filtered out of sight.
  if (keepEmergencies && emergencyInfo(aircraft)) return true;
  if (filters.country && (aircraft.military || !filters.operators?.includes(operatorCode(aircraft)))) return false;
  if (filters.hideGround && aircraft.on_ground) return false;
  if (filters.militaryOnly && !aircraft.military) return false;
  if (filters.minAltitudeFt != null || filters.maxAltitudeFt != null) {
    const meters = aircraft.baro_altitude ?? aircraft.geo_altitude;
    // Without a reported altitude the aircraft cannot be placed in a band.
    if (meters == null) return false;
    const feet = meters * 3.28084;
    if (filters.minAltitudeFt != null && feet < filters.minAltitudeFt) return false;
    if (filters.maxAltitudeFt != null && feet > filters.maxAltitudeFt) return false;
  }
  if (filters.group) {
    const { kind, key } = filters.group;
    const actualKey = aircraftGroupKey(aircraft, kind);
    const matchesLegacyName = kind === "airline" && actualKey && aircraft.airline_name?.trim().toUpperCase() === key;
    if (actualKey !== key && !matchesLegacyName) return false;
  }
  const { terms, flightNumbers, airline, aircraftTypes } = query;
  if (airline && ![aircraft.airline_name, aircraft.airline_code, brandingOperator(aircraft)]
    .some(value => value?.toLowerCase().includes(airline))) return false;
  if (aircraftTypes.length && ![aircraft.aircraft_type, aircraft.aircraft_description, aircraftModel(aircraft.aircraft_type)]
    .some(value => aircraftTypes.some((type) => value?.toLowerCase().includes(type)))) return false;
  if (terms.length) {
    const haystack = [aircraft.callsign, aircraft.airline_name, aircraft.airline_code, aircraft.registration, aircraft.aircraft_type, aircraft.aircraft_description, aircraft.icao24]
      .filter(Boolean).join(" ").toLowerCase();
    const callsign = (aircraft.callsign || "").toLowerCase();
    if (!terms.every((term, index) => haystack.includes(term) || flightNumbers[index].some((form) => callsign.startsWith(form)))) return false;
  }
  return true;
}

export function filterAircraft<T extends Flight>(aircraft: readonly T[], filters: MapFilters, keepEmergencies = true): readonly T[] {
  if (activeFilterCount(filters) === 0) return aircraft;
  // Parsed once per pass, not once per aircraft: a wide view holds thousands.
  const query = compileQuery(filters);
  return aircraft.filter((item) => matchesFilters(item, filters, query, keepEmergencies));
}
