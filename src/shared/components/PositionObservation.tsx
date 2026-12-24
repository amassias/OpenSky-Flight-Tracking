import { useT } from "../i18n";
import type { Flight } from "../types";
import { positionObservation } from "../../features/flights/flightTelemetry";
import { useNow } from "../hooks/useNow";

/** Says that updates are late, next to the values they make old. Otherwise only names the source, in the footer. */
export function PositionObservation({ flight, footer = false }: { flight: Flight; footer?: boolean }) {
  const t = useT();
  const now = useNow(1_000) / 1000;
  if (flight.data_source === "scheduled" || flight.latitude == null || flight.longitude == null) return null;
  const observation = positionObservation(flight, now);
  const delayed = observation?.state === "delayed";
  if (delayed === footer) return null;
  const source = flight.data_source === "opensky" || flight.source === "opensky" ? "OpenSky"
    : flight.source === "adsb.fi" || flight.source === "adsb.lol" ? flight.source : t("position.receivers");
  return <p className={delayed ? "position-source position-observation is-delayed" : "position-source"}>
    {t("position.source", { source })}
    {delayed && <>, {t("position.lost", { n: Math.floor(observation.age / 60) })}</>}
  </p>;
}
