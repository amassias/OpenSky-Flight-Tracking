import { translate, type Language } from "../shared/i18n";
import type { Airport, Flight, FlightMode, FlightsResponse, LiveAircraft } from "../shared/types";

export function liveSnapshotSummary(flights: readonly Flight[]) {
  let airborne = 0, onGround = 0;
  const airlines = new Set<string>();
  for (const flight of flights) {
    if (flight.status === "airborne" || flight.on_ground === false) airborne++;
    if (flight.status === "on_ground" || flight.on_ground === true) onGround++;
    if (flight.airline_code) airlines.add(flight.airline_code);
  }
  return { total: flights.length, live_airborne: airborne, live_on_ground: onGround, unique_airlines: airlines.size };
}

export interface BoardRequest {
  airport: Pick<Airport, "icao" | "iata" | "name" | "latitude" | "longitude">;
  mode: FlightMode;
  date: string;
}

export interface BoardInput {
  request: BoardRequest | null;
  language?: Language;
  /** Recorded movements for the request, when loaded. */
  history: FlightsResponse | undefined;
  historyFetching: boolean;
  /** The airport the current live snapshot was taken around. */
  snapshotAirportIcao: string | null;
  liveStates: readonly LiveAircraft[];
}

/** Live aircraft within roughly 30 km of the airport. */
export function nearbyLiveStates(request: BoardRequest | null, liveStates: readonly LiveAircraft[]): LiveAircraft[] {
  const latitude = request?.airport.latitude;
  const longitude = request?.airport.longitude;
  if (latitude == null || longitude == null) return [];
  return liveStates.filter((flight) => flight.latitude != null && flight.longitude != null
    && Math.abs(flight.latitude - latitude) <= 0.3 && Math.abs(flight.longitude - longitude) <= 0.45);
}

/**
 * What the airport board shows: recorded movements, or live traffic around the airport while
 * history loads or when it cannot be reached. Every fallback is named in `notice` and the heading
 * so live aircraft are never presented as a day's recorded movements.
 */
export function deriveAirportBoard({ request, history, historyFetching, snapshotAirportIcao, liveStates, language = "en" }: BoardInput) {
  const nearby = nearbyLiveStates(request, liveStates);
  const matchingLiveSnapshot = Boolean(request && snapshotAirportIcao === request.airport.icao && nearby.length);
  const livePreviewDuringLoad = Boolean(historyFetching && matchingLiveSnapshot);
  const clientLiveFallback = Boolean(history?.source === "unavailable" && matchingLiveSnapshot);
  const useLiveSnapshot = clientLiveFallback || livePreviewDuringLoad;
  const flights: Flight[] = useLiveSnapshot
    ? nearby.map((flight) => ({ ...flight, data_source: "live-nearby" as const }))
    : history?.flights ?? [];
  const showingLiveFallback = history?.source === "live-nearby" || useLiveSnapshot;
  const displayDate = request && /^\d{4}-\d{2}-\d{2}$/.test(request.date) && language === "fr"
    ? new Date(`${request.date}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })
    : request?.date ?? "";
  const notice = livePreviewDuringLoad
    ? translate(request?.mode === "departure" ? "history.loadingDepartures" : "history.loadingArrivals", { airport: request?.airport.icao ?? "" }, language)
    : clientLiveFallback
    ? translate("history.fallback", { date: displayDate, airport: request?.airport.icao ?? "" }, language)
    : history?.source === "live-nearby"
    ? translate("history.unavailableFallback", undefined, language)
    : history?.source === "unavailable"
    ? translate("history.unavailableDate", { date: displayDate }, language)
    : undefined;
  const code = request ? request.airport.iata || request.airport.icao : null;
  const heading = request ? {
    title: showingLiveFallback
      ? translate("history.liveAround", { airport: code ?? "" }, language)
      : translate(request.mode === "departure" ? "history.departureHeading" : "history.arrivalHeading", { airport: code ?? "" }, language),
    subtitle: showingLiveFallback ? request.airport.name : `${displayDate}, ${request.airport.name}`,
  } : null;
  return {
    nearby,
    flights,
    useLiveSnapshot,
    livePreviewDuringLoad,
    showingLiveFallback,
    summary: useLiveSnapshot ? liveSnapshotSummary(flights) : history?.summary,
    // History that could not be loaded is unknown, not zero flights.
    summaryUnknown: history?.source === "unavailable" && !useLiveSnapshot,
    notice,
    code,
    heading,
  };
}
