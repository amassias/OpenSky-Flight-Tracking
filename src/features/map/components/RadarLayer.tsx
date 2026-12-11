import { useEffect } from "react";
import { addLayerInOrder, LAYERS } from "../mapLayers";
import { useMapHandle } from "../mapHandle";
import { RADAR_INDEX_URL, RADAR_MAX_ZOOM, RADAR_REFRESH_MS, latestRadarFrame, setRadarFrameTime, useRadar } from "../radar";

const SOURCE = "radar";

/** Precipitation radar under the traffic, only while the user has switched it on. */
export function RadarLayer() {
  const { map } = useMapHandle();
  const { enabled } = useRadar();

  useEffect(() => {
    if (!enabled) { setRadarFrameTime(null); return; }
    let cancelled = false;
    let timer: number | undefined;

    const remove = () => {
      try {
        if (map.getLayer(LAYERS.radar)) map.removeLayer(LAYERS.radar);
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
      } catch { /* the map was removed first */ }
    };

    const refresh = async () => {
      try {
        const response = await fetch(RADAR_INDEX_URL);
        if (!response.ok) throw new Error(String(response.status));
        const frame = latestRadarFrame(await response.json(), Date.now() / 1000);
        if (cancelled) return;
        remove();
        if (frame) {
          map.addSource(SOURCE, { type: "raster", tiles: [frame.tiles], tileSize: 256, maxzoom: RADAR_MAX_ZOOM, attribution: '<a href="https://www.rainviewer.com/">Radar © RainViewer</a>' });
          addLayerInOrder(map, { id: LAYERS.radar, type: "raster", source: SOURCE, paint: { "raster-opacity": 0.6, "raster-fade-duration": 0 } });
        }
        setRadarFrameTime(frame?.time ?? null);
      } catch {
        // Keep the last frame on screen with its own time; a failed refresh never invents a newer one.
      }
      if (!cancelled) timer = window.setTimeout(refresh, RADAR_REFRESH_MS);
    };

    void refresh();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      remove();
      setRadarFrameTime(null);
    };
  }, [map, enabled]);

  return null;
}
