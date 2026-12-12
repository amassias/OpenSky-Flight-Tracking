import { describe, expect, it } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { roundMapView, useMapViewState } from "./useMapViewState";

describe("useMapViewState", () => {
  it("restores the shared position unless an airport or flight link is opening", () => {
    expect(renderHook(() => useMapViewState(new URLSearchParams("at=48.85,2.35,8"))).result.current.sharedView?.zoom).toBe(8);
    expect(renderHook(() => useMapViewState(new URLSearchParams("at=48.85,2.35,8&airport=LFPG"))).result.current.sharedView).toBeNull();
  });

  it("always remembers the latest view but only re-renders while the address bar tracks the map", () => {
    const { result } = renderHook(() => useMapViewState(new URLSearchParams("")));
    act(() => result.current.handleViewChange({ latitude: 1.00041, longitude: 2, zoom: 5 }));
    expect(result.current.mapView).toEqual({ latitude: 1, longitude: 2, zoom: 5 });
    result.current.urlTracksMapRef.current = false;
    act(() => result.current.handleViewChange({ latitude: 9, longitude: 9, zoom: 9 }));
    expect(result.current.latestViewRef.current?.latitude).toBe(9);
    expect(result.current.mapView?.latitude).toBe(1);
  });

  it("rounds to the precision of the address bar", () => {
    expect(roundMapView({ latitude: 51.47049, longitude: -0.45431, zoom: 10 })).toEqual({ latitude: 51.47, longitude: -0.454, zoom: 10 });
  });
});
