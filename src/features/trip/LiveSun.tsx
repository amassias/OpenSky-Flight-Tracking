import { useT } from "../../shared/i18n";
import { useNow } from "../../shared/hooks/useNow";
import type { Flight } from "../../shared/types";
import { distanceKm } from "../../shared/utils";
import { SunSummary } from "./SunSummary";
import { flightDuration, flightSun } from "./sunSide";

/** Too close to landing for a side to matter. */
const NEARLY_THERE_KM = 100;

/** Sun side from the aircraft's current position to its destination. */
export default function LiveSun({ flight }: { flight: Flight }) {
  const t = useT();
  const now = useNow(60_000);
  const { latitude, longitude, arrival_latitude: toLatitude, arrival_longitude: toLongitude } = flight;
  const current = flight.data_source === "live-nearby" || flight.primary_time === 0;
  if (!current || flight.on_ground || latitude == null || longitude == null || toLatitude == null || toLongitude == null) return null;
  if (distanceKm([latitude, longitude], [toLatitude, toLongitude]) < NEARLY_THERE_KM) return null;
  const from = { latitude, longitude };
  const to = { latitude: toLatitude, longitude: toLongitude };
  // The full-flight duration counts taxi and climb; a flight already airborne has half of that left.
  const sun = flightSun(from, to, now, flightDuration(from, to) - 15 * 60_000);
  return <section className="cabin-section" aria-label={t("sun.rest")}>
    <h3>{t("sun.rest")}</h3>
    <SunSummary sun={sun} />
  </section>;
}
