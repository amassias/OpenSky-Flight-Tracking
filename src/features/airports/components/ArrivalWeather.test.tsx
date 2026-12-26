import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../shared/api";
import type { AirportConditionsResponse, Flight } from "../../../shared/types";
import ArrivalWeather from "./ArrivalWeather";

const flight = (values: Partial<Flight> = {}) => ({ icao24: "abc123", callsign: "AFR123", primary_time: 0, data_source: "live-nearby", arrival_airport: "LOWW", ...values }) as Flight;
const report = (weather: Partial<NonNullable<AirportConditionsResponse["weather"]>> | null) => vi.spyOn(api, "airportConditions")
  .mockResolvedValue({ weather: weather && { station: "LOWW", clouds: [], ...weather } } as AirportConditionsResponse);
const show = (subject: Flight) => render(<QueryClientProvider client={new QueryClient()}><ArrivalWeather flight={subject} /></QueryClientProvider>);

afterEach(() => { vi.restoreAllMocks(); });

describe("weather at the destination", () => {
  it("shows temperature, wind, sky and how old the report is", async () => {
    report({ temperature_c: 3.6, wind_dir: 240, wind_kt: 12, cover: "BKN", observed_at: Date.now() / 1000 - 600 });
    show(flight());
    const section = await screen.findByRole("region", { name: "Weather at LOWW now" });
    expect(section).toHaveTextContent("4 °C, broken clouds");
    expect(section).toHaveTextContent("Wind from 240° at 12 kt");
    expect(section).toHaveTextContent(/NOAA report, 10 min old/);
  });

  it("is absent without a report, a destination or for a recorded flight", async () => {
    const spy = report(null);
    const { container } = show(flight());
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    spy.mockClear();
    show(flight({ arrival_airport: null }));
    show(flight({ data_source: "opensky", primary_time: 1_700_000_000 }));
    expect(spy).not.toHaveBeenCalled();
  });
});

it("does not mistake a missing wind observation for calm", async () => {
  const { AirportConditions } = await import("./AirportLive");
  const airport = { icao: "LOWW", iata: "VIE" } as AirportConditionsResponse["airport"];
  vi.spyOn(api, "airportConditions").mockResolvedValue({ airport, weather: {
    station: "LOWW", clouds: [], wind_kt: null, temperature_c: 14,
  }, delays: [] } as unknown as AirportConditionsResponse);
  render(<QueryClientProvider client={new QueryClient()}><AirportConditions airport={airport} /></QueryClientProvider>);
  await screen.findByText("14°");
  expect(screen.queryByText("Calm")).toBeNull();
});
