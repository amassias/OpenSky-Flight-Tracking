import { useMemo } from "react";
import type { Flight, FlightMode } from "../../../shared/types";
import { useT } from "../../../shared/i18n";
import { hourlyCounts } from "../airportTraffic";

/** Recorded movements of the chosen day by local hour, drawn as a small bar strip. */
export function HourlyTraffic({ flights, timeZone, mode }: { flights: readonly Flight[]; timeZone?: string | null; mode: FlightMode }) {
  const t = useT();
  const counts = useMemo(() => hourlyCounts(flights, timeZone), [flights, timeZone]);
  const total = counts.reduce((sum, value) => sum + value, 0);
  if (total < 5) return null;
  const peak = Math.max(...counts);
  const busiest = counts.indexOf(peak);
  const label = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
  return (
    <figure className="hourly-traffic" aria-label={t(mode === "departure" ? "hourly.departures" : "hourly.arrivals")}>
      <figcaption>
        <span>{t(mode === "departure" ? "hourly.departures" : "hourly.arrivals")}</span>
        <small>{t("hourly.peak", { hour: label(busiest), count: peak })}</small>
      </figcaption>
      <div className="hourly-bars" role="img" aria-label={t("hourly.summary", { total, hour: label(busiest) })}>
        {counts.map((count, hour) => (
          <span key={hour} className={count === peak ? "is-peak" : undefined} style={{ height: `${Math.max(count ? 8 : 2, (count / peak) * 100)}%` }} title={`${label(hour)} · ${count}`} />
        ))}
      </div>
      <div className="hourly-axis mono" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
      <small className="hourly-note">{t("hourly.note")}</small>
    </figure>
  );
}
