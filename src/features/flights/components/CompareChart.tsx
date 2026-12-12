import { useMemo } from "react";
import { useT } from "../../../shared/i18n";
import { useUnits } from "../../../shared/units";
import { compareBounds, type CompareSeries } from "../compare";

const W = 320, H = 130, PAD = 24;

/** Two altitude profiles on one frame, aligned by time since each flight's first altitude fix. */
export function CompareChart({ current, pinned }: { current: CompareSeries; pinned: CompareSeries }) {
  const t = useT();
  const units = useUnits();
  const bounds = useMemo(() => compareBounds(current, pinned), [current, pinned]);
  const factor = units === "aviation" ? 3.28084 : 1;
  const path = (series: CompareSeries) => series.points.map(([minutes, altitude], index) =>
    `${index ? "L" : "M"}${(PAD + (minutes / bounds.minutes) * (W - PAD * 2)).toFixed(1)} ${(H - PAD - (altitude / bounds.altitude) * (H - PAD * 2)).toFixed(1)}`).join("");
  const top = Math.round(bounds.altitude * factor / 1000) * 1000;
  return (
    <figure className="compare-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("compare.aria", { a: current.label, b: pinned.label })}>
        <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} className="compare-axis" />
        <line x1={PAD} x2={PAD} y1={PAD} y2={H - PAD} className="compare-axis" />
        <path d={path(pinned)} className="compare-line compare-pinned" fill="none" vectorEffect="non-scaling-stroke" />
        <path d={path(current)} className="compare-line compare-current" fill="none" vectorEffect="non-scaling-stroke" />
        <text x={PAD - 4} y={PAD + 4} textAnchor="end" className="compare-tick">{top >= 1000 ? `${top / 1000}k` : top}</text>
        <text x={W - PAD} y={H - 6} textAnchor="end" className="compare-tick">{Math.round(bounds.minutes)} min</text>
      </svg>
      <figcaption>
        <span className="compare-key compare-current-key">{current.label}</span>
        <span className="compare-key compare-pinned-key">{pinned.label}</span>
        <small>{t("compare.note", { unit: units === "aviation" ? "ft" : "m" })}</small>
      </figcaption>
    </figure>
  );
}
