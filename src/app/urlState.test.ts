import { describe, expect, it } from "vitest";
import { NO_FILTERS } from "../features/map/mapFilters";
import { buildUrlQuery, readSharedFilters, readSharedReplay, type UrlStateInput } from "./urlState";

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

describe("shared map filters", () => {
  it("round-trips the camera and filters, including reserved characters", () => {
    const filters = { ...NO_FILTERS, hideGround: true, minAltitudeFt: 2500, query: "A380 + CDG & area", airline: "Air France", aircraftType: "A38" };
    const params = new URLSearchParams(buildUrlQuery({ ...base, filters }));
    expect(params.get("at")).toBe("51.470,-0.454,10");
    expect(readSharedFilters(params)).toEqual(filters);
  });

  it("ignores invalid fields and leaves legacy links alone", () => {
    expect(readSharedFilters(new URLSearchParams("at=51,0,10"))).toBeNull();
    expect(readSharedFilters(new URLSearchParams("filters=1&ground=bad&minFt=NaN&maxFt=3000&q=A380")))
      .toEqual({ ...NO_FILTERS, maxAltitudeFt: 3000, query: "A380" });
  });
});

it("retains the recorded episode and chosen instant for a replay link", () => {
  const selectedFlight = { icao24: "abc123", callsign: "AFR1", registration: null, data_source: "opensky", primary_time: 1700000000 } as UrlStateInput["selectedFlight"];
  const query = buildUrlQuery({ ...base, selectedFlight, replayTime: 1700000120 });
  expect(readSharedReplay(new URLSearchParams(query))).toEqual({ icao24: "abc123", callsign: "AFR1", flightTime: 1700000000, replayTime: 1700000120 });
  expect(readSharedReplay(new URLSearchParams("icao24=abc123&time=1700000000&replay=garbage"))).toBeNull();
});
