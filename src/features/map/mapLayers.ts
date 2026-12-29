import { useEffect } from "react";
import type { GeoJSONSource, LayerSpecification, Map as GlMap } from "maplibre-gl";
import type { MapHandle } from "./mapHandle";

/** Layer ids, bottom to top: the one stacking order of everything the map draws. */
export const LAYERS = {
  satellite: "satellite", orthophotos: "orthophotos", relief: "relief", cloudsWorld: "clouds-world", clouds: "clouds",
  weatherWind: "weather-wind", weatherPrecipitation: "weather-precipitation", weatherHeavyPrecipitation: "weather-heavy-precipitation", density: "density",
  surfaceApronTiles: "surface-apron-tiles", surfaceTaxiwayTiles: "surface-taxiway-tiles", surfaceApron: "surface-apron", surfaceTaxiway: "surface-taxiway", surfaceRunway: "surface-runway",
  radar: "radar", weatherRadarAustralia: "weather-radar-australia", weatherRadarNorthAmerica: "weather-radar-north-america",
  weatherLightningAmericas: "weather-lightning-americas", weatherLightningAtlantic: "weather-lightning-atlantic",
  weatherAreaFill: "weather-area-fill", weatherAreaLine: "weather-area-line", weatherBarbs: "weather-barbs", weatherStations: "weather-stations", weatherVolcanoes: "weather-volcanoes",
  accuracyFill: "accuracy-fill", accuracyLine: "accuracy-line", trails: "trails",
  traceHalo: "trace-halo", traceLine: "trace-line", traceHead: "trace-head", traceFixes: "trace-fixes",
  projectionHit: "projection-hit", projectionFuture: "projection-future", projectionHeading: "projection-heading",
  satelliteCities: "satellite-cities", aircraft: "aircraft",
} as const;

const LAYER_ORDER: string[] = Object.values(LAYERS);
/** Several copies of a layer (`id~copy`) share its place, so a new image can fade in over the last one. */
const rank = (id: string) => LAYER_ORDER.indexOf(id.split("~")[0]);

/** A layer is inserted below the first layer already drawn that is listed after it. */
export function addLayerInOrder(map: GlMap, layer: LayerSpecification) {
  map.addLayer(layer, map.getLayersOrder().find((id) => rank(id) > rank(layer.id)));
}

export const emptyCollection = (): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features: [] });

/**
 * A GeoJSON source with its layers, kept for as long as the caller is mounted. The data
 * is replaced whenever `data` changes. Layers must be listed in LAYER_ORDER.
 */
export function useGeoJsonLayers(handle: MapHandle, sourceId: string, layers: LayerSpecification[], data: GeoJSON.FeatureCollection, attribution?: string) {
  const { map } = handle;
  useEffect(() => {
    map.addSource(sourceId, { type: "geojson", data: emptyCollection(), ...(attribution ? { attribution } : {}) });
    for (const layer of layers) addLayerInOrder(map, layer);
    return () => {
      try {
        for (const layer of layers) if (map.getLayer(layer.id)) map.removeLayer(layer.id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch { /* the map was removed first */ }
    };
    // The layer specifications are constants of the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, sourceId]);
  useEffect(() => {
    (map.getSource(sourceId) as GeoJSONSource | undefined)?.setData(data);
  }, [map, sourceId, data]);
}

/**
 * Says what the map is drawing on its container (`data-map-overlays`), so the state of
 * layers that live in a canvas can be read by tests and assistive tooling.
 */
export function useOverlayToken(handle: MapHandle, token: string, active: boolean) {
  const { map } = handle;
  useEffect(() => {
    if (!active) return;
    const container = map.getContainer();
    const tokens = (container.dataset.mapOverlays ?? "").split(" ").filter(Boolean);
    container.dataset.mapOverlays = [...new Set([...tokens, token])].join(" ");
    return () => {
      const rest = (container.dataset.mapOverlays ?? "").split(" ").filter((item) => item && item !== token);
      if (rest.length) container.dataset.mapOverlays = rest.join(" ");
      else delete container.dataset.mapOverlays;
    };
  }, [map, token, active]);
}
