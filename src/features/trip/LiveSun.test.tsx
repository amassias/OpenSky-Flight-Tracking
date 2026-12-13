import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Flight } from "../../shared/types";
import LiveSun from "./LiveSun";

// Over Munich at midday, heading for Vienna: the sun is to the south, on the right.
const flight = (values: Partial<Flight> = {}) => ({
  icao24: "abc123", callsign: "AFR123", primary_time: 0, data_source: "live-nearby", on_ground: false,
  latitude: 48.35, longitude: 11.79, arrival_latitude: 48.11, arrival_longitude: 16.57, ...values,
}) as Flight;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-13T11:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

describe("sun for the rest of a live flight", () => {
  it("says which side the sun is on until landing", () => {
    render(<LiveSun flight={flight()} />);
    expect(screen.getByRole("region", { name: "Sun until landing" })).toHaveTextContent("Sun on the right for about 100% of the flight.");
  });

  it.each([
    ["on the ground", { on_ground: true }],
    ["without a known destination", { arrival_latitude: null }],
    ["without a position", { latitude: null }],
    ["for a recorded flight", { data_source: "opensky", primary_time: 1_700_000_000 }],
    ["about to land", { longitude: 16.3, latitude: 48.12 }],
  ])("is absent %s", (_, values) => {
    const { container } = render(<LiveSun flight={flight(values as Partial<Flight>)} />);
    expect(container).toBeEmptyDOMElement();
  });
});
