import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Flight } from "../../../shared/types";
import { AircraftCabin } from "./AircraftCabin";

const flight = (values: Partial<Flight>) => ({ icao24: "abc123", callsign: "AFR123", aircraft_type: "A359", airline_name: "Air France", ...values }) as Flight;

describe("cabin section", () => {
  it("is a single link to the seat map, with a hint when the version must be chosen", () => {
    render(<AircraftCabin flight={flight({})} />);
    expect(screen.getByRole("link", { name: /See the seat map/ })).toHaveAttribute("href", "https://www.aerolopa.com/af");
    expect(screen.getByText("Choose your A359 version there.")).toBeInTheDocument();
    expect(screen.queryByText(/seats/i)).not.toBeInTheDocument();
  });

  it("says when the link is a web search", () => {
    render(<AircraftCabin flight={flight({ callsign: "XYZ12", airline_name: "Example Air" })} />);
    expect(screen.getByText("Opens a Google search.")).toBeInTheDocument();
  });

  it("is absent when the airline is unknown", () => {
    const { container } = render(<AircraftCabin flight={flight({ callsign: "F-HTYA", airline_name: "" })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
