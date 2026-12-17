import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureLanguage, setLanguage } from "../../../shared/i18n";
import { AltitudeLegend } from "../../map/components/AltitudeLegend";
import type { Flight, TrackResponse } from "../../../shared/types";
import { FlightDetails } from "./FlightDetails";

const now = Math.floor(Date.now() / 1000);
const flight = {
  icao24: "39abcd", callsign: "AFR123", airline_name: "Air France", aircraft_type: "BCS3", status: "airborne", on_ground: false,
  data_source: "live-nearby", primary_time: now, time_position: now, last_contact: now, velocity: 200, baro_altitude: 3000, true_track: 270, squawk: "1000",
  latitude: 49, longitude: 2.5, departure_airport: "LFPG", arrival_airport: "LIMC", departure_latitude: 49.01, departure_longitude: 2.55, arrival_latitude: 45.63, arrival_longitude: 8.72,
} as Flight;
const track = { success: true, path_count: 2, track: { icao24: "39abcd", callsign: "AFR123", path: [[now - 60, 49, 2.5, 1000, 270, false], [now, 49, 2.4, 3000, 270, false]] } } as TrackResponse;

beforeEach(async () => { await ensureLanguage("fr"); act(() => setLanguage("fr")); });
afterEach(() => { act(() => setLanguage("en")); window.localStorage.clear(); });

describe("flight panel in French", () => {
  it("leaves no English wording on a live flight", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ success: false }), { status: 404 }))));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><FlightDetails flight={flight} track={track} trackLoading={false} onRetryTrack={vi.fn()} onClose={vi.fn()} onShare={vi.fn()} onToggleWatch={vi.fn()} /></QueryClientProvider>);
    await screen.findByRole("slider");
    const panel = screen.getByRole("complementary");
    const spoken = [...panel.querySelectorAll("[aria-label], [title]")].map(node => `${node.getAttribute("aria-label") ?? ""} ${node.getAttribute("title") ?? ""}`).join(" ");
    const words = `${panel.textContent} ${spoken}`;
    expect(words).not.toMatch(/Position updated|Estimated map|progress|remaining|Speed|Track\b|Ground|Selected|Close|Copy|Watch|Origin\b|Registration|Aircraft|Also on|Inspect|Replay/);
    expect(words).toMatch(/Vitesse/);
    expect(words).toMatch(/Position mise à jour/);
  });

  it("translates the unknown altitude in the legend", () => {
    render(<AltitudeLegend />);
    expect(screen.getByText("Inconnue")).toBeInTheDocument();
    expect(screen.queryByText("Unknown")).not.toBeInTheDocument();
  });
});
