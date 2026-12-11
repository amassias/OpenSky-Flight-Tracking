import { useT } from "../../shared/i18n";
import { X } from "../../shared/components/icons";

/** One short, non-blocking first-visit hint. It never takes focus or covers the map. */
export function MapHint({ onDismiss }: { onDismiss: () => void }) {
  const t = useT();
  return (
    <div className="map-hint" role="status">
      <span>{t("hint.tap")}</span>
      <button type="button" className="icon-button" onClick={onDismiss} aria-label={t("hint.dismiss")}><X size={14} /></button>
    </div>
  );
}
