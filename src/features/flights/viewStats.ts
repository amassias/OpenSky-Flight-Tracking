import type { Flight } from "../../shared/types";

export interface ViewStats {
  total: number;
  airborne: number;
  onGround: number;
  /** Mean barometric altitude of airborne aircraft that report one, in metres. */
  meanAltitude: number | null;
  airlines: Array<{ name: string; count: number }>;
  types: Array<{ name: string; count: number }>;
}

function top(counts: Map<string, number>, limit: number) {
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([name, count]) => ({ name, count }));
}

/** Counts what the board lists; unknown operators and types are left out of the rankings, not guessed. */
export function viewStats(flights: readonly Flight[], limit = 3): ViewStats {
  const airlines = new Map<string, number>();
  const types = new Map<string, number>();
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
    if (flight.airline_name) airlines.set(flight.airline_name, (airlines.get(flight.airline_name) ?? 0) + 1);
    if (flight.aircraft_type) types.set(flight.aircraft_type, (types.get(flight.aircraft_type) ?? 0) + 1);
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
