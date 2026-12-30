import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { setReplayTime, startReplay, stopReplay } from "../features/flights/replay";
import type { Airport, Flight } from "../shared/types";

const map = vi.hoisted(() => ({ renders: 0, props: {} as { liveAvailable?: boolean; selectedFlight?: Flight | null; airport?: Airport | null } }));
vi.mock("../features/map/components/FlightMap", () => ({
  FlightMap: (props: typeof map.props) => { map.renders++; map.props = props; return <div>Map</div>; },
}));

const paris = { icao: "LFPG", iata: "CDG", name: "Charles de Gaulle", display_name: "Charles de Gaulle (CDG)", country: "FR", region: "Paris", latitude: 49, longitude: 2.5 };
const orly = { ...paris, icao: "LFPO", iata: "ORY", name: "Orly", display_name: "Orly (ORY)" };
const MORNING = 1_750_000_000;
const movement = (callsign: string, time: number) => ({ icao24: "39abcd", callsign, airline_name: "Air France", departure_airport: "LFPG", arrival_airport: "EGLL", first_seen: time, last_seen: time + 5_000, primary_time: time, status: "completed" });
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

function open(address: string, answers: Record<string, () => Promise<Response>> = {}) {
  window.history.replaceState(null, "", address);
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
    const { pathname } = new URL(String(input), "http://localhost");
    if (answers[pathname]) return answers[pathname]();
    if (pathname === "/api/health") return json({ success: true, credentials_configured: true });
    if (["/api/airports", "/api/search-airports", "/api/map-airports"].includes(pathname)) return json([paris]);
    if (pathname === "/api/flights") return json({ success: true, airport: "LFPG", airport_meta: paris, mode: "departure", date: "2025-06-15", count: 2, summary: {}, flights: [movement("AFR200", MORNING + 20_000), movement("AFR100", MORNING)] });
    return json({}, 503);
  }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })}><App /></QueryClientProvider>);
}
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 400)); });

afterEach(() => { vi.unstubAllGlobals(); act(() => stopReplay()); });

it("keeps the live feed when the health probe fails", async () => {
  open("/", { "/api/health": () => json({ error: "bad gateway" }, 502) });
  await settle();
  expect(map.props.liveAvailable).toBe(true);
});

it("stops the live feed when the server says it has none", async () => {
  open("/", { "/api/health": () => json({ success: true, live_available: false }) });
  await waitFor(() => expect(map.props.liveAvailable).toBe(false));
});

it("opens the flight of a history link, not the airframe's other departure of the day", async () => {
  open(`/?airport=LFPG&mode=departure&view=history&date=2025-06-15&icao24=39abcd&time=${MORNING}`);
  await waitFor(() => expect(map.props.selectedFlight?.callsign).toBe("AFR100"));
});

it("keeps an airport link whose lookup failed, and opens it on a second try", async () => {
  let down = true;
  open("/?airport=LFPO&mode=departure", { "/api/search-airports": () => down ? json({ error: "bad gateway" }, 502) : json([orly]) });
  expect(await screen.findByText("The airport LFPO could not be loaded")).toBeInTheDocument();
  expect(window.location.search).toContain("airport=LFPO");
  down = false;
  await userEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(map.props.airport?.icao).toBe("LFPO"));
});

it("does not render the app at every frame of a replay", async () => {
  open("/");
  await settle();
  act(() => startReplay(1));
  const before = map.renders;
  for (let frame = 0; frame < 60; frame++) act(() => setReplayTime(frame + 2));
  expect(map.renders - before).toBeLessThan(3);
});
