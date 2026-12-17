import type { Airport, Flight, TrackResponse } from "../../../shared/types";
import { useT } from "../../../shared/i18n";
import { emergencyInfo, formatTime } from "../../../shared/utils";
import { confirmedDiversion, possibleDiversion } from "../flightEvents";

export function FlightEvents({ flight, track, airports }: { flight: Flight; track?: TrackResponse; airports?: ReadonlyMap<string, Airport> }) {
  const t = useT();
  const signal = emergencyInfo(flight);
  const events = track?.track.emergency_events ?? [];
  const diversion = possibleDiversion(flight, track, airports);
  const confirmed = confirmedDiversion(flight);
  if (!signal && !events.length && !diversion && !confirmed) return null;
  return (
    <section className="flight-events" aria-label={t("events.aria")}>
      <h3>{t("events.title")}</h3>
      {signal && <p><strong>{signal.code}: {signal.label}</strong><span>{t("events.signal")}</span></p>}
      {confirmed && <p><strong>{t("events.diverted")}</strong><span>{flight.flightaware?.status || t("events.diversionNote")}</span></p>}
      {diversion && <p><strong>{diversion.returned ? t("events.return") : t("events.maybe")}</strong><span>{t("events.near", { airport: diversion.airport.iata || diversion.airport.icao })}</span></p>}
      {events.length > 0 && <>
        <ul>{events.map((event) => {
          const label = emergencyInfo({ squawk: event.code, emergency: event.code })?.label ?? t("events.priority");
          return <li key={`${event.first_seen}-${event.code}`}><strong>{event.code}: {label}</strong><span>{t("events.observed", { from: formatTime(event.first_seen), to: formatTime(event.last_seen) })}{event.ended_at ? t("events.changed", { time: formatTime(event.ended_at) }) : t("events.noEnd")}</span></li>;
        })}</ul>
        <p className="conditions-note">{t("events.source")}</p>
      </>}
    </section>
  );
}
