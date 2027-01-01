import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { ensureLanguage, setLanguage } from "../../shared/i18n";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OmniSearch } from "./OmniSearch";
import { looksLikeRegistration } from "../../features/flights/airframe";
import type { Airport, LiveAircraft } from "../../shared/types";

const airport: Airport = { icao: "LFPG", iata: "CDG", name: "Paris Charles de Gaulle", display_name: "Paris Charles de Gaulle (CDG)", country: "FR", region: "Île-de-France", latitude: 49, longitude: 2.5 };
const aircraft = [
  { icao24: "39abcd", callsign: "AFR123", airline_name: "Air France", registration: "F-HABC", aircraft_type: "A359" },
  { icao24: "400001", callsign: "BAW9", airline_name: "British Airways", registration: "G-EUUU", aircraft_type: "A320" },
] as LiveAircraft[];

afterEach(() => vi.unstubAllGlobals());

function renderSearch(props: Partial<React.ComponentProps<typeof OmniSearch>> = {}) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([airport]), { headers: { "Content-Type": "application/json" } })));
  const onSelectAircraft = vi.fn();
  const onSelectAirport = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const search = (overrides: Partial<React.ComponentProps<typeof OmniSearch>> = {}) => (
    <QueryClientProvider client={client}>
      <OmniSearch aircraft={aircraft} recent={[]} popular={[airport]} onSelectAircraft={onSelectAircraft} onSelectAirport={onSelectAirport} {...props} {...overrides} />
    </QueryClientProvider>
  );
  const { rerender } = render(search());
  return {
    onSelectAircraft, onSelectAirport,
    input: screen.getByRole("combobox", { name: /search flights and airports/i }),
    updateAircraft: (updated: LiveAircraft[]) => rerender(search({ aircraft: updated })),
  };
}

describe("OmniSearch", () => {
  it("keeps an older observation selectable and shows its age in search", async () => {
    const delayed = { ...aircraft[0], time_position: Math.floor(Date.now() / 1000) - 125 };
    const { input, onSelectAircraft } = renderSearch({ aircraft: [delayed] });
    await userEvent.type(input, "AFR123");
    const option = await screen.findByRole("option", { name: /AFR123.*Seen 2m/ });
    await userEvent.click(option);
    expect(onSelectAircraft).toHaveBeenCalledWith(delayed);
  });

  it("finds an aircraft by the flight number printed on a ticket", async () => {
    const { input, onSelectAircraft } = renderSearch();
    await userEvent.type(input, "AF123{Enter}");
    expect(onSelectAircraft).toHaveBeenCalledWith(expect.objectContaining({ callsign: "AFR123" }));
  });

  it("finds aircraft on the map by callsign, registration or type and selects one with Enter", async () => {
    const { input, onSelectAircraft } = renderSearch();
    await userEvent.type(input, "f-ha");
    expect(await screen.findByRole("option", { name: /AFR123/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /BAW9/ })).not.toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    expect(onSelectAircraft).toHaveBeenCalledWith(aircraft[0]);
  });

  it("looks airports up in the same field", async () => {
    const { input, onSelectAirport } = renderSearch();
    await userEvent.type(input, "paris");
    await userEvent.click(await screen.findByRole("option", { name: /Paris Charles de Gaulle/ }));
    expect(onSelectAirport).toHaveBeenCalledWith(airport);
  });

  it("suggests airports before anything is typed", async () => {
    const { input } = renderSearch();
    await userEvent.click(input);
    expect(await screen.findByRole("option", { name: /Paris Charles de Gaulle/ })).toBeInTheDocument();
  });

  it("explains an empty result instead of staying silent", async () => {
    const { input } = renderSearch({ aircraft: [] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { headers: { "Content-Type": "application/json" } })));
    await userEvent.type(input, "zzzz");
    expect(await screen.findByText(/No live aircraft or airport matches/)).toBeInTheDocument();
  });

  it("recognises what can name one airframe and leaves callsigns alone", () => {
    for (const value of ["F-HBXA", "g-euuu", "N283VA", "N1", "3986e0", "OE-LQG"]) expect(looksLikeRegistration(value)).toBe(true);
    for (const value of ["AFR123", "paris", "BAW9", "A320", "F-", ""]) expect(looksLikeRegistration(value)).toBe(false);
  });

  it("looks a registration up even when the aircraft is not on the map", async () => {
    const onSelectAirframe = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/aircraft-lookup") {
        return new Response(JSON.stringify({ success: true, icao24: "3986e0", registration: "F-HBXA", registry: { owner: "Air France HOP", type: "EMB-170 STD" } }), { headers: { "Content-Type": "application/json" } });
      }
      return new Response("[]", { headers: { "Content-Type": "application/json" } });
    });
    const { input } = renderSearch({ aircraft: [], onSelectAirframe });
    vi.stubGlobal("fetch", fetchMock);
    await userEvent.type(input, "F-HBXA");
    const option = await screen.findByRole("option", { name: /F-HBXA/ });
    expect(option).toHaveTextContent("Air France HOP");
    expect(screen.getByText("Airframe by registration")).toBeInTheDocument();
    await userEvent.click(option);
    expect(onSelectAirframe).toHaveBeenCalledWith("3986e0", "F-HBXA", { owner: "Air France HOP", type: "EMB-170 STD" });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("callsign"))).toBe(false);
  });

  it("keeps the active airport when a late airframe result is inserted above it", async () => {
    const onSelectAirframe = vi.fn();
    const { input, onSelectAirport } = renderSearch({ aircraft: [], onSelectAirframe });
    let respondWithAirframe: ((response: Response) => void) | undefined;
    vi.stubGlobal("fetch", vi.fn(async (request: RequestInfo | URL) => {
      if (new URL(String(request)).pathname === "/api/aircraft-lookup") {
        return new Promise<Response>((resolve) => { respondWithAirframe = resolve; });
      }
      return Response.json([airport]);
    }));

    await userEvent.type(input, "F-HBXA");
    const airportOption = await screen.findByRole("option", { name: /Paris Charles de Gaulle/ });
    await userEvent.keyboard("{ArrowDown}");
    const airportId = airportOption.id;
    expect(input).toHaveAttribute("aria-activedescendant", airportId);
    expect(respondWithAirframe).toBeDefined();
    respondWithAirframe?.(Response.json({ success: true, icao24: "3986e0", registration: "F-HBXA" }));
    await screen.findByRole("option", { name: /F-HBXA/ });

    expect(airportOption).toHaveAttribute("id", airportId);
    expect(input).toHaveAttribute("aria-activedescendant", airportId);
    expect(airportOption).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(onSelectAirport).toHaveBeenCalledWith(airport);
    expect(onSelectAirframe).not.toHaveBeenCalled();
  });

  it("does not open a different option when the explicitly active aircraft disappears", async () => {
    const { input, onSelectAircraft, onSelectAirport, updateAircraft } = renderSearch();
    await userEvent.type(input, "AFR123");
    const airportOption = await screen.findByRole("option", { name: /Paris Charles de Gaulle/ });
    await userEvent.keyboard("{ArrowUp}");
    const aircraftOption = screen.getByRole("option", { name: /AFR123/ });
    expect(aircraftOption).toHaveAttribute("aria-selected", "true");

    updateAircraft([]);
    expect(input).not.toHaveAttribute("aria-activedescendant");
    expect(airportOption).toHaveAttribute("aria-selected", "false");
    await userEvent.keyboard("{Enter}");
    expect(onSelectAircraft).not.toHaveBeenCalled();
    expect(onSelectAirport).not.toHaveBeenCalled();

    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(onSelectAirport).toHaveBeenCalledWith(airport);
  });

  it("finds a complete callsign outside the map without substituting a past aircraft", async () => {
    const selected = vi.fn();
    renderSearch({ onSelectAircraft: selected });
    const distant = { icao24: "406a02", callsign: "BAW52T", latitude: 48.6, longitude: -3, squawk: "2021" };
    vi.stubGlobal("fetch", vi.fn(async input => {
      const url = new URL(String(input));
      const body = url.pathname === "/api/callsign-lookup" ? { success: true, found: true, aircraft: distant } : [];
      return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
    }));
    await userEvent.type(screen.getByRole("combobox"), "BAW52T");
    await userEvent.click(await screen.findByRole("option", { name: /BAW52T/ }));
    expect(selected).toHaveBeenCalledWith(distant);
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("callsign=BAW52T"))).toBe(true);
  });

});

describe("OmniSearch source failures", () => {
  afterEach(() => { act(() => setLanguage("en")); window.localStorage.clear(); });

  function renderWith(answers: (path: string) => Response) {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => answers(new URL(String(input)).pathname)));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><OmniSearch aircraft={[]} recent={[]} popular={[]} onSelectAircraft={vi.fn()} onSelectAirport={vi.fn()} onSelectAirframe={vi.fn()} /></QueryClientProvider>);
    return screen.getByRole("combobox");
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("reports a failing registry and keeps the airport results", async () => {
    const input = renderWith((path) => path === "/api/aircraft-lookup" ? json({ success: false, error: "down" }, 503) : json([airport]));
    await userEvent.type(input, "F-HABC");
    expect(await screen.findByText(/Aircraft registry is unavailable/)).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Charles de Gaulle/ })).toBeInTheDocument();
  });

  it("does not claim there is no match while a source is failing", async () => {
    const input = renderWith((path) => path === "/api/search-airports" ? json({ success: false, error: "down" }, 503) : json({ success: true }));
    await userEvent.type(input, "zzzz");
    expect(await screen.findByText(/Airport search is unavailable/)).toBeInTheDocument();
    expect(screen.queryByText(/No live aircraft or airport matches/)).not.toBeInTheDocument();
  });

  it("treats an unknown registration as an empty result, in French too", async () => {
    await ensureLanguage("fr");
    act(() => setLanguage("fr"));
    const input = renderWith((path) => path === "/api/aircraft-lookup" ? json({ success: false, error: "No aircraft found" }, 400) : json([]));
    await userEvent.type(input, "F-ZZZZ");
    expect(await screen.findByText(/Aucun avion en direct ni aéroport ne correspond/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

it("keeps suggestions out of the tab order and dismisses on keyboard exit", async () => {
  const { input } = renderSearch();
  await userEvent.click(input);
  expect(screen.getByRole("option")).toHaveAttribute("tabindex", "-1");
  await userEvent.tab();
  expect(input).toHaveAttribute("aria-expanded", "false");
});

it("does not commit a choice during IME composition", async () => {
  const { input, onSelectAirport } = renderSearch();
  await userEvent.click(input);
  act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })); });
  expect(onSelectAirport).not.toHaveBeenCalled();
});
