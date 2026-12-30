import type { Flight } from "../../shared/types";
import { distanceKm } from "../../shared/utils";
import { findPlace } from "./airportSearch";
import type { Criteria } from "./criteria";
import { around } from "./worldSearch";
import { longRangeTypes } from "./timedSearch";

export function mergePositions(global: readonly Flight[], local: readonly Flight[]) {
  const pool = new Map(global.map((f) => [f.icao24, f]));
  for (const f of local) {
    const old = pool.get(f.icao24);
    if (!old || (f.time_position ?? 0) > (old.time_position ?? 0)) {
      pool.set(f.icao24, { ...f, aircraft_type: f.aircraft_type ?? old?.aircraft_type });
    }
  }
  return [...pool.values()];
}

export function withinRadius(traffic: readonly Flight[], origin: [number, number]) {
  return traffic.filter(
    (f) => f.on_ground === false && f.latitude != null && f.longitude != null && distanceKm(origin, [f.latitude, f.longitude]) <= 50,
  );
}

export async function searchArea(
  criteria: Criteria,
  local: readonly Flight[],
  everywhere: (types?: string) => Promise<readonly Flight[] | null>,
  signal: AbortSignal,
) {
  const area = criteria.near ? await findPlace(criteria.near, signal, true) : undefined;
  const point = area?.airports[0];
  if (criteria.near && (area?.country || !point || point.latitude == null || point.longitude == null || criteria.from || criteria.to))
    return null;
  const preferLong = criteria.duration && criteria.duration.minutes >= 300 && criteria.duration.op.startsWith(">");
  const types = criteria.type?.replace(/ /g, "") ?? (preferLong ? longRangeTypes : undefined);
  const global = await everywhere(types);
  signal.throwIfAborted();
  // The world reading is minutes old: around a place, the live feed says who is there now.
  const live = point ? await around([point.latitude!, point.longitude!], signal) : null;
  // The screen only stands in for a feed that failed: the answer must not depend on it.
  const pool = mergePositions(mergePositions(global ?? [], live ?? []), global || live ? [] : local);
  /** The world could not be read: only the aircraft around the view were searched. */
  const down = !global && !live;
  if (!point) return { flights: pool, down };
  return { flights: withinRadius(pool, [point.latitude!, point.longitude!]), centre: point.iata || point.icao, down };
}
