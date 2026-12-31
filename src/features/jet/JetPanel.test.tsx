import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport, AirportConditionsResponse } from "../../shared/types";
import { NO_FILTERS } from "../map/mapFilters";
import JetPanel from "./JetPanel";

afterEach(() => {
  localStorage.removeItem("skytrace-jet-providers");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([true, false])("sends the named METAR and follows up with secondary providers enabled=%s", async (enabled) => {
  if (!enabled) localStorage.setItem("skytrace-jet-providers", "false");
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
  expect(bodies.map(body => body.fallback)).toEqual(Array(3).fill(enabled ? true : undefined));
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

it("fetches both METARs in parallel, and lets the model compare them", async () => {
  const places = ["bordeaux", "toulouse"];
  const codes = ["LFBD", "LFBO"];
  vi.spyOn(api, "searchAirports").mockImplementation(async q => [{ icao: codes[places.indexOf(q)], name: q, match: "name" } as Airport]);
  vi.spyOn(api, "airportConditions").mockImplementation(async icao => ({
    weather: { station: icao, raw: icao + " 261430Z 00000KT 9999", clouds: [] },
  } as unknown as AirportConditionsResponse));
  let context: unknown;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    context = JSON.parse(String(init.body)).context;
    return Response.json({ answer: "Comparaison du modèle" });
  });
  const open = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <JetPanel available replaying={false} viewKey="test" flight={null} traffic={[]} filters={NO_FILTERS}
      setFilters={vi.fn()} openFlight={vi.fn()} openAirport={open} menu={vi.fn()} />
  </QueryClientProvider>);
  const box = screen.getByRole("textbox");
  await waitFor(() => expect(box).toBeEnabled());
  fireEvent.change(box, { target: { value: "Compare les METAR de Bordeaux et Toulouse" } });
  fireEvent.submit(box.closest("form")!);
  await screen.findByText("Comparaison du modèle");
  expect(context).toMatchObject({ comparison: [
    { icao: "LFBD", weather: { station: "LFBD" } },
    { icao: "LFBO", weather: { station: "LFBO" } },
  ] });
  expect(open).not.toHaveBeenCalled();
});

it("can cancel an in-flight response and submit another question", async () => {
  let release: (response: Response) => void = () => {};
  const request = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }))
    .mockResolvedValue(Response.json({ answer: "Nouvelle réponse" }));
  vi.stubGlobal("fetch", request);
  render(<QueryClientProvider client={new QueryClient()}>
    <JetPanel available replaying={false} viewKey="test" flight={null} traffic={[]} filters={NO_FILTERS}
      setFilters={vi.fn()} openFlight={vi.fn()} openAirport={vi.fn()} menu={vi.fn()} />
  </QueryClientProvider>);
  const box = screen.getByRole("textbox");
  await waitFor(() => expect(box).toBeEnabled());
  fireEvent.change(box, { target: { value: "Pourquoi les avions ont-ils des ailes ?" } });
  fireEvent.submit(box.closest("form")!);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: /stop response|arrêter la réponse/i }));
  fireEvent.change(box, { target: { value: "Pourquoi le ciel est-il bleu ?" } });
  fireEvent.submit(box.closest("form")!);
  await screen.findByText("Nouvelle réponse");
  release(Response.json({ answer: "Réponse annulée" }));
  await waitFor(() => expect(screen.queryByText("Réponse annulée")).toBeNull());
});

it("renders a provisional response before the terminal frame and then stores it once", async () => {
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({ start(controller) { stream = controller; } });
  vi.stubGlobal("fetch", async () => new Response(body, { headers: { "Content-Type": "application/x-ndjson" } }));
  render(<QueryClientProvider client={new QueryClient()}>
    <JetPanel available replaying={false} viewKey="test" flight={null} traffic={[]} filters={NO_FILTERS}
      setFilters={vi.fn()} openFlight={vi.fn()} openAirport={vi.fn()} menu={vi.fn()} />
  </QueryClientProvider>);
  const box = screen.getByRole("textbox");
  await waitFor(() => expect(box).toBeEnabled());
  fireEvent.change(box, { target: { value: "Pourquoi les avions ont-ils un empennage ?" } });
  fireEvent.submit(box.closest("form")!);
  stream.enqueue(encoder.encode(JSON.stringify({ delta: "Stabilité" }) + "\n"));
  expect((await screen.findByText("Stabilité")).className).toBe("jet-stream");
  stream.enqueue(encoder.encode(JSON.stringify({ answer: "Stabilité et contrôle." }) + "\n"));
  stream.close();
  await screen.findByText("Stabilité et contrôle.");
  expect(screen.queryByText("Stabilité")).toBeNull();
});

it("never sends a question to the model when a local airport lookup fails with online AI off", async()=>{
  localStorage.setItem("skytrace-jet-cloud","false");
  const fetcher=vi.fn(async()=>Response.json({answer:"Unexpected model request"}));
  vi.stubGlobal("fetch",fetcher);
  try {
    render(<QueryClientProvider client={new QueryClient()}>
      <JetPanel available replaying={false} viewKey="" flight={null} traffic={[]} filters={NO_FILTERS}
        setFilters={vi.fn()} openFlight={vi.fn()} openAirport={vi.fn()} menu={vi.fn()}/>
    </QueryClientProvider>);
    const box=screen.getByRole("textbox");
    await waitFor(()=>expect(box).toBeEnabled());
    fireEvent.change(box,{target:{value:"Next departures there?"}});
    fireEvent.submit(box.closest("form")!);
    await waitFor(()=>expect(screen.queryByText("Next departures there?")).toBeTruthy());
    expect(await screen.findByText(/I need online AI|il me faut l.IA/i)).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
  } finally {localStorage.removeItem("skytrace-jet-cloud");}
});
