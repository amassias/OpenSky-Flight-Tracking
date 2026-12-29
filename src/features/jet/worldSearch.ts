import { api } from "../../shared/api";
import type { Bounds, Flight } from "../../shared/types";
import { distanceKm, liveAircraftToFlight } from "../../shared/utils";
import { recentPosition } from "./evidence";
import type { Turn } from "./history";
import { withoutBlanks } from "./route";

/*
 * The worldwide snapshot is a few minutes old: good enough to find an aircraft, not to say where it is.
 * What it finds is therefore read again, live, before it is shown: docs/adr/0023-jet-confirms-world-results.md.
 */
type Found = Pick<Turn, "answer" | "notice" | "result" | "others">;

/** Older than this, the snapshot says nothing useful about who is flying. */
export const SNAPSHOT_LIMIT = 30 * 60;
const WAIT = 4000;

/** The aircraft as the live feed has it now. Undefined: it is not heard any more, or could not be read. */
export async function readAgain(flight: Pick<Flight, "icao24" | "callsign"> & { aircraft_type?: string | null }, signal: AbortSignal): Promise<Flight | undefined> {
  if (!flight.callsign) return;
  const found = await api.callsignLookup(flight.callsign, AbortSignal.any([signal, AbortSignal.timeout(WAIT)])).catch(() => null);
  if (found?.aircraft?.icao24?.toLowerCase() !== flight.icao24.toLowerCase()) return;
  const live = liveAircraftToFlight(found.aircraft);
  return recentPosition(live) ? { ...live, aircraft_type: live.aircraft_type ?? flight.aircraft_type ?? undefined } : undefined;
}

const MEASURED = ["time_position", "last_contact", "latitude", "longitude", "baro_altitude", "geo_altitude", "velocity", "true_track", "vertical_rate", "on_ground", "squawk"] as const;
/** The most recent of two readings of one flight. Measurements never mix: a missing speed stays missing. */
export function newest(known: Flight, other: Flight | undefined): Flight {
  if (!other || other.callsign !== known.callsign || (other.time_position ?? 0) <= (known.time_position ?? 0)) return known;
  return { ...known, ...withoutBlanks(other), ...Object.fromEntries(MEASURED.map((name) => [name, other[name]])) };
}

/** In the air as far as the feed can tell: said so, or going faster than any aircraft does on a runway. */
export const airborne = (flight: Pick<Flight, "on_ground" | "velocity">) => flight.on_ground === false || (flight.on_ground == null && (flight.velocity ?? 0) > 110);

/**
 * Only the results that are still flying and still match, each with its position of now.
 * `check` keeps the ones that answer the search, the best first; `map` may hold a later position.
 */
export async function confirmFound<T extends Found>(found: T, among: readonly Flight[], asOf: number | undefined, fr: boolean, signal: AbortSignal,
  check: (flights: readonly Flight[]) => readonly Flight[] = (flights) => flights, map: readonly Flight[] = []): Promise<{ found: T; flights: Flight[] }> {
  if (!found.result) return { found, flights: [...among] };
  const cards = [found.result, ...(found.others ?? [])];
  const known = cards.map((card) => among.find((item) => item.icao24 === card.icao24));
  if (known.every((item) => item && recentPosition(item))) return { found, flights: [...among] };
  const live = (await Promise.all(known.map(async (item) => item && (recentPosition(item) ? item : await readAgain(item, signal))))).filter((item): item is Flight => !!item);
  signal.throwIfAborted();
  const current = live.map((item) => newest(item, map.find((other) => other.icao24 === item.icao24)));
  const kept = check(current.filter(airborne)).flatMap((item) => cards.find((card) => card.icao24 === item.icao24) ?? []);
  const minutes = asOf == null ? 0 : Math.round((Date.now() / 1000 - asOf) / 60);
  const when = minutes < 2 ? "" : fr ? ` Recherche dans le relevé mondial d’il y a ${minutes} min, position vérifiée à l’instant.` : ` Searched the worldwide reading from ${minutes} min ago, position checked just now.`;
  if (!kept.length) {
    return { flights: current, found: { ...found, result: undefined, others: undefined, notice: true, answer: fr
      ? "J’ai trouvé des correspondances dans le dernier relevé mondial, mais aucune n’est confirmée par les positions actuelles."
      : "I found matches in the last worldwide reading, but current positions confirm none of them." } };
  }
  const [result, ...others] = kept;
  const ids = new Set(current.map((item) => item.icao24));
  return { flights: [...current, ...among.filter((item) => !ids.has(item.icao24))], found: { ...found, result, others: others.length ? others : undefined, answer: found.answer + when } };
}

/** Degrees: requests are cut on this fixed grid, so they never tell where in it the visitor is. */
const CELL = 2;
/** Degrees added around the cell: first the neighbourhood, then further out. */
const MARGINS = [1, 4];

/** Boxes around the grid cell of a point; two of them when it touches the date line. */
export function boxesAround([latitude, longitude]: [number, number], margin: number): Bounds[] {
  const south = Math.floor(latitude / CELL) * CELL, west = Math.floor(longitude / CELL) * CELL;
  const wide = Math.min(20, margin / Math.max(0.1, Math.cos((Math.min(89, Math.abs(south) + CELL) * Math.PI) / 180)));
  const lamin = Math.max(-90, south - margin), lamax = Math.min(90, south + CELL + margin);
  const from = west - wide, to = west + CELL + wide;
  if (from < -180) return [{ lamin, lamax, lomin: from + 360, lomax: 180 }, { lamin, lamax, lomin: -180, lomax: to }];
  if (to > 180) return [{ lamin, lamax, lomin: from, lomax: 180 }, { lamin, lamax, lomin: -180, lomax: to - 360 }];
  return [{ lamin, lamax, lomin: from, lomax: to }];
}

/** The aircraft heard live around a point, looking further out until there is one. Null: the feeds did not answer. */
export async function around(point: [number, number], signal: AbortSignal): Promise<Flight[] | null> {
  let answered = false;
  for (const margin of MARGINS) {
    const read = (box: Bounds, publicFeed: boolean) => api.liveFlights(box, AbortSignal.any([signal, AbortSignal.timeout(6000)]), publicFeed)
      // A feed that failed answers with an empty, degraded list: that is not an empty sky.
      .then((response) => (response.degraded && !response.states.length ? null : response), () => null);
    // The public feed first: it does not wait behind the map's own requests.
    const responses = await Promise.all(boxesAround(point, margin).map(async (box) => (await read(box, true)) ?? (await read(box, false))));
    signal.throwIfAborted();
    answered ||= responses.some((response) => !!response);
    // Past the margin the box is cut unevenly: something closer could be just outside it.
    const flights = responses.flatMap((response) => response?.states ?? []).map(liveAircraftToFlight)
      .filter((item) => airborne(item) && recentPosition(item) && distanceKm(point, [item.latitude!, item.longitude!]) < margin * 111);
    if (flights.length) return flights;
  }
  return answered ? [] : null;
}
