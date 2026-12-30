import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FlightList } from "./FlightList";
import { decodeGlobalSnapshot } from "../../../shared/globalSnapshot";
import type { Flight } from "../../../shared/types";

const flights = [
  { icao24: "aaa111", callsign: "AFR1", airline_name: "Air France", status: "airborne" },
  { icao24: "bbb222", callsign: "EZY2", airline_name: "easyJet", status: "airborne" },
] as Flight[];

function renderList() {
  return render(<FlightList flights={flights} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
}

describe("FlightList", () => {
  it("leaves the cards alone while time passes and positions are recent", () => {
    vi.useFakeTimers();
    try {
      let reads = 0;
      const seen = Date.now() / 1000;
      const live = Array.from({ length: 20 }, (_, n) => ({
        icao24: `aaa${100 + n}`, get callsign() { reads++; return `AFR${n}`; }, status: "airborne", latitude: 48, longitude: 2, time_position: seen, data_source: "live-nearby",
      })) as unknown as Flight[];
      render(<FlightList flights={live} variant="live" selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
      reads = 0;
      for (let second = 0; second < 10; second++) act(() => { vi.advanceTimersByTime(1_000); });
      expect(reads).toBe(0);
      act(() => { vi.advanceTimersByTime(200_000); });
      expect(document.querySelectorAll(".flight-position-age")).toHaveLength(20);
    } finally { vi.useRealTimers(); }
  });

  it("shows how many flights a filter keeps and clears it", async () => {
    renderList();
    await userEvent.type(screen.getByRole("textbox", { name: /filter flights/i }), "AFR");
    expect(screen.getByText("1 of 2 shown")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText(/of 2 shown/)).not.toBeInTheDocument();
    expect(screen.getByText("EZY2")).toBeInTheDocument();
  });

  it("offers a way out of an empty filter result", async () => {
    renderList();
    await userEvent.type(screen.getByRole("textbox", { name: /filter flights/i }), "zzz");
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("AFR1")).toBeInTheDocument();
  });
});

describe("FlightList live board", () => {
  const live = [
    { icao24: "far001", callsign: "FAR1", status: "airborne", latitude: 52, longitude: 2, vertical_rate: 8 },
    { icao24: "near01", callsign: "NEAR1", status: "airborne", latitude: 49.01, longitude: 2.55, vertical_rate: -6, registration: "F-HABC", aircraft_type: "A359" },
    { icao24: "sos001", callsign: "SOS1", status: "airborne", latitude: 55, longitude: 9, squawk: "7700" },
  ] as Flight[];

  function renderBoard() {
    return render(<FlightList flights={live} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} referencePoint={[49.0097, 2.5479]} />);
  }

  it("names known world snapshot operators without an airline field", async () => {
    const snapshot = await decodeGlobalSnapshot({
      fields: ["icao24", "callsign", "latitude", "longitude"],
      aircraft: [
        ["abc123", " afr1 ", 48.8, 2.4],
        ["abc124", "EZY2AB", 48.8, 2.4],
        ["abc125", "RYR3", 48.8, 2.4],
        ["abc126", "TAY4", 48.8, 2.4],
        ["abc127", "QZX1", 48.8, 2.4],
      ],
    });
    render(<FlightList variant="live" flights={snapshot!.states} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);

    expect(screen.getByRole("button", { name: /afr1/i })).toHaveTextContent("Air France");
    expect(screen.getByRole("button", { name: /EZY2AB/ })).toHaveTextContent("easyJet");
    expect(screen.getByRole("button", { name: /RYR3/ })).toHaveTextContent("Ryanair");
    expect(screen.getByRole("button", { name: /TAY4/ })).toHaveTextContent("ASL Airlines Belgium");
    expect(screen.getByRole("button", { name: /QZX1/ }).querySelector(".airline")).toBeNull();
  });

  it("puts emergencies first, sorts the rest by distance and remembers the sort", async () => {
    window.localStorage.clear();
    const { unmount } = renderBoard();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /sort order/i }), "distance_asc");
    const order = () => screen.getAllByRole("button", { pressed: false }).map((card) => card.textContent ?? "").filter((text) => /FAR1|NEAR1|SOS1/.test(text)).map((text) => text.match(/FAR1|NEAR1|SOS1/)![0]);
    expect(order()).toEqual(["SOS1", "NEAR1", "FAR1"]);
    expect(screen.getByText(/7700: General emergency/)).toBeInTheDocument();
    unmount();
    renderBoard();
    expect(screen.getByRole("combobox", { name: /sort order/i })).toHaveValue("distance_asc");
  });

  it("shows distance and direction on a distance-sorted board, with no view summary", async () => {
    window.localStorage.clear();
    render(<FlightList flights={live} variant="live" selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} referencePoint={[49.0097, 2.5479]} />);
    expect(screen.getAllByTitle("Distance and direction from the map centre").length).toBe(3);
    expect(screen.queryByText(/View summary/)).not.toBeInTheDocument();
  });

  it("keeps the pressed order while the camera moves, then re-sorts on release (issue #31)", async () => {
    window.localStorage.clear();
    const props = { flights: live.filter((f) => f.icao24 !== "sos001"), selectedFlight: null, loading: false, hasSearched: true, onSelect: vi.fn(), onRetry: vi.fn() };
    const { rerender } = render(<FlightList {...props} referencePoint={[49.0097, 2.5479]} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /sort order/i }), "distance_asc");
    const order = () => screen.getAllByRole("button", { pressed: false }).map((card) => card.textContent ?? "").map((text) => text.match(/FAR1|NEAR1/)?.[0]).filter(Boolean);
    expect(order()).toEqual(["NEAR1", "FAR1"]);

    const list = document.querySelector(".flight-list")!;
    fireEvent.pointerDown(list, { pointerType: "touch" });
    rerender(<FlightList {...props} referencePoint={[52, 2]} />);
    expect(order()).toEqual(["NEAR1", "FAR1"]);

    fireEvent.pointerCancel(list, { pointerType: "touch" });
    expect(order()).toEqual(["FAR1", "NEAR1"]);
  });

  it("names the airframe and shows climb/descent when the operator is unknown", () => {
    renderBoard();
    expect(screen.getByText("F-HABC, A359")).toBeInTheDocument();
    expect(screen.getByLabelText("Climbing")).toBeInTheDocument();
    expect(screen.getByLabelText("Descending")).toBeInTheDocument();
  });

  it("moves between cards with the arrow keys", async () => {
    window.localStorage.clear();
    renderBoard();
    const cards = screen.getAllByRole("button").filter((element) => element.classList.contains("flight-card"));
    cards[0].focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(cards[1]).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(cards[cards.length - 1]).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(cards[cards.length - 2]).toHaveFocus();
  });
});

describe("FlightList exploration and recovery", () => {
  const aircraft = [
    { icao24: "aaa", callsign: "LOW", registration: "F-HABC", aircraft_type: "A359", airline_name: "Air France", arrival_airport_name: "London Heathrow", baro_altitude: 0, velocity: 0 },
    { icao24: "bbb", callsign: "UNKNOWN" },
    { icao24: "ccc", callsign: "HIGH", geo_altitude: 10000, velocity: 200 },
    { icao24: "ddd", callsign: "FAST", baro_altitude: 5000, velocity: 250 },
  ] as Flight[];
  const order = () => screen.getAllByRole("button").filter((item) => item.classList.contains("flight-card")).map((item) => item.querySelector(".callsign")?.textContent);

  it("combines registration, model and route terms in any order", async () => {
    render(<FlightList flights={aircraft} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Filter flights" }), " a359 HEATHROW f-habc ");
    expect(order()).toEqual(["LOW"]);
    expect(screen.getByText("1 of 4 shown")).toBeInTheDocument();
  });

  it("sorts known altitude and speed ahead of missing values, including zero", async () => {
    render(<FlightList flights={aircraft} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
    const sort = screen.getByRole("combobox", { name: "Sort order" });
    await userEvent.selectOptions(sort, "altitude_desc");
    expect(order()).toEqual(["HIGH", "FAST", "LOW", "UNKNOWN"]);
    await userEvent.selectOptions(sort, "speed_desc");
    expect(order()).toEqual(["FAST", "HIGH", "LOW", "UNKNOWN"]);
  });

  it("keeps previous flights selectable after refresh failure and allows retry", async () => {
    const onSelect = vi.fn();
    const onRetry = vi.fn();
    render(<FlightList flights={aircraft} selectedFlight={null} loading={false} errorMessage="Network unavailable" hasSearched onSelect={onSelect} onRetry={onRetry} />);
    expect(screen.getByText("Refresh failed, previous results kept")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /LOW/ }));
    expect(onSelect).toHaveBeenCalledWith(aircraft[0]);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

it("shows fix age only when the fix is older than three minutes", () => {
  const now = Math.floor(Date.now() / 1000);
  vi.spyOn(Date, "now").mockReturnValue(now * 1000);
  render(<FlightList variant="live" flights={[
    {icao24:"new001",callsign:"NEW1",on_ground:false,time_position:now-4,last_contact:now},
    {icao24:"edge01",callsign:"EDGE1",on_ground:false,time_position:now-60,last_contact:now},
    {icao24:"old001",callsign:"OLD1",on_ground:false,time_position:now-205,last_contact:now},
    {icao24:"unk001",callsign:"UNKNOWN1",on_ground:false,last_contact:now},
  ]} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
  expect(screen.queryByText("Seen 4s ago")).not.toBeInTheDocument();
  expect(screen.queryByText("Seen 1m 0s ago")).not.toBeInTheDocument();
  expect(screen.getByText("Seen 3m 25s ago")).toHaveClass("freshness-delayed");
  expect(screen.queryByText("Position age unknown")).not.toBeInTheDocument();
});

describe("FlightList live card carries the hover-preview facts", () => {
  it("names the callsign, registration, full aircraft model, altitude and speed without hovering", () => {
    render(<FlightList variant="live" flights={[
      { icao24: "a1", callsign: "AFR12", registration: "F-GKXA", aircraft_type: "A320", baro_altitude: 10668, velocity: 230, on_ground: false, data_source: "live-nearby" },
    ] as Flight[]} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
    const card = screen.getByRole("button", { name: /AFR12/ });
    expect(card).toHaveTextContent("F-GKXA");
    expect(card).toHaveTextContent("A320");
    expect(card).toHaveTextContent(/Airbus A320/);
    expect(card).toHaveTextContent(/FL350|35,?000/);
    expect(card).toHaveTextContent(/kt|km\/h/);
  });
});

describe("FlightList row layout", () => {
  it("puts altitude, trend and speed in fixed tabular columns, even when a value is missing", () => {
    render(<FlightList flights={[
      { icao24: "a1", callsign: "FULL", baro_altitude: 10000, velocity: 200, vertical_rate: 5, on_ground: false },
      { icao24: "a2", callsign: "BARE" },
    ] as Flight[]} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
    for (const card of document.querySelectorAll(".flight-card")) {
      expect(card.querySelectorAll(".flight-altitude, .flight-trend, .flight-speed")).toHaveLength(3);
    }
  });

  it("leaves no separator characters in the row text", () => {
    render(<FlightList flights={[
      { icao24: "a1", callsign: "NOTIME", registration: "F-HABC", aircraft_type: "A359", status: "airborne" },
      { icao24: "a2", callsign: "TIMED", airline_name: "Air France", registration: "F-HXYZ", status: "airborne", first_seen: 1700000000 },
    ] as Flight[]} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
    for (const meta of document.querySelectorAll(".flight-meta")) {
      expect([...meta.querySelectorAll(":scope > span")].every((span) => span.textContent?.trim() !== "·")).toBe(true);
    }
  });
});

describe("FlightList above me", () => {
  const around = [
    { icao24: "far001", callsign: "FAR1", status: "airborne", latitude: 49.5, longitude: 2.5 },
    { icao24: "near01", callsign: "NEAR1", status: "airborne", latitude: 49.05, longitude: 2.55 },
  ] as Flight[];

  it("orders aircraft by distance from the visitor, whatever sort was chosen", () => {
    window.localStorage.setItem("skytrace-list-sort-live", JSON.stringify("airline_asc"));
    render(<FlightList variant="live" fromYou referencePoint={[49.0, 2.55]} flights={around} selectedFlight={null} loading={false} hasSearched onSelect={vi.fn()} onRetry={vi.fn()} />);
    const cards = screen.getAllByTitle("Distance and direction from you");
    expect(cards[0]).toHaveTextContent("3.0 NM N");
    expect(screen.getByRole("combobox", { name: "Sort order" })).toBeDisabled();
    window.localStorage.clear();
  });
});

it("uses the visitor's position even if focus froze the map-centred order", () => {
  const local = [
    { icao24: "far001", callsign: "FAR1", status: "airborne", latitude: 49.5, longitude: 2.5 },
    { icao24: "near01", callsign: "NEAR1", status: "airborne", latitude: 49.05, longitude: 2.55 },
  ] as Flight[];
  const base = { variant: "live" as const, flights: local, selectedFlight: null, loading: false, hasSearched: true, onSelect: vi.fn(), onRetry: vi.fn() };
  const { rerender } = render(<FlightList {...base} />);
  fireEvent.focusIn(screen.getByRole("button", { name: /FAR1/ }));
  rerender(<FlightList {...base} fromYou referencePoint={[49.0, 2.55]} />);
  expect(screen.getAllByTitle("Distance and direction from you")).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: /FAR1|NEAR1/ })[0]).toHaveTextContent("NEAR1");
});
