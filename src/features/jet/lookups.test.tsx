import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport, AirportScheduleResponse, FlightAwareDetails } from "../../shared/types";
import { NO_FILTERS } from "../map/mapFilters";
import { parse } from "./criteria";
import JetPanel from "./JetPanel";
import { airframe, fromLookup, parseLookup } from "./lookups";

const airport = (icao: string, iata: string, city: string, latitude: number, longitude: number) =>
  ({ icao, iata, city, name: city, latitude, longitude, match: "name" }) as Airport;
const orly = airport("LFPO", "ORY", "Orly (near Paris)", 48.72, 2.38);
const marrakech = airport("GMMX", "RAK", "Marrakech", 31.6, -8.04);
const row: FlightAwareDetails = {
  provider: "FlightAware", ident: "TVF3017", atc_ident: "TVF31AB", ident_iata: "TO3017", airline_name: "Transavia France",
  origin: { code_icao: "GMMX", code_iata: "RAK", city: "Marrakech", timezone: "Africa/Casablanca" },
  destination: { code_icao: "LFPO", code_iata: "ORY", city: "Orly (near Paris)", timezone: "Europe/Paris" },
  scheduled_out: "2099-01-01T17:30:00Z", scheduled_in: "2099-01-01T20:55:00Z",
};
const schedule = (flights: FlightAwareDetails[]) => ({ available: true, flights }) as unknown as AirportScheduleResponse;

describe("reading a question for the site's data", () => {
  it.each([
    ["tu peux me dire le temps de trajet moyen d'un orly marrakech", { between: ["orly", "marrakech"] }],
    ["Combien de temps de vol entre Paris et New York ?", { from: "paris", to: "new york" }],
    ["durée du vol de Lyon à Alger", { from: "lyon", to: "alger" }],
    ["how long is the flight from London to Dubai", { from: "london", to: "dubai" }],
  ])("%s", (question, places) => expect(parseLookup(question)).toEqual({ kind: "trip", ...places }));

  it("reads a registration and a request for emergencies", () => {
    expect(parseLookup("où est l'avion F-HXSD ?")).toEqual({ kind: "aircraft", ident: "F-HXSD" });
    expect(parseLookup("y a-t-il des urgences en ce moment ?")).toEqual({ kind: "emergencies" });
  });
  it.each(["il atterrit dans combien de temps ?", "c'est quoi le code d'urgence 7700 ?", "combien de places dans un A320-200 ?", "combien de temps reste-t-il ?"])(
    "leaves %s alone", (question) => expect(parseLookup(question)).toBeUndefined());
  it("refuses a proposal with anything unexpected", () => {
    expect(fromLookup({ do: "trip", from: "Orly", to: "Marrakech" })).toEqual({ kind: "trip", from: "orly", to: "marrakech" });
    expect(fromLookup({ do: "trip", from: "Orly", to: "Marrakech", url: "x" })).toBeUndefined();
    expect(fromLookup({ do: "aircraft", query: "../x" })).toBeUndefined();
  });
  it.each([
    ["tu peux m'ouvrir un vol en provenance de marrakech", { from: "marrakech", open: true }],
    ["tu peux m'ouvrir un vol en provenance d'orly", { from: "orly", open: true }],
    ["ouvre un vol pour Rome", { to: "rome", open: true }],
  ])("%s", (question, wanted) => expect(parse(question, [])).toMatchObject({ ...wanted, mode: "find" }));
  it("still reads 'ouvre Nice' as a place to fly to", () => expect(parse("ouvre Nice", [])).toBeUndefined());
});

describe("asking the panel", () => {
  const openFlight = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", async () => { throw new Error("no model in this test"); });
    vi.spyOn(api, "searchAirports").mockImplementation(async (q) => (q === "orly" ? [orly] : q === "marrakech" ? [marrakech] : []));
    vi.spyOn(api, "airportBoard").mockResolvedValue({ departures: [], arrivals: [] } as never);
    vi.spyOn(api, "callsignLookup").mockResolvedValue({ success: true, found: false, aircraft: null });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); openFlight.mockReset(); });
  async function ask(question: string) {
    render(<QueryClientProvider client={new QueryClient()}>
      <JetPanel available replaying={false} viewKey="" flight={null} traffic={[]} filters={NO_FILTERS}
        setFilters={vi.fn()} openFlight={openFlight} openAirport={vi.fn()} menu={vi.fn()} />
    </QueryClientProvider>);
    const box = screen.getByRole("textbox");
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.change(box, { target: { value: question } });
    fireEvent.submit(box.closest("form")!);
  }

  const now = () => Date.now() / 1000;
  const flying = { icao24: "39abcd", callsign: "TVF31AB", latitude: 40, longitude: -3, on_ground: false, baro_altitude: 11000, true_track: 30 };
  const world = (states: object[], routes: Record<string, string> = {}, lost: unknown[] = []) => {
    vi.spyOn(api, "globalSnapshot").mockResolvedValue({ states: states.map((state) => ({ ...state, time_position: now() })) } as never);
    vi.spyOn(api, "globalRoutes").mockResolvedValue({ time: now(), airborne: 9, routes, lost } as never);
    vi.spyOn(api, "mapAirports").mockResolvedValue([orly, marrakech].map((item) => ({ ...item, airport_type: "large_airport" })));
    return vi.spyOn(api, "airportSchedule");
  };

  it("opens a flight from a city, wherever it is in the world, without a paid page", async () => {
    const paid = world([flying, { ...flying, icao24: "39abce", callsign: "TVF99ZZ" }], { TVF31AB: "GMMX-LFPO", TVF99ZZ: "LFPO-GMMX" });
    vi.mocked(api.callsignLookup).mockImplementation(async (callsign) => ({ success: true, found: true, aircraft: { ...flying, callsign, time_position: now() } }) as never);
    await ask("tu peux m'ouvrir un vol en provenance de marrakech");
    await waitFor(() => expect(openFlight).toHaveBeenCalledWith(expect.objectContaining({ icao24: "39abcd" })));
    expect(screen.getByText(/Au départ de Marrakech : J’en trouve un en vol/)).toBeTruthy();
    expect(paid).not.toHaveBeenCalled();
  });

  it("tells a flight lost from sight apart from no flight, and offers what to ask next", async () => {
    world([flying], { TVF99ZZ: "LFPO-GMMX" }, [["39abcd", "TVF31AB", "GMMX-LFPO", now() - 600, 36, -6]]);
    await ask("trouve un vol marrakech orly");
    expect(await screen.findByText(/TVF31AB \(RAK → ORY\), reçu pour la dernière fois/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Orly → Marrakech/ })).toBeTruthy();
  });

  it("times a journey from the timetables, not from the model", async () => {
    vi.spyOn(api, "airportSchedule").mockImplementation(async (icao, mode) =>
      schedule(icao === "GMMX" && mode === "departure" ? [row] : []));
    await ask("tu peux me dire le temps de trajet moyen d'un marrakech orly");
    expect(await screen.findByText(/Marrakech → Orly : environ 3 h 25/)).toBeTruthy();
  });
});

it("finds an airframe that took off after the world snapshot", async () => {
  vi.spyOn(api, "aircraftLookup").mockResolvedValue({ success: true, icao24: "020066", registration: "CN-ROE", registry: null });
  vi.spyOn(api, "airframeHistory").mockResolvedValue({ history: [], airframe: {} } as never);
  vi.spyOn(api, "flightInfo").mockResolvedValue({ live_state: { icao24: "020066", callsign: "RAM640B", time_position: Date.now() / 1000, on_ground: false, latitude: 33, longitude: -7 } } as never);
  const found = await airframe("CN-ROE", true, [], new AbortController().signal);
  expect(found.answer).toContain("RAM640B");
  expect(found.flight?.icao24).toBe("020066");
  vi.restoreAllMocks();
});

describe("a search by type beyond the view", () => {
  afterEach(() => vi.restoreAllMocks());
  it.each(["trouve un A380", "montre les A380", "combien d'A380 en vol en ce moment ?"])("%s", async (question) => {
    vi.spyOn(api, "globalSnapshot").mockResolvedValue({ states: [{ icao24: "896180", callsign: "UAE73", time_position: Date.now() / 1000, latitude: 40, longitude: 20, on_ground: false }] } as never);
    const types = vi.spyOn(api, "aircraftByType").mockResolvedValue({ "896180": "A388" });
    const setFilters = vi.fn();
    render(<QueryClientProvider client={new QueryClient()}>
      <JetPanel available replaying={false} viewKey="" flight={null} traffic={[]} filters={NO_FILTERS}
        setFilters={setFilters} openFlight={vi.fn()} openAirport={vi.fn()} menu={vi.fn()} />
    </QueryClientProvider>);
    const box = screen.getAllByRole("textbox").at(-1)!;
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.click(screen.getAllByRole("button", { name: /new conversation|nouvelle conversation/i }).at(-1)!);
    fireEvent.change(box, { target: { value: question } });
    fireEvent.submit(box.closest("form")!);
    expect(await screen.findByText("UAE73")).toBeTruthy();
    expect(types).toHaveBeenCalledWith("A388", expect.anything());
    expect(setFilters).not.toHaveBeenCalled();
  });
});
