import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Flight } from "../../../shared/types";
import { AircraftCabin } from "./AircraftCabin";

const flight = (values: Partial<Flight>) => ({ icao24: "abc123", callsign: "AFR123", aircraft_type: "A359", airline_name: "Air France", ...values }) as Flight;

describe("cabin section", () => {
  it("shows each published configuration without claiming a match for the flight", () => {
    render(<AircraftCabin flight={flight({})} />);
    expect(screen.getByRole("link", { name: /324-seat configuration/ })).toHaveAttribute("href", "https://www.aerolopa.com/af-359-1");
    expect(screen.getByRole("link", { name: /292-seat configuration/ })).toHaveAttribute("href", "https://www.aerolopa.com/af-359-2");
    expect(screen.getByRole("link", { name: /290-seat configuration/ })).toHaveAttribute("href", "https://www.aerolopa.com/af-359-3");
    expect(screen.getByText(/layout for this flight is unconfirmed/)).toBeInTheDocument();
  });

  it("links the airline's own page when the aircraft type has no checked map", () => {
    render(<AircraftCabin flight={flight({ aircraft_type: "B738" })} />);
    expect(screen.getByRole("link", { name: /Airline seat maps/ })).toHaveAttribute("href", "https://www.aerolopa.com/af");
    expect(screen.getByText(/Pick the version for your aircraft/)).toBeInTheDocument();
  });

  it("names the aircraft rather than its code, and keeps an unknown code", () => {
    render(<AircraftCabin flight={flight({ aircraft_type: "B738" })} />);
    expect(screen.getByText(/Boeing 737-800/)).toBeInTheDocument();
    render(<AircraftCabin flight={flight({ aircraft_type: "ZZZ9" })} />);
    expect(screen.getByText(/ZZZ9/)).toBeInTheDocument();
  });

  it("can show an explicit no-match message without an external link", () => {
    render(<AircraftCabin showUnavailable flight={flight({ callsign: "XYZ12", airline_name: "Example Air" })} />);
    expect(screen.getByText("No verified seat map for this airline and aircraft.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("is absent when the airline is unknown", () => {
    const { container } = render(<AircraftCabin flight={flight({ callsign: "F-HTYA", airline_name: "" })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
