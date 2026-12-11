import { useMemo } from "react";
import type { LayerSpecification } from "maplibre-gl";
import type { Flight } from "../../../shared/types";
import { LAYERS, useGeoJsonLayers } from "../mapLayers";
import { useMapHandle } from "../mapHandle";

const SOURCE = "density";

const LAYER: LayerSpecification = {
  id: LAYERS.density,
  type: "heatmap",
  source: SOURCE,
  paint: {
    "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 3, 12, 8, 28, 12, 44],
    "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 10, 1.4],
    "heatmap-opacity": 0.7,
    "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"],
      0, "rgba(0,0,0,0)", 0.15, "rgba(33,102,172,0.45)", 0.4, "rgba(103,169,207,0.6)", 0.6, "rgba(253,219,80,0.75)", 0.85, "rgba(239,100,40,0.85)", 1, "rgba(178,24,43,0.95)"],
  },
};

/** Where the aircraft currently in view are concentrated. A snapshot of this view, not a history. */
export function DensityLayer({ aircraft }: { aircraft: readonly Flight[] }) {
  const handle = useMapHandle();
  const data = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: aircraft.flatMap((item) => item.latitude != null && item.longitude != null && !item.on_ground
      ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: [item.longitude, item.latitude] } }]
      : []),
  }), [aircraft]);
  useGeoJsonLayers(handle, SOURCE, [LAYER], data);
  return null;
}
