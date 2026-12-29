import { setBasemap, setDensityEnabled, setReliefEnabled, setSurfaceEnabled, setTiltEnabled, useBasemap, useDensityEnabled, useOverlayInfo, useReliefEnabled, useSurfaceEnabled, useTiltEnabled } from "../overlays";
import { getLanguage, setLanguage, useT } from "../../../shared/i18n";
import { setUnits, useUnits } from "../../../shared/units";
import { ChevronDown } from "../../../shared/components/icons";
import { Segmented } from "../../../shared/components/Segmented";
import { Switch } from "../../../shared/components/Switch";

interface Toggle { value: boolean; onChange: (value: boolean) => void }
interface SettingsPanelProps { labels: Toggle; trails: Toggle; airports: Toggle; favoritesOnly: Toggle; favoriteCount: number }

/** Base map, units, language, and what is drawn on the map besides the weather. */
export function SettingsPanel({ labels, trails, airports, favoritesOnly, favoriteCount }: SettingsPanelProps) {
  const t = useT();
  const units = useUnits();
  const basemap = useBasemap();
  const relief = useReliefEnabled();
  const density = useDensityEnabled();
  const surface = useSurfaceEnabled();
  const tilt = useTiltEnabled();
  const { satelliteDate, surface: surfaceState } = useOverlayInfo();
  return (
    <>
      <div className="basemap-choice" role="group" aria-label={t("toolbar.basemap")}>
        {(["street", "satellite"] as const).map((style) => (
          <button key={style} type="button" aria-pressed={basemap === style} onClick={() => setBasemap(style)}>
            <img src={`/map/${style}.webp`} width={144} height={80} alt="" loading="lazy" />
            <span>{t(style === "street" ? "toolbar.basemapStreet" : "toolbar.basemapSatellite")}</span>
          </button>
        ))}
      </div>
      {basemap === "satellite" && <small className="popover-hint">{satelliteDate === undefined ? t("toolbar.satelliteLoading") : satelliteDate ? t("toolbar.satelliteDate", { date: satelliteDate }) : t("toolbar.satelliteNone")}</small>}
      <section className="settings-options" aria-label={t("dock.shown")}>
        <Switch label={t("toolbar.labels")} checked={labels.value} onChange={labels.onChange} />
        <Switch label={t("toolbar.trails")} checked={trails.value} onChange={trails.onChange} />
        <Switch label={t("toolbar.airportMarkers")} checked={airports.value} onChange={airports.onChange} />
        {airports.value && (favoriteCount > 0 || favoritesOnly.value) && <Switch label={t("toolbar.favOnly")} hint={favoriteCount ? undefined : t("toolbar.favNone")} checked={favoritesOnly.value} onChange={favoritesOnly.onChange} />}
      </section>
      <Segmented label={t("toolbar.units")} value={units} onChange={setUnits} options={[{ value: "aviation", label: "ft, kt" }, { value: "metric", label: "m, km/h" }]} />
      <Segmented label={t("toolbar.language")} value={getLanguage()} onChange={setLanguage} options={[{ value: "en", label: t("toolbar.languageEnglish") }, { value: "fr", label: t("toolbar.languageFrench") }]} />
      <details className="panel-section">
        <summary><span>{t("dock.more")}</span><ChevronDown size={14} className="panel-section-chevron" aria-hidden="true" /></summary>
        <div className="panel-section-body dock-more">
          <Switch label={t("toolbar.surface")} hint={surface ? t(`toolbar.surface.${surfaceState ?? "loading"}` as "toolbar.surface.ok") : undefined} checked={surface} onChange={setSurfaceEnabled} />
          <Switch label={t("toolbar.density")} checked={density} onChange={setDensityEnabled} />
          <Switch label={t("toolbar.relief")} checked={relief} onChange={setReliefEnabled} />
          <Switch label={t("toolbar.tilt")} hint={t("toolbar.tiltHint")} checked={tilt} onChange={setTiltEnabled} />
        </div>
      </details>
    </>
  );
}
