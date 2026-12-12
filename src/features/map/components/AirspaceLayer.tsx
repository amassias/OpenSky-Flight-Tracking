import { useEffect, useState } from "react";
import type { LayerSpecification } from "maplibre-gl";
import { LAYERS, useGeoJsonLayers } from "../mapLayers";
import { useMapHandle } from "../mapHandle";
import { setOverlayInfo } from "../overlays";
import { AIRSPACE_ATTRIBUTION, AIRSPACE_MIN_ZOOM, airspaceRequestUrl, describeAirspace, normalizeAirspace, overlapsUnitedStates, snapBounds } from "../airspace";

const SOURCE = "airspace";
const COLOR = ["match", ["get", "cls"], "B", "#2f7de1", "C", "#c24bd0", "D", "#4aa3ff", "E", "#d29a2f", "MODE_C", "#d9534f", "#8a93a0"] as const;
const LAYER_SPECS: LayerSpecification[] = [
  { id: LAYERS.airspaceFill, type: "fill", source: SOURCE, paint: { "fill-color": COLOR as never, "fill-opacity": 0.07 } },
  { id: LAYERS.airspaceLine, type: "line", source: SOURCE, paint: { "line-color": COLOR as never, "line-width": 1.4, "line-opacity": 0.85 }, layout: { "line-join": "round" } },
];

/** US controlled airspace (FAA) in view, drawn under the traffic once the map is zoomed in far enough. */
export function AirspaceLayer() {
  const handle = useMapHandle();
  const { map, gl } = handle;
  const [data, setData] = useState<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });
  useGeoJsonLayers(handle, SOURCE, LAYER_SPECS, data, AIRSPACE_ATTRIBUTION);

  useEffect(() => {
    let controller: AbortController | undefined;
    let timer: number | undefined;
    let lastKey = "";
    const refresh = async () => {
      const zoom = map.getZoom();
      const view = map.getBounds();
      const bounds = { west: view.getWest(), south: view.getSouth(), east: view.getEast(), north: view.getNorth() };
      if (zoom < AIRSPACE_MIN_ZOOM) { setOverlayInfo({ airspace: "zoom" }); return; }
      if (!overlapsUnitedStates(bounds)) { setOverlayInfo({ airspace: "outside" }); return; }
      const snapped = snapBounds(bounds);
      const url = airspaceRequestUrl(snapped, Math.round(zoom));
      if (url === lastKey) return;
      controller?.abort();
      controller = new AbortController();
      setOverlayInfo({ airspace: "loading" });
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        setData(normalizeAirspace(await response.json()));
        lastKey = url;
        setOverlayInfo({ airspace: "ok" });
      } catch (error) {
        if ((error as Error).name !== "AbortError") setOverlayInfo({ airspace: "error" });
      }
    };
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(() => void refresh(), 500); };
    map.on("moveend", schedule);
    schedule();

    const onClick = (event: { lngLat: { lng: number; lat: number }; features?: Array<{ properties?: Record<string, unknown> }> }) => {
      const features = map.queryRenderedFeatures(map.project([event.lngLat.lng, event.lngLat.lat]), { layers: [LAYERS.airspaceFill] });
      if (!features.length) return;
      const container = document.createElement("div");
      container.className = "airspace-popup";
      for (const feature of features.slice(0, 4)) {
        const { title, detail } = describeAirspace(feature.properties ?? {});
        const row = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = title;
        const small = document.createElement("small");
        small.textContent = detail;
        row.append(strong, document.createElement("br"), small);
        container.append(row);
      }
      new gl.Popup({ closeButton: true, maxWidth: "260px" }).setLngLat(event.lngLat).setDOMContent(container).addTo(map);
    };
    map.on("click", onClick);
    return () => {
      window.clearTimeout(timer);
      controller?.abort();
      map.off("moveend", schedule);
      map.off("click", onClick);
      setOverlayInfo({ airspace: undefined });
    };
  }, [map, gl]);
  return null;
}
