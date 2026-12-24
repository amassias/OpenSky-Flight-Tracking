import type { Airport } from "../../shared/types";
import type { AirportPinSize } from "./airportGlyph";
import { distanceKm } from "../../shared/utils";

/** Shared-scale zoom from which each tier is drawn. Wider than the first, the map shows aircraft only. */
const LARGE_FROM_ZOOM = 6;
const MEDIUM_FROM_ZOOM = 7.5;
const SMALL_FROM_ZOOM = 10;
/** Closest two pins may stand, in CSS pixels, before the smaller airport waits for a closer zoom. */
const PIN_SPACING = 34;

/** Size class of an airport's pin, from its catalogue type. */
export function airportPinSize(airport: Airport): AirportPinSize {
  if (airport.airport_type === "large_airport") return "major";
  return !airport.airport_type || airport.airport_type === "medium_airport" ? "medium" : "small";
}

const FROM_ZOOM: Record<AirportPinSize, number> = { major: LARGE_FROM_ZOOM, medium: MEDIUM_FROM_ZOOM, small: SMALL_FROM_ZOOM };
const RANK: Record<AirportPinSize, number> = { major: 0, medium: 1, small: 2 };

/**
 * Airports worth a pin at this zoom, largest first. Small ones drop out as the
 * view widens and none is left at a continental view. Where two would overlap
 * the larger one stays. `pinned` airports (the open one) always show.
 */
export function visibleAirports(airports: Airport[], viewZoom: number, project: (airport: Airport) => { x: number; y: number }, pinned: ReadonlySet<string>): Airport[] {
  const rank = (airport: Airport) => pinned.has(airport.icao) ? -1 : RANK[airportPinSize(airport)] + (airport.scheduled_service ? 0 : 0.5);
  const cells = new Map<string, Array<{ x: number; y: number }>>();
  return airports
    .filter(airport => airport.latitude != null && airport.longitude != null && (pinned.has(airport.icao) || viewZoom >= FROM_ZOOM[airportPinSize(airport)]))
    .sort((a, b) => rank(a) - rank(b) || a.icao.localeCompare(b.icao))
    .filter(airport => {
      const point = project(airport);
      const column = Math.floor(point.x / PIN_SPACING);
      const row = Math.floor(point.y / PIN_SPACING);
      if (!pinned.has(airport.icao)) {
        for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
          if (cells.get(`${column + dx}:${row + dy}`)?.some(other => Math.hypot(other.x - point.x, other.y - point.y) < PIN_SPACING)) return false;
        }
      }
      const key = `${column}:${row}`;
      cells.set(key, [...(cells.get(key) ?? []), point]);
      return true;
    });
}

export function nearestAirports(airports: Airport[], position: [number, number], limit = 5) {
  return airports.filter((airport) => airport.latitude != null && airport.longitude != null)
    .map((airport) => ({ airport, distance: distanceKm(position, [airport.latitude!, airport.longitude!]) }))
    .sort((a, b) => a.distance - b.distance || a.airport.icao.localeCompare(b.airport.icao))
    .slice(0, limit);
}
