import { useEffect, useMemo, useState } from "react";
import type { LayerSpecification } from "maplibre-gl";
import type { Flight } from "../../../shared/types";
import { densityCellDegrees, densityZones } from "../density";
import { LAYERS, useGeoJsonLayers } from "../mapLayers";
import { useMapHandle } from "../mapHandle";

const SOURCE = "density";

const LAYER: LayerSpecification = {
  id: LAYERS.density,
  type: "fill",
  source: SOURCE,
  paint: {
    "fill-color": ["interpolate", ["linear"], ["get", "share"], 0, "#fddb50", 0.5, "#ef6428", 1, "#b2182b"],
    "fill-opacity": ["interpolate", ["linear"], ["get", "share"], 0, 0.25, 1, 0.65],
  },
};

/** Sectors coloured by the number of aircraft in flight over them right now, so hubs stand out. */
export function DensityLayer({ aircraft }: { aircraft: readonly Flight[] }) {
  const handle = useMapHandle();
  const { map } = handle;
  const [cell, setCell] = useState(() => densityCellDegrees(map.getZoom()));
  useEffect(() => {
    const update = () => setCell(densityCellDegrees(map.getZoom()));
    map.on("zoomend", update);
    return () => { map.off("zoomend", update); };
  }, [map]);
  const data = useMemo(() => densityZones(aircraft, cell), [aircraft, cell]);
  useGeoJsonLayers(handle, SOURCE, [LAYER], data);
  return null;
}
