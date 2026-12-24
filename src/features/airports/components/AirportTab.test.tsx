import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { api } from "../../../shared/api";
import { AirportTab } from "./AirportTab";
import type { Airport } from "../../../shared/types";

const airport = (index: number): Airport => ({
  icao: `KZZ${index}`, iata: `Z${index}A`, name: `Test Field ${index}`, display_name: `Test Field ${index}`,
  country: "US", region: "", latitude: 40, longitude: -100,
} as Airport);

function renderTab(favorites: Airport[], recent: Airport[], onClearRecent?: () => void) {
  render(
    <QueryClientProvider client={new QueryClient()}>
    <AirportTab selected={null} popular={[]} recent={recent} favorites={favorites} date="2026-10-10" mode="departure" view="live"
      onDateChange={vi.fn()} onModeChange={vi.fn()} onViewChange={vi.fn()} onSelect={vi.fn()} onClear={vi.fn()} onToggleFavorite={vi.fn()} onClearRecent={onClearRecent}
      selectedIcao24={null} liveAircraft={[]} onSelectFlight={vi.fn()} onPreviewFlight={vi.fn()} heading={null}>{null}</AirportTab>
    </QueryClientProvider>,
  );
}

describe("AirportTab shortcuts", () => {
  it("lists every saved favourite and keeps recent airports that are not favourites", () => {
    const favorites = Array.from({ length: 8 }, (_, index) => airport(index));
    renderTab(favorites, [airport(9), airport(0)]);
    const shortcuts = document.querySelector(".airport-shortcuts")!;
    for (const saved of favorites) expect(within(shortcuts as HTMLElement).getByText(saved.name)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Recent" })).toBeInTheDocument();
    expect(screen.getAllByText("Test Field 0")).toHaveLength(1);
    expect(screen.getByText("Test Field 9")).toBeInTheDocument();
  });

  it("clears the recent airports on request", async () => {
    const clear = vi.fn();
    renderTab([], [airport(1)], clear);
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(clear).toHaveBeenCalledOnce();
  });
});

it("only starts comparing favorite airports on request", async () => {
  const now = Math.floor(Date.now() / 1000);
  const conditions = vi.spyOn(api, "airportConditions").mockImplementation(async code => {
    if (code === "KZZ1") return new Promise(() => undefined);
    const field = airport(0);
    return { success: true, airport: field, weather: { station: "KZZ0", raw: "KZZ0 CAVOK", observed_at: now, clouds: [] }, runways: [], favoured_runways: [], runway_basis: "no-geometry", frequencies: [], delays: null, unavailable: [], generated_at: new Date().toISOString() };
  });
  const board = vi.spyOn(api, "airportBoard").mockImplementation(async code => {
    if (code === "KZZ1") return new Promise(() => undefined);
    return { success: true, airport: code, time: now, provider: "adsb.fi", departures: [], arrivals: [], radius_nm: 15, aircraft_scanned: 0, routes_pending: 0, generated_at: new Date().toISOString() };
  });
  renderTab([airport(0), airport(1), airport(2)], []);
  expect(board).not.toHaveBeenCalled();
  expect(screen.queryByRole("region", { name: "Compare favourite airports" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Compare favourite airports" }));
  const comparison = screen.getByRole("region", { name: "Compare favourite airports" });
  expect(within(comparison).getAllByRole("button", { name: "Open full board" })).toHaveLength(2);
  expect(within(comparison).getByRole("combobox", { name: "Second airport" })).toHaveValue("KZZ1");
  expect(await within(comparison).findByText("KZZ0 CAVOK")).toBeInTheDocument();
  expect(await within(comparison).findByText(/adsb.fi/)).toBeInTheDocument();
  expect(within(comparison).getByText("Loading observed movements…")).toBeInTheDocument();
  expect(board.mock.calls.map(([code]) => code)).toEqual(["KZZ0", "KZZ1"]);
  conditions.mockRestore();
  board.mockRestore();
});
