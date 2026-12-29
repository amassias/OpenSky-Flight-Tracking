import { useEffect, useRef, useState } from "react";
import { loadMapLibre, type MapHandle } from "../map/mapHandle";
import { basemapPaint } from "../map/basemap";
import type { DisruptionRow } from "./disruptionData";

export function DisruptionMap({ rows, fr, select }: { rows: DisruptionRow[]; fr: boolean; select: (row: DisruptionRow) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [handle, setHandle] = useState<MapHandle>();
  useEffect(() => {
    let dispose: (() => void) | undefined;
    let active = true;
    loadMapLibre().then(gl => {
      if (!active || !host.current) return;
      const map = new gl.Map({
        container: host.current, center: [0, 25], zoom: 1, dragRotate: false,
        style: {
          version: 8,
          sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256, maxzoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' } },
          layers: [{ id: "land", type: "raster", source: "osm", paint: basemapPaint("light") }],
        },
      });
      dispose = () => map.remove();
      map.addControl(new gl.NavigationControl({ showCompass: false }));
      setHandle({ map, gl });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; dispose?.(); };
  }, []);
  const fittedBounds = useRef("");
  const selectRef = useRef(select);
  useEffect(() => { selectRef.current = select; }, [select]);
  useEffect(() => {
    if (!handle) return;
    const { gl, map } = handle;
    const bounds = new gl.LngLatBounds();
    const markers = rows.flatMap(row => {
      const { latitude, longitude } = row.airport ?? {};
      if (latitude == null || longitude == null) return [];
      bounds.extend([longitude, latitude]);
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "disruption-pin";
      pin.textContent = row.code;
      pin.title = row.label + " · " + row.detail;
      pin.setAttribute("aria-label", pin.title);
      pin.onclick = () => selectRef.current(row);
      return [new gl.Marker({ element: pin }).setLngLat([longitude, latitude]).addTo(map)];
    });
    const boundsKey = markers.length ? JSON.stringify(bounds.toArray()) : "";
    if (boundsKey && boundsKey !== fittedBounds.current) {
      map.fitBounds(bounds, { padding: 48, maxZoom: 6, duration: 0 });
      fittedBounds.current = boundsKey;
    }
    return () => { markers.forEach(marker => marker.remove()); };
  }, [handle, rows]);
  return failed ? <p>{fr ? "Carte indisponible" : "Map unavailable"}</p> : <div className="disruption-map" ref={host} />;
}
