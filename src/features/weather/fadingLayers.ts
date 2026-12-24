import type { GeoJSONSource, LayerSpecification, Map as GlMap, MapSourceDataEvent, SourceSpecification } from "maplibre-gl";
import { addLayerInOrder } from "../map/mapLayers";

export const FADE_MS = 300;
/** A new image replaces the last one once its tiles are in, or after this long. */
const REPLACE_TIMEOUT_MS = 4000;

type Drawn = Extract<LayerSpecification, { type: "raster" | "fill" | "line" | "circle" | "symbol" }>;
/** A layer to draw, with the share of the user's opacity it takes (a fill is lighter than its outline). */
export type FadingLayer = { [T in Drawn["type"]]: Omit<Extract<Drawn, { type: T }>, "source"> & { strength?: number } }[Drawn["type"]];

const OPACITY: Record<Drawn["type"], string[]> = {
  raster: ["raster-opacity"], fill: ["fill-opacity"], line: ["line-opacity"], circle: ["circle-opacity", "circle-stroke-opacity"], symbol: ["icon-opacity"],
};

export interface FadingLayers {
  layerIds: string[];
  setOpacity(opacity: number): void;
  setData(data: GeoJSON.FeatureCollection): void;
  /** Runs once the source has loaded, or after a few seconds. */
  whenLoaded(callback: () => void): void;
  /** Fades out, then removes the layers and their source. */
  remove(): void;
  /** Removes at once, for a map that is going away. */
  destroy(): void;
}

let copies = 0;

/** One source and its layers, faded in now and faded out on removal. Layer ids must be listed in LAYERS. */
export function addFadingLayers(map: GlMap, source: SourceSpecification, layers: readonly FadingLayer[], opacity: number, animate: boolean): FadingLayers {
  const copy = `~${copies += 1}`;
  const sourceId = `${layers[0].id}${copy}`;
  const duration = animate ? FADE_MS : 0;
  const drawn = layers.map((layer) => ({ id: `${layer.id}${copy}`, strength: layer.strength ?? 1, properties: OPACITY[layer.type] }));
  let removed = false;
  let removal: number | undefined;
  let target = opacity;
  let shown = !animate;
  const cancels: (() => void)[] = [];

  map.addSource(sourceId, source);
  layers.forEach(({ strength, ...layer }, index) => {
    const start = Object.fromEntries(OPACITY[layer.type].flatMap((name) => [[name, animate ? 0 : opacity * (strength ?? 1)], [`${name}-transition`, { duration, delay: 0 }]]));
    addLayerInOrder(map, { ...layer, id: drawn[index].id, source: sourceId, paint: { ...layer.paint, ...start } } as LayerSpecification);
  });

  const apply = (value: number) => {
    for (const layer of drawn) if (map.getLayer(layer.id)) for (const name of layer.properties) map.setPaintProperty(layer.id, name as "raster-opacity", value * layer.strength);
  };
  const destroy = () => {
    removed = true;
    window.clearTimeout(removal);
    cancels.splice(0).forEach((cancel) => cancel());
    try {
      for (const { id } of drawn) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    } catch { /* the map was removed first */ }
  };
  if (animate) {
    // The layer must have been drawn once at zero for the change to be a transition.
    const show = () => { shown = true; if (!removed) apply(target); };
    map.once("render", show);
    cancels.push(() => { map.off("render", show); });
  }

  return {
    layerIds: drawn.map((layer) => layer.id),
    setOpacity(next) { target = next; if (shown && !removed) apply(next); },
    setData(data) { if (!removed) (map.getSource(sourceId) as GeoJSONSource | undefined)?.setData(data); },
    whenLoaded(callback) {
      const finish = () => { map.off("sourcedata", check); window.clearTimeout(timeout); callback(); };
      const check = (event: MapSourceDataEvent) => { if (event.sourceId === sourceId && event.tile && map.isSourceLoaded(sourceId)) finish(); };
      // A painted image is ready at once and loads no tile.
      const timeout = window.setTimeout(finish, (source.type as string) === "canvas" ? duration : REPLACE_TIMEOUT_MS);
      map.on("sourcedata", check);
      cancels.push(() => { map.off("sourcedata", check); window.clearTimeout(timeout); });
    },
    remove() {
      if (removed) return;
      if (!animate) { destroy(); return; }
      removed = true;
      cancels.splice(0).forEach((cancel) => cancel());
      try { apply(0); } catch { /* the map was removed first */ }
      removal = window.setTimeout(destroy, FADE_MS + 20);
    },
    destroy,
  };
}
