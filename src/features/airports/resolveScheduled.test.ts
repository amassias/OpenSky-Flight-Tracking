import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../shared/api";
import { resolveScheduledEntry, type ScheduleEntry } from "./airportLive";

const entry = { flight: { ident: "AF1146", atc_ident: "AFR1146", ident_icao: "AFR1146", registration: "F-HOZE", fa_flight_id: "x" }, live: null } as unknown as ScheduleEntry;

describe("resolveScheduledEntry", () => {
  it("treats an unknown registration as 'not assigned yet', not a network failure", async () => {
    const lookups = {
      callsignLookup: vi.fn().mockResolvedValue({ aircraft: null }),
      aircraftLookup: vi.fn().mockRejectedValue(new ApiError("No aircraft found for F-HOZE.", 400)),
    };
    await expect(resolveScheduledEntry(entry, lookups)).resolves.toBeNull();
    expect(lookups.callsignLookup).toHaveBeenCalledTimes(2); // AFR1146 and AF1146; the duplicate AFR1146 is tried once
  });

  it("still rejects on a real failure so the caller can say it could not reach the flight", async () => {
    const lookups = { callsignLookup: vi.fn().mockResolvedValue({}), aircraftLookup: vi.fn().mockRejectedValue(new ApiError("Bad gateway", 502)) };
    await expect(resolveScheduledEntry(entry, lookups)).rejects.toThrow("Bad gateway");
  });

  it("falls back to the registration when the callsign lookup fails", async () => {
    const lookups = { callsignLookup: vi.fn().mockRejectedValue(new Error("boom")), aircraftLookup: vi.fn().mockResolvedValue({ icao24: "39abcd" }) };
    const flight = await resolveScheduledEntry(entry, lookups);
    expect(flight?.icao24).toBe("39abcd");
  });
});
