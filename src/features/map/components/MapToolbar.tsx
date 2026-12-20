import { useEffect, useId, useRef, type ReactNode } from "react";
import { ALTITUDE_FILTER_MAX_FT, NO_FILTERS, activeFilterCount, type MapFilters } from "../mapFilters";
import { setRadarEnabled, useRadar } from "../radar";
import { WORLD_CLOUD_MAX_AGE, setBasemap, setCloudsEnabled, setReliefEnabled, useBasemap, useCloudsEnabled, useOverlayInfo, useReliefEnabled, setDensityEnabled, useDensityEnabled, setSurfaceEnabled, useSurfaceEnabled, setTiltEnabled, useTiltEnabled } from "../overlays";
import { getLanguage, setLanguage, useT, type Language } from "../../../shared/i18n";
import { setUnits, useUnits, type UnitSystem } from "../../../shared/units";

export type MapMenu = "Filters" | "Display" | "Layers" | "Nearby" | null;

interface MapToolbarProps {
  menu: MapMenu;
  onMenuChange: (menu: MapMenu) => void;
  filters: MapFilters;
  onShareFilters?: () => void;
  onFiltersChange: (filters: MapFilters) => void;
  labelsEnabled: boolean;
  onLabelsChange: (enabled: boolean) => void;
  trailsEnabled?: boolean;
  onTrailsChange?: (enabled: boolean) => void;
  airportsEnabled: boolean;
  onAirportsChange: (enabled: boolean) => void;
  favoritesOnly: boolean;
  favoriteCount: number;
  onFavoritesOnlyChange: (enabled: boolean) => void;
}

function Popover({ label, count, open, onOpenChange, children }: {
  label: string; count?: number; open: boolean;
  onOpenChange: (open: boolean) => void; children: ReactNode;
}) {
  const t = useT();
  const trigger = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) onOpenChange(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") { event.stopPropagation(); onOpenChange(false); trigger.current?.focus(); }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, onOpenChange]);

  return (
    <div className="toolbar-popover" ref={container}>
      <button ref={trigger} type="button" className="toolbar-button" aria-expanded={open} aria-controls={panelId} onClick={() => onOpenChange(!open)}>
        {label}{count ? ` (${count})` : ""}
      </button>
      {open && <div className="popover-panel" id={panelId} role="group" aria-label={label}>
        <header className="map-menu-header">
          <strong>{label}</strong>
          <button type="button" className="icon-button" aria-label={t("toolbar.close", { name: label })} onClick={() => { onOpenChange(false); trigger.current?.focus(); }}>×</button>
        </header>
        {children}
      </div>}
    </div>
  );
}

function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="switch-row">
      <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}


function altitudeRange(minimum: number, maximum: number, units: UnitSystem) {
  const format = (feet: number) => (units === "metric" ? Math.round(feet * 0.3048) : feet).toLocaleString(getLanguage());
  return `${format(minimum)} – ${format(maximum)} ${units === "metric" ? "m" : "ft"}`;
}

export function MapToolbar({ menu, onMenuChange, filters, onFiltersChange, onShareFilters, labelsEnabled, onLabelsChange, trailsEnabled = false, onTrailsChange, airportsEnabled, onAirportsChange, favoritesOnly, favoriteCount, onFavoritesOnlyChange }: MapToolbarProps) {
  const units = useUnits();
  const t = useT();
  const radar = useRadar();
  const basemap = useBasemap();
  const relief = useReliefEnabled();
  const clouds = useCloudsEnabled();
  const density = useDensityEnabled();
  const surface = useSurfaceEnabled();
  const tilt = useTiltEnabled();
  const overlay = useOverlayInfo();
  const minimum = filters.minAltitudeFt ?? 0;
  const maximum = filters.maxAltitudeFt ?? ALTITUDE_FILTER_MAX_FT;
  const count = activeFilterCount(filters);
  const update = (patch: Partial<MapFilters>) => onFiltersChange({ ...filters, ...patch });

  return (
    <div className="map-toolbar" role="toolbar" aria-label={t("toolbar.aria")}>
      <Popover open={menu === "Filters"} onOpenChange={open => onMenuChange(open ? "Filters" : null)} label={t("toolbar.filters")} count={count}>
        <div className="popover-field">
          <span>{t("toolbar.altitude")} <b className="mono">{altitudeRange(minimum, maximum, units)}</b></span>
          <div className="range-pair">
            <input type="range" aria-label={t("toolbar.minAltitude")} min={0} max={ALTITUDE_FILTER_MAX_FT} step={1000} value={minimum}
              onChange={(event) => { const value = Number(event.target.value); update({ minAltitudeFt: value <= 0 ? null : Math.min(value, maximum) }); }} />
            <input type="range" aria-label={t("toolbar.maxAltitude")} min={0} max={ALTITUDE_FILTER_MAX_FT} step={1000} value={maximum}
              onChange={(event) => { const value = Number(event.target.value); update({ maxAltitudeFt: value >= ALTITUDE_FILTER_MAX_FT ? null : Math.max(value, minimum) }); }} />
          </div>
        </div>
        <Switch label={t("toolbar.showGround")} checked={!filters.hideGround} onChange={showGround => update({ hideGround: !showGround })} />
        <label className="popover-field filter-text">
          <span>{t("toolbar.airline")}</span>
          <input type="text" maxLength={120} value={filters.airline ?? ""} onChange={event => update({ airline: event.target.value })} />
        </label>
        <label className="popover-field filter-text">
          <span>{t("toolbar.aircraftType")}</span>
          <input type="text" maxLength={120} value={filters.aircraftType ?? ""} onChange={event => update({ aircraftType: event.target.value })} />
        </label>
        <label className="popover-field filter-text">
          <span>{t("toolbar.queryLabel")}</span>
          <input type="search" maxLength={120} value={filters.query} placeholder={t("toolbar.queryPlaceholder")} onChange={event => update({ query: event.target.value })} />
        </label>
        <Switch label={t("toolbar.militaryOnly")} checked={Boolean(filters.militaryOnly)} onChange={(militaryOnly) => update({ militaryOnly })} />
        {onShareFilters && <button type="button" className="text-button" onClick={onShareFilters}>{t("toolbar.shareFilters")}</button>}
        <button type="button" className="popover-reset" disabled={count === 0} onClick={() => onFiltersChange(NO_FILTERS)}>{t("toolbar.reset")}</button>
      </Popover>

      <Popover open={menu === "Display"} onOpenChange={open => onMenuChange(open ? "Display" : null)} label={t("toolbar.display")}>
        <div className="popover-field">
          <span>{t("toolbar.units")}</span>
          <div className="segmented" role="group" aria-label={t("toolbar.units")}>
            {(["aviation", "metric"] as const).map((option) => (
              <button key={option} type="button" className={units === option ? "active" : ""} aria-pressed={units === option} onClick={() => setUnits(option)}>
                {option === "aviation" ? "ft, kt" : "m, km/h"}
              </button>
            ))}
          </div>
        </div>
        <div className="popover-field">
          <span>{t("toolbar.language")}</span>
          <div className="segmented" role="group" aria-label={t("toolbar.language")}>
            {(["en", "fr"] as Language[]).map((option) => (
              <button key={option} type="button" className={getLanguage() === option ? "active" : ""} aria-pressed={getLanguage() === option} onClick={() => setLanguage(option)}>{t(option === "en" ? "toolbar.languageEnglish" : "toolbar.languageFrench")}</button>
            ))}
          </div>
        </div>
        <Switch label={t("toolbar.labels")} hint={t("toolbar.labelsHint")} checked={labelsEnabled} onChange={onLabelsChange} />
        {onTrailsChange && <Switch label={t("toolbar.trails")} hint={t("toolbar.trailsHint")} checked={trailsEnabled} onChange={onTrailsChange} />}
        <Switch label={t("toolbar.favOnly")} hint={favoriteCount ? t("toolbar.favSaved", { count: favoriteCount }) : t("toolbar.favNone")} checked={favoritesOnly} onChange={onFavoritesOnlyChange} />
        <Switch label={t("toolbar.airportMarkers")} hint={t("toolbar.airportMarkersHint")} checked={airportsEnabled} onChange={onAirportsChange} />
      </Popover>

      <Popover open={menu === "Layers"} onOpenChange={open => onMenuChange(open ? "Layers" : null)} label={t("toolbar.layers")}>
        <div className="popover-field">
          <span>{t("toolbar.basemap")}</span>
          <div className="segmented" role="group" aria-label={t("toolbar.basemap")}>
            {(["street", "satellite"] as const).map((option) => (
              <button key={option} type="button" className={basemap === option ? "active" : ""} aria-pressed={basemap === option} onClick={() => setBasemap(option)}>{t(option === "street" ? "toolbar.basemapStreet" : "toolbar.basemapSatellite")}</button>
            ))}
          </div>
          {basemap === "satellite" && <small className="popover-hint">{overlay.satelliteDate === undefined ? t("toolbar.satelliteLoading") : overlay.satelliteDate ? t("toolbar.satelliteDate", { date: overlay.satelliteDate }) : t("toolbar.satelliteNone")}</small>}
        </div>
        <Switch label={t("toolbar.relief")} hint={t("toolbar.reliefHint")} checked={relief} onChange={setReliefEnabled} />
        <Switch label={t("toolbar.clouds")} hint={clouds ? (overlay.meteosatTime ? t("toolbar.cloudsMeteosat", { time: overlay.meteosatTime.slice(11, 16), age: WORLD_CLOUD_MAX_AGE }) : t("toolbar.cloudsWorld", { age: WORLD_CLOUD_MAX_AGE })) : t("toolbar.cloudsHint")} checked={clouds} onChange={setCloudsEnabled} />
        <Switch label={t("toolbar.tilt")} hint={t("toolbar.tiltHint")} checked={tilt} onChange={setTiltEnabled} />
        <Switch label={t("toolbar.surface")} hint={surface ? t(`toolbar.surface.${overlay.surface ?? "loading"}` as "toolbar.surface.ok") : t("toolbar.surfaceHint")} checked={surface} onChange={setSurfaceEnabled} />
        <Switch label={t("toolbar.density")} hint={t("toolbar.densityHint")} checked={density} onChange={setDensityEnabled} />
        <Switch label={t("toolbar.radar")} hint={radar.enabled ? (radar.frameTime ? t("toolbar.radarFrame", { time: new Date(radar.frameTime * 1000).toISOString().slice(11, 16) }) : t("toolbar.radarNone")) : t("toolbar.radarHint")} checked={radar.enabled} onChange={setRadarEnabled} />
      </Popover>
    </div>
  );
}
