import type { EmergencyFeedResponse, LiveFlightsResponse } from "../../shared/types";
import { emergencyInfo } from "../../shared/utils";

/** A worldwide snapshot older than this no longer counts as a current observation. */
const SNAPSHOT_MAX_AGE_SECONDS = 180;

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
