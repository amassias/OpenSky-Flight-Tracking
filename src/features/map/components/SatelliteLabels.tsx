import { useEffect } from "react";
import type { GeoJSONSource } from "maplibre-gl";
import { useMapHandle } from "../mapHandle";
import { addLayerInOrder, emptyCollection, LAYERS, useOverlayToken } from "../mapLayers";
import { SATELLITE_FADE_END } from "../satellite";
import { useOverlayInfo } from "../overlays";

type City = [name: string, longitude: number, latitude: number, rank: number];
const CITY_ATTRIBUTION = '<a href="https://www.naturalearthdata.com/about/terms-of-use/">Cities by Natural Earth</a>';

function labelImage(name: string): ImageData {
  const scale = 2;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const font = `${13 * scale}px system-ui, sans-serif`;
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(name).width) + 10 * scale;
  canvas.height = 24 * scale;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = "#121416";
  ctx.lineWidth = 3 * scale;
  ctx.lineJoin = "round";
  ctx.fillStyle = "#fff";
  ctx.strokeText(name, canvas.width / 2, canvas.height / 2);
  ctx.fillText(name, canvas.width / 2, canvas.height / 2);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export function SatelliteLabels() {
  const handle = useMapHandle();
  const { map } = handle;
  const active = Boolean(useOverlayInfo().satelliteDate);
  const id = LAYERS.satelliteCities;
  useOverlayToken(handle, id, active);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const images: string[] = [];
    map.addSource(id, { type: "geojson", data: emptyCollection(), attribution: CITY_ATTRIBUTION });
    addLayerInOrder(map, {
      id, source: id, type: "symbol", minzoom: 3, maxzoom: SATELLITE_FADE_END,
      filter: ["<=", ["get", "rank"], ["step", ["zoom"], 2, 5, 5, 7, 10]],
      layout: { "icon-image": ["get", "image"], "symbol-sort-key": ["get", "rank"], "icon-padding": 5 },
    });
    async function load() {
      const response = await fetch("/map/satellite-cities.json", { signal: controller.signal });
      if (!response.ok) return;
      const cities: City[] = await response.json();
      if (controller.signal.aborted) return;
      const features = cities.map(([name, longitude, latitude, rank], index): GeoJSON.Feature<GeoJSON.Point> => {
        const image = `${id}-${index}`;
        map.addImage(image, labelImage(name), { pixelRatio: 2 });
        images.push(image);
        return { type: "Feature", geometry: { type: "Point", coordinates: [longitude, latitude] }, properties: { image, rank } };
      });
      (map.getSource(id) as GeoJSONSource).setData({ type: "FeatureCollection", features });
    }
    void load().catch(() => undefined);
    return () => {
      controller.abort();
      try {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(id)) map.removeSource(id);
        for (const image of images) if (map.hasImage(image)) map.removeImage(image);
      } catch { /* The map may already have been removed. */ }
    };
  }, [active, id, map]);
  return null;
}
