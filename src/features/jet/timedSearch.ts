import type { Flight, FlightInfoResponse } from "../../shared/types";
import { distanceKm, liveAircraftToFlight } from "../../shared/utils";
import { NO_FILTERS } from "../map/mapFilters";
import { findOne } from "./answer";
import type { Criteria } from "./criteria";
import { measure, matchesDuration, type Duration } from "./duration";
import { recentPosition } from "./evidence";
import { inRegion } from "./regions";
import { search } from "./search";

export const longRangeTypes = "A388,A359,A35K,B77W,B789,B78X,B788,B772,B77L";
const wide = new Set(longRangeTypes.split(","));
const priority = (f: Flight) => Number(wide.has(f.aircraft_type ?? "")) * 1000 + Math.min(f.velocity ?? 0, 330);

interface Options {
  criteria: Criteria;
  traffic: readonly Flight[];
  fr: boolean;
  signal: AbortSignal;
  read: (flight: Flight) => Promise<FlightInfoResponse | undefined>;
  refresh?: (flight: Flight) => Promise<Flight | undefined>;
  progress: (label: string) => void;
}

/** For a search by region alone: any flight the timetable shows in the air. */
const ANY: Duration = { kind: "elapsed", op: ">=", minutes: 0 };

/** Limit operational lookups. A snapshot is a lead, never evidence of a duration or of a destination. */
export async function timedSearch({ criteria, traffic, fr, signal, read, refresh, progress }: Options) {
  const d = criteria.duration ?? ANY;
  const candidates = search(criteria, traffic, NO_FILTERS).visible.filter(
    (f) => f.on_ground === false && /^[A-Z]{3}\d[A-Z0-9]{0,4}$/.test(f.callsign),
  );
  // Try recent fixes first. Higher cruise speeds help prioritise long routes, never prove them.
  const long = d.minutes >= 300 && d.op.startsWith(">");
  if (!criteria.sort)
    candidates.sort(
      (a, b) =>
        (long ? Number(wide.has(b.aircraft_type ?? "")) - Number(wide.has(a.aircraft_type ?? "")) : 0) ||
        Number(recentPosition(b)) - Number(recentPosition(a)) ||
        (long ? priority(b) - priority(a) : 0),
    );
  const batch = candidates.slice(0, 4);
  let checked = 0,
    measured = 0;
  let unlocated = "";
  let estimate = "";
  for (const candidate of batch) {
    signal.throwIfAborted();
    progress(`FlightAware (${++checked}/${batch.length})`);
    const info = await read(candidate);
    signal.throwIfAborted();
    if (!info?.success || info.icao24 !== candidate.icao24 || info.callsign !== candidate.callsign) continue;
    const live = info.live_state;
    if (live && (live.icao24 !== candidate.icao24 || live.callsign !== candidate.callsign || live.on_ground)) continue;
    let flight =
      live && (live.time_position ?? 0) > (candidate.time_position ?? 0)
        ? { ...candidate, ...liveAircraftToFlight(live), aircraft_type: live.aircraft_type || candidate.aircraft_type }
        : candidate;
    const row = info.flightaware;
    if (!row) {
      if (!estimate && recentPosition(flight) && search(criteria, [flight], NO_FILTERS).visible.length)
        estimate = indicativeRoute(info, flight, criteria, d, fr);
      continue;
    }
    const minutes = measure(row, d.kind, Date.now());
    if (minutes == null) continue;
    measured++;
    if (!inRegion(criteria.to, row.destination) || !inRegion(criteria.from, row.origin)) continue;
    if (!matchesDuration(minutes, d) || !search(criteria, [flight], NO_FILTERS).visible.length) continue;
    if (!recentPosition(flight) && refresh && !criteria.near) {
      const newer = await refresh(flight);
      signal.throwIfAborted();
      if (newer && (newer.icao24 !== flight.icao24 || newer.callsign !== flight.callsign || newer.on_ground !== false)) continue;
      if (newer && recentPosition(newer)) {
        flight = { ...newer, aircraft_type: newer.aircraft_type ?? flight.aircraft_type };
        if (!search(criteria, [flight], NO_FILTERS).visible.length) continue;
      }
    }
    const label = fr
      ? { total: "durée prévue", elapsed: "depuis le décollage", remaining: "temps restant estimé" }
      : { total: "scheduled flight time", elapsed: "since takeoff", remaining: "estimated time remaining" };
    const time = Math.floor(minutes);
    const route = row.origin?.code_iata && row.destination?.code_iata ? " " + row.origin.code_iata + " → " + row.destination.code_iata : "";
    const detail = `${flight.callsign}${route}, ${label[d.kind]} ≈ ${Math.floor(time / 60)} h ${String(time % 60).padStart(2, "0")} min (FlightAware).`;
    if (!recentPosition(flight)) {
      if (row.estimated_on && Date.parse(row.estimated_on) > Date.now()) unlocated = detail;
      continue;
    }
    const found = findOne(criteria, { fr, traffic: [flight], filters: NO_FILTERS, world: true });
    if (!found.result) continue;
    if (row.origin?.code_iata && row.destination?.code_iata)
      found.result.route = {
        from: row.origin.code_iata,
        to: row.destination.code_iata,
        fromCity: row.origin.city ?? "",
        toCity: row.destination.city ?? "",
        board: row.origin.code_iata,
        source: "schedule",
      };
    found.answer =
      detail +
      (fr
        ? ` Position récente. Durées vérifiées : ${measured}/${checked}.`
        : ` Recent position. Verified durations for ${measured} of ${checked} flights checked.`);
    return { found, flights: [flight] };
  }
  const answer = unlocated
    ? unlocated +
      (fr ? " Position trop ancienne pour confirmer qu’il est encore en vol." : " The position is too old to confirm it is still airborne.")
    : estimate ||
      (fr
        ? `Je ne peux pas confirmer de vol correspondant. Vols consultés : ${checked}. Durées vérifiables : ${measured}. La couverture est partielle.`
        : `I cannot confirm a matching flight. Flights checked: ${checked}. Verifiable durations: ${measured}. Coverage is partial.`);
  return { found: { answer, notice: true, result: undefined }, flights: [] };
}

/** Sensitivity check for a jet's usual route. This never establishes its current destination. */
function indicativeRoute(info: FlightInfoResponse, flight: Flight, criteria: Criteria, d: Duration, fr: boolean) {
  const { departure_latitude: a, departure_longitude: b, arrival_latitude: c, arrival_longitude: e } = info;
  if (
    d.kind !== "total" ||
    criteria.from ||
    criteria.to ||
    criteria.sort ||
    info.route_source !== "callsign" ||
    !info.departure_airport ||
    !info.arrival_airport ||
    !/^(?:A[23]|B7|B3[789]|BCS)/.test(flight.aircraft_type ?? info.aircraft_type ?? "") ||
    a == null ||
    b == null ||
    c == null ||
    e == null ||
    Math.abs(a) > 90 ||
    Math.abs(c) > 90 ||
    Math.abs(b) > 180 ||
    Math.abs(e) > 180
  )
    return "";
  const km = distanceKm([a, b], [c, e]);
  if (!Number.isFinite(km) || km < 2000 || !matchesDuration(Math.floor((km / 950) * 60), d) || !matchesDuration(Math.ceil((km / 780) * 60), d))
    return "";
  const label = `${flight.callsign}, ${info.departure_airport} → ${info.arrival_airport}`;
  const hours = (km / 850).toFixed(1);
  return fr
    ? `Estimation non confirmée pour ${label}. Trajet habituel associé à l’indicatif, environ ${Math.round(km)} km à vol d’oiseau, soit ${hours.replace(".", ",")} h à 850 km/h de moyenne supposée. La route du jour, les vents et les horaires restent à vérifier.`
    : `Unconfirmed estimate for ${label}. The usual callsign route is about ${Math.round(km)} km great-circle distance, or ${hours} h assuming an average of 850 km/h. Today's route, winds and schedule are unverified.`;
}
