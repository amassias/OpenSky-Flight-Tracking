import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { MapMouseEvent } from "maplibre-gl";
import { AnimatePresence, motion } from "motion/react";
import { X } from "../../../shared/components/icons";
import { useT } from "../../../shared/i18n";
import { LEAVE, POPOVER_SPRING } from "../../../shared/springs";
import { LAYERS } from "../../map/mapLayers";
import { useMapHandle } from "../../map/mapHandle";
import { AREA_LAYERS, STATION_MAX_AGE_SECONDS, belongsTo, type WeatherAdvisory, type WeatherStation, type WeatherVolcano } from "../weatherData";
import { useWeatherEnabled } from "../weatherState";
import { WeatherLayers } from "./WeatherLayers";

type Selection = { kind: "areas"; areas: WeatherAdvisory[] } | { kind: "station"; station: WeatherStation } | { kind: "volcano"; volcano: WeatherVolcano };

const utc = (seconds: number) => new Date(seconds * 1000).toISOString().slice(11, 16);
const flightLevel = (feet: number) => `FL${String(Math.round(feet / 100)).padStart(3, "0")}`;

function AreaCard({ area }: { area: WeatherAdvisory }) {
  const t = useT();
  const base = area.base_label ?? (area.base_ft != null ? flightLevel(area.base_ft) : null);
  const top = area.top_ft != null ? flightLevel(area.top_ft) : null;
  return (
    <article>
      <h3>{t(`weather.hazard.${area.hazard}`)}{area.qualifier && <small> {area.qualifier}</small>}</h3>
      <p>{[area.kind.toUpperCase(), area.region, [base, top].filter(Boolean).join(" – ") || null].filter(Boolean).join(", ")}</p>
      <p>{t("weather.advisory.valid", { from: utc(area.valid_from), to: utc(area.valid_to) })}</p>
      {area.raw && <details><summary>{t("weather.advisory.raw")}</summary><pre>{area.raw}</pre></details>}
    </article>
  );
}

function StationCard({ station }: { station: WeatherStation }) {
  const t = useT();
  const wind = station.wind_kt == null ? null : station.wind_kt === 0 ? t("weather.calm") : `${station.wind_dir != null ? `${String(station.wind_dir).padStart(3, "0")}° ` : ""}${station.wind_kt} kt${station.gust_kt ? ` (${station.gust_kt})` : ""}`;
  const facts = [
    [t("dock.wind"), wind],
    [t("dock.temperature"), station.temperature_c == null ? null : `${Math.round(station.temperature_c)} °C`],
    [t("dock.visibility"), station.visibility_sm == null ? null : `${station.visibility_sm} sm`],
    [t("dock.ceiling"), station.ceiling_ft == null ? null : `${station.ceiling_ft.toLocaleString("en-US")} ft`],
    ["QNH", station.qnh_hpa == null ? null : `${Math.round(station.qnh_hpa)} hPa`],
    [t("dock.conditions"), station.weather],
  ].filter(([, value]) => value);
  return (
    <article>
      <h3>{station.icao} {station.category && <span className={`flight-category category-${station.category.toLowerCase()}`}>{station.category}</span>}</h3>
      <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <p>{t("weather.time.observed", { time: utc(station.observed_at) })}</p>
    </article>
  );
}

/** The weather drawn on the map, and a card for the area, station or volcano that was clicked. */
export function WeatherOverlay() {
  const t = useT();
  const { map } = useMapHandle();
  const [clicked, setSelection] = useState<Selection | null>(null);
  const enabled = useWeatherEnabled();
  // The card goes with its layer.
  const selection = clicked && (clicked.kind === "station" ? enabled("airportWeather") : clicked.kind === "volcano" ? enabled("volcanic")
    : clicked.areas.some((area) => AREA_LAYERS.some((id) => enabled(id) && belongsTo(id, area)))) ? clicked : null;
  useEffect(() => {
    if (!selection) {
      if (clicked) setSelection(null);
      return;
    }
    const expiresAt = selection.kind === "station" ? selection.station.observed_at + STATION_MAX_AGE_SECONDS
      : selection.kind === "areas" ? Math.min(...selection.areas.map((area) => area.valid_to)) : null;
    if (expiresAt == null) return;
    const timer = window.setTimeout(() => setSelection(null), Math.max(0, expiresAt * 1000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [clicked, selection]);
  const ignoreClick = useCallback((event: MapMouseEvent) => {
    if (event.originalEvent.target instanceof Element && event.originalEvent.target.closest(".maplibregl-marker")) return true;
    return Boolean(map.getLayer(LAYERS.aircraft)) && map.queryRenderedFeatures(event.point, { layers: [LAYERS.aircraft] }).length > 0;
  }, [map]);
  const selectAreas = useCallback((areas: WeatherAdvisory[]) => setSelection(areas.length ? { kind: "areas", areas } : null), []);
  const selectStation = useCallback((station: WeatherStation) => setSelection({ kind: "station", station }), []);
  const selectVolcano = useCallback((volcano: WeatherVolcano) => setSelection({ kind: "volcano", volcano }), []);
  const surface = map.getContainer().closest(".map-surface");
  return (
    <>
      <WeatherLayers onSelectAdvisories={selectAreas} onSelectStation={selectStation} onSelectVolcano={selectVolcano} ignoreClick={ignoreClick} />
      {surface && createPortal(
        <AnimatePresence>
          {selection && <motion.aside className="weather-card" role="status" initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: LEAVE }} transition={POPOVER_SPRING}>
            <button type="button" className="icon-button" onClick={() => setSelection(null)} aria-label={t("toolbar.close", { name: t("dock.weather") })}><X size={14} /></button>
            {selection.kind === "areas" && selection.areas.map((area) => <AreaCard key={area.id} area={area} />)}
            {selection.kind === "station" && <StationCard station={selection.station} />}
            {selection.kind === "volcano" && <article><h3>{selection.volcano.name}</h3><p>{selection.volcano.country}, {t(`weather.volcano.${selection.volcano.activity}`)}</p><a href={selection.volcano.url} target="_blank" rel="noreferrer">Smithsonian GVP</a></article>}
          </motion.aside>}
        </AnimatePresence>, surface)}
    </>
  );
}
