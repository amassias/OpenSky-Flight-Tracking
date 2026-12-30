import { callsignsForFlightNumber, liveAircraftToFlight } from "../../shared/utils";
import type { Flight } from "../../shared/types";
import { api } from "../../shared/api";

/** Ticket numbers may include a digit in the airline code. Bare identifiers need flight-specific intent. */
export function flightAsked(question: string): string | undefined {
  const explicit = question.match(/\b(?:vol|flight|callsign|indicatif)\s+((?:[A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])\s?\d{1,5}[A-Z]?)\b/i);
  const intent = /\b(?:retard|delay|where|ou|position|gate|porte|terminal|altitude|speed|vitesse|destination|in the air|en vol|en l.air|airborne|status|statut|arriv\w*|depart\w*|landing|when|quand|fly|flying|vole)\b/i.test(question.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  const bare = intent ? question.match(/\b((?:[A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])\s?\d{1,4}[A-Z]?)\b/) : null;
  const code = (explicit ?? bare)?.[1].replace(/\s/g, "").toUpperCase();
  // "How fast does an A380 fly" is about a type.
  return !explicit && code && /^(?:A[23]\d\d|B7\d\d|E1\d\d|A220)$/.test(code) ? undefined : code;
}

/** What a flight may be called on the radio: AF007 is AFR7 or AFR007. */
export const callsignsOf = (code: string) => {
  const short = code.replace(/^(\D+)0+(?=\d)/, "$1");
  return [...new Set([code, ...[short, code].flatMap((id) => callsignsForFlightNumber(id)), short].map((id) => id.toUpperCase()))];
};

/** A named ATC callsign or ticket flight number identifies one flight, not an aircraft type. */
export async function namedFlight(question: string, traffic: readonly Flight[], signal: AbortSignal): Promise<Flight | null> {
  const code = flightAsked(question);
  if (!code) return null;
  const ids = callsignsOf(code);
  const local = traffic.find(item => ids.includes(item.callsign?.trim().toUpperCase()));
  if (local) return local;
  for (const id of ids.slice(0, 3)) {
    signal.throwIfAborted();
    const found = await api.callsignLookup(id, signal).catch(() => null);
    if (found?.aircraft) return liveAircraftToFlight(found.aircraft);
  }
  return null;
}
