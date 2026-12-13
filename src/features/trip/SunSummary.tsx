import { useT } from "../../shared/i18n";
import { sunVerdict, type FlightSun } from "./sunSide";

/** The sun in plain sentences: which side, and where it rises or sets. */
export function SunSummary({ sun }: { sun: FlightSun }) {
  const t = useT();
  const verdict = sunVerdict(sun);
  const minutes = Math.round(sun.durationMs / 60_000);
  return <div className="sun-summary">
    <p className="sun-verdict">
      {verdict.kind === "night" ? t("sun.night") : verdict.kind === "nose" ? t("sun.nose") : t(`sun.${verdict.side}`, { percent: verdict.percent })}
    </p>
    {sun.events.map(event => <p key={`${event.type}-${event.at}`}>{t(`sun.${event.type}`, { side: t(`sun.side.${event.side}`) })}</p>)}
    <p className="conditions-note">{t("sun.estimate", { hours: Math.floor(minutes / 60), minutes: String(minutes % 60).padStart(2, "0") })}</p>
  </div>;
}
