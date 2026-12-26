import { callsignsForFlightNumber, liveAircraftToFlight } from "../../shared/utils";
import type { Flight } from "../../shared/types";
import { api } from "../../shared/api";

/** A named ATC callsign or ticket flight number identifies one flight, not an aircraft type. */
export async function namedFlight(question: string, traffic: readonly Flight[], signal: AbortSignal): Promise<Flight | null> {
  const match = question.match(/\b(?:vol|flight|callsign|indicatif)\s+([A-Z]{2,3}\s?\d{1,4}[A-Z]?)\b/i);
  if (!match) return null;
  const code = match[1].replace(/\s/g, "").toUpperCase();
  const ids = [...new Set([code, ...callsignsForFlightNumber(code).map(id => id.toUpperCase())])];
  const local = traffic.find(item => ids.includes(item.callsign?.trim().toUpperCase()));
  if (local) return local;
  for (const id of ids.slice(0, 3)) {
    signal.throwIfAborted();
    const found = await api.callsignLookup(id, signal).catch(() => null);
    if (found?.aircraft) return liveAircraftToFlight(found.aircraft);
  }
  return null;
}
