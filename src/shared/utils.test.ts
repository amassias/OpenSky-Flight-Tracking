import { describe, expect, it } from "vitest";
import { ALTITUDE_UNKNOWN_COLOR, aircraftIconKind, altitudeColor, bearingDeg, boundsEqual, callsignsForFlightNumber, currentLegTrack, matchingFlightTrack, flightNumberForCallsign, liveAircraftToFlight, distanceKm, emergencyInfo, expandBounds, extent, formatAltitude, formatSpeed, parseMapView, quantizeBounds, splitBoundsIntoTiles, verticalTrend, viewportTileCount } from "./utils";
import type { TrackPoint, TrackResponse } from "./types";

describe("altitude colour scale", () => {
  it("maps each flight level to a stable colour band", () => {
    expect(altitudeColor(0)).toBe("#64d2ff");
    expect(altitudeColor(3_000)).toBe("#0a84ff");
    expect(altitudeColor(7_000)).toBe("#5e5ce6");
    expect(altitudeColor(10_000)).toBe("#bf5af2");
    expect(altitudeColor(12_000)).toBe("#ff375f");
  });

  it("keeps unknown altitude visually distinct", () => {
    expect(altitudeColor(null)).toBe(ALTITUDE_UNKNOWN_COLOR);
    expect(altitudeColor(Number.NaN)).toBe(ALTITUDE_UNKNOWN_COLOR);
  });
});

describe("aircraft map silhouettes", () => {
  it("uses ADS-B emitter categories when available", () => {
    expect(aircraftIconKind({ category: 7 })).toBe("helicopter");
    expect(aircraftIconKind({ aircraft_category: "A5" })).toBe("heavy");
    expect(aircraftIconKind({ category: 8 })).toBe("glider");
  });

  it("falls back to a known type code or description", () => {
    expect(aircraftIconKind({ aircraft_type: "B738" })).toBe("airliner");
    expect(aircraftIconKind({ aircraft_description: "Cessna 172 Skyhawk" })).toBe("small");
    expect(aircraftIconKind({ aircraft_description: "Airbus H125 helicopter" })).toBe("helicopter");
  });
});

describe("extent", () => {
  it("reports the range of a series", () => {
    expect(extent([3, -1, 7, 0])).toEqual({ min: -1, max: 7 });
  });

  it("handles series far larger than the argument limit of Math.min", () => {
    const values = Array.from({ length: 200_000 }, (_, index) => index);
    expect(() => extent(values)).not.toThrow();
    expect(extent(values)).toEqual({ min: 0, max: 199_999 });
  });
});

describe("unit formatting", () => {
  it("converts metric readings to aviation units", () => {
    expect(formatAltitude(1_000)).toBe("3,281 ft");
    expect(formatSpeed(100)).toBe("194 kt");
  });

  it("renders missing and non-finite readings as a dash", () => {
    expect(formatAltitude(null)).toBe("—");
    expect(formatSpeed(Number.NaN)).toBe("—");
  });
});

describe("quantizeBounds", () => {
  it("expands the viewport outward onto the grid", () => {
    const result = quantizeBounds({ lamin: 48.53, lamax: 49.02, lomin: 2.21, lomax: 2.64 });
    expect(result).toEqual({ lamin: 48.5, lamax: 49.1, lomin: 2.2, lomax: 2.7 });
  });

  it("keeps nearby viewports on the same key so the cache is reused", () => {
    const a = quantizeBounds({ lamin: 48.53, lamax: 49.02, lomin: 2.21, lomax: 2.64 });
    const b = quantizeBounds({ lamin: 48.55, lamax: 49.04, lomin: 2.23, lomax: 2.66 });
    expect(boundsEqual(a, b)).toBe(true);
  });

  it("clamps to valid geographic limits", () => {
    const result = quantizeBounds({ lamin: -95, lamax: 95, lomin: -185, lomax: 185 });
    expect(result).toEqual({ lamin: -90, lamax: 90, lomin: -180, lomax: 180 });
  });
});

describe("progressive live viewport", () => {
  it("prefetches a guard band around the visible bounds", () => {
    expect(expandBounds({ lamin: 48, lamax: 50, lomin: 1, lomax: 3 }, 0.25)).toEqual({
      lamin: 47.5, lamax: 50.5, lomin: 0.5, lomax: 3.5,
    });
  });

  it("splits a wide viewport into centre-first provider-safe cells", () => {
    const tiles = splitBoundsIntoTiles({ lamin: 40, lamax: 55, lomin: -5, lomax: 10 });
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles.length).toBeLessThanOrEqual(24);
    expect(tiles[0].lamin).toBeLessThan(48);
    expect(tiles[0].lamax).toBeGreaterThan(47);
    expect(tiles.every((tile) => tile.lamax - tile.lamin <= 5.1)).toBe(true);
    expect(viewportTileCount({ lamin: 40, lamax: 55, lomin: -5, lomax: 10 })).toBe(tiles.length);
  });
});

describe("live flight helpers", () => {
  it("recognises emergency squawks and ADS-B emergency states", () => {
    expect(emergencyInfo({ squawk: "7700" })).toEqual({ code: "7700", label: "General emergency" });
    expect(emergencyInfo({ squawk: "7600" })?.label).toBe("Radio failure");
    expect(emergencyInfo({ squawk: "1000", emergency: "minfuel" })).toEqual({ code: "MINFUEL", label: "Minimum fuel" });
    expect(emergencyInfo({ squawk: "7000", emergency: "none" })).toBeNull();
    expect(emergencyInfo({})).toBeNull();
  });

  it("classifies the vertical trend with a level band", () => {
    expect(verticalTrend(6)).toBe("climbing");
    expect(verticalTrend(-4)).toBe("descending");
    expect(verticalTrend(0.4)).toBe("level");
    expect(verticalTrend(null)).toBeNull();
  });

  it("measures great-circle distance", () => {
    expect(distanceKm([49.0097, 2.5479], [51.47, -0.4543])).toBeCloseTo(348, -1);
  });
});

describe("compassPoint and formatDuration", () => {
  it("names 16 compass points around the circle", async () => {
    const { compassPoint } = await import("./utils");
    expect(compassPoint(0)).toBe("N");
    expect(compassPoint(22)).toBe("NNE");
    expect(compassPoint(90)).toBe("E");
    expect(compassPoint(359)).toBe("N");
    expect(compassPoint(-90)).toBe("W");
  });

  it("writes durations the way a board would", async () => {
    const { formatDuration } = await import("./utils");
    expect(formatDuration(42 * 60)).toBe("42 min");
    expect(formatDuration(2 * 3600 + 5 * 60)).toBe("2h 05m");
    expect(formatDuration(-5)).toBeNull();
    expect(formatDuration(null)).toBeNull();
  });
});

describe("routeProgress", () => {
  const paris = { latitude: 49.0097, longitude: 2.5479 };
  const telAviv = { latitude: 32.0114, longitude: 34.8867 };

  it("measures progress from position, not from sighting times", async () => {
    const { routeProgress } = await import("./utils");
    const nearOrigin = routeProgress(telAviv, paris, { latitude: 33, longitude: 33, velocity: 230 })!;
    const nearDestination = routeProgress(telAviv, paris, { latitude: 47, longitude: 6, velocity: 230 })!;
    expect(nearOrigin.percent).toBeLessThan(10);
    expect(nearDestination.percent).toBeGreaterThan(85);
    expect(nearDestination.etaSeconds!).toBeLessThan(1_800);
  });

  it("gives no arrival estimate from the speed of a climb", async () => {
    const { routeProgress } = await import("./utils");
    expect(routeProgress(paris, telAviv, { latitude: 48.7, longitude: 3.2, velocity: 115, vertical_rate: 8 })!.etaSeconds).toBeNull();
    expect(routeProgress(paris, telAviv, { latitude: 40, longitude: 24, velocity: 240, vertical_rate: 0 })!.etaSeconds).toBeGreaterThan(0);
  });

  it("is 0% on the origin apron and 100% at the destination", async () => {
    const { routeProgress } = await import("./utils");
    expect(routeProgress(paris, telAviv, { ...paris, velocity: 0 })!.percent).toBeCloseTo(0, 0);
    expect(routeProgress(paris, telAviv, { ...telAviv, velocity: 0 })!.percent).toBeCloseTo(100, 0);
  });

  it("gives up without coordinates or when the route has no length", async () => {
    const { routeProgress } = await import("./utils");
    expect(routeProgress(null, paris, paris)).toBeNull();
    expect(routeProgress(paris, paris, paris)).toBeNull();
  });
});

describe("parseMapView", () => {
  it("preserves MapLibre's fractional zoom and both supported zoom limits in shared links", () => {
    expect(parseMapView("48.85,2.35,8.25")?.zoom).toBe(8.25);
    expect(parseMapView("0,0,1")?.zoom).toBe(1);
    expect(parseMapView("0,0,19")?.zoom).toBe(19);
    expect(parseMapView(",,10")).toBeNull();
  });

  it("reads a shared lat,lon,zoom position", () => {
    expect(parseMapView("51.470,-0.454,10")).toEqual({ latitude: 51.47, longitude: -0.454, zoom: 10 });
  });

  it("rejects malformed or out-of-range positions", () => {
    expect(parseMapView(null)).toBeNull();
    expect(parseMapView("51.4,-0.4")).toBeNull();
    expect(parseMapView("abc,1,5")).toBeNull();
    expect(parseMapView("95,0,5")).toBeNull();
    expect(parseMapView("40,0,40")).toBeNull();
  });
});

describe("callsignsForFlightNumber", () => {
  it("reads a ticket flight number as the callsigns it is flown under", () => {
    expect(callsignsForFlightNumber("AF1234")).toEqual(["afr1234"]);
    expect(callsignsForFlightNumber("ba0012")).toEqual(["baw12"]);
    expect(callsignsForFlightNumber("LH400")).toContain("dlh400");
    expect(callsignsForFlightNumber("9C123")).toEqual(["cqh123"]);
    expect(callsignsForFlightNumber("JU123")).toEqual(["asl123"]);
    expect(callsignsForFlightNumber("Z2123")).toEqual(["apg123"]);
    expect(callsignsForFlightNumber("SL123")).toEqual(["tlm123"]);
    expect(callsignsForFlightNumber("9S123")).toEqual([]);
  });

  it("ignores terms that are not flight numbers", () => {
    expect(callsignsForFlightNumber("AFR1234")).toEqual([]);
    expect(callsignsForFlightNumber("Paris")).toEqual([]);
  });
});

describe("flightNumberForCallsign", () => {
  it("turns an airline callsign into its ticket flight number", () => {
    expect(flightNumberForCallsign("AFR1234")).toBe("AF1234");
    expect(flightNumberForCallsign("CQH123")).toBe("9C123");
    expect(flightNumberForCallsign("ASL123")).toBe("JU123");
    expect(flightNumberForCallsign("APG123")).toBe("Z2123");
    expect(flightNumberForCallsign("TLM123")).toBe("SL123");
    expect(flightNumberForCallsign("JAT123")).toBe("JA123");
    expect(flightNumberForCallsign("BAW9")).toBe("BA9");
  });

  it("leaves registrations and unknown prefixes alone", () => {
    expect(flightNumberForCallsign("FGIKP")).toBeNull();
    expect(flightNumberForCallsign("RYR4EB")).toBeNull();
    expect(flightNumberForCallsign("BAW33A")).toBeNull();
    expect(flightNumberForCallsign("BAW465M")).toBeNull();
    expect(flightNumberForCallsign("QQQ123")).toBeNull();
    expect(flightNumberForCallsign(null)).toBeNull();
  });
});

describe("bearingDeg", () => {
  it("points from one place to another", () => {
    expect(Math.round(bearingDeg([0, 0], [1, 0]))).toBe(0);
    expect(Math.round(bearingDeg([0, 0], [0, 1]))).toBe(90);
    expect(Math.round(bearingDeg([1, 0], [0, 0]))).toBe(180);
  });
});

describe("currentLegTrack", () => {
  const response = (path: TrackPoint[]) => ({ success: true, track: { icao24: "abc", path, trace_kind: "full" } }) as TrackResponse;
  const cruise: TrackPoint[] = [[0, 51, 0, 10000, 90, false], [3_000, 51.2, 1, 3000, 90, false], [3_600, 51.4, 1.2, 0, 90, true]];

  it("drops the previous leg once an aircraft has been on the ground past a turnaround", () => {
    const taxiing = response([...cruise, [6_000, 51.41, 1.2, 0, 180, true], [6_200, 51.42, 1.21, 0, 180, true]]);
    const trimmed = currentLegTrack(taxiing, true)!;
    expect(trimmed.track.path).toHaveLength(3);
    expect(trimmed.track.path!.every((point) => point[5] === true)).toBe(true);
  });

  it("keeps a fresh arrival and every airborne trace whole", () => {
    const justLanded = response([...cruise, [3_900, 51.41, 1.2, 0, 180, true]]);
    expect(currentLegTrack(justLanded, true)!.track.path).toHaveLength(4);
    expect(currentLegTrack(justLanded, false)!.track.path).toHaveLength(4);
  });
});


describe("matchingFlightTrack", () => {
  const now = 1_800_000_000;
  const flight = { icao24: "39abcd", callsign: "AFR123", primary_time: 0, data_source: "live-nearby" as const };
  const track: TrackResponse = { success: true, path_count: 2, track: { icao24: "39abcd", callsign: "AFR123", path: [[now - 120, 49, 2, 1000, 90, false], [now - 10, 49.1, 2.1, 2000, 90, false]] } };
  it("keeps the current flight's trace", () => expect(matchingFlightTrack(track, flight, now)).toBe(track));
  it("rejects a previous day's cached trace with the same callsign", () => expect(matchingFlightTrack(track, flight, now + 86400)).toBeUndefined());
  it("rejects another aircraft or callsign", () => {
    expect(matchingFlightTrack(track, { ...flight, icao24: "abc123" }, now)).toBeUndefined();
    expect(matchingFlightTrack(track, { ...flight, callsign: "AFR999" }, now)).toBeUndefined();
  });
  it("does not borrow a detected airframe's path for a scheduled-only flight", () => expect(matchingFlightTrack(track, { ...flight, data_source: "scheduled" }, now)).toBeUndefined());
  it("keeps historical traces only for their requested time", () => {
    const historical = { ...flight, primary_time: now - 120, data_source: "opensky" as const };
    expect(matchingFlightTrack(track, historical, now + 86400)).toBe(track);
    expect(matchingFlightTrack(track, { ...historical, primary_time: now - 86400 }, now)).toBeUndefined();
  });
});

it("preserves unknown ground state when selecting a live aircraft", () => {
  expect(liveAircraftToFlight({ icao24: "abc123", callsign: "AFR1", on_ground: null }).status).toBe("unknown");
  expect(liveAircraftToFlight({ icao24: "abc123", callsign: "AFR1", on_ground: false }).status).toBe("airborne");
});
