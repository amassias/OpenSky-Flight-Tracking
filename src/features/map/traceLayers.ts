import type { LayerSpecification } from "maplibre-gl";
import type { TrackPoint } from "../../shared/types";
import { LAYERS } from "./mapLayers";

const ROUND_LINE = { "line-cap": "round", "line-join": "round" } as const;
export const TRACE_LAYERS: LayerSpecification[] = [
  { id: LAYERS.traceHalo, type: "line", source: "trace", filter: ["==", ["get", "kind"], "halo"], layout: ROUND_LINE,
    paint: { "line-color": ["get", "color"], "line-width": 3.2, "line-opacity": ["get", "opacity"] } },
  { id: LAYERS.traceLine, type: "line", source: "trace", filter: ["==", ["get", "kind"], "line"], layout: ROUND_LINE,
    paint: { "line-color": ["get", "color"], "line-width": 1.65, "line-opacity": ["get", "opacity"] } },
  // The stretch from the end of the trace to the estimated position is dashed: it is not a recorded fix.
  { id: LAYERS.traceHead, type: "line", source: "trace", filter: ["==", ["get", "kind"], "head"], layout: { "line-join": "round" },
    paint: { "line-color": ["get", "color"], "line-width": 1.25, "line-opacity": ["get", "opacity"], "line-dasharray": [2, 2.5] } },
  { id: LAYERS.traceFixes, type: "circle", source: "trace", filter: ["==", ["get", "kind"], "fix"],
    paint: { "circle-color": "#8835ec", "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 1.3, 10, 2.2],
      "circle-stroke-width": 0.45, "circle-stroke-color": "#eee5ff", "circle-opacity": 0.95 } },
];

/** Sample from the newest recorded fix, excluding the moving, interpolated reveal tip. */
export function recordedFixes(path: TrackPoint[], fraction: number): GeoJSON.Feature<GeoJSON.MultiPoint> | null {
  if (path.length < 2 || fraction <= 0) return null;
  const last = Math.floor((path.length - 1) * fraction);
  const step = Math.ceil(path.length / 256);
  const coordinates: GeoJSON.Position[] = [];
  for (let i = last; i >= 0; i -= step) coordinates.push([path[i][2], path[i][1]]);
  return { type: "Feature", properties: { kind: "fix" }, geometry: { type: "MultiPoint", coordinates: coordinates.reverse() } };
}
