import type { Airport, Flight, LiveAircraft, Runway } from "../../shared/types";
import { distanceKm } from "../../shared/utils";

/** Recorded flights per hour of the day, 24 slots in the airport's own time zone (UTC when unknown). */
export function hourlyCounts(flights: readonly Flight[], timeZone?: string | null): number[] {
  const counts = new Array<number>(24).fill(0);
  let formatter: Intl.DateTimeFormat;
  try { formatter = new Intl.DateTimeFormat("en-GB", { timeZone: timeZone || "UTC", hour: "2-digit", hourCycle: "h23" }); }
  catch { formatter = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", hourCycle: "h23" }); }
  for (const flight of flights) {
    const seconds = flight.primary_time;
    if (seconds == null || !Number.isFinite(seconds)) continue;
    const hour = Number(formatter.format(seconds * 1000));
    if (hour >= 0 && hour < 24) counts[hour] += 1;
  }
  return counts;
}

const FEET = 3.28084;
/** Smallest angle between two compass headings, 0 to 180. */
export function headingDifference(a: number, b: number): number {
  const diff = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return diff;
}

export interface ObservedRunway {
  ident: string;
  aircraft: number;
}

/**
 * Runway ends that aircraft in view are lined up with right now: low and close to the field on
 * a runway heading, or rolling fast on the ground. A snapshot of the aircraft the map holds, so
 * it says nothing when the map is elsewhere or the airport is quiet.
 */
export function observedRunways(runways: readonly Runway[], aircraft: readonly LiveAircraft[], airport: Pick<Airport, "latitude" | "longitude">, elevationFt = 0): ObservedRunway[] {
  if (airport.latitude == null || airport.longitude == null) return [];
  const field: [number, number] = [airport.latitude, airport.longitude];
  const counts = new Map<string, number>();
  for (const item of aircraft) {
    if (item.latitude == null || item.longitude == null || item.true_track == null) continue;
    const away = distanceKm(field, [item.latitude, item.longitude]);
    let aligned = false;
    if (item.on_ground) aligned = away <= 4 && (item.velocity ?? 0) >= 20;
    else if (item.baro_altitude != null) {
      const aboveField = item.baro_altitude * FEET - elevationFt;
      aligned = away <= 12 && aboveField >= -200 && aboveField <= 2500;
    }
    if (!aligned) continue;
    let best: { ident: string; diff: number } | null = null;
    for (const runway of runways) for (const end of runway.ends) {
      if (end.heading == null) continue;
      const diff = headingDifference(item.true_track, end.heading);
      if (diff <= 15 && (!best || diff < best.diff)) best = { ident: end.ident, diff };
    }
    if (best) counts.set(best.ident, (counts.get(best.ident) ?? 0) + 1);
  }
  return [...counts].map(([ident, count]) => ({ ident, aircraft: count })).sort((a, b) => b.aircraft - a.aircraft || a.ident.localeCompare(b.ident)).slice(0, 4);
}
