import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Flight } from "../../../shared/types";
import { HourlyTraffic } from "./HourlyTraffic";

const at = (iso: string) => ({ primary_time: Date.parse(iso) / 1000 }) as Flight;

describe("HourlyTraffic", () => {
  it("names the busiest local hour", () => {
    const flights = [at("2026-12-11T08:00:00Z"), at("2026-12-11T08:10:00Z"), at("2026-12-11T08:20:00Z"), at("2026-12-11T14:00:00Z"), at("2026-12-11T15:00:00Z")];
    render(<HourlyTraffic flights={flights} timeZone="Europe/Paris" mode="departure" />);
    expect(screen.getByText("Departures by hour")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "5 recorded movements, busiest hour 09:00" })).toBeInTheDocument();
  });

  it("stays out of the way when there is too little to draw", () => {
    const { container } = render(<HourlyTraffic flights={[at("2026-12-11T08:00:00Z")]} mode="arrival" />);
    expect(container).toBeEmptyDOMElement();
  });
});
