import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Bounds, LiveAircraft, LiveFlightsResponse } from "../../shared/types";
import { useLiveTraffic } from "./useLiveTraffic";

afterEach(() => vi.restoreAllMocks());

function liveAnswer(time: number, states: LiveAircraft[], extra?: Partial<LiveFlightsResponse>): LiveFlightsResponse {
  return { success: true, count: states.length, time, time_iso: null, states, ...extra };
}

it("uses the alternate local response when the public response holds a delayed position", async () => {
  const now = Math.floor(Date.now() / 1000);
  const stale: LiveAircraft = { icao24: "781a94", callsign: "DKH1564", latitude: 3.881, longitude: 104.411, time_position: now - 309 };
  const fresh = { ...stale, latitude: 4.12, longitude: 104.65, time_position: now - 2 };
  const request = vi.spyOn(api, "liveFlights").mockImplementation(async (_bounds, _signal, publicOnly) => publicOnly
    ? liveAnswer(now - 234, [stale], { degraded: true })
    : liveAnswer(now, [fresh]));
  const bounds: Bounds = { lamin: 3.5, lamax: 4.5, lomin: 104, lomax: 105 };
  const visibleBoundsRef = { current: bounds };
  const { result } = renderHook(() => useLiveTraffic({
    bounds, visibleBoundsRef, liveAvailable: true, liveEnabled: true, liveProbePending: false,
  }));
  await waitFor(() => {
    expect(result.current.liveState.fetching).toBe(false);
    expect(result.current.liveState.data?.states).toEqual([fresh]);
  });
  expect(result.current.liveState.cause).toBeNull();
  expect(request.mock.calls.map(([, , publicOnly]) => publicOnly)).toEqual([true, false]);
});

it("continues refreshing the covered part of a close viewport while another cell is delayed", async () => {
  const now = Math.floor(Date.now() / 1000);
  const first: LiveAircraft = { icao24: "111111", callsign: "LOCAL1", latitude: 0.1, longitude: 102, time_position: now - 2 };
  const stale: LiveAircraft = { icao24: "222222", callsign: "LOCAL2", latitude: 0.1, longitude: 107, time_position: now - 309 };
  const bounds: Bounds = { lamin: 0, lamax: 1, lomin: 100, lomax: 108 };
  const visibleBoundsRef = { current: bounds };
  vi.spyOn(api, "liveFlights").mockImplementation(async (tile, _signal, publicOnly) => {
    if (tile.lomin < 104) return liveAnswer(now, [first], { refresh_after_seconds: 8 });
    if (publicOnly) return liveAnswer(now - 234, [stale], { degraded: true, refresh_after_seconds: 30 });
    throw new Error("Tile unavailable");
  });
  const { result } = renderHook(() => useLiveTraffic({
    bounds, visibleBoundsRef, liveAvailable: true, liveEnabled: true, liveProbePending: false,
  }));
  await waitFor(() => {
    expect(result.current.liveState.fetching).toBe(false);
    expect(result.current.liveState.data?.states).toEqual([first, stale]);
  });
  expect(result.current.liveState.data).toMatchObject({ coverage_complete: false, refresh_after_seconds: 8 });
  expect(result.current.liveState.reducedCoverage).toBe("local");
});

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

it("keeps a grey world aircraft when a closer local feed does not report it", async () => {
  const now = Math.floor(Date.now() / 1000);
  const world: LiveAircraft = {
    icao24: "abc123", callsign: "OLD1", latitude: 48, longitude: 2,
    on_ground: false, time_position: now - 90, data_source: "opensky",
  };
  vi.spyOn(api, "globalSnapshot").mockResolvedValue({ success: true, count: 1, time: now, time_iso: null, states: [world] });
  const local = vi.spyOn(api, "liveFlights").mockResolvedValue({
    success: true, count: 0, time: now, time_iso: null, states: [], provider: "adsb.fi",
  });
  const wide: Bounds = { lamin: 39, lamax: 57, lomin: -9, lomax: 14 };
  const close: Bounds = { lamin: 47.9, lamax: 48.1, lomin: 1.9, lomax: 2.1 };
  const visibleBoundsRef = { current: wide };
  const { result, rerender } = renderHook(({ bounds }) => useLiveTraffic({
    bounds, visibleBoundsRef, liveAvailable: true, liveEnabled: true, liveProbePending: false,
  }), { initialProps: { bounds: wide } });
  await waitFor(() => expect(result.current.liveState.data?.states).toEqual([world]));

  visibleBoundsRef.current = close;
  rerender({ bounds: close });
  await waitFor(() => expect(result.current.liveState.fetching).toBe(false));

  expect(local).toHaveBeenCalled();
  expect(result.current.liveState.data?.states).toEqual([world]);

  const newer = { ...world, latitude: 48.03, time_position: now, data_source: "live-nearby" as const };
  local.mockResolvedValueOnce({ success: true, count: 1, time: now, time_iso: null, states: [newer] });
  act(() => result.current.requestLiveRefresh());
  await waitFor(() => {
    expect(result.current.liveState.fetching).toBe(false);
    expect(result.current.liveState.data?.states).toEqual([newer]);
  });

  const moved = { ...newer, latitude: 48.2, time_position: now + 1 };
  local.mockResolvedValueOnce({ success: true, count: 1, time: now + 1, time_iso: null, states: [moved] });
  act(() => result.current.requestLiveRefresh());
  await waitFor(() => {
    expect(result.current.liveState.fetching).toBe(false);
    expect(result.current.liveState.data?.states).toEqual([]);
  });

  act(() => result.current.requestLiveRefresh());
  await waitFor(() => {
    expect(result.current.liveState.fetching).toBe(false);
    expect(result.current.liveState.data?.states).toEqual([]);
  });
});

it("expires close-zoom world fallback without refreshing its lifetime", async () => {
  const started = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(started);
  const time = Math.floor(started / 1000);
  const world: LiveAircraft = { icao24: "abc123", callsign: "OLD1", latitude: 48, longitude: 2, time_position: time - 90 };
  vi.spyOn(api, "globalSnapshot").mockResolvedValue({ success: true, count: 1, time, time_iso: null, states: [world] });
  vi.spyOn(api, "liveFlights").mockImplementation(async () => ({
    success: true, count: 0, time: Math.floor(Date.now() / 1000), time_iso: null, states: [],
  }));
  const wide: Bounds = { lamin: 39, lamax: 57, lomin: -9, lomax: 14 };
  const close: Bounds = { lamin: 47.9, lamax: 48.1, lomin: 1.9, lomax: 2.1 };
  const visibleBoundsRef = { current: wide };
  const { result, rerender } = renderHook(({ bounds }) => useLiveTraffic({
    bounds, visibleBoundsRef, liveAvailable: true, liveEnabled: true, liveProbePending: false,
  }), { initialProps: { bounds: wide } });
  await waitFor(() => expect(result.current.liveState.data?.states).toEqual([world]));
  visibleBoundsRef.current = close;
  rerender({ bounds: close });
  await waitFor(() => expect(result.current.liveState.fetching).toBe(false));

  clock.mockReturnValue(started + 4 * 60_000);
  act(() => result.current.requestLiveRefresh());
  await waitFor(() => expect(result.current.liveState.fetching).toBe(false));
  expect(result.current.liveState.data?.states).toEqual([world]);

  clock.mockReturnValue(started + 5 * 60_000 + 1);
  act(() => result.current.requestLiveRefresh());
  await waitFor(() => expect(result.current.liveState.fetching).toBe(false));
  expect(result.current.liveState.data?.states).toEqual([]);
});
