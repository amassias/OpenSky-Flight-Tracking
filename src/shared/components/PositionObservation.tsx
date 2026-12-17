import { useT } from "../i18n";
import type { Flight } from "../types";
import { positionObservation } from "../../features/flights/flightTelemetry";
import { useNow } from "../hooks/useNow";

/** Says nothing while the position is current; after a minute of silence, that the signal is lost. */
export function PositionObservation({ flight }: { flight: Flight }) {
  const t = useT();
  const now = useNow(1_000) / 1000;
  const observation = positionObservation(flight, now);
  if (observation?.state !== "delayed") return null;
  return <p className="position-observation is-delayed">{t("position.lost", { n: Math.floor(observation.age / 60) })}</p>;
}
