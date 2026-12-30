import { translate, type Language, type TranslationKey } from "../../shared/i18n";
import type { Airport, BoardFlight, BoardPhase, Flight, FlightAwareDetails, FlightMode, LiveAircraft, MetarReport } from "../../shared/types";
import { ApiError } from "../../shared/api";
import { distanceKm } from "../../shared/utils";
import type { UnitSystem } from "../../shared/units";

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2_440_588;
const J2000 = 2_451_545;
const OBLIQUITY = RAD * 23.4397;

function toDays(ms: number) { return ms / DAY_MS - 0.5 + J1970 - J2000; }
function fromJulian(julian: number) { return (julian + 0.5 - J1970) * DAY_MS; }

/**
 * Sunrise and sunset closest to `at` (the suncalc formulation of the NOAA
 * equations, accurate to about a minute). Null in polar day or night.
 */
export function sunTimes(latitude: number, longitude: number, at = Date.now()): { sunrise: number; sunset: number } | null {
  const lw = RAD * -longitude;
  const phi = RAD * latitude;
  const days = toDays(at);
  const cycle = Math.round(days - 0.0009 - lw / (2 * Math.PI));
  const transitDays = 0.0009 + lw / (2 * Math.PI) + cycle;
  const anomaly = RAD * (357.5291 + 0.98560028 * transitDays);
  const center = RAD * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
  const eclipticLongitude = anomaly + center + RAD * 102.9372 + Math.PI;
  const declination = Math.asin(Math.sin(eclipticLongitude) * Math.sin(OBLIQUITY));
  const noon = J2000 + transitDays + 0.0053 * Math.sin(anomaly) - 0.0069 * Math.sin(2 * eclipticLongitude);
  const cosHourAngle = (Math.sin(RAD * -0.833) - Math.sin(phi) * Math.sin(declination)) / (Math.cos(phi) * Math.cos(declination));
  if (cosHourAngle < -1 || cosHourAngle > 1) return null;
  const hourAngle = Math.acos(cosHourAngle);
  const setDays = 0.0009 + (hourAngle + lw) / (2 * Math.PI) + cycle;
  const set = J2000 + setDays + 0.0053 * Math.sin(anomaly) - 0.0069 * Math.sin(2 * eclipticLongitude);
  return { sunrise: fromJulian(noon - (set - noon)), sunset: fromJulian(set) };
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();
function timeFormatter(timeZone: string, offset = false) {
  const key = `${timeZone}|${offset}`;
  let formatter = timeFormatters.get(key);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false, ...(offset ? { timeZoneName: "shortOffset" } : {}) });
    } catch {
      formatter = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hour12: false });
    }
    timeFormatters.set(key, formatter);
  }
  return formatter;
}

/** "23:52" in the airport's own time zone (UTC when it is unknown). */
export function localTime(ms: number, timeZone?: string | null): string {
  return timeFormatter(timeZone || "UTC").format(ms);
}

/** "UTC+2", "UTC−4:30" or "UTC" for the airport's current offset. */
export function utcOffsetLabel(ms: number, timeZone?: string | null): string {
  if (!timeZone) return "UTC";
  const part = timeFormatter(timeZone, true).formatToParts(ms).find((item) => item.type === "timeZoneName")?.value ?? "";
  const offset = part.replace(/^GMT/, "");
  return offset ? `UTC${offset.replace("-", "−")}` : "UTC";
}

export function minutesUntil(seconds: number, nowMs: number): number {
  return Math.max(0, Math.round((seconds * 1000 - nowMs) / 60_000));
}

export function relativeAge(seconds: number | null | undefined, nowMs: number, language: Language = "en"): string | null {
  if (seconds == null) return null;
  const minutes = Math.round((nowMs - seconds * 1000) / 60_000);
  if (minutes < 1) return translate("airportBoard.ageNow", undefined, language);
  if (minutes < 60) return translate("airportBoard.ageMinutes", { count: minutes }, language);
  return translate("airportBoard.ageHours", { hours: Math.floor(minutes / 60), minutes: String(minutes % 60).padStart(2, "0") }, language);
}

export const PHASE_LABEL: Record<BoardPhase, string> = {
  parked: "At stand",
  taxiing: "Taxiing",
  departed: "Departed",
  inbound: "Inbound",
  approach: "Approach",
  final: "Final",
  landed: "Landed",
};

export function visibilityText(visibility: MetarReport["visibility"], units: UnitSystem, language: Language = "en"): string {
  if (!visibility) return "—";
  const { meters, at_least: atLeast } = visibility;
  if (units === "aviation" && meters < 5000) return `${meters.toLocaleString(language)} m`;
  const km = meters / 1000;
  return `${atLeast ? "≥ " : ""}${km.toLocaleString(language, { minimumFractionDigits: km >= 10 ? 0 : 1, maximumFractionDigits: km >= 10 ? 0 : 1 })} km`;
}

export function runwayLength(feet: number | null, units: UnitSystem, language: Language = "en"): string {
  if (feet == null) return "—";
  return units === "metric" ? `${Math.round(feet * 0.3048).toLocaleString(language)} m` : `${feet.toLocaleString(language)} ft`;
}

const SURFACES: [RegExp, TranslationKey][] = [
  [/ASP|BIT|TAR|ASF|MAC/, "surface.asphalt"], [/CON|PEM|BET|COP/, "surface.concrete"], [/GRS|GRASS|TURF/, "surface.grass"],
  [/GRV|GRAVEL/, "surface.gravel"], [/DIRT|SAND|SOIL|CLAY/, "surface.unpaved"], [/WATER/, "surface.water"],
];
export function surfaceName(surface: string | null): string {
  if (!surface) return "—";
  const key = SURFACES.find(([pattern]) => pattern.test(surface.toUpperCase()))?.[1];
  return key ? translate(key) : surface;
}

/** A board row as a selectable flight, with this airport filled in as one end of the route. */
export function boardRowToFlight(row: BoardFlight, airport: Airport, mode: FlightMode): Flight {
  const here = { icao: airport.icao, name: airport.name };
  const from = mode === "departure" ? here : row.origin;
  const to = mode === "departure" ? row.destination : here;
  return {
    ...row,
    status: row.on_ground ? "on_ground" : "airborne",
    primary_time: 0,
    data_source: "live-nearby",
    airline_name: row.airline_name || "",
    departure_airport: from?.icao ?? null,
    departure_airport_name: from?.name ?? null,
    arrival_airport: to?.icao ?? null,
    arrival_airport_name: to?.name ?? null,
    route_source: row.route_known ? "callsign" : undefined,
    route_provider: row.route_known ? "adsb.lol route database" : null,
  };
}

/** Callsigns as ADS-B and AeroAPI both write them: "AFR1234". */
export function normalizeIdent(value?: string | null): string {
  return (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function isoMs(value?: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export type ScheduleTone = "neutral" | "ok" | "warn" | "alert" | "live";

export interface ScheduleEntry {
  flight: FlightAwareDetails;
  /** The same flight seen live by ADS-B, when its callsign is in view. */
  live: LiveAircraft | null;
  scheduledMs: number | null;
  /** Best current time: actual, then estimated, then scheduled. */
  expectedMs: number | null;
  delayMinutes: number;
  /** Share of the route flown, from the live position when available. */
  progress: number | null;
  /** Arrival estimate from the live position and ground speed. */
  liveEtaMs: number | null;
  status: string;
  tone: ScheduleTone;
}

/**
 * Lines up FlightAware's scheduled flights with the aircraft seen live, so a
 * board row carries the gate and times from the schedule and the position,
 * progress and arrival estimate from the aircraft itself.
 */
export function mergeSchedule(
  flights: readonly FlightAwareDetails[],
  liveAircraft: readonly LiveAircraft[],
  mode: FlightMode,
  airport: Airport,
  nowMs = Date.now(),
): { entries: ScheduleEntry[]; matchedIcao24: Set<string> } {
  const byIdent = new Map<string, LiveAircraft>();
  for (const aircraft of liveAircraft) {
    const ident = normalizeIdent(aircraft.callsign);
    if (ident && !byIdent.has(ident)) byIdent.set(ident, aircraft);
  }
  const matchedIcao24 = new Set<string>();
  const entries = flights.map((flight) => {
    const live = [flight.atc_ident, flight.ident_icao, flight.ident].map(normalizeIdent).find((ident) => ident && byIdent.has(ident));
    const aircraft = live ? byIdent.get(live)! : null;
    if (aircraft) matchedIcao24.add(aircraft.icao24);
    const departure = mode === "departure";
    const scheduledMs = isoMs(departure ? flight.scheduled_out ?? flight.scheduled_off : flight.scheduled_in ?? flight.scheduled_on);
    const expectedMs = departure
      ? isoMs(flight.actual_out) ?? isoMs(flight.estimated_out) ?? isoMs(flight.estimated_off) ?? scheduledMs
      : isoMs(flight.actual_in) ?? isoMs(flight.estimated_in) ?? isoMs(flight.estimated_on) ?? scheduledMs;
    const delayMinutes = scheduledMs != null && expectedMs != null ? Math.round((expectedMs - scheduledMs) / 60_000) : 0;

    let progress = flight.progress_percent != null ? flight.progress_percent / 100 : null;
    let liveEtaMs: number | null = null;
    const airborne = aircraft && aircraft.on_ground === false && aircraft.latitude != null && aircraft.longitude != null;
    if (!departure && airborne && airport.latitude != null && airport.longitude != null) {
      const remainingKm = distanceKm([aircraft.latitude!, aircraft.longitude!], [airport.latitude, airport.longitude]);
      const totalKm = flight.route_distance ? flight.route_distance * 1.609344 : null;
      if (totalKm && totalKm > remainingKm * 0.5) progress = Math.min(1, Math.max(0, 1 - remainingKm / totalKm));
      if (aircraft.velocity && aircraft.velocity > 40) liveEtaMs = nowMs + (remainingKm * 1000 / aircraft.velocity) * 1000;
    }

    const status = scheduleStatus(flight, aircraft, mode, delayMinutes, progress);
    return { flight, live: aircraft, scheduledMs, expectedMs, delayMinutes, progress, liveEtaMs, ...status };
  });
  entries.sort((a, b) => (a.expectedMs ?? a.scheduledMs ?? Infinity) - (b.expectedMs ?? b.scheduledMs ?? Infinity));
  return { entries, matchedIcao24 };
}

function scheduleStatus(flight: FlightAwareDetails, live: LiveAircraft | null, mode: FlightMode, delay: number, progress: number | null): { status: string; tone: ScheduleTone } {
  if (flight.cancelled) return { status: "Cancelled", tone: "alert" };
  if (flight.diverted) return { status: "Diverted", tone: "alert" };
  const airborne = Boolean(live && live.on_ground === false);
  if (mode === "departure") {
    if (flight.actual_off || airborne) return { status: "Airborne", tone: "live" };
    if (live?.on_ground && (live.velocity ?? 0) >= 2.5) return { status: "Taxiing", tone: "live" };
    if (flight.actual_out) return { status: "Left gate", tone: "live" };
  } else {
    if (flight.actual_in) return { status: "At gate", tone: "ok" };
    if (flight.actual_on || live?.on_ground) return { status: "Landed", tone: "ok" };
    if (flight.actual_off || airborne) return { status: progress != null && progress >= 0.95 ? "Approaching" : "En route", tone: progress != null && progress >= 0.95 ? "ok" : "live" };
  }
  if (delay >= 15) return { status: `Delayed ${delay} min`, tone: "warn" };
  if (delay <= -5) return { status: "Early", tone: "ok" };
  return { status: "On time", tone: "neutral" };
}

/** A scheduled flight with an aircraft attached, as a selectable flight with FlightAware's route and operations. */
export function scheduleEntryToFlight(entry: ScheduleEntry, aircraft: LiveAircraft | null = entry.live): Flight | null {
  const { flight } = entry;
  const live = aircraft;
  if (!live) return null;
  return {
    ...live,
    status: live.on_ground ? "on_ground" : "airborne",
    primary_time: 0,
    data_source: "live-nearby",
    airline_name: live.airline_name || flight.airline_name || "",
    departure_airport: flight.origin?.code_icao ?? live.departure_airport ?? null,
    departure_airport_name: flight.origin?.name ?? live.departure_airport_name ?? null,
    arrival_airport: flight.destination?.code_icao ?? live.arrival_airport ?? null,
    arrival_airport_name: flight.destination?.name ?? live.arrival_airport_name ?? null,
    route_source: "flightaware",
    route_provider: "FlightAware",
    flightaware: flight,
  };
}

/** A scheduled flight whose aircraft is not flying (yet): only the registration identifies it. */
export function scheduledOnlyFlight(entry: ScheduleEntry, icao24: string): Flight {
  const { flight } = entry;
  return {
    icao24,
    callsign: flight.atc_ident || flight.ident || flight.ident_iata || icao24.toUpperCase(),
    primary_time: 0,
    data_source: "scheduled",
    status: "unknown",
    airline_name: flight.airline_name || "",
    registration: flight.registration ?? null,
    aircraft_type: flight.aircraft_type ?? null,
    departure_airport: flight.origin?.code_icao ?? null,
    departure_airport_name: flight.origin?.name ?? null,
    arrival_airport: flight.destination?.code_icao ?? null,
    arrival_airport_name: flight.destination?.name ?? null,
    route_source: "flightaware",
    route_provider: "FlightAware",
    flightaware: flight,
  };
}

export interface ScheduleLookups {
  callsignLookup: (callsign: string) => Promise<{ aircraft?: LiveAircraft | null }>;
  aircraftLookup: (registration: string) => Promise<{ icao24?: string | null }>;
}

/**
 * Finds the aircraft for a scheduled row that is not on the map: by each callsign it may fly under,
 * then by registration. An unknown tail or callsign (400/404) means "not assigned yet", never a
 * network failure; only a real failure rejects, so the caller can say it could not reach the flight.
 */
export async function resolveScheduledEntry(entry: ScheduleEntry, lookups: ScheduleLookups): Promise<Flight | null> {
  const notFound = (error: unknown) => {
    if (error instanceof ApiError && (error.status === 400 || error.status === 404)) return null;
    throw error;
  };
  const idents = [entry.flight.atc_ident, entry.flight.ident_icao, entry.flight.ident].filter((value, index, all): value is string => Boolean(value) && all.indexOf(value) === index);
  for (const ident of idents) {
    // A provider hiccup must not hide the registration fallback below.
    const result = await lookups.callsignLookup(ident).catch(() => null);
    if (result?.aircraft) return scheduleEntryToFlight(entry, result.aircraft);
  }
  if (entry.flight.registration) {
    const lookup = await lookups.aircraftLookup(entry.flight.registration).catch(notFound);
    if (lookup?.icao24) return scheduledOnlyFlight(entry, lookup.icao24);
  }
  return null;
}
