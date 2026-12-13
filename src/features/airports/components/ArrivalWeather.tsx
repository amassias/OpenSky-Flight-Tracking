import { useQuery } from "@tanstack/react-query";
import { api } from "../../../shared/api";
import { useNow } from "../../../shared/hooks/useNow";
import { useUnits } from "../../../shared/units";
import { useT, type TranslationKey } from "../../../shared/i18n";
import type { Flight } from "../../../shared/types";
import { formatSpeed } from "../../../shared/utils";

const SKY: Record<string, TranslationKey> = {
  CAVOK: "weather.clear", SKC: "weather.clear", CLR: "weather.clear", NSC: "weather.clear", NCD: "weather.clear",
  FEW: "weather.few", SCT: "weather.scattered", BKN: "weather.broken", OVC: "weather.overcast",
};
const KT_TO_MS = 0.514444;

/** The latest observed weather where the flight is heading: a report, not a forecast. */
export default function ArrivalWeather({ flight }: { flight: Flight }) {
  const t = useT();
  useUnits();
  const now = useNow(60_000);
  const code = flight.data_source === "live-nearby" || flight.primary_time === 0 ? flight.arrival_airport : null;
  const conditions = useQuery({
    queryKey: ["airport-conditions", code],
    queryFn: ({ signal }) => api.airportConditions(code!, signal),
    enabled: Boolean(code),
    staleTime: 4 * 60_000,
    retry: 1,
  });
  const weather = code ? conditions.data?.weather : null;
  if (!code || !weather) return null;
  const sky = SKY[weather.cover ?? ""];
  const summary = [weather.temperature_c != null ? `${Math.round(weather.temperature_c)} °C` : null, sky ? t(sky) : null].filter(Boolean).join(", ");
  const speed = weather.wind_kt != null ? formatSpeed(weather.wind_kt * KT_TO_MS) : null;
  const wind = speed == null ? null
    : weather.wind_kt === 0 ? t("weather.calm")
    : weather.wind_variable || weather.wind_dir == null ? t("weather.windVariable", { speed })
    : t("weather.wind", { direction: weather.wind_dir, speed });
  return <section className="cabin-section" aria-label={t("weather.title", { airport: code })}>
    <h3>{t("weather.title", { airport: code })}</h3>
    <div className="sun-summary">
      {summary && <p className="sun-verdict">{summary}</p>}
      {wind && <p>{wind}</p>}
      <p className="conditions-note">{weather.observed_at != null ? t("weather.source", { minutes: Math.max(0, Math.round((now - weather.observed_at * 1000) / 60_000)) }) : t("weather.sourceUndated")}{weather.station_distance_km != null ? ` (${weather.station})` : ""}</p>
    </div>
  </section>;
}
