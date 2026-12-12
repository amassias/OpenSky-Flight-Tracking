import { useEffect } from "react";
import { useMapHandle } from "../mapHandle";
import { RELIEF_TILES, TILT_EXAGGERATION, TILT_PITCH } from "../overlays";

const SOURCE = "tilt-dem";
const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** A tilted view over real terrain. Mounted only while switched on: terrain costs GPU time on phones. */
export function TiltView() {
  const { map } = useMapHandle();
  useEffect(() => {
    const duration = prefersReducedMotion() ? 0 : 700;
    if (!map.getSource(SOURCE)) map.addSource(SOURCE, { type: "raster-dem", tiles: [RELIEF_TILES], tileSize: 256, maxzoom: 12, encoding: "terrarium", attribution: "Terrain © Mapzen, USGS, SRTM and others" });
    map.setTerrain({ source: SOURCE, exaggeration: TILT_EXAGGERATION });
    map.easeTo({ pitch: TILT_PITCH, duration });
    return () => {
      try {
        map.setTerrain(null);
        map.easeTo({ pitch: 0, duration });
        // Removing the source mid-animation upsets the renderer; wait for the camera to settle.
        map.once("idle", () => { try { if (map.getSource(SOURCE)) map.removeSource(SOURCE); } catch { /* map removed */ } });
      } catch { /* the map was removed first */ }
    };
  }, [map]);
  return null;
}
