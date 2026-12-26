import { api } from "../../shared/api";
import type { BoardFlight, Flight, FlightAwareDetails, FlightMode } from "../../shared/types";
import { liveAircraftToFlight } from "../../shared/utils";
import { airportsOf, cityOf, findPlace } from "./airportSearch";
import type { BoardRoute } from "./history";
import { withoutBlanks } from "./route";

export { airportsOf, cityOf };
const end = (airport: { icao: string; iata?: string | null; city?: string | null }) => ({ code: airport.iata || airport.icao, city: cityOf(airport.city) });

/** The names one flight may be heard under. */
const callsigns = (row: FlightAwareDetails) =>
  [row.atc_ident, row.ident_icao, row.ident].filter((id): id is string => !!id).map((id) => id.toUpperCase());
/** Lookups one by one for the flights the world snapshot does not carry. */
const EXTRA_LOOKUPS = 3;

export interface Traffic {
  label: string;
  /** False: no airport goes by that name. */
  known: boolean;
  /** Null: neither the boards nor the timetables could be read. */
  aircraft: Map<string, BoardRoute | undefined> | null;
  /** The aircraft found, wherever in the world they are. */
  flights: Flight[];
  /** The next flight still on the ground, when the timetable has one. */
  next?: FlightAwareDetails;
  /** ICAO and IATA codes of the airports the name stands for. */
  codes: string[];
}

/**
 * Which aircraft are flying to or from an airport. Map traffic carries no route, so two sources say so: the
 * live board (aircraft heard around the field) and the FlightAware timetable (flights in the air anywhere,
 * matched to their position by callsign). An aircraft missing from both is unknown, not elsewhere.
 */
export async function boardOf(
  place: string,
  direction: "arrivals" | "departures",
  signal: AbortSignal,
  world: readonly Flight[] = [],
): Promise<Traffic> {
  const { airports, label } = await findPlace(place, signal);
  if (!airports.length) return { label: place, aircraft: null, known: false, flights: [], codes: [] };
  const codes = airports.flatMap((airport) => [airport.icao, airport.iata ?? ""]).filter(Boolean);
  const arriving = direction === "arrivals";
  const read = (icao: string, mode: FlightMode | "departed") => api.airportSchedule(icao, mode, signal).catch(() => null);
  const [boards, inAir, waiting] = await Promise.all([
    Promise.all(airports.map(({ icao }) => api.airportBoard(icao, signal).catch(() => null))),
    // Two airports at most: each timetable costs a paid page.
    Promise.all(airports.slice(0, 3).map(({ icao }) => read(icao, arriving ? "arrival" : "departed"))),
    Promise.all(airports.slice(0, 3).map(({ icao }) => (arriving ? null : read(icao, "departure")))),
  ]);
  signal.throwIfAborted();
  const readable = boards.some(Boolean) || inAir.some((schedule) => schedule?.available);
  if (!readable) return { label, known: true, aircraft: null, flights: [], codes };

  const aircraft = new Map<string, BoardRoute | undefined>();
  const flights = new Map<string, Flight>();
  const seen = new Map(world.map((flight) => [flight.icao24, flight]));
  boards.forEach((board, i) => {
    const here = end(airports[i]);
    for (const row of (board?.[direction] ?? []) as BoardFlight[]) {
      // Landed, or not gone yet: neither heading there nor coming from it.
      if (row.on_ground) continue;
      const other = arriving ? row.origin : row.destination;
      const [from, to] = arriving ? [other && end(other), here] : [here, other && end(other)];
      aircraft.set(row.icao24, from && to ? { from: from.code, fromCity: from.city, to: to.code, toCity: to.city, board: here.code } : undefined);
      // The board heard it more recently than the world snapshot did.
      flights.set(row.icao24, { ...seen.get(row.icao24), ...withoutBlanks(liveAircraftToFlight(row)) });
    }
  });

  const rows = inAir.flatMap((schedule) => schedule?.flights ?? []).filter((row) => !row.cancelled);
  const heard = new Map(world.filter((flight) => flight.callsign).map((flight) => [flight.callsign.trim().toUpperCase(), flight]));
  let lookups = 0;
  for (const row of rows) {
    if (!row.actual_off || row.actual_on || row.actual_in) continue;
    const ids = callsigns(row);
    let flight = ids.map((id) => heard.get(id)).find(Boolean);
    if (!flight && ids[0] && lookups < EXTRA_LOOKUPS) {
      lookups++;
      const found = await api.callsignLookup(ids[0], signal).catch(() => null);
      signal.throwIfAborted();
      if (found?.aircraft) flight = liveAircraftToFlight(found.aircraft);
    }
    if (!flight || flight.on_ground) continue;
    const from = row.origin?.code_iata || row.origin?.code_icao || row.origin?.code;
    const to = row.destination?.code_iata || row.destination?.code_icao || row.destination?.code;
    if (from && to && !aircraft.get(flight.icao24))
      aircraft.set(flight.icao24, { from, fromCity: cityOf(row.origin?.city), to, toCity: cityOf(row.destination?.city), board: arriving ? to : from, source: "schedule" });
    else if (!aircraft.has(flight.icao24)) aircraft.set(flight.icao24, undefined);
    flights.set(flight.icao24, {
      ...flight,
      airline_name: flight.airline_name || row.airline_name || "",
      aircraft_type: flight.aircraft_type ?? row.aircraft_type?.trim(),
      registration: flight.registration ?? row.registration,
    });
  }
  const next = [...waiting.flatMap((schedule) => schedule?.flights ?? []), ...(arriving ? rows : [])]
    .filter((row) => !row.actual_off && !row.cancelled && row.scheduled_out && Date.parse(row.estimated_out ?? row.scheduled_out) > Date.now() - 15 * 60_000)
    .sort((a, b) => Date.parse(a.estimated_out ?? a.scheduled_out!) - Date.parse(b.estimated_out ?? b.scheduled_out!))[0];
  return { label, known: true, aircraft, flights: [...flights.values()], next, codes };
}
