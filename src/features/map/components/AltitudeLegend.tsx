import { useT } from "../../../shared/i18n";
import { ALTITUDE_COLOR_BANDS, ALTITUDE_UNKNOWN_COLOR } from "../../../shared/utils";

interface AltitudeLegendProps {
  className?: string;
  compact?: boolean;
  /** Band labels to show; every band is listed when omitted. */
  only?: ReadonlySet<string>;
}

export function AltitudeLegend({ className = "", compact = false, only }: AltitudeLegendProps) {
  const t = useT();
  const label = t("legend.aria", { bands: ALTITUDE_COLOR_BANDS.map((band) => band.label).join(", ") });

  return (
    <div className={`altitude-legend ${compact ? "altitude-legend-compact" : ""} ${className}`.trim()} role="img" aria-label={label}>
      <span className="altitude-legend-title">{t("panel.altitude")}</span>
      <div className="altitude-legend-items">
        {ALTITUDE_COLOR_BANDS.filter((band) => !only || only.has(band.label)).map((band) => (
          <span className="altitude-legend-item" key={band.label}>
            <i aria-hidden="true" style={{ backgroundColor: band.color }} />
            <span>{band.label}</span>
          </span>
        ))}
        {(!only || only.has("Unknown")) && <span className="altitude-legend-item">
          <i aria-hidden="true" style={{ backgroundColor: ALTITUDE_UNKNOWN_COLOR }} />
          <span>{t("legend.unknown")}</span>
        </span>}
      </div>
    </div>
  );
}
