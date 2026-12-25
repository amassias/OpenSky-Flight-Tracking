import { X } from "../../../shared/components/icons";
import { RangeSlider } from "../../../shared/components/Slider";
import { Switch } from "../../../shared/components/Switch";
import { getLanguage, useT } from "../../../shared/i18n";
import { useUnits, type UnitSystem } from "../../../shared/units";
import { ALTITUDE_FILTER_MAX_FT, NO_FILTERS, activeFilterCount, type MapFilters } from "../mapFilters";

const altitudeText = (feet: number, units: UnitSystem) =>
  `${(units === "metric" ? Math.round(feet * 0.3048) : feet).toLocaleString(getLanguage())} ${units === "metric" ? "m" : "ft"}`;

export function FiltersPanel({ filters, onChange, onShare }: { filters: MapFilters; onChange: (filters: MapFilters) => void; onShare: () => void }) {
  const units = useUnits();
  const t = useT();
  const minimum = filters.minAltitudeFt ?? 0;
  const maximum = filters.maxAltitudeFt ?? ALTITUDE_FILTER_MAX_FT;
  const update = (patch: Partial<MapFilters>) => onChange({ ...filters, label: undefined, ...patch });
  const text = (feet: number) => altitudeText(feet, units);
  return (
    <>
      <label className="popover-field filter-text">
        <span className="sr-only">{t("toolbar.queryLabel")}</span>
        <input type="search" maxLength={120} value={filters.query} placeholder={t("toolbar.queryPlaceholder")} onChange={(event) => update({ query: event.target.value })} />
        <small>{t("toolbar.queryLabel")}</small>
      </label>
      {filters.country && <button type="button" className="filter-chip" aria-label={t("toolbar.removeFilter",{name:filters.country})} onClick={()=>update({country:undefined,operators:undefined})}>
        {t("toolbar.airline")} {new Intl.DisplayNames([getLanguage()],{type:"region"}).of(filters.country)} <X size={12} aria-hidden="true"/>
      </button>}
      {(["airline", "aircraftType"] as const).filter((field) => filters[field]?.trim()).map((field) => (
        <button key={field} type="button" className="filter-chip" aria-label={t("toolbar.removeFilter", { name: filters[field]! })} onClick={() => update({ [field]: "" })}>
          {t(`toolbar.${field}`)}: {filters[field]} <X size={12} aria-hidden="true" />
        </button>
      ))}
      <div className="popover-field">
        <span>{t("toolbar.altitude")} <b className="mono">{minimum === 0 && maximum === ALTITUDE_FILTER_MAX_FT ? t("toolbar.altitudeAll") : t("toolbar.altitudeRange", { low: text(minimum), high: text(maximum) })}</b></span>
        <RangeSlider labels={[t("toolbar.minAltitude"), t("toolbar.maxAltitude")]} min={0} max={ALTITUDE_FILTER_MAX_FT} step={1000} value={[minimum, maximum]} format={text}
          onChange={([low, high]) => update({ minAltitudeFt: low <= 0 ? null : low, maxAltitudeFt: high >= ALTITUDE_FILTER_MAX_FT ? null : high })} />
      </div>
      <Switch label={t("toolbar.showGround")} hint={t("toolbar.showGroundHint")} checked={!filters.hideGround} onChange={(showGround) => update({ hideGround: !showGround })} />
      <Switch label={t("toolbar.militaryOnly")} hint={t("toolbar.militaryHint")} checked={Boolean(filters.militaryOnly)} onChange={(militaryOnly) => update({ militaryOnly })} />
      <div className="dock-panel-actions">
        <button type="button" className="popover-reset" disabled={activeFilterCount(filters) === 0} onClick={() => onChange(NO_FILTERS)}>{t("toolbar.reset")}</button>
        <button type="button" className="popover-reset" onClick={onShare}>{t("toolbar.shareFilters")}</button>
      </div>
    </>
  );
}
