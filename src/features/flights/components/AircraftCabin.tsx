import { useT } from "../../../shared/i18n";
import { seatMapFallback, seatMapLinks } from "../seatMap";

export function AircraftCabin({ flight, showUnavailable = false }: { flight: Parameters<typeof seatMapLinks>[0]; showUnavailable?: boolean }) {
  const t = useT();
  const links = seatMapLinks(flight);
  const fallback = links.length ? null : seatMapFallback(flight);
  if (!links.length && !fallback && !showUnavailable) return null;
  return <section className="cabin-section" aria-label={t("cabin.title")}>
    <h3>{t("cabin.title")}</h3>
    {links.length > 1 && <p className="conditions-note">{t("cabin.chooseVersion", { type: flight.aircraft_type!.toUpperCase() })}</p>}
    {fallback && <>
      <a className="cabin-map-link" href={fallback.url} target="_blank" rel="noreferrer">{t("cabin.airlinePage")} <span aria-hidden="true">↗</span></a>
      <p className="conditions-note">{t("cabin.airlineNote", { type: flight.aircraft_type!.toUpperCase() })}</p>
    </>}
    {!links.length && !fallback && <p className="conditions-note">{t("cabin.unavailable")}</p>}
    {links.length > 0 && <ul className="cabin-map-options">
      {links.map(link => <li key={link.url}>
        <a className="cabin-map-link" href={link.url} target="_blank" rel="noreferrer">
          {links.length === 1 ? t("cabin.seatMap") : t("cabin.variant", { seats: link.seats })} <span aria-hidden="true">↗</span>
        </a>
      </li>)}
    </ul>}
  </section>;
}
