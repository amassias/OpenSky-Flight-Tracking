import { useT } from "../../../shared/i18n";
import type { Flight } from "../../../shared/types";
import { seatMapLink } from "../seatMap";

export function AircraftCabin({ flight }: { flight: Flight }) {
  const t = useT();
  const link = seatMapLink(flight);
  if (!link) return null;
  return <section className="cabin-section" aria-label={t("cabin.title")}>
    <h3>{t("cabin.title")}</h3>
    <a className="cabin-map-link" href={link.url} target="_blank" rel="noreferrer">{t("cabin.seatMap")} <span aria-hidden="true">↗</span></a>
    {link.kind === "airline" && <p className="conditions-note">{t("cabin.chooseVersion", { type: flight.aircraft_type!.toUpperCase() })}</p>}
    {link.kind === "search" && <p className="conditions-note">{t("cabin.search")}</p>}
  </section>;
}
