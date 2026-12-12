import { describe, expect, it } from "vitest";
import type { Flight, TrackPoint } from "../../shared/types";
import { shareCardContent } from "./shareCard";

const flight = { icao24: "abc123", callsign: "AFR123 ", airline_name: "Air France", aircraft_type: "A320", registration: "F-GKXA", departure_airport: "LFPG", arrival_airport: "LFMN", baro_altitude: 10000, velocity: 230 } as Flight;
const point = (altitude: number | null) => [0, 0, 0, altitude, 0, false] as unknown as TrackPoint;

describe("shareCardContent", () => {
  it("names the flight, its route and its observation time", () => {
    const card = shareCardContent(flight, [], new Date("2026-12-12T08:30:45Z"));
    expect(card.title).toBe("AFR123");
    expect(card.subtitle).toBe("Air France · A320 · F-GKXA");
    expect(card.facts[0]).toEqual({ label: "Route", value: "LFPG → LFMN" });
    expect(card.footer).toContain("2026-12-12 08:30 UTC");
    expect(card.profile).toEqual([]);
  });

  it("keeps only real altitudes and thins long profiles", () => {
    const path = [point(null), ...Array.from({ length: 1000 }, (_, i) => point(i * 10))];
    const card = shareCardContent(flight, path);
    expect(card.profile.length).toBeLessThanOrEqual(121);
    expect(card.profile.at(-1)).toBe(9990);
  });

  it("falls back to the registration or hex when there is no callsign", () => {
    expect(shareCardContent({ ...flight, callsign: "" }, []).title).toBe("F-GKXA");
    expect(shareCardContent({ ...flight, callsign: "", registration: null }, []).title).toBe("ABC123");
  });
});
