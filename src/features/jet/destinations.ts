import { api } from "../../shared/api";
import type { Airport } from "../../shared/types";
import { distanceKm } from "../../shared/utils";
import type { BoardRoute } from "./history";
import { normalize, pickAirport } from "./places";

/** The airports a place name stands for: "Orly" is one, "Paris" is several around the same city. */
export function airportsOf(place: string, hits: readonly Airport[]): Airport[] {
  const first = pickAirport(hits);
  if (!first) return [];
  if (first.match === "code") return [first];
  if (first.latitude == null || first.longitude == null) return [first];
  const centre: [number, number] = [first.latitude, first.longitude];
  const near = hits.filter(
    (hit) =>
      hit !== first &&
      hit.match !== "partial" &&
      normalize(hit.city ?? "").includes(normalize(place)) &&
      hit.latitude != null &&
      hit.longitude != null &&
      distanceKm(centre, [hit.latitude, hit.longitude]) < 80,
  );
  return [first, ...near].slice(0, 4);
}

/**
 * Which aircraft an airport's live board has arriving or departing. The map data carries no route, so this is
 * the only source for "going to Nice": an aircraft missing from the board is unknown, not elsewhere.
 */
export async function boardOf(place: string, direction: "arrivals" | "departures", signal: AbortSignal) {
  const airports = airportsOf(place, await api.searchAirports(place, signal));
  if (!airports.length) return { label: place, aircraft: null, known: false };
  const label = airports.length > 1 ? place.replace(/(^|[ -])[a-z]/g, (letter) => letter.toUpperCase()) : cityOf(airports[0].city) || airports[0].iata || airports[0].icao;
  const boards = await Promise.all(airports.map(({ icao }) => api.airportBoard(icao, signal).catch(() => null)));
  if (boards.every((board) => !board)) return { label, known: true, aircraft: null };
  const aircraft = new Map<string, BoardRoute | undefined>();
  boards.forEach((board, i) => {
    const here = end(airports[i]);
    for (const flight of board?.[direction] ?? []) {
      // Landed, or not gone yet: neither heading there nor coming from it.
      if (flight.on_ground) continue;
      const other = direction === "arrivals" ? flight.origin : flight.destination;
      const [from, to] = direction === "arrivals" ? [other && end(other), here] : [here, other && end(other)];
      aircraft.set(flight.icao24, from && to ? { from: from.code, fromCity: from.city, to: to.code, toCity: to.city, board: here.code } : undefined);
    }
  });
  return { label, known: true, aircraft };
}

const cityOf = (city?: string | null) => city?.split(/[,(/]/)[0].trim() ?? "";
const end = (airport: { icao: string; iata?: string | null; city?: string | null }) => ({ code: airport.iata || airport.icao, city: cityOf(airport.city) });
