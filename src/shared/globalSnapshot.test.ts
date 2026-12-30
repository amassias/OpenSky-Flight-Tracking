import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("api.globalSnapshot", () => {
  const fields = ["icao24", "callsign", "latitude", "longitude", "baro_altitude", "geo_altitude", "velocity", "true_track", "vertical_rate", "on_ground", "squawk", "category", "source", "fix_age"];
  const body = (aircraft: unknown[]) => new Response(JSON.stringify({ success: true, provider: "opensky", time: 1_000, count: aircraft.length, fields, aircraft, refresh_after_seconds: 86 }), { headers: { "Content-Type": "application/json" } });

  it("turns compact rows into live aircraft with their fix time", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => body([
      ["abc123", "AFR1", 48.5, 2.5, 10000, 10100, 230, 90, 0, 0, "7700", 3, "adsb", 12],
      ["def456", "", 10, 20, null, null, null, null, null, 1, null, null, "mlat", null],
    ])));
    const response = await api.globalSnapshot();
    expect(response.refresh_after_seconds).toBe(86);
    expect(response.states).toHaveLength(2);
    expect(response.states[0]).toMatchObject({ icao24: "abc123", callsign: "AFR1", latitude: 48.5, longitude: 2.5, true_track: 90, on_ground: false, squawk: "7700", time_position: 988 });
    // An unknown fix age stays unknown so the aircraft is never projected.
    expect(response.states[1].time_position).toBeNull();
    expect(response.states[1].on_ground).toBe(true);
  });

  it("keeps valid rows when positions are malformed and preserves unknown observations", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => body([
      null,
      ["abc123", "AFR1", 48, 2, null, null, null, null, null, null, null, null, null, -1],
      ["def456", "BAW1", 91, 2],
      ["a0b001", "UAL1", "45", 2],
    ])));
    const result = await api.globalSnapshot();
    expect(result.count).toBe(1);
    expect(result.states[0]).toMatchObject({ icao24: "abc123", on_ground: null, time_position: null });
  });

  it("asks for one list per field and reads it, with the aircraft type", async () => {
    const fetch = vi.fn<(url: URL) => Promise<Response>>(async () => new Response(JSON.stringify({
      success: true, time: 1_000, fields: ["icao24", "latitude", "longitude", "fix_age", "aircraft_type"],
      columns: [["abc123", "def456"], [48, 95], [2, 3], [10, 0], ["A320", null]],
    })));
    vi.stubGlobal("fetch", fetch);
    const result = await api.globalSnapshot();
    expect(fetch.mock.calls[0][0].searchParams.get("layout")).toBe("columns");
    // The second latitude is impossible, so only that aircraft is dropped.
    expect(result.states).toHaveLength(1);
    expect(result.states[0]).toMatchObject({ icao24: "abc123", aircraft_type: "A320", time_position: 990 });
  });

  it("requires position columns and allows a genuinely empty snapshot", async () => {
    const response = (fields: string[]) => new Response(JSON.stringify({ fields, aircraft: [] }));
    const fetch = vi.fn().mockResolvedValueOnce(response(["icao24"])).mockResolvedValueOnce(response(["longitude", "icao24", "latitude"]));
    vi.stubGlobal("fetch", fetch);
    await expect(api.globalSnapshot()).rejects.toThrow();
    await expect(api.globalSnapshot()).resolves.toMatchObject({ count: 0, states: [] });
  });

  it("rejects a body that is not a snapshot", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } })));
    await expect(api.globalSnapshot()).rejects.toThrow();
  });
});
