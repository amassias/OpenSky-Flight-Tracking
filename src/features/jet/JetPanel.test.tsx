import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport, AirportConditionsResponse } from "../../shared/types";
import { NO_FILTERS } from "../map/mapFilters";
import JetPanel from "./JetPanel";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("sends the named METAR to the LLM and supports a read-only follow-up", async () => {
  const bordeaux = { icao: "LFBD", iata: "BOD", name: "Bordeaux", match: "name" } as Airport;
  const raw = "LFBD 261200Z 24008KT 9999 BKN020 12/08 Q1014";
  vi.spyOn(api, "searchAirports").mockImplementation(async q => q === "bordeaux" ? [bordeaux] : []);
  vi.spyOn(api, "airportConditions").mockResolvedValue({
    airport: bordeaux, weather: { station: "LFBD", raw, qnh_hpa: 1014, clouds: [] },
  } as unknown as AirportConditionsResponse);
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return Response.json(bodies.length === 2 ? { action: { do: "lookup", feed: "conditions" } }
      : { answer: "Réponse du modèle " + bodies.length });
  });
  const open = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <JetPanel available replaying={false} viewKey="test" flight={null} traffic={[]} filters={NO_FILTERS}
      setFilters={vi.fn()} openFlight={vi.fn()} openAirport={open} menu={vi.fn()} />
  </QueryClientProvider>);
  const box = screen.getByRole("textbox");
  await waitFor(() => expect(box).toBeEnabled());
  for (const [i, question] of ["explique moi le METAR de l'aéroport de bordeaux", "Et ce dernier chiffre ?"].entries()) {
    fireEvent.change(box, { target: { value: question } });
    fireEvent.submit(box.closest("form")!);
    await screen.findByText("Réponse du modèle " + (i * 2 + 1));
    expect(bodies.at(-1)).toMatchObject({ question, context: { airport: { icao: "LFBD", weather: { rawMetar: raw, qnhHpa: 1014 } } } });
  }
  expect(bodies.at(-1)?.lookup).toBe(false);
  expect(api.airportConditions).toHaveBeenCalledTimes(1);
  const full = "Lyon-Saint-Exupéry, LFLL, 14:30 UTC. Vent de 150° à 4 nœuds. Visibilité supérieure à 10 km. Pression 1032 hPa.";
  vi.mocked(api.searchAirports).mockResolvedValue([{ ...bordeaux, icao: "LFLL", iata: "LYS", name: "Lyon" }]);
  vi.mocked(api.airportConditions).mockResolvedValue({ weather: { station: "LFLL", raw: "LFLL 261430Z 15004KT 9999 Q1032", clouds: [] } } as unknown as AirportConditionsResponse);
  vi.stubGlobal("fetch", async () => Response.json({ answer: full }));
  fireEvent.change(box, { target: { value: "Et à Lyon ?" } });
  fireEvent.submit(box.closest("form")!);
  await screen.findByText(full);
  expect(open).not.toHaveBeenCalled();
});
