import { aircraftGroupKey } from "../map/mapFilters";
import type { Flight } from "../../shared/types";

export interface ViewStats {
  total: number;
  airborne: number;
  onGround: number;
  /** Mean barometric altitude of airborne aircraft that report one, in metres. */
  meanAltitude: number | null;
  airlines: Ranking[];
  types: Ranking[];
}

interface Ranking { key: string; name: string; count: number }

function countFlight(counts: Map<string, Ranking>, key: string, name: string) {
  if (!key) return;
  const previous = counts.get(key);
  if (previous) {
    previous.count += 1;
    if (previous.name === key) previous.name = name;
  } else {
    counts.set(key, { key, name, count: 1 });
  }
}

function top(counts: Map<string, Ranking>, limit: number) {
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Counts what the board lists; unknown operators and types are left out of the rankings, not guessed. */
export function viewStats(flights: readonly Flight[], limit = 3): ViewStats {
  const airlines = new Map<string, Ranking>();
  const types = new Map<string, Ranking>();
  let airborne = 0;
  let onGround = 0;
  let altitudeSum = 0;
  let altitudeCount = 0;
  for (const flight of flights) {
    if (flight.on_ground === true) onGround += 1;
    else if (flight.on_ground === false) {
      airborne += 1;
      const altitude = flight.baro_altitude ?? flight.geo_altitude;
      if (altitude != null && Number.isFinite(altitude)) { altitudeSum += altitude; altitudeCount += 1; }
    }
    const airlineKey = aircraftGroupKey(flight, "airline");
    const typeKey = aircraftGroupKey(flight, "type");
    const namedCode = flight.airline_code?.trim().toUpperCase();
    const airlineName = !namedCode || namedCode === airlineKey ? flight.airline_name : null;
    countFlight(airlines, airlineKey, airlineName || airlineKey);
    countFlight(types, typeKey, typeKey);
  }
  return {
    total: flights.length,
    airborne,
    onGround,
    meanAltitude: altitudeCount ? altitudeSum / altitudeCount : null,
    airlines: top(airlines, limit),
    types: top(types, limit),
  };
}
