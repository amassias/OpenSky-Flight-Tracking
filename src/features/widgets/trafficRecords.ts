import type { LiveAircraft } from "../../shared/types";

export interface TrafficRecords { airborne: number; ground: number; highest: LiveAircraft | null; fastest: LiveAircraft | null }

/** Metres, about 60,000 ft. Business jets stop near 51,000 ft; above this a reading is a transponder fault. */
const HIGHEST_PLAUSIBLE = 18_300;
/** Metres per second, about 780 kt: no airliner reaches it even in a strong jet stream. */
const FASTEST_PLAUSIBLE = 400;
const altitude = (aircraft: LiveAircraft) => {
  const value = aircraft.baro_altitude ?? aircraft.geo_altitude ?? -Infinity;
  return value <= HIGHEST_PLAUSIBLE ? value : -Infinity;
};

/** Counts and records among the aircraft in view. An aircraft on the ground holds no record. */
export function trafficRecords(aircraft: readonly LiveAircraft[]): TrafficRecords {
  const records: TrafficRecords = { airborne: 0, ground: 0, highest: null, fastest: null };
  for (const item of aircraft) {
    if (item.on_ground) { records.ground += 1; continue; }
    if (item.on_ground === false) records.airborne += 1;
    if (Number.isFinite(altitude(item)) && (!records.highest || altitude(item) > altitude(records.highest))) records.highest = item;
    if (item.velocity != null && item.velocity <= FASTEST_PLAUSIBLE && item.velocity > (records.fastest?.velocity ?? -1)) records.fastest = item;
  }
  return records;
}
