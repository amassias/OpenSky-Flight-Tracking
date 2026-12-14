import { describe, expect, it } from "vitest";
import { seatMapLinks } from "./seatMap";

const flight = (callsign: string, aircraft_type: string | null, airline_name?: string) => ({ callsign, aircraft_type, airline_name });

describe("seat map links", () => {
  it("opens the checked map for the airline and aircraft type", () => {
    expect(seatMapLinks(flight("DAL1", "B738", "Delta Air Lines"))).toEqual([
      { url: "https://www.aerolopa.com/dl-73h", kind: "aircraft", seats: 160 },
    ]);
  });

  it("offers only direct maps of the matching type when several layouts exist", () => {
    expect(seatMapLinks(flight("AFR123", "A359", "Air France")).map(({ url, seats }) => [url, seats])).toEqual([
      ["https://www.aerolopa.com/af-359-1", 324],
      ["https://www.aerolopa.com/af-359-2", 292],
      ["https://www.aerolopa.com/af-359-3", 290],
    ]);
  });

  it("keeps the easyJet subsidiaries on a checked type-specific page", () => {
    expect(seatMapLinks(flight("EJU45", "A20N", "easyJet"))[0]?.url).toBe("https://www.aerolopa.com/u2-32n");
  });

  it("offers no generic search or airline page when there is no verified match", () => {
    expect(seatMapLinks(flight("XYZ12", "B738", "Example Air"))).toEqual([]);
    expect(seatMapLinks(flight("SWA12", "EC35", "South Airlines"))).toEqual([]);
    expect(seatMapLinks(flight("AFR123", "B738", "Air France"))).toEqual([]);
    expect(seatMapLinks(flight("", "A320", "Example Air"))).toEqual([]);
    expect(seatMapLinks(flight("AFR123", null, "Air France"))).toEqual([]);
    expect(seatMapLinks({ ...flight("DAL1", "B738"), military: true })).toEqual([]);
  });
});
