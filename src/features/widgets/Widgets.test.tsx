import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { EmergencyFeedResponse, LiveAircraft } from "../../shared/types";
import { Widgets } from "./Widgets";

afterEach(() => vi.restoreAllMocks());

it("lists every emergency on the map, with its age, even when the squawk feed is empty, without downloading the world", async () => {
  const time = Math.floor(Date.now() / 1000);
  vi.spyOn(api, "emergencies").mockResolvedValue({ success: true, states: [], count: 0, time, provider: "adsb.lol", status: "fresh", retry_after_seconds: 60 } as unknown as EmergencyFeedResponse);
  const world = vi.spyOn(api, "globalSnapshot");
  const aircraft = [{ icao24: "abc123", callsign: "DAL2588", squawk: "7700", on_ground: false, time_position: time - 5 }, { icao24: "abc124", callsign: "OLD77", squawk: "7700", on_ground: false, time_position: time - 600 }] as LiveAircraft[];
  render(<QueryClientProvider client={new QueryClient()}>
    <Widgets shown={["alerts"]} aircraft={[]} traffic={aircraft} watchlist={[]} airports={[]} onSelectFlight={vi.fn()} onSelectAirport={vi.fn()} onOpenWatched={vi.fn()} onShowAlerts={vi.fn()} />
  </QueryClientProvider>);
  expect(await screen.findByRole("button", { name: /DAL2588.*7700/ })).toBeInTheDocument();
  expect(screen.queryByText("No emergency code right now.")).toBeNull();
  expect(screen.getByRole("button", { name: /OLD77.*, 10 min ago.*7700/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /DAL2588/ })).not.toHaveTextContent("ago");
  expect(world).not.toHaveBeenCalled();
});
