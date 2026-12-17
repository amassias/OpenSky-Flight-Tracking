import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../shared/api";
import type { Flight, LiveFlightsResponse } from "../../../shared/types";
import { useSelectedFix } from "./useSelectedFix";

const flight: Flight = { icao24: "abc123", callsign: "AFR1", latitude: 49, longitude: 2, primary_time: 0, data_source: "live-nearby", status: "airborne" };
const state = { icao24: "abc123", callsign: "AFR1", latitude: 49.1, longitude: 2.1, baro_altitude: 5000, time_position: 100 };
const answer = { success: true, time: 100, states: [state] } as unknown as LiveFlightsResponse;
const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: new QueryClient() }, children);
afterEach(() => vi.restoreAllMocks());

describe("useSelectedFix", () => {
  it("asks for the selected aircraft's position as soon as it is selected", async () => {
    const live = vi.spyOn(api, "liveFlights").mockResolvedValue(answer);
    const { result } = renderHook(() => useSelectedFix(flight, true), { wrapper });
    await waitFor(() => expect(result.current?.baro_altitude).toBe(5000));
    const box = live.mock.calls[0][0];
    expect(box.lamin).toBeLessThan(49);
    expect(box.lamax).toBeGreaterThan(49);
  });

  it("asks nothing for a recorded flight, which must not borrow today's position", () => {
    const live = vi.spyOn(api, "liveFlights").mockResolvedValue(answer);
    renderHook(() => useSelectedFix({ ...flight, primary_time: 1_600_000_000, data_source: "opensky" }, true), { wrapper });
    expect(live).not.toHaveBeenCalled();
  });
});
