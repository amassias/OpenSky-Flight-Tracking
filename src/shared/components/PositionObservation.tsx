import { isPositionEstimated } from "../../features/map/aircraftMotion";
import { useT } from "../i18n";
import type { Flight } from "../types";
import { positionObservation } from "../../features/flights/flightTelemetry";
import { useNow } from "../hooks/useNow";

export function PositionObservation({ flight }: { flight: Flight }) {
  const t = useT();
  const now = useNow(1_000) / 1000;
  const observation = positionObservation(flight, now);
  if (!observation) return null;
  if (observation.state === "unknown") return null;
  const age = observation.age < 60 ? t("position.seconds", { n: Math.floor(observation.age) }) : t("position.minutes", { n: Math.floor(observation.age / 60) });
  const time = new Date(observation.time * 1000).toISOString().slice(11, 19);
  return <div className={`position-observation ${observation.state === "delayed" ? "is-delayed" : ""}`}>
    <span title={`${time} UTC`}>{observation.state === "delayed" ? t("position.delayed") : t("position.updated")} <time dateTime={new Date(observation.time * 1000).toISOString()}>{age}</time></span>
    {isPositionEstimated(flight, now) && <span className="position-estimate" title={t("position.projected")}>{t("position.estimated")}</span>}
  </div>;
}
