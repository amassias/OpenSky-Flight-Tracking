import { useEffect, useState } from "react";
import type { LayerSpecification } from "maplibre-gl";
import type { Airport } from "../../../shared/types";
import { LAYERS, addLayerInOrder, useGeoJsonLayers } from "../mapLayers";
import { useMapHandle } from "../mapHandle";
import { setOverlayInfo } from "../overlays";
import { SURFACE_ATTRIBUTION, SURFACE_TILES_SOURCE, SURFACE_TILES_URL, RUNWAY_MIN_ZOOM, SURFACE_MIN_ZOOM, fetchRunways, fetchSurface, surfaceTileLayers } from "../airportSurface";

const SOURCE = "surface";
const LAYER_SPECS: LayerSpecification[] = [
  { id: LAYERS.surfaceApron, type: "fill", source: SOURCE, filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#8a93a0", "fill-opacity": 0.22 } },
  { id: LAYERS.surfaceTaxiway, type: "line", source: SOURCE, filter: ["==", ["get", "kind"], "taxiway"], paint: { "line-color": "#e0a030", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 3] }, layout: { "line-cap": "round" } },
  { id: LAYERS.surfaceRunway, type: "line", source: SOURCE, filter: ["==", ["get", "kind"], "runway"], paint: { "line-color": "#2563eb", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2, 12, 3, 16, 10], "line-opacity": 0.9 }, layout: { "line-cap": "butt" } },
];
const cache = new Map<string, GeoJSON.FeatureCollection>();

/** Runways, taxiways and aprons of the open airport, from OpenStreetMap, once the map is zoomed in. */
export function SurfaceLayer({ airport }: { airport: Pick<Airport, "icao" | "latitude" | "longitude"> | null }) {
  const handle = useMapHandle();
  const { map } = handle;
  const [data, setData] = useState<GeoJSON.FeatureCollection>({ type: "FeatureCollection", features: [] });
  useGeoJsonLayers(handle, SOURCE, LAYER_SPECS, data, SURFACE_ATTRIBUTION);
  const [tilesFailed, setTilesFailed] = useState(false);

  // First choice: vector tiles. When they fail to load, the effect below switches to Overpass by itself.
  useEffect(() => {
    setTilesFailed(false);
    map.addSource(SURFACE_TILES_SOURCE, { type: "vector", url: SURFACE_TILES_URL, attribution: SURFACE_ATTRIBUTION });
    const layers = surfaceTileLayers(SURFACE_TILES_SOURCE);
    for (const layer of layers) addLayerInOrder(map, layer);
    // A failed TileJSON request carries no source id, only the address that failed.
    const onError = (event: { sourceId?: string; error?: { url?: string; message?: string } }) => {
      if (event.sourceId === SURFACE_TILES_SOURCE || `${event.error?.url ?? ""}${event.error?.message ?? ""}`.includes("openfreemap")) setTilesFailed(true);
    };
    const onData = (event: { sourceId?: string; tile?: unknown }) => { if (event.sourceId === SURFACE_TILES_SOURCE && event.tile) setTilesFailed(false); };
    map.on("error", onError);
    map.on("sourcedata", onData);
    return () => {
      map.off("error", onError); map.off("sourcedata", onData);
      try {
        for (const layer of layers) if (map.getLayer(layer.id)) map.removeLayer(layer.id);
        if (map.getSource(SURFACE_TILES_SOURCE)) map.removeSource(SURFACE_TILES_SOURCE);
      } catch { /* the map was removed first */ }
    };
  }, [map]);

  useEffect(() => {
    // With no airport open the tiles still draw every airport in view; only the Overpass fallback needs a point.
    const openAirport = airport && airport.latitude != null && airport.longitude != null ? airport : null;
    const onZoom = () => setOverlayInfo({ surface: map.getZoom() >= SURFACE_MIN_ZOOM ? "ok" : "zoom" });
    if (!openAirport && !tilesFailed) { setData({ type: "FeatureCollection", features: [] }); setOverlayInfo({ surface: map.getZoom() >= SURFACE_MIN_ZOOM ? "ok" : "zoom" }); map.on("zoomend", onZoom); return () => { map.off("zoomend", onZoom); setOverlayInfo({ surface: undefined }); }; }
    const center = map.getCenter();
    const { icao, latitude, longitude } = openAirport
      ? { icao: openAirport.icao, latitude: openAirport.latitude as number, longitude: openAirport.longitude as number }
      : { icao: `@${center.lat.toFixed(2)},${center.lng.toFixed(2)}`, latitude: center.lat, longitude: center.lng };
    let cancelled = false;
    const controller = new AbortController();
    // Bundled runways as soon as the airport is in sight; OpenStreetMap's full layout closer in.
    let runways: Promise<GeoJSON.FeatureCollection | null> | null = null;
    let asked = false;
    const load = async () => {
      const zoom = map.getZoom();
      if (zoom < RUNWAY_MIN_ZOOM) { if (!runways) setOverlayInfo({ surface: "zoom" }); return; }
      const known = cache.get(icao);
      if (known) { setData(known); setOverlayInfo({ surface: "ok" }); return; }
      if (!runways) {
        setOverlayInfo({ surface: "loading" });
        runways = fetchRunways(icao, latitude, longitude, fetch, controller.signal);
        const bundled = await runways;
        if (cancelled || cache.has(icao)) return;
        if (bundled) { setData(bundled); setOverlayInfo({ surface: "runways" }); }
        else if (map.getZoom() < SURFACE_MIN_ZOOM) { setOverlayInfo({ surface: "zoom" }); return; }
      }
      if (map.getZoom() < SURFACE_MIN_ZOOM) return;
      // Tiles draw the taxiways themselves; Overpass is asked only when they cannot be loaded.
      if (!tilesFailed) { setOverlayInfo({ surface: "ok" }); return; }
      if (asked) return;
      asked = true;
      const bundled = await runways;
      const result = await fetchSurface(latitude, longitude, fetch, controller.signal);
      if (cancelled) return;
      if (result?.features.length) {
        cache.set(icao, result);
        setData(result);
        setOverlayInfo({ surface: "ok" });
      } else if (!bundled) {
        asked = false;
        setOverlayInfo({ surface: result ? "empty" : "error" });
      }
    };
    setData({ type: "FeatureCollection", features: [] });
    void load();
    map.on("zoomend", load);
    return () => { cancelled = true; controller.abort(); map.off("zoomend", load); setOverlayInfo({ surface: undefined }); };
  }, [map, airport, tilesFailed]);
  return null;
}
