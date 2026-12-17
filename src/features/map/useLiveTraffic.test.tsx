import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Bounds, LiveAircraft } from "../../shared/types";
import { useLiveTraffic } from "./useLiveTraffic";

afterEach(() => vi.restoreAllMocks());

it("merges only the requested viewport while keeping the world available for a pan", async () => {
  const now = Math.floor(Date.now() / 1000);
  const states: LiveAircraft[] = [
    { icao24: "ab1234", callsign: "AFR1", latitude: 48, longitude: 2, time_position: now },
    { icao24: "ab5678", callsign: "ANA1", latitude: 35, longitude: 139, time_position: now },
  ];
  const request = vi.spyOn(api, "globalSnapshot").mockResolvedValue({ success: true, count: states.length, time: now, time_iso: null, states });
  const france: Bounds = { lamin: 40, lamax: 58, lomin: -10, lomax: 15 };
  const japan: Bounds = { lamin: 25, lamax: 48, lomin: 125, lomax: 150 };
  const visibleBoundsRef = { current: france };
  const { result, rerender } = renderHook(({ bounds }) => useLiveTraffic({ bounds, visibleBoundsRef, liveAvailable: true, liveEnabled: true, liveProbePending: false }), { initialProps: { bounds: france } });
  await waitFor(() => expect(result.current.liveState.data?.states.map(row => row.icao24)).toEqual(["ab1234"]));
  visibleBoundsRef.current = japan;
  rerender({ bounds: japan });
  await waitFor(() => expect(result.current.liveState.data?.states.map(row => row.icao24)).toEqual(["ab5678"]));
  const pacific: Bounds = { lamin: -15, lamax: 15, lomin: 175, lomax: 194 };
  visibleBoundsRef.current = pacific;
  rerender({ bounds: pacific });
  await waitFor(() => expect(result.current.liveState.data?.count).toBe(0));
  expect(result.current.liveState.data?.coverage_complete).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
  expect(states).toHaveLength(2);
});
