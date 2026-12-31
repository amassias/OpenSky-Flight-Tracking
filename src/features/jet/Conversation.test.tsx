import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Flight, FlightRouteResponse } from "../../shared/types";
import { Conversation } from "./Conversation";
import type { Turn } from "./history";

const turn = (callsign: string): Turn => ({
  question: `Trouve ${callsign}`,
  date: 1,
  fr: true,
  answer: "J’en vois 2.",
  result: { icao24: callsign.toLowerCase(), callsign, label: "Air France", details: "A320" },
});
const live = { icao24: "afr123", callsign: "AFR123", airline_name: "Air France", latitude: 46, longitude: 5, velocity: 230, baro_altitude: 9000, on_ground: false } as Flight;
const show = (turns: Turn[], traffic: Flight[], props = {}) => {
  const view = vi.fn();
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <Conversation asked="" draft="" reading={null} busy={false} turns={turns} traffic={traffic} view={view} choose={vi.fn()} {...props} />
    </QueryClientProvider>,
  );
  return { container, view };
};
afterEach(() => vi.restoreAllMocks());

it("shows the usual route of the last result, without presenting it as confirmed", async () => {
  const lookup = vi.spyOn(api, "flightRoute").mockResolvedValue({
    success: true, callsign: "AFR123", route_source: "callsign",
    departure_airport: "LFPG", departure_airport_iata: "CDG", departure_airport_city: "Paris", departure_latitude: 49, departure_longitude: 2.5,
    arrival_airport: "LFMN", arrival_airport_iata: "NCE", arrival_airport_city: "Nice", arrival_latitude: 43.6, arrival_longitude: 7.2,
  } as FlightRouteResponse);
  const { container, view } = show([turn("DLH9"), turn("AFR123")], [live]);
  expect(await screen.findByText("NCE")).toBeTruthy();
  expect(container.textContent).toContain("non confirmé");
  // No arrival time can be promised on such a route.
  expect(container.textContent).not.toContain("encore");
  // Earlier results stay short and cost nothing.
  expect(lookup).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: /AFR123/ }));
  expect(view).toHaveBeenCalledWith(expect.objectContaining({ question: "Trouve AFR123" }));
});

it("says when the aircraft has left the view, and asks nothing about it", () => {
  const lookup = vi.spyOn(api, "flightRoute");
  expect(show([turn("AFR123")], []).container.textContent).toContain("n’est plus visible");
  expect(lookup).not.toHaveBeenCalled();
});

it("says that it is thinking until the first words arrive", () => {
  const { container } = show([turn("AFR123")], [], { asked: "Où ?" });
  expect(container.querySelector(".jet-thinking")).toBeTruthy();
  expect(container.querySelector(".jet-dots")).toBeNull();
  expect(container.textContent).not.toMatch(/[·•…]/);
});

it("shows a streaming draft without treating it as a completed conversation", () => {
  const { container } = show([], [], { asked: "What is a METAR?", draft: "A weather report" });
  expect(container.querySelector(".jet-stream")?.textContent).toBe("A weather report");
  expect(container.querySelector(".jet-thinking")).toBeNull();
});

it("removes separator dots from incoming and saved Jet answers", () => {
  const { container } = show([{ ...turn("AFR123"), answer: "Paris · France" }], [], {
    asked: "Weather?", draft: "Wind • 12 kt",
  });
  expect(container.textContent).toContain("Paris, France");
  expect(container.textContent).toContain("Wind, 12 kt");
});
