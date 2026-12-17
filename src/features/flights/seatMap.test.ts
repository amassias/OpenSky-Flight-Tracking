import { describe, expect, it } from "vitest";
import { seatMapFallback, seatMapLinks } from "./seatMap";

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

  it.each([
    ["BCS3", ["af-223"]], ["A318", ["af-318"]], ["A319", ["af-319-e"]], ["A321", ["af-a321-euro", "af-a321-metro"]],
    ["A332", ["af-332"]], ["B772", ["af-772"]], ["B77W", ["af-77w-48j", "af-77w-4p-1", "af-77w-4p-2", "af-77w-leisure"]],
    ["B789", ["af-789"]], ["E170", ["af-e70"]], ["E190", ["af-e90-1", "af-e90-2"]],
  ])("opens the Air France pages for %s", (type, pages) => {
    expect(seatMapLinks(flight("AFR123", type, "Air France")).map(link => link.url)).toEqual(pages.map(page => `https://www.aerolopa.com/${page}`));
  });

  it("opens the same Embraer pages for HOP, which aeroLOPA lists with Air France", () => {
    expect(seatMapLinks(flight("HOP12", "E170", "HOP"))[0]?.url).toBe("https://www.aerolopa.com/af-e70");
    expect(seatMapFallback(flight("HOP12", "CRJ7", "HOP"))?.url).toBe("https://www.aerolopa.com/af");
  });

  it("names the versions that have the same number of seats", () => {
    expect(seatMapLinks(flight("AFR123", "A321", "Air France")).map(link => link.variant)).toEqual(["Euro", "Métro"]);
  });

  it("keeps the easyJet subsidiaries on a checked type-specific page", () => {
    expect(seatMapLinks(flight("EJU45", "A20N", "easyJet"))[0]?.url).toBe("https://www.aerolopa.com/u2-32n");
  });

  it("gives no direct map when there is no verified match", () => {
    expect(seatMapLinks(flight("XYZ12", "B738", "Example Air"))).toEqual([]);
    expect(seatMapLinks(flight("AFR123", "B738", "Air France"))).toEqual([]);
    expect(seatMapLinks(flight("", "A320", "Example Air"))).toEqual([]);
    expect(seatMapLinks(flight("AFR123", null, "Air France"))).toEqual([]);
    expect(seatMapLinks({ ...flight("DAL1", "B738"), military: true })).toEqual([]);
  });

  it("falls back to the airline's own aeroLOPA page when the type has no checked map", () => {
    expect(seatMapFallback(flight("AFR123", "B738", "Air France"))).toEqual({ url: "https://www.aerolopa.com/af", kind: "airline" });
    expect(seatMapFallback(flight("BAW12", "A388", "British Airways"))?.url).toBe("https://www.aerolopa.com/ba");
  });

  it("has no airline page for an unlisted airline, a missing type or a military flight", () => {
    expect(seatMapFallback(flight("XYZ12", "B738", "Example Air"))).toBeNull();
    expect(seatMapFallback(flight("AFR123", null, "Air France"))).toBeNull();
    expect(seatMapFallback(flight("", "A320", "Example Air"))).toBeNull();
    expect(seatMapFallback({ ...flight("AFR123", "B738"), military: true })).toBeNull();
  });
});
