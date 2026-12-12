import { useCallback, useRef, useState } from "react";
import type { MapView } from "../shared/types";
import { parseMapView } from "../shared/utils";

/** Rounds a camera position the way the address bar records it, so tiny drifts compare equal. */
export function roundMapView(view: MapView): MapView {
  return { latitude: Number(view.latitude.toFixed(3)), longitude: Number(view.longitude.toFixed(3)), zoom: view.zoom };
}

/**
 * The map position that is shared through `?at=`. `latestViewRef` is always current (so closing a
 * flight writes where the map is now); `mapView` state only changes while the address bar tracks
 * the map, so follow mode settling every second does not re-render the app.
 */
export function useMapViewState(initialParams: URLSearchParams) {
  const [sharedView] = useState(() => initialParams.get("airport") || initialParams.get("icao24") ? null : parseMapView(initialParams.get("at")));
  const [mapView, setMapView] = useState<MapView | null>(sharedView);
  const urlTracksMapRef = useRef(true);
  const latestViewRef = useRef<MapView | null>(sharedView);
  const handleViewChange = useCallback((view: MapView) => {
    const next = roundMapView(view);
    latestViewRef.current = next;
    if (!urlTracksMapRef.current) return;
    setMapView((current) => current && current.latitude === next.latitude && current.longitude === next.longitude && current.zoom === next.zoom ? current : next);
  }, []);
  return { sharedView, mapView, urlTracksMapRef, latestViewRef, handleViewChange };
}
