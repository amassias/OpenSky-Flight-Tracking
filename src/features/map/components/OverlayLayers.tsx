import { useEffect } from "react";
import type { Map as GlMap, LayerSpecification, SourceSpecification } from "maplibre-gl";
import { addLayerInOrder, LAYERS } from "../mapLayers";
import { useMapHandle } from "../mapHandle";
import {
  CLOUD_REFRESH_MS, METEOSAT_CAPABILITIES_URL, METEOSAT_MAX_AGE_SECONDS, RELIEF_TILES, SATELLITE_MAX_ZOOM, SATELLITE_MIN_TILE_BYTES, SATELLITE_TILES, satelliteProbeUrl, WORLD_CLOUD_TILES,
  findSatelliteDate, latestMeteosatTime, meteosatTiles, setOverlayInfo, useBasemap, useCloudsEnabled, useReliefEnabled,
} from "../overlays";

function removeLayer(map: GlMap, id: string) {
  try {
    if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(id)) map.removeSource(id);
  } catch { /* the map was removed first */ }
}

function putLayer(map: GlMap, id: string, source: SourceSpecification, layer: Omit<LayerSpecification, "id" | "source">) {
  removeLayer(map, id);
  map.addSource(id, source);
  addLayerInOrder(map, { ...layer, id, source: id } as LayerSpecification);
}

const satelliteAttribution = (date: string) => `<a href="https://www.earthdata.nasa.gov/gibs">NASA GIBS · ${date}</a>`;
const RELIEF_ATTRIBUTION = '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain © Mapzen, USGS, SRTM and others</a>';
const WORLD_CLOUD_ATTRIBUTION = '<a href="https://view.eumetsat.int/">Satellite © EUMETSAT</a>';
const METEOSAT_ATTRIBUTION = '<a href="https://view.eumetsat.int/">Meteosat © EUMETSAT</a>';

/** Optional satellite backdrop, relief shading and infrared clouds, drawn under the traffic. */
export function OverlayLayers() {
  const { map } = useMapHandle();
  const basemap = useBasemap();
  const relief = useReliefEnabled();
  const clouds = useCloudsEnabled();

  useEffect(() => {
    if (basemap !== "satellite") { setOverlayInfo({ satelliteDate: undefined }); return; }
    let cancelled = false;
    setOverlayInfo({ satelliteDate: undefined });
    void findSatelliteDate(Date.now() / 1000, async (date) => { const response = await fetch(satelliteProbeUrl(date)); return response.ok && (await response.blob()).size > SATELLITE_MIN_TILE_BYTES; }).then((date) => {
      if (cancelled) return;
      setOverlayInfo({ satelliteDate: date });
      if (date) putLayer(map, LAYERS.satellite, { type: "raster", tiles: [SATELLITE_TILES(date)], tileSize: 256, maxzoom: SATELLITE_MAX_ZOOM, attribution: satelliteAttribution(date) }, { type: "raster", paint: { "raster-fade-duration": 0 } });
    });
    return () => { cancelled = true; removeLayer(map, LAYERS.satellite); setOverlayInfo({ satelliteDate: undefined }); };
  }, [map, basemap]);

  useEffect(() => {
    if (!relief) return;
    putLayer(map, LAYERS.relief, { type: "raster-dem", tiles: [RELIEF_TILES], tileSize: 256, maxzoom: 12, encoding: "terrarium", attribution: RELIEF_ATTRIBUTION },
      { type: "hillshade", paint: { "hillshade-exaggeration": 0.3, "hillshade-shadow-color": "#2a2a2a", "hillshade-highlight-color": "#ffffff", "hillshade-accent-color": "#5a5a5a" } });
    return () => removeLayer(map, LAYERS.relief);
  }, [map, relief]);

  useEffect(() => {
    if (!clouds) { setOverlayInfo({ meteosatTime: undefined }); return; }
    let cancelled = false;
    let timer: number | undefined;
    let expiry: number | undefined;
    const paint = { "raster-opacity": 0.5, "raster-contrast": 0.25, "raster-fade-duration": 0 };

    // The world mosaic is always there; Meteosat adds a fresher image where it can be had.
    putLayer(map, LAYERS.cloudsWorld, { type: "raster", tiles: [WORLD_CLOUD_TILES], tileSize: 256, maxzoom: 6, attribution: WORLD_CLOUD_ATTRIBUTION }, { type: "raster", paint });

    const refresh = async () => {
      try {
        const response = await fetch(METEOSAT_CAPABILITIES_URL);
        if (!response.ok) throw new Error(String(response.status));
        const time = latestMeteosatTime(await response.text(), Date.now() / 1000);
        if (cancelled) return;
        window.clearTimeout(expiry);
        if (time) {
          putLayer(map, LAYERS.clouds, { type: "raster", tiles: [meteosatTiles(time)], tileSize: 256, maxzoom: 7, attribution: METEOSAT_ATTRIBUTION }, { type: "raster", paint });
          expiry = window.setTimeout(() => {
            removeLayer(map, LAYERS.clouds);
            setOverlayInfo({ meteosatTime: null });
          }, Date.parse(time) + METEOSAT_MAX_AGE_SECONDS * 1000 - Date.now());
        } else {
          removeLayer(map, LAYERS.clouds);
        }
        setOverlayInfo({ meteosatTime: time });
      } catch {
        // The current image is still removed by its expiry timer.
      }
      if (!cancelled) timer = window.setTimeout(refresh, CLOUD_REFRESH_MS);
    };
    void refresh();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      removeLayer(map, LAYERS.cloudsWorld);
      removeLayer(map, LAYERS.clouds);
      setOverlayInfo({ meteosatTime: undefined });
    };
  }, [map, clouds]);

  return null;
}
