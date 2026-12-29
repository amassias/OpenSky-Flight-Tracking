import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../shared/api";
import type { Flight } from "../../shared/types";
import { flightAsked } from "./flightLookup";
import { around, boxesAround, confirmFound, newest } from "./worldSearch";

afterEach(() => vi.restoreAllMocks());
const now = () => Date.now() / 1000;
const { signal } = new AbortController();
const seen = (callsign: string, age: number, more = {}) => ({ icao24: callsign.toLowerCase(), callsign, latitude: 1, longitude: 1, on_ground: false, time_position: now() - age, ...more }) as unknown as Flight;
const card = (callsign: string) => ({ icao24: callsign.toLowerCase(), callsign, label: "", details: "" });

describe("a world reading that is minutes old", () => {
  it("shows only what is still flying, where it is now, and says how old the reading was", async () => {
    vi.spyOn(api, "callsignLookup").mockImplementation(async (callsign) => ({
      success: true, found: callsign === "SIA2", aircraft: callsign === "SIA2" ? { icao24: "sia2", callsign, latitude: 5, longitude: 6, on_ground: false, time_position: now() } : null,
    }) as never);
    const { found, flights } = await confirmFound({ answer: "Found 2.", result: card("UAE1"), others: [card("SIA2")] }, [seen("UAE1", 240), seen("SIA2", 240, { aircraft_type: "A388" })], now() - 240, false, signal);
    expect(found.result?.callsign).toBe("SIA2");
    expect(found.others).toBeUndefined();
    expect(found.answer).toContain("reading from 4 min ago");
    expect(flights[0]).toMatchObject({ callsign: "SIA2", latitude: 5, aircraft_type: "A388" });
  });
  it("never shows an old position as current when nothing can be confirmed", async () => {
    vi.spyOn(api, "callsignLookup").mockRejectedValue(new Error("down"));
    const { found } = await confirmFound({ answer: "Found 1.", result: card("UAE1") }, [seen("UAE1", 240)], now() - 240, false, signal);
    expect(found).toMatchObject({ result: undefined, notice: true });
  });
  it("asks nothing more about positions that are already current", async () => {
    const lookup = vi.spyOn(api, "callsignLookup");
    const { found } = await confirmFound({ answer: "Found 1.", result: card("UAE1") }, [seen("UAE1", 5)], undefined, false, signal);
    expect(found.answer).toBe("Found 1.");
    expect(lookup).not.toHaveBeenCalled();
  });
  it("looks further out when nothing flies close to a point", async () => {
    const live = vi.spyOn(api, "liveFlights").mockResolvedValueOnce({ states: [] } as never).mockResolvedValueOnce({ states: [seen("AFR1", 1)] } as never);
    expect((await around([0, 0], signal))?.map((item) => item.callsign)).toEqual(["AFR1"]);
    expect(live).toHaveBeenCalledTimes(2);
  });
});

it("does not take an aircraft type for a flight number", () => {
  expect(flightAsked("How fast does an A380 fly?")).toBeUndefined();
  expect(flightAsked("does QR40 fly now")).toBe("QR40");
});

describe("what a request says about the visitor", () => {
  it("is the same wherever they are in the cell", () => {
    expect(boxesAround([48.8566, 2.3522], 1)).toEqual(boxesAround([49.7, 3.9], 1));
  });
  it("covers the margin all around, and is cut in two at the date line", () => {
    const [box] = boxesAround([48.8566, 2.3522], 1);
    expect(box.lamin).toBeLessThanOrEqual(47.86);
    expect(box.lamax).toBeGreaterThanOrEqual(49.86);
    const cut = boxesAround([-17, 179.5], 1);
    expect(cut).toHaveLength(2);
    for (const { lomin, lomax } of cut) { expect(lomin).toBeGreaterThanOrEqual(-180); expect(lomax).toBeLessThanOrEqual(180); expect(lomin).toBeLessThan(lomax); }
  });
});

it("drops an aircraft that has landed since the reading", async () => {
  vi.spyOn(api, "callsignLookup").mockImplementation(async (callsign) => ({ success: true, found: true, aircraft: { icao24: callsign.toLowerCase(), callsign, latitude: 5, longitude: 6, on_ground: callsign === "UAE1", time_position: now() } }) as never);
  const { found } = await confirmFound({ answer: "Found 2.", result: card("UAE1"), others: [card("SIA2")] }, [seen("UAE1", 240), seen("SIA2", 240)], now() - 240, false, signal);
  expect(found.result?.callsign).toBe("SIA2");
});

it("asks the other feed when the first one failed", async () => {
  const live = vi.spyOn(api, "liveFlights").mockResolvedValueOnce({ degraded: true, states: [] } as never).mockResolvedValueOnce({ states: [seen("AFR1", 1)] } as never);
  expect(await around([1, 1], signal)).toHaveLength(1);
  expect(live.mock.calls.map((call) => call[2])).toEqual([true, false]);
  live.mockResolvedValue({ degraded: true, states: [] } as never);
  expect(await around([0, 0], signal)).toBeNull();
});

it("never gives an old measurement the time of a new one", () => {
  const merged = newest(seen("AFR1", 240, { velocity: 245, registration: "F-GSQB" }), seen("AFR1", 2, { velocity: null, registration: null }));
  expect(merged).toMatchObject({ velocity: null, registration: "F-GSQB" });
});
