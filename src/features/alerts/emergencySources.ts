import type { EmergencyFeedResponse, LiveAircraft, LiveFlightsResponse } from "../../shared/types";
import { emergencyInfo } from "../../shared/utils";

/** The worldwide snapshot is often several minutes old. Past this it no longer lists emergencies; before, their age is shown. */
const SNAPSHOT_MAX_AGE_SECONDS = 900;

const observedAt = (aircraft: LiveAircraft) => aircraft.time_position ?? aircraft.last_contact ?? 0;

/**
 * The emergencies `listed` by the feeds together with those `seen` on the map, each aircraft once.
 * Its latest reading decides, so a code that has been cleared goes away. A reading without a squawk decides nothing.
 */
export function currentEmergencies(listed: readonly LiveAircraft[], seen: readonly LiveAircraft[]): LiveAircraft[] {
  const latest = new Map(listed.map((aircraft) => [aircraft.icao24, aircraft]));
  for (const aircraft of seen) {
    const known = latest.get(aircraft.icao24);
    if (known ? aircraft.squawk && observedAt(aircraft) > observedAt(known) : emergencyInfo(aircraft)) latest.set(aircraft.icao24, aircraft);
  }
  return [...latest.values()].filter((aircraft) => emergencyInfo(aircraft));
}

/**
 * The adsb.lol squawk feed sometimes lists nothing while the worldwide snapshot shows 7500, 7600 or 7700.
 * Both are read: an aircraft is listed once, from the live feed when it appears in both.
 */
export function withSnapshotEmergencies(feed: EmergencyFeedResponse | undefined, snapshot: LiveFlightsResponse | undefined, nowSeconds: number): EmergencyFeedResponse | undefined {
  const time = snapshot?.time;
  if (!snapshot || time == null || nowSeconds - time > SNAPSHOT_MAX_AGE_SECONDS) return feed;
  const extra = snapshot.states.filter((aircraft) => emergencyInfo(aircraft));
  if (!feed) return { success: true, states: extra, count: extra.length, time, provider: "opensky", status: "fresh", observed_at: time, last_success_at: time, retry_after_seconds: 60 } as unknown as EmergencyFeedResponse;
  const known = new Set(feed.states.map((aircraft) => aircraft.icao24));
  const added = extra.filter((aircraft) => !known.has(aircraft.icao24));
  if (!added.length) return feed;
  const states = [...feed.states, ...added];
  return { ...feed, states, count: states.length, time: Math.max(feed.time, time) };
}
