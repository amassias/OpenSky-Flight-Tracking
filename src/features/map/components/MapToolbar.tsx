import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Filter, Gauge } from "../../../shared/components/icons";
import { ALTITUDE_FILTER_MAX_FT, NO_FILTERS, activeFilterCount, type MapFilters } from "../mapFilters";
import { usePersistentState } from "../../../shared/hooks/usePersistentState";
import { BUILT_IN_PRESETS, removePreset, sameFilters, savePreset, type FilterPreset } from "../mapFilterPresets";
import { setRadarEnabled, useRadar } from "../radar";
import { WORLD_CLOUD_MAX_AGE, setBasemap, setCloudsEnabled, setReliefEnabled, useBasemap, useCloudsEnabled, useOverlayInfo, useReliefEnabled, setDensityEnabled, useDensityEnabled, setAirspaceEnabled, useAirspaceEnabled, setSurfaceEnabled, useSurfaceEnabled, setTiltEnabled, useTiltEnabled } from "../overlays";
import { getLanguage, setLanguage, useT, type Language } from "../../../shared/i18n";
import { setUnits, useUnits, type UnitSystem } from "../../../shared/units";

type MapMenu = "Filters" | "Display" | "Nearby" | null;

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

function Popover({ label, icon, badge, open, onOpenChange, children }: {
  label: string; icon: ReactNode; badge?: number; open: boolean;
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
      <button ref={trigger} type="button" className={`toolbar-button ${open ? "open" : ""} ${badge ? "has-badge" : ""}`} aria-expanded={open} aria-controls={panelId} onClick={() => onOpenChange(!open)}>
        {icon}
        <span>{label}</span>
        {badge ? <b className="toolbar-badge mono">{badge}</b> : null}
        <ChevronDown size={12} className="toolbar-chevron" aria-hidden="true" />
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

const PRESET_KEYS: Record<string, "preset.cruising" | "preset.below10k" | "preset.military"> = { "builtin-cruise": "preset.cruising", "builtin-low": "preset.below10k", "builtin-military": "preset.military" };

function altitudeLabel(feet: number | null, fallback: string, units: UnitSystem) {
  if (feet == null) return fallback;
  return units === "metric" ? `${Math.round(feet * 0.3048).toLocaleString("en-US")} m` : `${feet.toLocaleString("en-US")} ft`;
}

export function MapToolbar({ menu, onMenuChange, filters, onFiltersChange, onShareFilters, labelsEnabled, onLabelsChange, trailsEnabled = false, onTrailsChange, airportsEnabled, onAirportsChange, favoritesOnly, favoriteCount, onFavoritesOnlyChange }: MapToolbarProps) {
  const units = useUnits();
  const t = useT();
  const radar = useRadar();
  const basemap = useBasemap();
  const relief = useReliefEnabled();
  const clouds = useCloudsEnabled();
  const density = useDensityEnabled();
  const airspace = useAirspaceEnabled();
  const surface = useSurfaceEnabled();
  const tilt = useTiltEnabled();
  const overlay = useOverlayInfo();
  const minimum = filters.minAltitudeFt ?? 0;
  const maximum = filters.maxAltitudeFt ?? ALTITUDE_FILTER_MAX_FT;
  const count = activeFilterCount(filters);
  const update = (patch: Partial<MapFilters>) => onFiltersChange({ ...filters, ...patch });
  const [savedPresets, setSavedPresets] = usePersistentState<FilterPreset[]>("skytrace-filter-presets", []);
  const [presetName, setPresetName] = useState("");
  const presets = [...BUILT_IN_PRESETS, ...savedPresets];

  return (
    <div className="map-toolbar" role="toolbar" aria-label={t("toolbar.aria")}>
      <Popover open={menu === "Filters"} onOpenChange={open => onMenuChange(open ? "Filters" : null)} label={t("toolbar.filters")} icon={<Filter size={14} aria-hidden="true" />} badge={count || undefined}>
        <div className="popover-field filter-presets" role="group" aria-label={t("toolbar.presets")}>
          <span>{t("toolbar.presets")}</span>
          <div className="preset-chips">
            {presets.map((preset) => (
              <span key={preset.id} className="preset-chip">
                <button type="button" aria-pressed={sameFilters(filters, preset.filters)} onClick={() => onFiltersChange(sameFilters(filters, preset.filters) ? NO_FILTERS : preset.filters)}>{PRESET_KEYS[preset.id] ? t(PRESET_KEYS[preset.id]) : preset.name}</button>
                {!preset.builtIn && <button type="button" className="preset-remove" aria-label={t("toolbar.deletePreset", { name: preset.name })} onClick={() => setSavedPresets((current) => removePreset(current, preset.id))}>×</button>}
              </span>
            ))}
          </div>
          <form className="preset-save" onSubmit={(event) => { event.preventDefault(); setSavedPresets((current) => savePreset(current, presetName, filters)); setPresetName(""); }}>
            <input type="text" aria-label={t("toolbar.presetName")} placeholder={t("toolbar.presetNamePlaceholder")} maxLength={24} value={presetName} onChange={(event) => setPresetName(event.target.value)} />
            <button type="submit" className="text-button" disabled={!presetName.trim() || count === 0}>{t("toolbar.save")}</button>
          </form>
        </div>
        <label className="popover-field">
          <span>{t("toolbar.queryLabel")}</span>
          <input type="search" maxLength={120} value={filters.query} placeholder={t("toolbar.queryPlaceholder")} onChange={(event) => update({ query: event.target.value })} />
        </label>
        <div className="popover-field">
          <span>{t("toolbar.altitude")} <b className="mono">{altitudeLabel(filters.minAltitudeFt, t("toolbar.ground"), units)} – {altitudeLabel(filters.maxAltitudeFt, t("toolbar.any"), units)}</b></span>
          <div className="range-pair">
            <input type="range" aria-label={t("toolbar.minAltitude")} min={0} max={ALTITUDE_FILTER_MAX_FT} step={1000} value={minimum}
              onChange={(event) => { const value = Number(event.target.value); update({ minAltitudeFt: value <= 0 ? null : Math.min(value, maximum) }); }} />
            <input type="range" aria-label={t("toolbar.maxAltitude")} min={0} max={ALTITUDE_FILTER_MAX_FT} step={1000} value={maximum}
              onChange={(event) => { const value = Number(event.target.value); update({ maxAltitudeFt: value >= ALTITUDE_FILTER_MAX_FT ? null : Math.max(value, minimum) }); }} />
          </div>
        </div>
        <Switch label={t("toolbar.hideGround")} checked={filters.hideGround} onChange={(hideGround) => update({ hideGround })} />
        <Switch label={t("toolbar.militaryOnly")} checked={Boolean(filters.militaryOnly)} onChange={(militaryOnly) => update({ militaryOnly })} />
        {onShareFilters && <button type="button" className="text-button" onClick={onShareFilters}>{t("toolbar.shareFilters")}</button>}
        <button type="button" className="popover-reset" disabled={count === 0} onClick={() => onFiltersChange(NO_FILTERS)}>{t("toolbar.reset")}</button>
      </Popover>

      <Popover open={menu === "Display"} onOpenChange={open => onMenuChange(open ? "Display" : null)} label={t("toolbar.display")} icon={<Gauge size={14} aria-hidden="true" />}>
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
              <button key={option} type="button" className={getLanguage() === option ? "active" : ""} aria-pressed={getLanguage() === option} onClick={() => setLanguage(option)}>{option === "en" ? "English" : "Français"}</button>
            ))}
          </div>
        </div>
        <details className="map-legend">
          <summary>{t("toolbar.layers")}</summary>
          <div className="map-layer-options">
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
            <Switch label={t("toolbar.airspace")} hint={airspace ? t(`toolbar.airspace.${overlay.airspace ?? "loading"}` as "toolbar.airspace.ok") : t("toolbar.airspaceHint")} checked={airspace} onChange={setAirspaceEnabled} />
            <Switch label={t("toolbar.surface")} hint={surface ? t(`toolbar.surface.${overlay.surface ?? "loading"}` as "toolbar.surface.ok") : t("toolbar.surfaceHint")} checked={surface} onChange={setSurfaceEnabled} />
            <Switch label={t("toolbar.density")} hint={t("toolbar.densityHint")} checked={density} onChange={setDensityEnabled} />
            <Switch label={t("toolbar.radar")} hint={radar.enabled ? (radar.frameTime ? t("toolbar.radarFrame", { time: new Date(radar.frameTime * 1000).toISOString().slice(11, 16) }) : t("toolbar.radarNone")) : t("toolbar.radarHint")} checked={radar.enabled} onChange={setRadarEnabled} />
          </div>
        </details>
        <Switch label={t("toolbar.labels")} hint={t("toolbar.labelsHint")} checked={labelsEnabled} onChange={onLabelsChange} />
        {onTrailsChange && <Switch label={t("toolbar.trails")} hint={t("toolbar.trailsHint")} checked={trailsEnabled} onChange={onTrailsChange} />}
        <Switch label={t("toolbar.favOnly")} hint={favoriteCount ? t("toolbar.favSaved", { count: favoriteCount }) : t("toolbar.favNone")} checked={favoritesOnly} onChange={onFavoritesOnlyChange} />
        <Switch label={t("toolbar.airportMarkers")} hint={t("toolbar.airportMarkersHint")} checked={airportsEnabled} onChange={onAirportsChange} />
        <details className="map-legend">
          <summary>{t("toolbar.legend")}</summary>
          <p>{t("toolbar.legendBody")}</p>
        </details>
      </Popover>
    </div>
  );
}
