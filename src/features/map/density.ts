import type { Flight } from "../../shared/types";

/** A sector needs this many aircraft in flight to be coloured. */
const MIN_AIRCRAFT = 3;

/** Side of a sector, in degrees: about a hundredth of the world at its widest, finer when zoomed in. */
export function densityCellDegrees(zoom: number): number {
  return Math.min(8, Math.max(0.05, 20 / 2 ** Math.round(zoom)));
}

/** The sectors of the map that hold several aircraft, each with its share of the busiest one. */
export function densityZones(aircraft: readonly Pick<Flight, "latitude" | "longitude" | "on_ground">[], cell: number): GeoJSON.FeatureCollection {
  const counts = new Map<string, { x: number; y: number; count: number }>();
  for (const item of aircraft) {
    if (item.latitude == null || item.longitude == null || item.on_ground) continue;
    const x = Math.floor(item.longitude / cell), y = Math.floor(item.latitude / cell);
    const zone = counts.get(`${x}:${y}`);
    if (zone) zone.count += 1;
    else counts.set(`${x}:${y}`, { x, y, count: 1 });
  }
  const busy = [...counts.values()].filter(zone => zone.count >= MIN_AIRCRAFT).sort((a, b) => b.count - a.count);
  return {
    type: "FeatureCollection",
    features: busy.map(({ x, y, count }) => {
      const west = x * cell, south = y * cell, east = west + cell, north = south + cell;
      return { type: "Feature", properties: { count, share: count / busy[0].count },
        geometry: { type: "Polygon", coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] } };
    }),
  };
}
