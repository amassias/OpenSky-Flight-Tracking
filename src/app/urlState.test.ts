import { describe, expect, it } from "vitest";
import { buildUrlQuery, type UrlStateInput } from "./urlState";

const base: UrlStateInput = { request: null, airportView: "live", selectedFlight: null, openingSharedFlight: false, sharedIcao24: null, view: { latitude: 51.47, longitude: -0.4543, zoom: 10 } };

describe("buildUrlQuery", () => {
  it("records the map position when nothing is open, with readable commas", () => {
    expect(buildUrlQuery(base)).toBe("at=51.470,-0.454,10");
  });

  it("records the airport instead of the position, and the date only for history", () => {
    const request = { airport: { icao: "LFPG" }, mode: "arrival" as const, date: "2026-12-01" };
    expect(buildUrlQuery({ ...base, request })).toBe("airport=LFPG&mode=arrival");
    expect(buildUrlQuery({ ...base, request, airportView: "history" })).toBe("airport=LFPG&mode=arrival&view=history&date=2026-12-01");
  });

  it("records a selected flight and drops the position", () => {
    const selectedFlight = { icao24: "abc123", callsign: "AFR1", registration: null, data_source: "live-nearby", primary_time: null, first_seen: 1700000000 } as UrlStateInput["selectedFlight"];
    expect(buildUrlQuery({ ...base, selectedFlight })).toBe("icao24=abc123&time=1700000000");
  });

  it("keeps the callsign of a scheduled flight and holds the shared icao24 while it opens", () => {
    const scheduled = { icao24: "def456", callsign: "AFR2", registration: "F-GKXA", data_source: "scheduled", primary_time: 1700000500 } as UrlStateInput["selectedFlight"];
    expect(buildUrlQuery({ ...base, selectedFlight: scheduled })).toBe("icao24=def456&scheduled=1&callsign=AFR2&registration=F-GKXA&time=1700000500");
    expect(buildUrlQuery({ ...base, openingSharedFlight: true, sharedIcao24: "abc123" })).toBe("icao24=abc123");
  });
});
