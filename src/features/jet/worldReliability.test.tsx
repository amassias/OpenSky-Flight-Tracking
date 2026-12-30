import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Airport, AirportConditionsResponse, Flight, FlightInfoResponse } from "../../shared/types";
import { NO_FILTERS } from "../map/mapFilters";
import { findOne } from "./answer";
import { parse } from "./criteria";
import JetPanel from "./JetPanel";
import { airframe } from "./lookups";
import { inRegion, regionOf } from "./regions";
import { timedSearch } from "./timedSearch";

const place = (icao: string, iata: string, name: string) => ({ icao, iata, name, city: name, country: "FR", match: "name" }) as Airport;
const nice = place("LFMN", "NCE", "Nice");
const bordeaux = place("LFBD", "BOD", "Bordeaux");
const toulouse = place("LFBO", "TLS", "Toulouse");
const heard = (icao24: string, callsign: string, extra: Partial<Flight> = {}) =>
  ({ icao24, callsign, time_position: Date.now() / 1000, latitude: 40, longitude: 20, on_ground: false, aircraft_type: "A388", ...extra }) as Flight;

beforeEach(() => {
  localStorage.setItem("skytrace-jet-cloud", "false");
  vi.stubGlobal("fetch", async () => { throw new Error("no network in this test"); });
});
afterEach(() => {
  cleanup();
  localStorage.removeItem("skytrace-jet-cloud");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function panel() {
  const client = new QueryClient();
  const ui = (airport?: Airport) => (
    <QueryClientProvider client={client}>
      <JetPanel available replaying={false} viewKey="" flight={null} traffic={[]} airport={airport} filters={NO_FILTERS}
        setFilters={vi.fn()} openFlight={vi.fn()} openAirport={vi.fn()} menu={vi.fn()} />
    </QueryClientProvider>
  );
  const view = render(ui());
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: /new conversation|nouvelle conversation/i }));
  return {
    select: (airport?: Airport) => view.rerender(ui(airport)),
    /** The dock closes the panel while an airport is being chosen. */
    reopen: async (airport?: Airport) => {
      view.unmount();
      render(ui(airport));
      await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
    },
    ask: async (question: string) => {
      const box = screen.getByRole("textbox");
      fireEvent.change(box, { target: { value: question } });
      fireEvent.submit(box.closest("form")!);
      expect(screen.getByRole("button", { name: /stop response|arrêter la réponse/i })).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole("button", { name: /stop response|arrêter la réponse/i })).toBeNull());
    },
  };
}

describe("the airport a weather question is about", () => {
  beforeEach(() => {
    vi.spyOn(api, "searchAirports").mockImplementation(async (q) => (q === "toulouse" ? [toulouse] : []));
    vi.spyOn(api, "airportConditions").mockImplementation(async (icao) => ({
      weather: { station: icao, raw: icao + " 291200Z 24008KT 9999", clouds: [] },
    }) as unknown as AirportConditionsResponse);
  });

  it("follows the selection when the visitor opens another airport", async () => {
    const jet = await panel();
    jet.select(nice);
    await jet.ask("Quel est le METAR ?");
    expect(api.airportConditions).toHaveBeenLastCalledWith("LFMN", expect.anything());
    jet.select(bordeaux);
    await jet.ask("Quel est le METAR ?");
    expect(api.airportConditions).toHaveBeenLastCalledWith("LFBD", expect.anything());
  });

  it("follows the selection after the panel was closed", async () => {
    const jet = await panel();
    jet.select(nice);
    await jet.ask("Quel est le METAR ?");
    await jet.reopen(bordeaux);
    await jet.ask("Quel est le METAR ?");
    expect(api.airportConditions).toHaveBeenLastCalledWith("LFBD", expect.anything());
  });

  it("keeps an airport named in the chat until the selection changes", async () => {
    const jet = await panel();
    jet.select(nice);
    await jet.ask("METAR de Toulouse");
    await jet.ask("Quel est le METAR ?");
    expect(vi.mocked(api.airportConditions).mock.calls.map(([icao]) => icao)).toEqual(["LFBO"]);
    jet.select(bordeaux);
    await jet.ask("Quel est le METAR ?");
    expect(api.airportConditions).toHaveBeenLastCalledWith("LFBD", expect.anything());
  });
});

describe("a world that could not be read", () => {
  beforeEach(() => {
    vi.spyOn(api, "globalSnapshot").mockRejectedValue(new Error("503"));
    vi.spyOn(api, "aircraftByType").mockResolvedValue({ "896180": "A388" });
  });

  it.each([
    ["trouve un A380", /recherche mondiale n’a pas abouti/],
    ["montre les A380", /recherche mondiale n’a pas abouti/],
    ["Find an A380 worldwide", /worldwide search did not complete/],
    ["Trouve un A380 en vol depuis plus de 5 heures", /recherche mondiale n’a pas abouti/],
  ])("is not reported as no match: %s", async (question, said) => {
    const jet = await panel();
    await jet.ask(question);
    expect(screen.getByText(said)).toBeTruthy();
  });

  it.each(["flights from Europe to Asia", "flights to Tokyo over Japan", "cargo flights to Paris"])("costs no paid page for a route: %s", async (question) => {
    const paid = [vi.spyOn(api, "flightInfo"), vi.spyOn(api, "airportSchedule")];
    const jet = await panel();
    await jet.ask(question);
    expect(screen.getByText(/worldwide search did not complete/)).toBeTruthy();
    for (const page of paid) expect(page).not.toHaveBeenCalled();
  });

  it("takes an empty route table for a failure", async () => {
    vi.mocked(api.globalSnapshot).mockResolvedValue({ states: [heard("896180", "UAE73")] } as never);
    vi.spyOn(api, "globalRoutes").mockResolvedValue({ time: Date.now() / 1000, airborne: 1, routes: {}, lost_fields: [], lost: [] } as never);
    const jet = await panel();
    await jet.ask("cargo flights from Paris to New York");
    expect(screen.getByText(/worldwide search did not complete/)).toBeTruthy();
  });

  it("still says where aircraft are when only the routes are missing", async () => {
    vi.mocked(api.globalSnapshot).mockResolvedValue({ states: [{ ...heard("896180", "UAE73"), latitude: 40.4, longitude: -3.7, on_ground: false }] } as never);
    vi.spyOn(api, "globalRoutes").mockRejectedValue(new Error("503"));
    const jet = await panel();
    await jet.ask("planes over Spain");
    expect(screen.getByText(/Spain: I found one in the air/)).toBeTruthy();
  });

  it("covers a failure of the type list", async () => {
    vi.mocked(api.globalSnapshot).mockResolvedValue({ states: [heard("896180", "UAE73")] } as never);
    vi.mocked(api.aircraftByType).mockRejectedValue(new Error("503"));
    const jet = await panel();
    await jet.ask("trouve un A380");
    expect(screen.getByText(/recherche mondiale n’a pas abouti/)).toBeTruthy();
  });

  it("does not say that an airframe is on the ground", async () => {
    vi.spyOn(api, "aircraftLookup").mockResolvedValue({ success: true, icao24: "020066", registration: "CN-ROE", registry: null });
    vi.spyOn(api, "airframeHistory").mockResolvedValue({ history: [], airframe: {} } as never);
    vi.spyOn(api, "flightInfo").mockRejectedValue(new Error("503"));
    const { signal } = new AbortController();
    expect((await airframe("CN-ROE", false, null, signal)).answer).toContain("I don’t know whether it is in the air");
    expect((await airframe("CN-ROE", false, [], signal)).answer).toContain("not in the air on my live feed");
  });
});

describe("totals over the world", () => {
  const world = { fr: false, filters: NO_FILTERS, world: true };
  const a380 = { type: "A388", mode: "find" } as const;

  it("says when the data is partial, whatever was found", () => {
    const traffic = [heard("a1", "UAE1"), heard("a2", "UAE2")];
    for (const list of [traffic, traffic.slice(1), []])
      expect(findOne(a380, { ...world, traffic: list, partial: true }).answer).toContain("data is partial");
    expect(findOne({ ...a380, sort: "highest" }, { ...world, traffic: [heard("a1", "UAE1", { baro_altitude: 9000 })], partial: true }).answer).toContain("data is partial");
    expect(findOne(a380, { ...world, fr: true, traffic, partial: true }).answer).toContain("données mondiales sont partielles");
    expect(findOne(a380, { ...world, traffic }).answer).not.toContain("partial");
  });
  it("counts a match left out for its old position as missing", () => {
    const old = { time_position: Date.now() / 1000 - 600 };
    expect(findOne(a380, { ...world, traffic: [heard("a1", "UAE1"), heard("a2", "UAE2", old)] }).answer).toContain("data is partial");
    expect(findOne(a380, { ...world, traffic: [heard("a1", "UAE1"), heard("a2", "AFR2", { ...old, aircraft_type: "A320" })] }).answer).not.toContain("partial");
  });
  it("never counts an aircraft on the ground as in the air", () => {
    expect(findOne(a380, { ...world, traffic: [heard("a1", "UAE1"), heard("a2", "UAE2", { on_ground: true })] }).count).toBe(1);
  });
  it("passes on that the snapshot is degraded", async () => {
    vi.spyOn(api, "globalSnapshot").mockResolvedValue({ degraded: true, states: [heard("896180", "UAE73")] } as never);
    vi.spyOn(api, "aircraftByType").mockResolvedValue({ "896180": "A388" });
    const jet = await panel();
    await jet.ask("trouve un A380");
    expect(screen.getByText(/données mondiales sont partielles/)).toBeTruthy();
  });
});

describe("type, time in the air and part of the world together", () => {
  it.each([
    ["Find an A380 airborne for >5 hours arriving in Asia", "asia"],
    ["A380 airborne for more than 5 hours arriving in Asia", "asia"],
    ["Find an A380 that has been in the air for more than 5 hours and will land in Asia", "asia"],
    ["Trouve un A380 en vol depuis plus de 5 heures qui arrive en Asie", "asie"],
    ["Un A380 en vol depuis plus de 5h à destination de l’Asie", "asie"],
  ])("reads every constraint of %s", (question, to) => {
    expect(parse(question, [])).toMatchObject({ type: "A388", to, mode: "find", duration: { kind: "elapsed", op: ">", minutes: 300 } });
  });
  it("reads symbols and keeps a landing place apart from time left", () => {
    expect(parse("un vol de >= 7h", [])?.duration).toMatchObject({ op: ">=", minutes: 420 });
    expect(parse("Find a flight lasting more than 5 hours landing in Asia", [])).toMatchObject({ to: "asia", duration: { kind: "total" } });
    expect(parse("Find a flight landing in less than 40 minutes", [])?.duration).toMatchObject({ kind: "remaining", op: "<", minutes: 40 });
  });
  it("places airports by their ICAO code", () => {
    expect(["Asie", "asia", "Moyen-Orient", "North America"].map((name) => !!regionOf(name))).toEqual([true, true, true, true]);
    expect(regionOf("nice")).toBeUndefined();
    for (const code_icao of ["OMDB", "RJTT", "VHHH", "WSSS", "ZBAA", "VIDP", "RKSI"]) expect(inRegion("asia", { code_icao })).toBe(true);
    for (const code_icao of ["EGLL", "KJFK", "YSSY", "FAOR", "LTFM"]) expect(inRegion("asia", { code_icao })).toBe(false);
    expect(inRegion("asia", { code_iata: "DXB" })).toBe(false);
    expect(inRegion("nice", null)).toBe(true);
  });

  const row = (candidate: Flight, code_icao: string, code_iata: string, hours: number) => ({
    success: true, icao24: candidate.icao24, callsign: candidate.callsign,
    flightaware: {
      provider: "FlightAware", matches_current_flight: true,
      actual_off: new Date(Date.now() - hours * 3_600_000).toISOString(),
      origin: { code_icao: "EGLL", code_iata: "LHR" }, destination: { code_icao, code_iata },
    },
  }) as FlightInfoResponse;
  const flights = [heard("a1", "BAW1"), heard("a2", "UAE2"), heard("a3", "SIA3")];
  const rows = [row(flights[0], "KJFK", "JFK", 6), row(flights[1], "OMDB", "DXB", 3), row(flights[2], "WSSS", "SIN", 6)];
  const search = (question: string, traffic: Flight[]) => timedSearch({
    criteria: parse(question, [])!, traffic, fr: false, signal: new AbortController().signal, progress: () => {},
    read: async (flight) => rows.find((item) => item.icao24 === flight.icao24),
  });

  it("only returns a flight whose timetable meets them all", async () => {
    const question = "Find an A380 airborne for >5 hours arriving in Asia";
    const { found } = await search(question, flights);
    expect(found.result?.callsign).toBe("SIA3");
    expect(found.answer).toContain("LHR → SIN");
    expect((await search(question, flights.slice(0, 2))).found).toMatchObject({ result: undefined, notice: true });
  });
  it("checks the arrival without a duration too", async () => {
    expect((await search("Find an A380 arriving in Asia", flights.slice(0, 2))).found.result?.callsign).toBe("UAE2");
  });
  it("searches the world from the panel instead of looking for an airport called Asia", async () => {
    vi.spyOn(api, "globalSnapshot").mockResolvedValue({ states: flights } as never);
    vi.spyOn(api, "aircraftByType").mockResolvedValue({ a1: "A388", a2: "A388", a3: "A388" });
    vi.spyOn(api, "flightInfo").mockImplementation(async (icao24) => rows.find((item) => item.icao24 === icao24)!);
    const airports = vi.spyOn(api, "searchAirports").mockResolvedValue([]);
    const jet = await panel();
    await jet.ask("Find an A380 airborne for >5 hours arriving in Asia");
    expect(screen.getByText(/SIA3 LHR → SIN/)).toBeTruthy();
    expect(airports).not.toHaveBeenCalled();
  });
});

it("retains a duration when an unavailable board is followed by a worldwide search", async () => {
  vi.spyOn(api, "searchAirports").mockResolvedValue([{ ...nice, icao: "LFPG", iata: "CDG", city: "Paris" }]);
  vi.spyOn(api, "globalSnapshot").mockRejectedValue(Error("offline"));
  vi.spyOn(api, "airportBoard").mockRejectedValue(Error("offline"));
  vi.spyOn(api, "airportSchedule").mockRejectedValue(Error("offline"));
  const jet = await panel();
  await jet.ask("un vol de plus de 7 h au départ de Paris");
  await jet.ask("sur toute la carte");
  await jet.ask("plutôt temps restant");
  const answers = [...document.querySelectorAll(".jet-answer article p")].map(p => p.textContent);
  expect(answers.slice(-2)).toHaveLength(2);
  for (const answer of answers.slice(-2)) {
    expect(answer).toMatch(/Durées vérifiables/);
    expect(answer).not.toContain("Paris");
  }
});

it("keeps all airport candidates for a code follow-up without selecting one", async () => {
  const options = [
    { ...nice, name: "Doha International", city: "Doha", icao: "OTBD", iata: "DIA", country: "QA" },
    { ...nice, name: "Hamad International", city: "Doha", icao: "OTHH", iata: "DOH", country: "QA" },
  ];
  vi.spyOn(api, "searchAirports").mockResolvedValue(options);
  const jet = await panel();
  await jet.ask("Doha IATA code");
  await jet.ask("ICAO code");
  expect([...document.querySelectorAll(".jet-options li")].map((item) => item.textContent)).toEqual(["Doha InternationalDIA, Qatar", "Hamad InternationalDOH, Doha, Qatar"]);
});

const paris = { ...place("LFPG", "CDG", "Charles de Gaulle International Airport"), city: "Paris", airport_type: "large_airport", scheduled_service: true } as Airport;
const replies = () => [...document.querySelectorAll(".jet-answer article p")].map((p) => p.textContent?.trim());

it.each(["open up chales de gaulles airport", "open up charles de gaulle airport", "aéroport charles de gaulles", "hey jet can you pull up chales de gaulles airpot please", "emmène-moi à l’aéroport chales de gaulle stp"])("finds the airport meant by “%s”", async (question) => {
  vi.spyOn(api, "searchAirports").mockImplementation(async (q) => /^cha\w+ de gaul\w*$/.test(q) ? [{ ...paris, match: q === "charles de gaulle" ? "name" : "close" } as Airport] : []);
  const jet = await panel();
  await jet.ask(question);
  expect(replies().at(-1)).toContain("CDG / LFPG");
  // The conversation keeps the question as it was typed.
  expect(document.querySelector(".jet-answer")?.textContent).toContain(question);
});

it("asks which airport is meant, and a press on one finishes the question", async () => {
  const lyon = { ...place("LFLL", "LYS", "Lyon Saint-Exupery"), city: "Lyon" };
  const search = vi.spyOn(api, "searchAirports").mockImplementation(async (q) => q.toUpperCase() === "LYS" ? [{ ...lyon, match: "code" } as Airport]
    : q === "lyom" ? [{ ...lyon, match: "similar" }, { ...nice, match: "similar" }] as Airport[] : []);
  const jet = await panel();
  await jet.ask("open up lyom airport");
  expect(replies().at(-1)).toBe("Which airport do you mean?");
  fireEvent.click(screen.getByRole("button", { name: /Lyon Saint-Exupery/ }));
  await waitFor(() => expect(replies().at(-1)).toContain("LYS / LFLL"));
  expect(search).toHaveBeenCalledWith("lys", expect.anything());
  // Answered: the choices are gone.
  expect(document.querySelector(".jet-options")).toBeNull();
});

it("offers a doubtful place in a flight or weather question too", async () => {
  vi.spyOn(api, "searchAirports").mockImplementation(async (q) => q.includes("lyom") ? [{ ...bordeaux, match: "similar" } as Airport] : []);
  vi.spyOn(api, "globalSnapshot").mockRejectedValue(Error("offline"));
  const jet = await panel();
  for (const question of ["météo à lyom", "trouve un vol vers lyom"]) {
    await jet.ask(question);
    expect(replies().at(-1)).toBe("Tu parles de celui-ci ?");
    expect(screen.getByRole("button", { name: /^Bordeaux/ })).toBeTruthy();
  }
});

it("does not take ordinary words for a mistyped airport without asking", async () => {
  vi.spyOn(api, "searchAirports").mockResolvedValue([{ ...bordeaux, match: "close" } as Airport]);
  const jet = await panel();
  await jet.ask("pilote");
  expect(replies().at(-1)).toBe("Do you mean this one?");
});

it("reports which route could not be verified and keeps both ends for a reversal", async () => {
  vi.spyOn(api, "searchAirports").mockImplementation(async q => [q === "nice" ? nice : bordeaux]);
  vi.spyOn(api, "globalSnapshot").mockRejectedValue(Error("offline"));
  vi.spyOn(api, "airportBoard").mockRejectedValue(Error("offline"));
  vi.spyOn(api, "airportSchedule").mockRejectedValue(Error("offline"));
  const jet = await panel();
  await jet.ask("vol de Nice à Bordeaux");
  await jet.ask("dans le sens inverse");
  const answers = [...document.querySelectorAll(".jet-answer article p")].map(p => p.textContent);
  expect(answers.at(-2)).toMatch(/Nice → Bordeaux/i);
  expect(answers.at(-1)).toMatch(/Bordeaux → Nice/i);
});
