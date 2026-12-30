import { api } from "../../shared/api";
import type { BoardFlight, Flight } from "../../shared/types";
import { liveAircraftToFlight } from "../../shared/utils";
import { airportsOf, cityOf, findPlace } from "./airportSearch";
import type { BoardRoute } from "./history";
import { withoutBlanks } from "./route";

export { airportsOf, cityOf };
const end = (airport: { icao: string; iata?: string | null; city?: string | null }) => ({ code: airport.iata || airport.icao, city: cityOf(airport.city) });

export interface Traffic {
  label: string;
  /** False: no airport goes by that name. */
  known: boolean;
  /** Null: the boards could not be read. */
  aircraft: Map<string, BoardRoute | undefined> | null;
  /** The aircraft found, wherever in the world they are. */
  flights: Flight[];
  /** ICAO and IATA codes of the airports the name stands for. */
  codes: string[];
}

/**
 * Which aircraft are flying to or from an airport. The stand-in for worldRoutes.ts when the
 * world's routes cannot be read: only aircraft heard around the field. One that is missing is unknown, not
 * elsewhere. No timetable is read: each costs a paid page.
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
  const boards = await Promise.all(airports.map(({ icao }) => api.airportBoard(icao, signal).catch(() => null)));
  signal.throwIfAborted();
  if (!boards.some(Boolean)) return { label, known: true, aircraft: null, flights: [], codes };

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

  return { label, known: true, aircraft, flights: [...flights.values()], codes };
}
