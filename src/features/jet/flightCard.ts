import { positionObservation } from "../flights/flightTelemetry";
import { publishedLanding } from "../flights/flightEvents";
import type { Airport, Flight } from "../../shared/types";
import { emergencyInfo, routeProgress, verticalTrend } from "../../shared/utils";

export const routeConfirmed = (flight: Flight) => ["flightaware", "opensky"].includes(flight.route_source ?? "");

/** What Jet shows as soon as a flight is open, from the data already on screen. */
export function flightCard(flight: Flight, airports: ReadonlyMap<string, Airport> | undefined, nowSeconds: number) {
  const origin = airports?.get(flight.departure_airport ?? "");
  const destination = airports?.get(flight.arrival_airport ?? "");
  const unconfirmed = flight.route_source !== undefined && !routeConfirmed(flight);
  const late = positionObservation(flight, nowSeconds)?.state === "delayed";
  const ground = flight.on_ground === true;
  const geometry = routeProgress(
    origin ?? { latitude: flight.departure_latitude, longitude: flight.departure_longitude },
    destination ?? { latitude: flight.arrival_latitude, longitude: flight.arrival_longitude },
    flight,
  );
  const landing = ground ? null : publishedLanding(flight);
  const published = landing != null && landing > nowSeconds;
  return {
    from: origin?.iata || flight.departure_airport || null,
    to: destination?.iata || flight.arrival_airport || null,
    phase: ground ? ("ground" as const) : verticalTrend(flight.vertical_rate),
    /** Lets the model tell a short hop from a long haul instead of guessing. */
    routeKm: geometry ? Math.round(geometry.flownKm + geometry.remainingKm) : null,
    percent: unconfirmed ? null : (geometry?.percent ?? null),
    altitudeM: ground || flight.baro_altitude == null ? null : Math.max(0, flight.baro_altitude),
    etaSeconds: published ? landing - nowSeconds : unconfirmed || late || ground ? null : (geometry?.etaSeconds ?? null),
    unconfirmed,
    late,
    emergency: emergencyInfo(flight),
  };
}
