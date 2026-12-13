import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport } from "../../shared/types";
import { airlinePage, seatMapLink } from "../flights/seatMap";
import { TRIP_AIRLINES } from "./airlines";
import { TripPlanner } from "./TripPlanner";

const airports: Record<string, Partial<Airport>> = {
  LFPG: { icao: "LFPG", iata: "CDG", name: "Paris CDG", latitude: 48.99, longitude: 2.55, timezone: "Europe/Paris" },
  LOWW: { icao: "LOWW", iata: "VIE", name: "Vienna", latitude: 48.11, longitude: 16.57, timezone: "Europe/Vienna" },
};

const open = () => render(<QueryClientProvider client={new QueryClient()}><TripPlanner onClose={() => undefined} /></QueryClientProvider>);

beforeEach(() => {
  vi.spyOn(api, "searchAirports").mockImplementation(async (query) => [airports[query.toUpperCase()]].filter(Boolean) as Airport[]);
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("trip planner", () => {
  it("restores a shared trip with its seat map and sun side", async () => {
    window.history.replaceState(null, "", "/?trip=1&from=LFPG&to=LOWW&when=2026-12-13T11:30&airline=AFR&type=A320");
    open();
    expect(await screen.findByText("Sun on the right for about 100% of the flight.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See the seat map/ })).toHaveAttribute("href", "https://www.aerolopa.com/af");
  });

  it("writes the choices into a link that can be shared", async () => {
    window.history.replaceState(null, "", "/?trip=1");
    open();
    fireEvent.change(screen.getByLabelText("Airline"), { target: { value: "DAL" } });
    fireEvent.change(screen.getByLabelText("Aircraft"), { target: { value: "B738" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "lfpg" } });
    fireEvent.click(await screen.findByRole("button", { name: /Paris CDG/ }));
    const params = new URLSearchParams(window.location.search);
    expect(Object.fromEntries(params)).toEqual({ trip: "1", from: "LFPG", airline: "DAL", type: "B738" });
    expect(screen.getByRole("link", { name: /See the seat map/ })).toHaveAttribute("href", "https://www.aerolopa.com/dl-73h");
  });

  it("searches the web for another airline", () => {
    open();
    fireEvent.change(screen.getByLabelText("Airline"), { target: { value: "other" } });
    fireEvent.change(screen.getByLabelText("Airline name"), { target: { value: "Example Air" } });
    fireEvent.change(screen.getByLabelText("Aircraft"), { target: { value: "A320" } });
    expect(screen.getByRole("link", { name: /See the seat map/ }).getAttribute("href")).toContain("Example%20Air");
  });

  it("only lists airlines whose seat map page is known", () => {
    for (const [code, name] of TRIP_AIRLINES) {
      expect(airlinePage(code), name).toBeTruthy();
      expect(seatMapLink({ callsign: "", airline_code: code, airline_name: name, aircraft_type: "A320" })?.kind).not.toBe("search");
    }
  });
});
