import { useEffect, useState } from "react";
import type { LayerSpecification } from "maplibre-gl";
import type { Airport } from "../../../shared/types";
import { LAYERS, useGeoJsonLayers } from "../mapLayers";
import { useMapHandle } from "../mapHandle";
import { setOverlayInfo } from "../overlays";
import { SURFACE_ATTRIBUTION, SURFACE_MIN_ZOOM, fetchSurface } from "../airportSurface";

const SOURCE = "surface";
const LAYER_SPECS: LayerSpecification[] = [
  { id: LAYERS.surfaceApron, type: "fill", source: SOURCE, filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#8a93a0", "fill-opacity": 0.22 } },
  { id: LAYERS.surfaceTaxiway, type: "line", source: SOURCE, filter: ["==", ["get", "kind"], "taxiway"], paint: { "line-color": "#e0a030", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 3] }, layout: { "line-cap": "round" } },
  { id: LAYERS.surfaceRunway, type: "line", source: SOURCE, filter: ["==", ["get", "kind"], "runway"], paint: { "line-color": "#f2f2f2", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 2, 16, 9], "line-opacity": 0.9 }, layout: { "line-cap": "butt" } },
];
const cache = new Map<string, GeoJSON.FeatureCollection>();

/** Runways, taxiways and aprons of the open airport, from OpenStreetMap, once the map is zoomed in. */
export function SurfaceLayer({ airport }: { airport: Pick<Airport, "icao" | "latitude" | "longitude"> | null }) {
  const handle = useMapHandle();
  const { map } = handle;
  const [data, setData] = useState<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });
  useGeoJsonLayers(handle, SOURCE, LAYER_SPECS, data, SURFACE_ATTRIBUTION);

  useEffect(() => {
    if (!airport || airport.latitude == null || airport.longitude == null) { setData({ type: "FeatureCollection", features: [] }); setOverlayInfo({ surface: "no-airport" }); return; }
    const { icao, latitude, longitude } = airport;
    let cancelled = false;
    const controller = new AbortController();
    const load = async () => {
      if (map.getZoom() < SURFACE_MIN_ZOOM) { setOverlayInfo({ surface: "zoom" }); return; }
      const known = cache.get(icao);
      if (known) { setData(known); setOverlayInfo({ surface: known.features.length ? "ok" : "empty" }); return; }
      setOverlayInfo({ surface: "loading" });
      const result = await fetchSurface(latitude, longitude, fetch, controller.signal);
      if (cancelled) return;
      if (!result) { setOverlayInfo({ surface: "error" }); return; }
      cache.set(icao, result);
      setData(result);
      setOverlayInfo({ surface: result.features.length ? "ok" : "empty" });
    };
    void load();
    map.on("zoomend", load);
    return () => { cancelled = true; controller.abort(); map.off("zoomend", load); setOverlayInfo({ surface: undefined }); };
  }, [map, airport]);
  return null;
}
