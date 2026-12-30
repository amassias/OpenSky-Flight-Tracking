import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { api } from "../../../shared/api";
import type { Flight, LiveFlightsResponse } from "../../../shared/types";
import { useSelectedFix } from "./useSelectedFix";

it("follows an aircraft opened by its registration once its profile places it", async () => {
  const live = vi.spyOn(api, "liveFlights").mockResolvedValue({ success: true, states: [], count: 0, time: 1 } as unknown as LiveFlightsResponse);
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const selected = { icao24: "39abcd", callsign: "F-ABCD", registration: "F-ABCD", primary_time: 0, data_source: "live-nearby" } as Flight;
  const { rerender } = renderHook(({ profile }) => useSelectedFix(selected, true, profile), {
    wrapper, initialProps: { profile: { icao24: "400000", latitude: 10, longitude: 10 } },
  });
  // Another aircraft's profile says nothing about this one.
  expect(live).not.toHaveBeenCalled();
  rerender({ profile: { icao24: "39abcd", latitude: 48, longitude: 2 } });
  await waitFor(() => expect(live).toHaveBeenCalledWith({ lamin: 47.5, lamax: 48.5, lomin: 1.5, lomax: 2.5 }, expect.anything(), true));
});
