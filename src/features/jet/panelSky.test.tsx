import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport, AirportConditionsResponse, Flight } from "../../shared/types";
import { NO_FILTERS } from "../map/mapFilters";
import JetPanel from "./JetPanel";

const now = () => Date.now() / 1000;
const flight = (callsign: string, more: Partial<Flight> = {}) => ({
  icao24: callsign.toLowerCase(), callsign, latitude: 48.5, longitude: 2, on_ground: false, baro_altitude: 10_000, velocity: 230,
  vertical_rate: 0, time_position: now(), last_contact: now(), aircraft_type: "A320", ...more,
}) as unknown as Flight;
const states = (...flights: Flight[]) => ({ success: true, states: flights, time: now(), count: flights.length }) as never;
const openFlight = vi.fn();
const model = vi.fn(async () => { throw new Error("no model in this test"); });

beforeEach(() => {
  vi.stubGlobal("fetch", model);
  vi.spyOn(api, "globalSnapshot").mockRejectedValue(new Error("down"));
  vi.spyOn(api, "searchAirports").mockResolvedValue([]);
  vi.spyOn(api, "callsignLookup").mockResolvedValue({ success: true, found: false, aircraft: null });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); openFlight.mockReset(); model.mockClear(); });

async function panel(traffic: Flight[], open: Flight | null = null) {
  render(<QueryClientProvider client={new QueryClient()}>
    <JetPanel available replaying={false} viewKey='{"latitude":48.5,"longitude":2,"zoom":7}' flight={open} traffic={traffic} filters={NO_FILTERS}
      setFilters={vi.fn()} openFlight={openFlight} openAirport={vi.fn()} menu={vi.fn()} />
  </QueryClientProvider>);
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  const fresh = screen.getByRole("button", { name: /New conversation|Nouvelle conversation/ });
  fireEvent.click(fresh);
  return async (question: string, answer: RegExp) => {
    const box = screen.getByRole("textbox");
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.change(box, { target: { value: question } });
    fireEvent.submit(box.closest("form")!);
    return screen.findByText(answer);
  };
}

it("offers the next best ones, and opens the one that is chosen", async () => {
  const ask = await panel([flight("AFR1", { velocity: 250 }), flight("DLH2", { velocity: 270 }), flight("BAW3", { velocity: 240 })]);
  await ask("Which plane is fastest here?", /here is the fastest/);
  expect(screen.getByRole("button", { name: /Open on the map: DLH2/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Open on the map: BAW3/ }));
  expect(openFlight.mock.calls[0][0].callsign).toBe("BAW3");
});

it("keeps looking in the view when asked for another one there", async () => {
  vi.mocked(api.globalSnapshot).mockResolvedValue(states(flight("KLM9", { latitude: 10 })) as never);
  const ask = await panel([flight("AFR1", { airline_name: "Air France" }), flight("AFR2", { latitude: 48.9, airline_name: "Air France" })]);
  await ask("find an Air France plane here", /I can see 2/);
  await ask("another one", /Here is another one/);
  await ask("another one", /You have seen all 2/);
  expect(screen.queryByText(/KLM9/)).toBeNull();
});

it("answers about the aircraft it just found rather than the one open on the map", async () => {
  const ask = await panel([flight("AFR1", { velocity: 200 }), flight("DLH2", { velocity: 300 })], flight("AFR1", { velocity: 200 }));
  await ask("Which plane is fastest here?", /here is the fastest/);
  await ask("how fast is it?", /583 kt/);
});

it("reads a named flight itself, and says so when it is nowhere to be found", async () => {
  const ask = await panel([flight("AFR123", { velocity: 250 })]);
  await ask("How fast is flight AF123?", /486 kt ≈/);
  await ask("Where is flight BA9?", /can’t find flight BA9/);
  expect(model.mock.calls.map((call: unknown[]) => String(call[0])).filter((url) => url.includes("workers.dev"))).toEqual([]);
});

it("looks for the emergency code that was asked for, and no other", async () => {
  vi.spyOn(api, "emergencies").mockResolvedValue(states(flight("NAX1", { squawk: "7600" } as Partial<Flight>)) as never);
  const ask = await panel([]);
  await ask("Any 7700 right now?", /No aircraft in the available feed is squawking 7700 right now\. 1 aircraft is squawking another/);
});

it("sets two airports side by side without the model", async () => {
  vi.mocked(api.searchAirports).mockImplementation(async (q) => [{ icao: q === "nice" ? "LFMN" : "LFLL", iata: q === "nice" ? "NCE" : "LYS", name: q, match: "name" } as Airport]);
  vi.spyOn(api, "airportConditions").mockImplementation(async (icao) => ({
    weather: { station: icao, raw: `${icao} 261430Z 32008KT 9999`, temperature_c: icao === "LFMN" ? 14 : 3, clouds: [] },
  } as unknown as AirportConditionsResponse));
  const ask = await panel([]);
  await ask("Compare Nice and Lyon", /latest reports from both airports/);
  expect(screen.getByRole("row", { name: "Temperature 14 °C 3 °C" })).toBeInTheDocument();
});
