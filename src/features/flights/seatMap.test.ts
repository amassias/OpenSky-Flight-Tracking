import { describe, expect, it } from "vitest";
import { seatMapLink } from "./seatMap";

const flight = (callsign: string, aircraft_type: string | null, airline_name?: string) => ({ callsign, aircraft_type, airline_name });

describe("seat map link", () => {
  it("opens the aircraft's own page when the airline flies one version of the type", () => {
    expect(seatMapLink(flight("DAL1", "B738", "Delta Air Lines"))).toEqual({ url: "https://www.aerolopa.com/dl-73h", kind: "aircraft" });
  });

  it("opens the airline page when several versions could be flying", () => {
    expect(seatMapLink(flight("AFR123", "A359", "Air France"))).toEqual({ url: "https://www.aerolopa.com/af", kind: "airline" });
  });

  it("sends subsidiaries to the parent airline", () => {
    expect(seatMapLink(flight("EJU45", "A320", "easyJet"))?.url).toBe("https://www.aerolopa.com/u2");
  });

  it("searches the web for an airline without a checked page", () => {
    const link = seatMapLink(flight("XYZ12", "B738", "Example Air"));
    expect(link?.kind).toBe("search");
    expect(link?.url).toBe("https://www.google.com/search?q=aerolopa%20Example%20Air%20B738%20seat%20map");
  });

  it("searches by name when there is no operator code, as for an airline typed by hand", () => {
    expect(seatMapLink(flight("", "A320", "Example Air"))?.kind).toBe("search");
  });

  it("offers nothing without an airline, a type, or for military aircraft", () => {
    expect(seatMapLink(flight("F-HTYA", "A359"))).toBeNull();
    expect(seatMapLink(flight("AFR123", null, "Air France"))).toBeNull();
    expect(seatMapLink(flight("XYZ12", "B738"))).toBeNull();
    expect(seatMapLink({ ...flight("DAL1", "B738"), military: true })).toBeNull();
  });
});
