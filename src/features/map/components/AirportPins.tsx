import { useEffect, useMemo, useState } from "react";
import { translate } from "../../../shared/i18n";
import type { Airport } from "../../../shared/types";
import { AIRPORT_PIN_METRICS, airportGlyph } from "../airportGlyph";
import { airportPinSize, visibleAirports } from "../airportMap";
import { escapeHtml } from "../escapeHtml";
import { fromGlZoom, mercatorPixel } from "../mapCamera";
import { useMapHandle } from "../mapHandle";
import { useDomMarker } from "../useDomMarker";
import { useMarkerTooltip } from "../useMarkerTooltip";

/** Length of the pin's exit transition in styles.css. */
const LEAVE_MS = 200;
/** Shared-scale zoom from which pins carry their code. */
const CODES_FROM_ZOOM = 8.5;

interface AirportPinsProps {
  airports: Airport[];
  activeIcao: string | null;
  onSelect: (airport: Airport) => void;
}

/** Control-tower pins, sized by airport class, thinning out as the view widens. */
export function AirportPins({ airports, activeIcao, onSelect }: AirportPinsProps) {
  const { map } = useMapHandle();
  const [viewport, setViewport] = useState(() => ({ zoom: fromGlZoom(map.getZoom()), bounds: map.getBounds() }));
  useEffect(() => {
    const update = () => setViewport({ zoom: fromGlZoom(map.getZoom()), bounds: map.getBounds() });
    // Thin the pins out during the gesture too, a tenth of a zoom level at a time.
    let last = map.getZoom();
    const zooming = () => { if (Math.abs(map.getZoom() - last) >= 0.1) { last = map.getZoom(); update(); } };
    map.on("moveend", update);
    map.on("zoom", zooming);
    return () => { map.off("moveend", update); map.off("zoom", zooming); };
  }, [map]);

  const shown = useMemo(() => {
    const south = viewport.bounds.getSouth();
    const north = viewport.bounds.getNorth();
    const west = viewport.bounds.getWest();
    const east = viewport.bounds.getEast();
    // A tenth of the view around it, so pins are there before they scroll in.
    const latPadding = (north - south) * 0.1;
    const lngPadding = (east - west) * 0.1;
    const inView = airports.filter((airport) => airport.latitude != null && airport.longitude != null
      && airport.latitude >= south - latPadding && airport.latitude <= north + latPadding
      && [airport.longitude, airport.longitude + 360, airport.longitude - 360].some((value) => value >= west - lngPadding && value <= east + lngPadding));
    return visibleAirports(inView, viewport.zoom, (airport) => mercatorPixel(airport.latitude!, airport.longitude!, viewport.zoom), new Set(activeIcao ? [activeIcao] : []));
  }, [airports, activeIcao, viewport]);

  // A pin that drops out stays mounted for the time it takes to fade. It is
  // moved to `leaving` during render: after an effect it would already be gone.
  const [previous, setPrevious] = useState(shown);
  const [leaving, setLeaving] = useState<Airport[]>([]);
  if (previous !== shown) {
    const now = new Set(shown.map(airport => airport.icao));
    const gone = previous.filter(airport => !now.has(airport.icao));
    const goneIds = new Set(gone.map(airport => airport.icao));
    setPrevious(shown);
    if (gone.length || leaving.length) setLeaving([...leaving.filter(airport => !now.has(airport.icao) && !goneIds.has(airport.icao)), ...gone]);
  }
  useEffect(() => {
    if (!leaving.length) return;
    const timer = setTimeout(() => setLeaving([]), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  const shownIds = new Set(shown.map(airport => airport.icao));
  return <>{[...shown, ...leaving.filter(airport => !shownIds.has(airport.icao))].map(airport => (
    <AirportPin key={airport.icao} airport={airport} active={airport.icao === activeIcao} leaving={!shownIds.has(airport.icao)}
      coded={viewport.zoom >= CODES_FROM_ZOOM} onSelect={onSelect} />
  ))}</>;
}

function AirportPin({ airport, active, leaving, coded, onSelect }: { airport: Airport; active: boolean; leaving: boolean; coded: boolean; onSelect: (airport: Airport) => void }) {
  const handle = useMapHandle();
  const size = airportPinSize(airport);
  const [width, height] = AIRPORT_PIN_METRICS[size].sizePx;
  const code = active || (coded && size !== "small") ? airport.iata || airport.icao : null;
  const html = useMemo(() => `<span style="position:absolute;bottom:0;left:${(30 - width) / 2}px;width:${width}px;height:${height}px" class="airport-pin airport-pin-${size}${active ? " active" : ""}">${airportGlyph({ size, active })}${code ? `<b>${escapeHtml(code)}</b>` : ""}</span>`, [size, active, code, width, height]);
  const events = useMemo(() => ({ click: () => onSelect(airport) }), [airport, onSelect]);
  const { elementRef } = useDomMarker({ handle, position: [airport.latitude!, airport.longitude!], className: `airport-pin-wrap${leaving ? " leaving" : ""}`, html, size: 30, height: 30, anchor: "bottom",
    title: translate("map.airport", { airport: airport.name }), zIndex: active ? 90 : 40 - Math.round(height / 2), events });
  useMarkerTooltip(`<strong>${escapeHtml(airport.name)}</strong><span>${escapeHtml(airport.iata ? `${airport.iata} / ${airport.icao}` : airport.icao)}</span>`, elementRef, handle);
  return null;
}
